"""Training pipeline for ReelXtract's 5 multimodal ML models.

Trains and saves:
  1. models/visual_emotion_model.pkl  (14 visual/facial features -> 7 emotions)
  2. models/audio_emotion_model.pkl   (32 MFCC+Chroma+prosodic features -> 7 emotions)
  3. models/text_emotion_model.pkl    (TF-IDF + LogisticRegression -> 7 emotions)
  4. models/fusion_meta_model.pkl     (28 multimodal fusion features -> 7 emotions)
  5. models/engagement_model.pkl      (16 engagement features -> engagement & virality scores)

Usage:
  # Train calibrated baseline models immediately:
  python -m training.train_models

  # Retrain with real datasets (RAVDESS audio, custom text CSV, custom fusion CSV):
  python -m training.train_models --ravdess-dir datasets/RAVDESS --text-csv datasets/text_emotions.csv
"""

from __future__ import annotations

import argparse
import csv
import glob
import os
import pickle
from typing import Any

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from backend.audio_analyzer import AudioAnalyzer

EMOTION_KEYS = ("happy", "sad", "angry", "surprise", "fear", "disgust", "neutral")

# RAVDESS filename emotion code mapping (3rd token in 03-01-XX-...)
RAVDESS_CODE_MAP = {
    "01": "neutral",
    "02": "neutral",  # calm -> neutral baseline
    "03": "happy",
    "04": "sad",
    "05": "angry",
    "06": "fear",
    "07": "disgust",
    "08": "surprise",
}

TEXT_SEED_SAMPLES: list[tuple[str, str]] = [
    # happy
    ("amazing sunny vibes blessed grateful best day ever", "happy"),
    ("so happy celebrating this win with friends love life", "happy"),
    ("pure joy laughter good energy smiling all day", "happy"),
    ("beautiful morning coffee sunshine awesome weekend", "happy"),
    ("excited for this new chapter feeling cheerful and inspired", "happy"),
    ("what a fun trip unforgettable memories", "happy"),
    ("grateful beyond words everything worked out great", "happy"),
    ("dancing laughing positive vibes only", "happy"),
    # sad
    ("feeling lonely and heartbroken tonight miss you so much", "sad"),
    ("tears in my eyes heavy heart empty room goodbye", "sad"),
    ("painful memories hurt so badly feeling lost and tired", "sad"),
    ("dark rainy evening grief regret wishing things were different", "sad"),
    ("crying alone at midnight nobody understands this sadness", "sad"),
    ("broken promises silent tears depressed and exhausted", "sad"),
    ("sorry it ended like this missing the old days", "sad"),
    ("melancholy mood feeling down and drained", "sad"),
    # angry
    ("so furious and frustrated with this unfair toxic mess", "angry"),
    ("worst service ever stop wasting people time ridiculous", "angry"),
    ("i hate how betrayed and angry this makes me feel", "angry"),
    ("complete outrage annoyed beyond belief ruined everything", "angry"),
    ("mad at the lies fight back against disrespect", "angry"),
    ("disappointed and furious never trusting this again", "angry"),
    ("toxic behavior needs to stop right now rage", "angry"),
    ("unacceptable scam worst experience of my life", "angry"),
    # surprise
    ("omg wait until you see the plot twist at the end", "surprise"),
    ("shocking reveal unbelievable secret nobody expected this", "surprise"),
    ("wow mindblown suddenly everything changed in one second", "surprise"),
    ("crazy unexpected ending what just happened", "surprise"),
    ("no way that actually worked insane surprise", "surprise"),
    ("plot twist revealed right before our eyes omg", "surprise"),
    ("shocking discovery hidden behind the door wait for it", "surprise"),
    ("unbelievable transformation in thirty seconds wow", "surprise"),
    # fear
    ("scared and anxious walking alone in the dark danger", "fear"),
    ("terrified by that warning panic rising heart racing", "fear"),
    ("creepy haunted noise downstairs feeling nervous and worried", "fear"),
    ("high risk situation afraid of what happens next", "fear"),
    ("anxiety taking over trembling in fear", "fear"),
    ("stay safe serious danger ahead terrifying storm", "fear"),
    ("worried sick waiting for the test results", "fear"),
    ("nervous wreck before going on stage panic", "fear"),
    # disgust
    ("that was utterly disgusting gross and nasty ew", "disgust"),
    ("awful terrible cringe behavior pathetic trash", "disgust"),
    ("horrible smell makes me feel sick disgusting mess", "disgust"),
    ("nasty spoiled food throw it in the trash", "disgust"),
    ("cringe worthy attitude awful and repulsive", "disgust"),
    ("gross habits cant stand looking at that", "disgust"),
    ("terrible hygiene ew never going back there", "disgust"),
    ("pathetic excuse utterly disgusting", "disgust"),
    # neutral
    ("daily workflow update checking project tasks and notes", "neutral"),
    ("tutorial on how to organize your desk workspace", "neutral"),
    ("morning routine vlog coffee and reading the news", "neutral"),
    ("quick overview of the camera settings used today", "neutral"),
    ("step by step guide for setting up python environment", "neutral"),
    ("recording ambient street view during afternoon commute", "neutral"),
    ("product unboxing and hardware specification walkthrough", "neutral"),
    ("weekly schedule planning and calendar review", "neutral"),
]


