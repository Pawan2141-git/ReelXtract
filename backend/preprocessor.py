"""DFD 2.0 Video Preprocessing Module & D1 Storage Manager.

Validates uploaded reel videos, extracts aspect-preserved frames, extracts
mono WAV audio, extracts on-screen OCR text, and stores artifacts in D1.
"""

from __future__ import annotations

import os
import re
import subprocess
from dataclasses import dataclass
from typing import Any

import cv2
import imageio_ffmpeg
import numpy as np
from PIL import Image

try:
    import pytesseract

    _TESSERACT_IMPORTED = True
except ImportError:
    pytesseract = None
    _TESSERACT_IMPORTED = False


@dataclass
class PreprocessedData:
    """Artifacts extracted during DFD 2.0 and stored in D1."""

    video_id: str
    video_path: str
    frames_dir: str
    frame_paths: list[str]
    audio_path: str
    has_audio_file: bool
    ocr_text: str
    combined_text: str
    video_info: dict[str, Any]


class VideoPreprocessor:
    """DFD 2.0: Validates video, extracts frames, audio, and OCR text into D1."""

    ALLOWED_EXTENSIONS = {".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v", ".flv"}

    def __init__(self, d1_root: str, max_frames: int = 30, sample_rate: int = 22050) -> None:
        self.d1_root = d1_root
        self.max_frames = max_frames
        self.sample_rate = sample_rate
        self.ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
        os.makedirs(self.d1_root, exist_ok=True)

    @staticmethod
    def _resize_preserve_aspect(frame: np.ndarray, max_dim: int = 480) -> np.ndarray:
        h, w = frame.shape[:2]
        longest = max(h, w)
        if longest <= max_dim or longest == 0:
            return frame
        scale = max_dim / float(longest)
        new_w = max(2, int(round(w * scale)))
        new_h = max(2, int(round(h * scale)))
        return cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_AREA)

    def _extract_audio(self, video_path: str, audio_path: str) -> bool:
        cmd = [
            self.ffmpeg_exe,
            "-y",
            "-i",
            video_path,
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(self.sample_rate),
            "-f",
            "wav",
            audio_path,
        ]
        try:
            proc = subprocess.run(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=60,
                check=False,
            )
            return proc.returncode == 0 and os.path.exists(audio_path) and os.path.getsize(audio_path) > 44
        except Exception:
            return False

    def _extract_ocr_from_frames(self, frame_paths: list[str]) -> str:
        if not frame_paths or not _TESSERACT_IMPORTED or pytesseract is None:
            return ""
        step = max(1, len(frame_paths) // 5)
        sampled = frame_paths[::step][:5]
        chunks: list[str] = []
        for fpath in sampled:
            try:
                with Image.open(fpath) as pil_img:
                    text = pytesseract.image_to_string(pil_img, timeout=2)
                cleaned = re.sub(r"\s+", " ", text).strip()
                if len(cleaned) >= 3:
                    chunks.append(cleaned)
            except Exception:
                # Gracefully skip when Tesseract binary is unavailable
                break
        seen: set[str] = set()
        unique: list[str] = []
        for chunk in chunks:
            low = chunk.lower()
            if low not in seen:
                seen.add(low)
                unique.append(chunk)
        return " ".join(unique)

    def preprocess(
        self,
        analysis_id: str,
        video_path: str,
        caption: str = "",
        description: str = "",
    ) -> PreprocessedData:
        """Validate video and extract frames, audio, and OCR text into D1."""
        video_id = f"vid_{analysis_id}"
        bundle_dir = os.path.join(self.d1_root, video_id)
        frames_dir = os.path.join(bundle_dir, "frames")
        os.makedirs(frames_dir, exist_ok=True)
        audio_path = os.path.join(bundle_dir, "audio.wav")

        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            raise ValueError("Unable to open uploaded video stream.")

        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        duration = round(total_frames / fps, 2) if fps > 0 and total_frames > 0 else 0.0
        step = max(1, total_frames // self.max_frames) if total_frames > 0 else 1

        frame_paths: list[str] = []
        frame_idx = 0
        saved_idx = 0

        while cap.isOpened() and saved_idx < self.max_frames:
            ret, frame = cap.read()
            if not ret:
                break
            if frame_idx % step == 0:
                resized = self._resize_preserve_aspect(frame, max_dim=480)
                out_path = os.path.join(frames_dir, f"frame_{saved_idx:02d}.jpg")
                cv2.imwrite(out_path, resized, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
                frame_paths.append(out_path)
                saved_idx += 1
            frame_idx += 1

        cap.release()

        if saved_idx == 0:
            raise ValueError("Could not decode any video frames from the uploaded file.")

        if duration == 0.0 and fps > 0 and frame_idx > 0:
            duration = round(frame_idx / fps, 2)

        has_audio_file = self._extract_audio(video_path, audio_path)
        ocr_text = self._extract_ocr_from_frames(frame_paths)
        combined_text = f"{caption.strip()} {description.strip()} {ocr_text}".strip()

        with open(os.path.join(bundle_dir, "text_content.txt"), "w", encoding="utf-8") as tf:
            tf.write(combined_text)

        return PreprocessedData(
            video_id=video_id,
            video_path=video_path,
            frames_dir=frames_dir,
            frame_paths=frame_paths,
            audio_path=audio_path,
            has_audio_file=has_audio_file,
            ocr_text=ocr_text,
            combined_text=combined_text,
            video_info={
                "duration": duration,
                "fps": round(fps, 1),
                "total_frames": total_frames or frame_idx,
                "frames_analyzed": saved_idx,
                "width": width,
                "height": height,
            },
        )
