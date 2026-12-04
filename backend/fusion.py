"""DFD 6.0 Multimodal Fusion Module: Hybrid Feature-Level & Decision-Level Fusion + XAI."""

from __future__ import annotations

import os
import pickle
from typing import Any

import numpy as np

EMOTION_KEYS = ("happy", "sad", "angry", "surprise", "fear", "disgust", "neutral")

MOOD_LABELS = {
    "happy": "Uplifting / Joyful",
    "sad": "Melancholic / Reflective",
    "angry": "Intense / Provocative",
    "surprise": "Exciting / Surprising",
    "fear": "Tense / Suspenseful",
    "disgust": "Critical / Disapproving",
    "neutral": "Calm / Balanced",
}


def _round_to_100(raw: dict[str, float]) -> dict[str, float]:
    total = sum(raw.values()) or 1.0
    rounded = {k: round((v / total) * 100.0, 1) for k, v in raw.items()}
    diff = round(100.0 - sum(rounded.values()), 1)
    if diff != 0.0 and rounded:
        top_key = max(rounded, key=lambda k: rounded[k])
        rounded[top_key] = round(max(0.0, rounded[top_key] + diff), 1)
    return rounded


class MultimodalFusion:
    """DFD 6.0: Combines Visual, Audio, and Text features via Hybrid Feature + Decision Fusion."""

    BASE_WEIGHTS = {"video": 0.40, "audio": 0.35, "text": 0.25}

    def __init__(self, models_dir: str | None = None) -> None:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.models_dir = models_dir or os.path.join(base_dir, "models")
        self.meta_model = self._load_meta_model()

    def _load_meta_model(self) -> Any | None:
        path = os.path.join(self.models_dir, "fusion_meta_model.pkl")
        if os.path.exists(path):
            try:
                with open(path, "rb") as f:
                    return pickle.load(f)
            except Exception:
                return None
        return None

    def _compute_weights(
        self, audio_result: dict[str, Any], text_result: dict[str, Any]
    ) -> dict[str, float]:
        w_video = self.BASE_WEIGHTS["video"]
        w_audio = self.BASE_WEIGHTS["audio"] if audio_result.get("has_audio", True) else 0.08
        w_text = self.BASE_WEIGHTS["text"] if text_result.get("has_text", False) else 0.12
        return _round_to_100({"video": w_video, "audio": w_audio, "text": w_text})

    def fuse(
        self,
        video_result: dict[str, Any],
        audio_result: dict[str, Any],
        text_result: dict[str, Any],
    ) -> dict[str, Any]:
        """Execute decision-level + feature-level fusion and produce Explainable AI breakdown."""
        weights_pct = self._compute_weights(audio_result, text_result)
        wv = weights_pct["video"] / 100.0
        wa = weights_pct["audio"] / 100.0
        wt = weights_pct["text"] / 100.0

        v_emotions = video_result.get("facial_emotions", {}).get("emotions", {})
        a_emotions = audio_result.get("emotions", {})
        t_emotions = text_result.get("emotions", {})

        # Decision-level weighted average
        decision_raw = {
            k: wv * float(v_emotions.get(k, 0.0))
            + wa * float(a_emotions.get(k, 0.0))
            + wt * float(t_emotions.get(k, 0.0))
            for k in EMOTION_KEYS
        }
        decision_dist = _round_to_100(decision_raw)

        # Feature-level fusion vector (28 dims)
        motion_avg = float(video_result.get("motion", {}).get("average_intensity", 0.0))
        audio_energy = float(audio_result.get("energy", 0.0))
        text_pol = float(text_result.get("sentiment", {}).get("polarity", 0.0))
        has_audio_flag = 1.0 if audio_result.get("has_audio") else 0.0
        has_text_flag = 1.0 if text_result.get("has_text") else 0.0

        fusion_vec = np.array(
            [
                *[float(v_emotions.get(k, 0.0)) / 100.0 for k in EMOTION_KEYS],
                *[float(a_emotions.get(k, 0.0)) / 100.0 for k in EMOTION_KEYS],
                *[float(t_emotions.get(k, 0.0)) / 100.0 for k in EMOTION_KEYS],
                1.0,
                has_audio_flag,
                has_text_flag,
                min(1.0, motion_avg / 30.0),
                min(1.0, audio_energy / 10.0),
                text_pol,
                float(video_result.get("scene_colors", {}).get("brightness", 0.5)),
            ],
            dtype=np.float64,
        )

        if self.meta_model is not None:
            try:
                probs = self.meta_model.predict_proba(fusion_vec.reshape(1, -1))[0]
                classes = list(self.meta_model.classes_)
                feat_dist = {c: float(p) * 100.0 for c, p in zip(classes, probs)}
                fused_dist = _round_to_100(
                    {k: 0.50 * feat_dist.get(k, 0.0) + 0.50 * decision_dist[k] for k in EMOTION_KEYS}
                )
                fusion_method = "hybrid_feature_decision_ensemble"
            except Exception:
                fused_dist = decision_dist
                fusion_method = "adaptive_decision_fusion"
        else:
            fused_dist = decision_dist
            fusion_method = "adaptive_decision_fusion"

        sorted_emotions = sorted(fused_dist.items(), key=lambda kv: kv[1], reverse=True)
        dominant_mood, dominant_pct = sorted_emotions[0]
        secondary_mood, secondary_pct = sorted_emotions[1]

        non_neutral = max(0.0, 100.0 - fused_dist.get("neutral", 0.0))
        intensity_score = round(
            min(100.0, 0.55 * non_neutral + 2.2 * min(10.0, audio_energy) + 1.1 * min(20.0, motion_avg)),
            1,
        )
        intensity_label = "High" if intensity_score >= 65 else "Moderate" if intensity_score >= 35 else "Low"

        positive_mass = fused_dist.get("happy", 0.0) + 0.65 * fused_dist.get("surprise", 0.0)
        negative_mass = (
            fused_dist.get("sad", 0.0)
            + fused_dist.get("angry", 0.0)
            + fused_dist.get("fear", 0.0)
            + fused_dist.get("disgust", 0.0)
        )
        polarity = round(
            max(-1.0, min(1.0, ((positive_mass - negative_mass) / 100.0) * 0.75 + text_pol * 0.25)),
            3,
        )
        sentiment_label = "Positive" if polarity >= 0.08 else "Negative" if polarity <= -0.08 else "Neutral"

        v_dom = video_result.get("facial_emotions", {}).get("dominant_emotion", "neutral")
        a_dom = audio_result.get("dominant_emotion", "neutral")
        t_dom = text_result.get("dominant_emotion", "neutral")

        top_modality = max(weights_pct, key=lambda k: weights_pct[k])
        top_mod_pct = weights_pct[top_modality]

        if v_dom == a_dom and v_dom == t_dom:
            consistency_note = f"All three modalities align on '{v_dom}', yielding high prediction confidence."
        elif v_dom == a_dom or v_dom == t_dom or a_dom == t_dom:
            consistency_note = f"Video ({v_dom}), Audio ({a_dom}), and Text ({t_dom}) show partial cross-modal agreement, increasing reliability."
        else:
            consistency_note = f"Mixed emotional signals detected across Video ({v_dom}), Audio ({a_dom}), and Text ({t_dom}); hybrid fusion balanced the result."

        mood_label = MOOD_LABELS.get(dominant_mood, "Balanced")
        summary = (
            f"The reel carries a {mood_label.lower()} mood ({sentiment_label.lower()} sentiment) "
            f"with {intensity_label.lower()} emotional intensity, led by {dominant_mood} ({dominant_pct}%)."
        )

        return {
            "fusion_method": fusion_method,
            "mood": {
                "dominant_mood": dominant_mood,
                "dominant_percentage": dominant_pct,
                "secondary_mood": secondary_mood,
                "secondary_percentage": secondary_pct,
                "mood_label": mood_label,
                "intensity": intensity_score,
                "intensity_label": intensity_label,
                "sentiment_polarity": polarity,
                "sentiment_label": sentiment_label,
                "emotion_distribution": fused_dist,
            },
            "modality_contributions": weights_pct,
            "individual_predictions": {"video": v_dom, "audio": a_dom, "text": t_dom},
            "explanation": {
                "summary": summary,
                "contribution_insight": f"{top_modality.capitalize()} analysis contributed the most ({top_mod_pct}%) to the final prediction.",
                "overall_emotion_insight": f"Overall mood is {mood_label.lower()} with {intensity_label.lower()} intensity ({intensity_score}/100), driven primarily by {dominant_mood} ({dominant_pct}%).",
                "secondary_emotion_insight": f"Secondary emotion '{secondary_mood}' ({secondary_pct}%) indicates layered emotional expression.",
                "modality_predictions": {
                    "video": v_dom.capitalize(),
                    "audio": a_dom.capitalize(),
                    "text": t_dom.capitalize(),
                },
                "consistency_note": consistency_note,
            },
        }