def _generate_visual_dataset(n_per_class: int = 120, seed: int = 42) -> tuple[np.ndarray, np.ndarray]:
    """Generate calibrated 14-dim visual feature training data matching VideoAnalyzer."""
    rng = np.random.default_rng(seed)
    # [face_ratio, smile, eye, brow_edge, mouth_contrast, face_bright,
    #  scene_bright, scene_sat, scene_contrast, scene_warmth, edge_density, avg_motion, peak_motion, motion_var]
    prototypes: dict[str, list[float]] = {
        "happy":    [0.8, 0.85, 0.9, 0.20, 0.35, 0.68, 0.68, 0.55, 0.45, 0.14, 0.14, 0.42, 0.50, 0.35],
        "sad":      [0.7, 0.05, 0.4, 0.22, 0.20, 0.32, 0.28, 0.22, 0.32, -0.14, 0.08, 0.15, 0.20, 0.12],
        "angry":    [0.8, 0.05, 0.8, 0.78, 0.45, 0.48, 0.45, 0.52, 0.62, 0.18, 0.20, 0.58, 0.68, 0.48],
        "surprise": [0.8, 0.12, 0.95, 0.35, 0.75, 0.60, 0.60, 0.48, 0.52, 0.06, 0.18, 0.62, 0.72, 0.52],
        "fear":     [0.7, 0.05, 0.85, 0.55, 0.52, 0.34, 0.26, 0.26, 0.55, -0.08, 0.16, 0.45, 0.58, 0.42],
        "disgust":  [0.7, 0.04, 0.55, 0.65, 0.38, 0.46, 0.44, 0.32, 0.46, -0.04, 0.13, 0.24, 0.30, 0.20],
        "neutral":  [0.5, 0.12, 0.8, 0.20, 0.22, 0.52, 0.50, 0.34, 0.38, 0.00, 0.11, 0.22, 0.26, 0.16],
    }
    X_list, y_list = [], []
    for label, proto in prototypes.items():
        base = np.array(proto, dtype=np.float64)
        noise = rng.normal(0.0, 0.08, size=(n_per_class, len(base)))
        samples = np.clip(base + noise, -0.5, 1.0)
        X_list.append(samples)
        y_list.extend([label] * n_per_class)
    return np.vstack(X_list), np.array(y_list)


