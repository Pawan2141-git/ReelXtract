"""DFD 5.0 Text Analysis Module (NLP): Preprocessing, VADER Sentiment, Lexicon & Trained ML Classifier."""

from __future__ import annotations

import os
import pickle
import re
from typing import Any

import cv2
import numpy as np
from PIL import Image
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

try:
    import pytesseract

    _TESSERACT_IMPORTED = True
except ImportError:
    pytesseract = None
    _TESSERACT_IMPORTED = False

EMOTION_KEYS = ("happy", "sad", "angry", "surprise", "fear", "disgust", "neutral")

EMOTION_LEXICON: dict[str, set[str]] = {
    "happy": {
        "happy", "joy", "love", "smile", "amazing", "awesome", "great", "fun",
        "laugh", "blessed", "win", "winning", "excited", "celebrate", "beautiful",
        "best", "good", "grateful", "bright", "inspire", "positive", "vibes", "cheerful", "sunny",
    },
    "sad": {
        "sad", "cry", "crying", "heartbreak", "broken", "alone", "lonely", "miss",
        "pain", "hurt", "grief", "depressed", "tears", "lost", "sorry", "melancholy",
        "dark", "empty", "goodbye", "regret", "tired", "heavy",
    },
    "angry": {
        "angry", "mad", "hate", "furious", "rage", "annoyed", "toxic", "worst",
        "unfair", "fight", "frustrated", "stop", "ridiculous", "outrage", "betrayed",
        "ruined", "disappointed",
    },
    "surprise": {
        "wow", "omg", "shocking", "unexpected", "unbelievable", "secret", "revealed",
        "wait", "crazy", "insane", "plot", "twist", "mindblown", "suddenly", "what",
    },
    "fear": {
        "scared", "afraid", "fear", "terrified", "nervous", "anxious", "anxiety",
        "danger", "warning", "panic", "creepy", "haunted", "risk", "worried",
    },
    "disgust": {
        "gross", "disgusting", "ew", "nasty", "cringe", "awful", "terrible", "trash",
        "horrible", "sick", "pathetic",
    },
}


def _normalize_scores(scores: dict[str, float]) -> dict[str, float]:
    cleaned = {k: max(0.0, float(scores.get(k, 0.0))) for k in EMOTION_KEYS}
    total = sum(cleaned.values())
    if total <= 0:
        return {k: (100.0 if k == "neutral" else 0.0) for k in EMOTION_KEYS}
    rounded = {k: round((v / total) * 100.0, 1) for k, v in cleaned.items()}
    diff = round(100.0 - sum(rounded.values()), 1)
    if diff != 0.0:
        top_key = max(rounded, key=lambda k: rounded[k])
        rounded[top_key] = round(max(0.0, rounded[top_key] + diff), 1)
    return rounded


