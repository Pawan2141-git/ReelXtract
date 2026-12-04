"""DFD 7.0 Engagement & Virality Prediction Module.

Predicts overall engagement score, virality score, like/share/comment probabilities,
and actionable performance insights from multimodal emotion intensity and dynamics.
"""

from __future__ import annotations

import os
import pickle
from typing import Any

import numpy as np

EMOTION_KEYS = ("happy", "sad", "angry", "surprise", "fear", "disgust", "neutral")


class EngagementPredictor:
    """DFD 7.0: Estimates engagement, virality, and interaction probabilities."""

    def __init__(self, models_dir: str | None = None) -> None:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.models_dir = models_dir or os.path.join(base_dir, "models")
        self.model_bundle = self._load_model()

    def _load_model(self) -> dict[str, Any] | None:
        model_path = os.path.join(self.models_dir, "engagement_model.pkl")
        if os.path.exists(model_path):
            try:
                with open(model_path, "rb") as f:
                    return pickle.load(f)
            except Exception:
                return None
        return None

    def predict(
        self,
        video_result: dict[str, Any],
        audio_result: dict[str, Any],
        text_result: dict[str, Any],
        fusion_result: dict[str, Any],
    ) -> dict[str, Any]:
        """Compute engagement score, virality score, interaction probabilities, and insights."""
        mood = fusion_result["mood"]
        fused_dist = mood["emotion_distribution"]
        dominant_mood = mood["dominant_mood"]
        intensity_score = float(mood["intensity"])
        polarity = float(mood["sentiment_polarity"])

        motion_avg = float(video_result.get("motion", {}).get("average_intensity", 0.0))
        motion_level = video_result.get("motion", {}).get("level", "medium")
        faces_detected = int(video_result.get("facial_emotions", {}).get("faces_detected", 0))
        bpm = float(audio_result.get("bpm", 0.0))
        audio_energy = float(audio_result.get("energy", 0.0))
        has_audio = 1.0 if audio_result.get("has_audio") else 0.0
        has_text = 1.0 if text_result.get("has_text") else 0.0

        # Shannon entropy of emotion distribution (higher = multi-emotional arc)
        probs = np.array([max(1e-6, fused_dist.get(k, 0.0) / 100.0) for k in EMOTION_KEYS])
        entropy = float(-np.sum(probs * np.log2(probs)))

        feature_vec = np.array(
            [
                *[fused_dist.get(k, 0.0) / 100.0 for k in EMOTION_KEYS],
                entropy / np.log2(len(EMOTION_KEYS)),
                intensity_score / 100.0,
                abs(polarity),
                min(1.0, motion_avg / 30.0),
                min(1.0, bpm / 180.0),
                min(1.0, audio_energy / 10.0),
                has_audio,
                has_text,
                min(1.0, faces_detected / 10.0),
            ],
            dtype=np.float64,
        )

        # Heuristic baseline calibrated to multimodal intensity & pacing
        motion_bonus = {"low": 6.0, "medium": 14.0, "high": 20.0}.get(motion_level, 10.0)
        emotional_spread = sum(1 for k in EMOTION_KEYS if fused_dist.get(k, 0.0) >= 12.0)
        multi_emotion_bonus = min(15.0, emotional_spread * 4.5)
        arousal_bonus = min(
            24.0,
            0.34 * (fused_dist.get("happy", 0.0) + fused_dist.get("surprise", 0.0) + fused_dist.get("angry", 0.0)),
        )
        heuristic_eng = 28.0 + 0.32 * intensity_score + motion_bonus + multi_emotion_bonus + arousal_bonus
        if has_audio:
            heuristic_eng += 4.0
        if has_text:
            heuristic_eng += 4.0

        if self.model_bundle is not None and "engagement" in self.model_bundle:
            ml_eng = float(self.model_bundle["engagement"].predict(feature_vec.reshape(1, -1))[0])
            ml_vir = float(self.model_bundle["virality"].predict(feature_vec.reshape(1, -1))[0])
            engagement_score = round(float(np.clip(0.65 * ml_eng + 0.35 * heuristic_eng, 15.0, 98.0)), 1)
            virality_score = round(float(np.clip(0.65 * ml_vir + 0.35 * (heuristic_eng * 0.94), 12.0, 97.0)), 1)
        else:
            engagement_score = round(float(np.clip(heuristic_eng, 15.0, 98.0)), 1)
            virality_score = round(float(np.clip(engagement_score * 0.94 + (4.0 if intensity_score >= 60 else -2.0), 12.0, 97.0)), 1)

        if virality_score >= 78:
            virality_potential = "High"
        elif virality_score >= 55:
            virality_potential = "Moderate"
        else:
            virality_potential = "Low"

        likes_likelihood = round(float(np.clip(engagement_score * 0.95 + (5.5 if polarity > 0.05 else 0.0), 10.0, 97.0)), 1)
        shares_likelihood = round(float(np.clip(virality_score * 0.92 + (6.0 if intensity_score >= 60 else 0.0), 8.0, 96.0)), 1)
        comments_likelihood = round(
            float(np.clip(engagement_score * 0.84 + (9.0 if dominant_mood in ("angry", "surprise", "sad") else 3.0), 8.0, 95.0)),
            1,
        )

        drivers: list[str] = []
        if intensity_score >= 60:
            drivers.append("High emotional intensity")
        if emotional_spread >= 2:
            drivers.append("Multi-emotional storytelling arc")
        if motion_level in ("medium", "high"):
            drivers.append(f"{motion_level.capitalize()} visual motion pacing")
        if audio_result.get("has_audio") and bpm >= 110:
            drivers.append("Upbeat acoustic rhythm")
        if text_result.get("has_text"):
            drivers.append("Contextual caption / keyword alignment")
        if faces_detected > 0:
            drivers.append("Human facial expression presence")
        if not drivers:
            drivers.append("Balanced, calm presentation")

        performance_insights: list[str] = []
        if not text_result.get("has_text"):
            performance_insights.append("Add a hook caption or on-screen text to boost context fusion and discoverability.")
        if motion_level == "low":
            performance_insights.append("Increase visual pacing or scene cuts in the first 3 seconds to lift watch retention.")
        if not audio_result.get("has_audio"):
            performance_insights.append("Pair the reel with background music or voiceover to raise emotional resonance.")
        if intensity_score < 40:
            performance_insights.append("Stronger emotional peaks (contrast, music swell, or expressive framing) can lift share probability.")
        if not performance_insights:
            performance_insights.append("Strong cross-modal alignment across visuals, audio energy, and caption context.")

        return {
            "engagement_score": engagement_score,
            "virality_score": virality_score,
            "virality_potential": virality_potential,
            "likes_likelihood": likes_likelihood,
            "shares_likelihood": shares_likelihood,
            "comments_likelihood": comments_likelihood,
            "drivers": drivers,
            "performance_insights": performance_insights,
        }