def _generate_audio_dataset(n_per_class: int = 120, seed: int = 42) -> tuple[np.ndarray, np.ndarray]:
    """Generate calibrated 32-dim audio feature data matching AudioAnalyzer."""
    rng = np.random.default_rng(seed)
    # 13 MFCCs + 12 Chroma + [bpm/180, energy/10, pitch/500, pitch_std/120, zcr, centroid/5000, rolloff/8000]
    prosodic_proto: dict[str, list[float]] = {
        "happy":    [0.74, 0.62, 0.48, 0.42, 0.09, 0.52, 0.55],
        "sad":      [0.42, 0.18, 0.24, 0.15, 0.04, 0.22, 0.25],
        "angry":    [0.78, 0.82, 0.56, 0.55, 0.16, 0.64, 0.68],
        "surprise": [0.70, 0.58, 0.68, 0.65, 0.12, 0.58, 0.62],
        "fear":     [0.64, 0.46, 0.62, 0.60, 0.13, 0.52, 0.54],
        "disgust":  [0.50, 0.34, 0.30, 0.24, 0.08, 0.28, 0.32],
        "neutral":  [0.54, 0.32, 0.34, 0.20, 0.06, 0.34, 0.38],
    }
    X_list, y_list = [], []
    for idx, label in enumerate(EMOTION_KEYS):
        for _ in range(n_per_class):
            mfcc = rng.normal(loc=-18.0 + idx * 2.0, scale=6.0, size=13)
            mfcc[0] = rng.normal(-220.0 + prosodic_proto[label][1] * 140.0, 20.0)
            chroma = rng.dirichlet(np.ones(12) * (1.8 if label in ("happy", "surprise") else 3.0))
            prosodic = np.clip(np.array(prosodic_proto[label]) + rng.normal(0.0, 0.08, size=7), 0.01, 1.0)
            X_list.append(np.concatenate([mfcc, chroma, prosodic]))
            y_list.append(label)
    return np.vstack(X_list), np.array(y_list)


def _load_ravdess_audio(ravdess_dir: str) -> tuple[np.ndarray, np.ndarray]:
    """Load real RAVDESS WAV files using AudioAnalyzer feature extraction."""
    analyzer = AudioAnalyzer()
    wav_files = glob.glob(os.path.join(ravdess_dir, "**", "*.wav"), recursive=True)
    X_list, y_list = [], []
    for wf in wav_files:
        parts = os.path.basename(wf).split("-")
        if len(parts) < 3:
            continue
        label = RAVDESS_CODE_MAP.get(parts[2])
        if not label:
            continue
        res = analyzer.analyze_wav(wf)
        if res.get("has_audio"):
            X_list.append(res["feature_vector"])
            y_list.append(label)
    if not X_list:
        raise ValueError(f"No valid RAVDESS .wav files found in {ravdess_dir}")
    return np.array(X_list, dtype=np.float64), np.array(y_list)


def _generate_fusion_dataset(n_per_class: int = 120, seed: int = 42) -> tuple[np.ndarray, np.ndarray]:
    """Generate 28-dim multimodal fusion vectors [video(7), audio(7), text(7), flags(3), cues(4)]."""
    rng = np.random.default_rng(seed)
    X_list, y_list = [], []
    for cls_idx, label in enumerate(EMOTION_KEYS):
        for _ in range(n_per_class):
            v = rng.dirichlet(np.ones(7) * 0.4 + np.eye(7)[cls_idx] * 4.5)
            a = rng.dirichlet(np.ones(7) * 0.5 + np.eye(7)[cls_idx] * 4.0)
            t = rng.dirichlet(np.ones(7) * 0.6 + np.eye(7)[cls_idx] * 3.5)
            has_audio = float(rng.choice([0.0, 1.0], p=[0.1, 0.9]))
            has_text = float(rng.choice([0.0, 1.0], p=[0.25, 0.75]))
            if has_audio == 0.0:
                a = np.array([0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0])
            if has_text == 0.0:
                t = np.array([0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0])
            pol = 0.6 if label in ("happy", "surprise") else -0.6 if label in ("sad", "angry", "fear", "disgust") else 0.0
            cues = [
                float(np.clip(rng.normal(0.45, 0.2), 0.0, 1.0)),
                float(np.clip(rng.normal(0.45, 0.2), 0.0, 1.0)),
                float(np.clip(pol + rng.normal(0.0, 0.15), -1.0, 1.0)),
                float(np.clip(rng.normal(0.5, 0.18), 0.05, 0.95)),
            ]
            X_list.append(np.concatenate([v, a, t, [1.0, has_audio, has_text], cues]))
            y_list.append(label)
    return np.vstack(X_list), np.array(y_list)