class TextAnalyzer:
    """DFD 5.0: Preprocesses text, computes VADER sentiment, and classifies emotion."""

    def __init__(self, models_dir: str | None = None) -> None:
        self.vader = SentimentIntensityAnalyzer()
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.models_dir = models_dir or os.path.join(base_dir, "models")
        self.ml_model = self._load_model()

    def _load_model(self) -> Any | None:
        model_path = os.path.join(self.models_dir, "text_emotion_model.pkl")
        if os.path.exists(model_path):
            try:
                with open(model_path, "rb") as f:
                    return pickle.load(f)
            except Exception:
                return None
        return None

    def _extract_ocr_text(self, frames: list[np.ndarray] | None) -> str:
        if not frames or not _TESSERACT_IMPORTED or pytesseract is None:
            return ""
        chunks: list[str] = []
        for frame in frames[:5]:
            try:
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                text = pytesseract.image_to_string(Image.fromarray(rgb), timeout=2)
                cleaned = re.sub(r"\s+", " ", text).strip()
                if len(cleaned) >= 3:
                    chunks.append(cleaned)
            except Exception:
                break
        seen: set[str] = set()
        unique: list[str] = []
        for chunk in chunks:
            low = chunk.lower()
            if low not in seen:
                seen.add(low)
                unique.append(chunk)
        return " ".join(unique)

    def analyze(
        self,
        text_input: str,
        frames: list[np.ndarray] | None = None,
        ocr_text_override: str | None = None,
    ) -> dict[str, Any]:
        """Analyze caption/description + OCR text for sentiment, keywords, and emotions."""
        raw_text = (text_input or "").strip()
        ocr_text = ocr_text_override if ocr_text_override is not None else self._extract_ocr_text(frames)
        combined_text = f"{raw_text} {ocr_text}".strip()

        hashtags = re.findall(r"#([A-Za-z0-9_]+)", combined_text)
        clean_for_nlp = re.sub(r"http\S+", "", combined_text)
        clean_for_nlp = re.sub(r"@([A-Za-z0-9_]+)", "", clean_for_nlp)
        clean_for_nlp = re.sub(r"#([A-Za-z0-9_]+)", r"\1", clean_for_nlp).strip()

        if not clean_for_nlp:
            return {
                "raw_text": raw_text,
                "ocr_text": ocr_text,
                "combined_text": "",
                "has_text": False,
                "sentiment": {
                    "label": "neutral",
                    "polarity": 0.0,
                    "positive": 0.0,
                    "negative": 0.0,
                    "neutral": 100.0,
                },
                "keywords": [],
                "hashtags": [],
                "dominant_emotion": "neutral",
                "emotions": _normalize_scores({"neutral": 1.0}),
            }

        vs = self.vader.polarity_scores(clean_for_nlp)
        compound = round(float(vs["compound"]), 3)
        sentiment_label = "positive" if compound >= 0.05 else "negative" if compound <= -0.05 else "neutral"

        tokens = re.findall(r"[a-zA-Z]{3,}", clean_for_nlp.lower())
        scores = {k: 0.04 for k in EMOTION_KEYS}
        scores["neutral"] = 0.24
        matched_keywords: list[str] = []

        for token in tokens:
            for emotion, words in EMOTION_LEXICON.items():
                if token in words:
                    scores[emotion] += 0.45
                    if token not in matched_keywords:
                        matched_keywords.append(token)

        if compound > 0.15:
            scores["happy"] += compound * 0.65
            scores["neutral"] *= 0.6
        elif compound < -0.15:
            scores["sad"] += abs(compound) * 0.45
            scores["angry"] += abs(compound) * 0.25
            scores["neutral"] *= 0.6

        if "!" in combined_text:
            scores["surprise"] += 0.12
            if compound > 0:
                scores["happy"] += 0.10

        heuristic_dist = _normalize_scores(scores)

        if self.ml_model is not None:
            try:
                probs = self.ml_model.predict_proba([clean_for_nlp])[0]
                classes = list(self.ml_model.classes_)
                ml_dist = {c: float(p) * 100.0 for c, p in zip(classes, probs)}
                blended = {
                    k: 0.55 * ml_dist.get(k, 0.0) + 0.45 * heuristic_dist[k] for k in EMOTION_KEYS
                }
                emotion_pct = _normalize_scores(blended)
            except Exception:
                emotion_pct = heuristic_dist
        else:
            emotion_pct = heuristic_dist

        dominant_emotion = max(emotion_pct, key=lambda k: emotion_pct[k])
        if not matched_keywords:
            stopwords = {"the", "and", "for", "with", "this", "that", "you", "are", "from", "your"}
            matched_keywords = [t for t in tokens if t not in stopwords][:6]

        return {
            "raw_text": raw_text,
            "ocr_text": ocr_text,
            "combined_text": combined_text,
            "has_text": True,
            "sentiment": {
                "label": sentiment_label,
                "polarity": compound,
                "positive": round(float(vs["pos"]) * 100.0, 1),
                "negative": round(float(vs["neg"]) * 100.0, 1),
                "neutral": round(float(vs["neu"]) * 100.0, 1),
            },
            "keywords": matched_keywords[:8],
            "hashtags": hashtags[:10],
            "dominant_emotion": dominant_emotion,
            "emotions": emotion_pct,
        }
