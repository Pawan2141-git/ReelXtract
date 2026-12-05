"""DFD 3.0 Visual Analysis Module: faces, expressions, scene/object context, motion, and ML inference."""

from __future__ import annotations

import os
import pickle
from typing import Any

import cv2
import numpy as np

EMOTION_KEYS = ("happy", "sad", "angry", "surprise", "fear", "disgust", "neutral")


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


class VideoAnalyzer:
    """DFD 3.0: Extracts facial expressions, scene context, motion, and visual emotion scores."""

    def __init__(self, max_frames: int = 30, models_dir: str | None = None) -> None:
        self.max_frames = max_frames
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.models_dir = models_dir or os.path.join(base_dir, "models")

        self.face_cascade = self._load_cascade("haarcascade_frontalface_default.xml")
        self.smile_cascade = self._load_cascade("haarcascade_smile.xml")
        self.eye_cascade = self._load_cascade("haarcascade_eye.xml")
        self.ml_model = self._load_model()

    @staticmethod
    def _load_cascade(filename: str) -> Any | None:
        cascade_cls = getattr(cv2, "CascadeClassifier", None) or getattr(
            getattr(cv2, "objdetect", None), "CascadeClassifier", None
        )
        haar_dir = getattr(getattr(cv2, "data", None), "haarcascades", "")
        if cascade_cls is None or not haar_dir:
            return None
        path = haar_dir + filename
        if not os.path.exists(path):
            return None
        try:
            cascade = cascade_cls(path)
            return None if cascade.empty() else cascade
        except Exception:
            return None

    def _load_model(self) -> Any | None:
        model_path = os.path.join(self.models_dir, "visual_emotion_model.pkl")
        if os.path.exists(model_path):
            try:
                with open(model_path, "rb") as f:
                    return pickle.load(f)
            except Exception:
                return None
        return None

    @staticmethod
    def _resize_preserve_aspect(frame: np.ndarray, max_dim: int = 480) -> np.ndarray:
        h, w = frame.shape[:2]
        longest = max(h, w)
        if longest <= max_dim or longest == 0:
            return frame
        scale = max_dim / float(longest)
        return cv2.resize(
            frame,
            (max(2, int(round(w * scale))), max(2, int(round(h * scale)))),
            interpolation=cv2.INTER_AREA,
        )

    def _analyze_face_region(self, gray_face: np.ndarray) -> tuple[dict[str, float], dict[str, float]]:
        h, w = gray_face.shape
        if h < 20 or w < 20:
            return {"neutral": 1.0}, {"smile": 0.0, "eyes": 0.0, "brow_edge": 0.0, "mouth_contrast": 0.0, "face_bright": 0.5}

        smiles = (
            self.smile_cascade.detectMultiScale(
                gray_face[h // 2 :, :], scaleFactor=1.4, minNeighbors=14, minSize=(w // 4, h // 8)
            )
            if self.smile_cascade is not None
            else ()
        )
        eyes = (
            self.eye_cascade.detectMultiScale(
                gray_face[: int(h * 0.65), :], scaleFactor=1.12, minNeighbors=6, minSize=(w // 8, h // 10)
            )
            if self.eye_cascade is not None
            else ()
        )

        brow_band = gray_face[int(h * 0.18) : int(h * 0.42), int(w * 0.25) : int(w * 0.75)]
        brow_edge = float(np.mean(np.abs(cv2.Sobel(brow_band, cv2.CV_64F, 1, 0, ksize=3)))) if brow_band.size else 0.0

        mouth_band = gray_face[int(h * 0.6) : int(h * 0.9), int(w * 0.25) : int(w * 0.75)]
        mouth_contrast = float(np.std(mouth_band)) if mouth_band.size else 0.0
        face_brightness = float(np.mean(gray_face)) / 255.0

        scores = {k: 0.04 for k in EMOTION_KEYS}
        scores["neutral"] = 0.34

        if len(smiles) > 0:
            scores["happy"] += 0.68 + min(0.25, len(smiles) * 0.1)
            scores["neutral"] *= 0.38

        if mouth_contrast > 38 and len(smiles) == 0 and len(eyes) >= 2:
            scores["surprise"] += 0.48

        if brow_edge > 28:
            scores["angry"] += 0.36 + min(0.25, (brow_edge - 28) / 40.0)
            scores["disgust"] += 0.12
            scores["neutral"] *= 0.62

        if face_brightness < 0.42 and len(smiles) == 0:
            scores["sad"] += 0.40
            scores["fear"] += 0.12

        if len(eyes) == 0 and brow_edge < 22 and len(smiles) == 0:
            scores["sad"] += 0.22

        metrics = {
            "smile": 1.0 if len(smiles) > 0 else 0.0,
            "eyes": min(1.0, len(eyes) / 2.0),
            "brow_edge": min(1.0, brow_edge / 60.0),
            "mouth_contrast": min(1.0, mouth_contrast / 70.0),
            "face_bright": face_brightness,
        }
        return scores, metrics

    def _scene_mood_prior(
        self, brightness: float, saturation: float, warmth: float, avg_motion: float, edge_density: float
    ) -> dict[str, float]:
        scores = {k: 0.05 for k in EMOTION_KEYS}
        scores["neutral"] = 0.24

        if brightness > 0.56 and saturation > 0.34:
            scores["happy"] += 0.40
            scores["surprise"] += 0.14
        elif brightness < 0.38:
            scores["sad"] += 0.42
            scores["fear"] += 0.16

        if warmth > 0.08 and avg_motion > 14:
            scores["angry"] += 0.24
            scores["surprise"] += 0.18
        elif warmth < -0.05 and avg_motion < 10:
            scores["sad"] += 0.25
            scores["neutral"] += 0.15

        if avg_motion > 20 or edge_density > 0.16:
            scores["surprise"] += 0.20
            scores["happy"] += 0.12

        return scores

    def _analyze_frame_list(
        self, frames: list[np.ndarray], fps: float, total_frames: int, width: int, height: int
    ) -> dict[str, Any]:
        if not frames:
            raise ValueError("Could not decode any video frames from the uploaded file.")

        duration = round(total_frames / fps, 2) if fps > 0 and total_frames > 0 else 0.0
        face_accum = {k: 0.0 for k in EMOTION_KEYS}
        faces_detected = 0
        smile_hits = 0.0
        eye_hits = 0.0
        brow_vals: list[float] = []
        mouth_vals: list[float] = []
        face_bright_vals: list[float] = []

        brightness_vals: list[float] = []
        saturation_vals: list[float] = []
        contrast_vals: list[float] = []
        warmth_vals: list[float] = []
        edge_vals: list[float] = []
        bgr_samples: list[np.ndarray] = []
        motion_timeline: list[dict[str, float]] = []

        prev_gray: np.ndarray | None = None
        step = max(1, total_frames // max(1, len(frames))) if total_frames > 0 else 1

        for idx, frame in enumerate(frames):
            resized = self._resize_preserve_aspect(frame, max_dim=480)
            gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
            hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)

            brightness_vals.append(float(np.mean(hsv[:, :, 2])) / 255.0)
            saturation_vals.append(float(np.mean(hsv[:, :, 1])) / 255.0)
            contrast_vals.append(float(np.std(gray)) / 128.0)

            b_mean, _, r_mean = [float(x) / 255.0 for x in np.mean(resized, axis=(0, 1))]
            warmth_vals.append(r_mean - b_mean)
            bgr_samples.append(np.mean(resized, axis=(0, 1)))

            edges = cv2.Canny(gray, 80, 180)
            edge_vals.append(float(np.mean(edges > 0)))

            if prev_gray is not None:
                motion_val = round(float(np.mean(cv2.absdiff(gray, prev_gray))), 2)
            else:
                motion_val = 0.0
            prev_gray = gray

            time_sec = round((idx * step) / fps, 2) if fps > 0 else float(idx)
            motion_timeline.append({"time_sec": time_sec, "intensity": motion_val})

            eq_gray = cv2.equalizeHist(gray)
            faces = (
                self.face_cascade.detectMultiScale(
                    eq_gray, scaleFactor=1.12, minNeighbors=5, minSize=(28, 28)
                )
                if self.face_cascade is not None
                else ()
            )
            for (x, y, w, h) in faces:
                faces_detected += 1
                face_roi = gray[y : y + h, x : x + w]
                f_scores, f_metrics = self._analyze_face_region(face_roi)
                for k in EMOTION_KEYS:
                    face_accum[k] += f_scores.get(k, 0.0)
                smile_hits += f_metrics["smile"]
                eye_hits += f_metrics["eyes"]
                brow_vals.append(f_metrics["brow_edge"])
                mouth_vals.append(f_metrics["mouth_contrast"])
                face_bright_vals.append(f_metrics["face_bright"])

        avg_brightness = round(float(np.mean(brightness_vals)), 3)
        avg_saturation = round(float(np.mean(saturation_vals)), 3)
        avg_contrast = round(float(np.mean(contrast_vals)), 3)
        avg_warmth = round(float(np.mean(warmth_vals)), 3)
        avg_edge_density = round(float(np.mean(edge_vals)), 3)

        intensities = [pt["intensity"] for pt in motion_timeline]
        avg_motion = round(float(np.mean(intensities)) if intensities else 0.0, 2)
        peak_motion = round(float(np.max(intensities)) if intensities else 0.0, 2)
        motion_var = round(float(np.std(intensities)) if intensities else 0.0, 2)

        if avg_motion < 6.0:
            motion_level = "low"
        elif avg_motion < 18.0:
            motion_level = "medium"
        else:
            motion_level = "high"

        n_frames = len(frames)
        feature_vector = [
            round(min(1.0, faces_detected / max(1, n_frames)), 4),
            round(smile_hits / max(1, faces_detected), 4),
            round(eye_hits / max(1, faces_detected), 4),
            round(float(np.mean(brow_vals)) if brow_vals else 0.25, 4),
            round(float(np.mean(mouth_vals)) if mouth_vals else 0.25, 4),
            round(float(np.mean(face_bright_vals)) if face_bright_vals else avg_brightness, 4),
            avg_brightness,
            avg_saturation,
            avg_contrast,
            avg_warmth,
            avg_edge_density,
            round(min(1.0, avg_motion / 35.0), 4),
            round(min(1.0, peak_motion / 60.0), 4),
            round(min(1.0, motion_var / 25.0), 4),
        ]

        scene_prior = self._scene_mood_prior(
            avg_brightness, avg_saturation, avg_warmth, avg_motion, avg_edge_density
        )
        if faces_detected > 0:
            face_norm = _normalize_scores(face_accum)
            scene_norm = _normalize_scores(scene_prior)
            heuristic_dist = _normalize_scores(
                {k: 0.75 * face_norm[k] + 0.25 * scene_norm[k] for k in EMOTION_KEYS}
            )
        else:
            heuristic_dist = _normalize_scores(scene_prior)

        if self.ml_model is not None:
            try:
                probs = self.ml_model.predict_proba(np.array(feature_vector).reshape(1, -1))[0]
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

        mean_bgr = np.mean(bgr_samples, axis=0)
        palette_hex = "#{:02x}{:02x}{:02x}".format(
            int(np.clip(mean_bgr[2], 0, 255)),
            int(np.clip(mean_bgr[1], 0, 255)),
            int(np.clip(mean_bgr[0], 0, 255)),
        )

        mood_hint = (
            "bright / vibrant"
            if avg_brightness > 0.58 and avg_saturation > 0.35
            else "dark / moody"
            if avg_brightness < 0.38
            else "balanced / natural"
        )

        return {
            "video_info": {
                "duration": duration,
                "fps": round(fps, 1),
                "total_frames": total_frames,
                "frames_analyzed": n_frames,
                "width": width,
                "height": height,
            },
            "facial_emotions": {
                "dominant_emotion": dominant_emotion,
                "faces_detected": faces_detected,
                "emotions": emotion_pct,
            },
            "scene_colors": {
                "brightness": avg_brightness,
                "contrast": avg_contrast,
                "saturation": avg_saturation,
                "warmth": avg_warmth,
                "edge_density": avg_edge_density,
                "mood_hint": mood_hint,
                "palette_hex": palette_hex,
            },
            "motion": {
                "level": motion_level,
                "average_intensity": avg_motion,
                "peak_intensity": peak_motion,
                "timeline": motion_timeline,
            },
            "feature_vector": feature_vector,
        }

    def analyze_frames(
        self, frame_paths: list[str], video_info: dict[str, Any]
    ) -> dict[str, Any]:
        """Analyze pre-extracted D1 frame images."""
        frames: list[np.ndarray] = []
        for path in frame_paths:
            img = cv2.imread(path)
            if img is not None:
                frames.append(img)
        return self._analyze_frame_list(
            frames=frames,
            fps=float(video_info.get("fps", 0.0)),
            total_frames=int(video_info.get("total_frames", len(frames))),
            width=int(video_info.get("width", 0)),
            height=int(video_info.get("height", 0)),
        )

    def analyze(self, video_path: str) -> dict[str, Any]:
        """Analyze a video file directly by sampling frames."""
        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            raise ValueError(f"Unable to open video file: {video_path}")

        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        step = max(1, total_frames // self.max_frames) if total_frames > 0 else 1

        frames: list[np.ndarray] = []
        idx = 0
        while cap.isOpened() and len(frames) < self.max_frames:
            ret, frame = cap.read()
            if not ret:
                break
            if idx % step == 0:
                frames.append(frame)
            idx += 1
        cap.release()
        return self._analyze_frame_list(frames, fps, total_frames or idx, width, height)