def _generate_engagement_dataset(n_samples: int = 800, seed: int = 42) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Generate 16-dim engagement & virality regression training set."""
    rng = np.random.default_rng(seed)
    X_list, y_eng, y_vir = [], [], []
    for _ in range(n_samples):
        probs = rng.dirichlet(np.ones(7) * 1.1)
        entropy = float(-np.sum(probs * np.log2(np.maximum(1e-6, probs)))) / np.log2(7.0)
        intensity = float(np.clip(1.0 - probs[6] + rng.normal(0.0, 0.1), 0.05, 1.0))
        abs_pol = float(np.clip(abs(probs[0] + 0.5 * probs[3] - (probs[1] + probs[2] + probs[4])), 0.0, 1.0))
        motion = float(rng.uniform(0.05, 0.95))
        bpm = float(rng.uniform(0.3, 0.95))
        energy = float(rng.uniform(0.05, 0.95))
        has_audio = float(rng.choice([0.0, 1.0], p=[0.1, 0.9]))
        has_text = float(rng.choice([0.0, 1.0], p=[0.25, 0.75]))
        faces = float(rng.uniform(0.0, 1.0))

        feat = np.array([*probs, entropy, intensity, abs_pol, motion, bpm, energy, has_audio, has_text, faces])
        arousal = float(probs[0] + probs[3] + probs[2])
        eng = 26.0 + 30.0 * intensity + 14.0 * motion + 10.0 * entropy + 14.0 * arousal + 4.0 * has_audio + 4.0 * has_text + 4.0 * faces + rng.normal(0.0, 2.5)
        vir = eng * 0.92 + 8.0 * arousal + 4.0 * entropy + rng.normal(0.0, 2.5)

        X_list.append(feat)
        y_eng.append(float(np.clip(eng, 15.0, 98.0)))
        y_vir.append(float(np.clip(vir, 12.0, 97.0)))
    return np.vstack(X_list), np.array(y_eng), np.array(y_vir)


def _load_text_csv(csv_path: str) -> tuple[list[str], list[str]]:
    texts, labels = [], []
    with open(csv_path, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            txt = (row.get("text") or "").strip()
            lbl = (row.get("label") or "").strip().lower()
            if txt and lbl in EMOTION_KEYS:
                texts.append(txt)
                labels.append(lbl)
    if not texts:
        raise ValueError(f"No valid (text, label) rows found in {csv_path}")
    return texts, labels


def train_all(
    models_dir: str = "models",
    ravdess_dir: str | None = None,
    text_csv: str | None = None,
) -> dict[str, Any]:
    """Train and persist all 5 ReelXtract ML models."""
    os.makedirs(models_dir, exist_ok=True)
    metrics: dict[str, Any] = {}

    # 1. Visual Emotion Model
    Xv, yv = _generate_visual_dataset()
    visual_pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("clf", LogisticRegression(max_iter=600, C=1.5)),
    ])
    v_cv = float(np.mean(cross_val_score(visual_pipe, Xv, yv, cv=5)))
    visual_pipe.fit(Xv, yv)
    with open(os.path.join(models_dir, "visual_emotion_model.pkl"), "wb") as f:
        pickle.dump(visual_pipe, f)
    metrics["visual_emotion_cv_acc"] = round(v_cv, 4)

    # 2. Audio Emotion Model (real RAVDESS if provided, else calibrated baseline)
    if ravdess_dir and os.path.isdir(ravdess_dir):
        Xa, ya = _load_ravdess_audio(ravdess_dir)
    else:
        Xa, ya = _generate_audio_dataset()
    audio_pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("clf", RandomForestClassifier(n_estimators=160, random_state=42)),
    ])
    a_cv = float(np.mean(cross_val_score(audio_pipe, Xa, ya, cv=5)))
    audio_pipe.fit(Xa, ya)
    with open(os.path.join(models_dir, "audio_emotion_model.pkl"), "wb") as f:
        pickle.dump(audio_pipe, f)
    metrics["audio_emotion_cv_acc"] = round(a_cv, 4)

    # 3. Text Emotion Model
    if text_csv and os.path.isfile(text_csv):
        texts, t_labels = _load_text_csv(text_csv)
    else:
        # Repeat seed phrases slightly with light sampling for stable 5-fold CV
        texts = [t for t, _ in TEXT_SEED_SAMPLES] * 4
        t_labels = [l for _, l in TEXT_SEED_SAMPLES] * 4
    text_pipe = Pipeline([
        ("tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=1, max_features=4000)),
        ("clf", LogisticRegression(max_iter=500, C=2.5)),
    ])
    t_cv = float(np.mean(cross_val_score(text_pipe, texts, t_labels, cv=4)))
    text_pipe.fit(texts, t_labels)
    with open(os.path.join(models_dir, "text_emotion_model.pkl"), "wb") as f:
        pickle.dump(text_pipe, f)
    metrics["text_emotion_cv_acc"] = round(t_cv, 4)

    # 4. Multimodal Fusion Meta-Classifier
    Xf, yf = _generate_fusion_dataset()
    fusion_pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("clf", LogisticRegression(max_iter=600, C=1.2)),
    ])
    f_cv = float(np.mean(cross_val_score(fusion_pipe, Xf, yf, cv=5)))
    fusion_pipe.fit(Xf, yf)
    with open(os.path.join(models_dir, "fusion_meta_model.pkl"), "wb") as f:
        pickle.dump(fusion_pipe, f)
    metrics["fusion_meta_cv_acc"] = round(f_cv, 4)

    # 5. Engagement & Virality Regressors
    Xe, y_eng, y_vir = _generate_engagement_dataset()
    eng_reg = GradientBoostingRegressor(n_estimators=120, max_depth=3, random_state=42)
    vir_reg = GradientBoostingRegressor(n_estimators=120, max_depth=3, random_state=42)
    e_cv = float(np.mean(cross_val_score(eng_reg, Xe, y_eng, cv=5, scoring="r2")))
    v_r2 = float(np.mean(cross_val_score(vir_reg, Xe, y_vir, cv=5, scoring="r2")))
    eng_reg.fit(Xe, y_eng)
    vir_reg.fit(Xe, y_vir)
    with open(os.path.join(models_dir, "engagement_model.pkl"), "wb") as f:
        pickle.dump({"engagement": eng_reg, "virality": vir_reg}, f)
    metrics["engagement_cv_r2"] = round(e_cv, 4)
    metrics["virality_cv_r2"] = round(v_r2, 4)

    print("[ReelXtract Training] Saved 5 models to", os.path.abspath(models_dir))
    for k, v in metrics.items():
        print(f"  - {k}: {v}")
    return metrics


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train ReelXtract multimodal ML models.")
    parser.add_argument("--models-dir", default="models")
    parser.add_argument("--ravdess-dir", default=None, help="Optional path to RAVDESS actor folders")
    parser.add_argument("--text-csv", default=None, help="Optional CSV with text,label columns")
    args = parser.parse_args()
    train_all(models_dir=args.models_dir, ravdess_dir=args.ravdess_dir, text_csv=args.text_csv)
