"""DFD 4.0 Audio Analysis Module: MFCC, Chroma, Pitch, Tempo, Energy & ML Speech Emotion Recognition."""

from __future__ import annotations

import os
import pickle
import subprocess
import tempfile
from typing import Any

import imageio_ffmpeg
import numpy as np
import soundfile as sf
from scipy import fft as scipy_fft
from scipy import signal as scipy_signal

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


def _mel_filterbank(sr: int, n_fft: int, n_mels: int = 26) -> np.ndarray:
    low_mel = 2595.0 * np.log10(1.0 + 20.0 / 700.0)
    high_mel = 2595.0 * np.log10(1.0 + (sr / 2.0) / 700.0)
    mel_points = np.linspace(low_mel, high_mel, n_mels + 2)
    hz_points = 700.0 * (10.0 ** (mel_points / 2595.0) - 1.0)
    bins = np.floor((n_fft + 1) * hz_points / sr).astype(int)

    n_freqs = n_fft // 2 + 1
    fbank = np.zeros((n_mels, n_freqs), dtype=np.float64)
    for m in range(1, n_mels + 1):
        left, center, right = bins[m - 1], bins[m], bins[m + 1]
        if center > left:
            for k in range(max(0, left), min(n_freqs, center)):
                fbank[m - 1, k] = (k - left) / (center - left)
        if right > center:
            for k in range(max(0, center), min(n_freqs, right)):
                fbank[m - 1, k] = (right - k) / (right - center)
    return fbank


def _compute_chroma(freqs: np.ndarray, mag: np.ndarray) -> list[float]:
    """Compute 12-bin normalized STFT chromagram (C, C#, ..., B)."""
    chroma = np.zeros(12, dtype=np.float64)
    valid = freqs > 27.5
    if not np.any(valid):
        return [round(1.0 / 12.0, 4)] * 12
    f_valid = freqs[valid]
    energy_bins = np.mean(mag[valid, :] ** 2, axis=1)
    midi = np.round(69.0 + 12.0 * np.log2(f_valid / 440.0)).astype(int) % 12
    for pitch_cls, e in zip(midi, energy_bins):
        chroma[pitch_cls] += float(e)
    norm = float(np.sum(chroma)) or 1.0
    return [round(float(x / norm), 4) for x in chroma]


class AudioAnalyzer:
    """DFD 4.0: Extracts MFCC, Chroma, Pitch, Tempo, Energy and predicts audio emotion."""

    def __init__(self, sample_rate: int = 22050, models_dir: str | None = None) -> None:
        self.sample_rate = sample_rate
        self.ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.models_dir = models_dir or os.path.join(base_dir, "models")
        self.ml_model = self._load_model()

    def _load_model(self) -> Any | None:
        model_path = os.path.join(self.models_dir, "audio_emotion_model.pkl")
        if os.path.exists(model_path):
            try:
                with open(model_path, "rb") as f:
                    return pickle.load(f)
            except Exception:
                return None
        return None

    def _extract_wav(self, video_path: str, wav_path: str) -> bool:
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
            wav_path,
        ]
        try:
            proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60, check=False)
            return proc.returncode == 0 and os.path.exists(wav_path) and os.path.getsize(wav_path) > 44
        except Exception:
            return False

    def _estimate_bpm(self, mag: np.ndarray, hop_length: int, sr: int) -> float:
        if mag.shape[1] < 8:
            return 0.0
        diff = np.maximum(0.0, np.diff(mag, axis=1))
        onset_env = np.mean(diff, axis=0)
        onset_env = onset_env - np.mean(onset_env)
        if float(np.std(onset_env)) < 1e-8:
            return 90.0
        acf = np.correlate(onset_env, onset_env, mode="full")[len(onset_env) - 1 :]
        fps_env = sr / hop_length
        min_lag = max(1, int(round(fps_env * 60.0 / 180.0)))
        max_lag = min(len(acf) - 1, int(round(fps_env * 60.0 / 60.0)))
        if max_lag <= min_lag:
            return 90.0
        best_lag = min_lag + int(np.argmax(acf[min_lag : max_lag + 1]))
        return round(float(np.clip(60.0 * fps_env / max(1, best_lag), 50.0, 190.0)), 1)

    def _estimate_pitch(self, y: np.ndarray, sr: int) -> tuple[float, float]:
        frame_len = 2048
        hop = 1024
        min_lag = max(1, int(sr / 590))
        max_lag = min(frame_len // 2, int(sr / 55))
        pitches: list[float] = []
        for start in range(0, max(1, len(y) - frame_len), hop):
            frame = y[start : start + frame_len]
            if len(frame) < frame_len:
                break
            if float(np.sqrt(np.mean(frame ** 2))) < 0.015:
                continue
            frame_zm = frame - np.mean(frame)
            acf = np.correlate(frame_zm, frame_zm, mode="full")[frame_len - 1 :]
            if acf[0] <= 1e-8:
                continue
            search = acf[min_lag:max_lag]
            if search.size == 0:
                continue
            peak_idx = int(np.argmax(search))
            if search[peak_idx] / acf[0] > 0.25:
                pitches.append(sr / (min_lag + peak_idx))
        if not pitches:
            return 0.0, 0.0
        return round(float(np.median(pitches)), 1), round(float(np.std(pitches)), 1)

    def _empty_result(self) -> dict[str, Any]:
        return {
            "has_audio": False,
            "bpm": 0.0,
            "energy": 0.0,
            "energy_level": "silent",
            "pitch": 0.0,
            "spectral_value": 0.0,
            "mfccs": [],
            "chroma": [],
            "dominant_emotion": "neutral",
            "emotions": _normalize_scores({"neutral": 1.0}),
            "feature_vector": [0.0] * 32,
        }

    def analyze_wav(self, wav_path: str) -> dict[str, Any]:
        """Analyze an already-extracted WAV file from D1."""
        if not wav_path or not os.path.exists(wav_path) or os.path.getsize(wav_path) <= 44:
            return self._empty_result()

        y, sr = sf.read(wav_path, dtype="float32")
        if y.ndim > 1:
            y = np.mean(y, axis=1)
        if y.size == 0 or float(np.max(np.abs(y))) < 1e-5:
            return self._empty_result()

        max_samples = sr * 60
        if y.size > max_samples:
            y = y[:max_samples]

        rms_mean = float(np.sqrt(np.mean(y ** 2)))
        energy_score = round(min(10.0, rms_mean * 28.0), 2)
        energy_level = "low" if energy_score < 1.5 else "medium" if energy_score < 4.5 else "high"

        n_fft = 1024
        hop_length = 512
        freqs, _, zxx = scipy_signal.stft(y, fs=sr, nperseg=n_fft, noverlap=n_fft - hop_length)
        mag = np.abs(zxx)
        mag_sum = np.sum(mag, axis=0) + 1e-9
        centroids = np.sum(freqs[:, None] * mag, axis=0) / mag_sum
        spectral_val = round(float(np.mean(centroids)), 1)

        # Spectral rolloff (85% cumulative energy frequency)
        cum_energy = np.cumsum(mag ** 2, axis=0)
        total_e = cum_energy[-1:, :] + 1e-9
        rolloff_idx = np.argmax(cum_energy >= 0.85 * total_e, axis=0)
        spectral_rolloff = round(float(np.mean(freqs[rolloff_idx])), 1)

        bpm = self._estimate_bpm(mag, hop_length, sr)
        est_pitch, pitch_std = self._estimate_pitch(y, sr)
        pitch_val = est_pitch if est_pitch > 0 else round(float(np.clip(spectral_val * 0.25, 85.0, 450.0)), 1)

        signs = np.signbit(y)
        zcr = float(np.mean(signs[1:] != signs[:-1])) if y.size > 1 else 0.0

        # 13 MFCCs
        power = (mag ** 2) / n_fft
        fbank = _mel_filterbank(sr, n_fft, n_mels=26)
        mel_spec = np.log(np.maximum(1e-9, fbank @ power))
        mfccs = scipy_fft.dct(mel_spec, type=2, axis=0, norm="ortho")[:13]
        mfcc_means = [round(float(x), 2) for x in np.mean(mfccs, axis=1)]

        # 12 Chroma pitch-class bins
        chroma = _compute_chroma(freqs, mag)

        # 32-dim Audio Feature Vector (13 MFCC + 12 Chroma + 7 prosodic/spectral)
        feature_vector = [
            *mfcc_means,
            *chroma,
            round(bpm / 180.0, 4),
            round(energy_score / 10.0, 4),
            round(pitch_val / 500.0, 4),
            round(pitch_std / 120.0, 4),
            round(zcr, 4),
            round(spectral_val / 5000.0, 4),
            round(spectral_rolloff / 8000.0, 4),
        ]

        # Calibrated acoustic prior
        scores = {k: 0.05 for k in EMOTION_KEYS}
        scores["neutral"] = 0.22
        if bpm >= 115 and energy_score >= 3.5:
            scores["happy"] += 0.36
            scores["surprise"] += 0.22
        elif bpm <= 98 and energy_score < 2.2:
            scores["sad"] += 0.38
            scores["neutral"] += 0.14
        if energy_score >= 5.5 and zcr > 0.11:
            scores["angry"] += 0.36
            scores["fear"] += 0.12
        if spectral_val > 2200 and energy_score > 3.0:
            scores["happy"] += 0.18
            scores["surprise"] += 0.16
        elif spectral_val < 1300:
            scores["sad"] += 0.22
            scores["disgust"] += 0.08
        if pitch_val > 240:
            scores["surprise"] += 0.16
            scores["fear"] += 0.12
        elif pitch_val < 140 and energy_score < 2.5:
            scores["sad"] += 0.16

        heuristic_dist = _normalize_scores(scores)

        if self.ml_model is not None:
            try:
                probs = self.ml_model.predict_proba(np.array(feature_vector).reshape(1, -1))[0]
                classes = list(self.ml_model.classes_)
                ml_dist = {c: float(p) * 100.0 for c, p in zip(classes, probs)}
                blended = {
                    k: 0.60 * ml_dist.get(k, 0.0) + 0.40 * heuristic_dist[k] for k in EMOTION_KEYS
                }
                emotion_pct = _normalize_scores(blended)
            except Exception:
                emotion_pct = heuristic_dist
        else:
            emotion_pct = heuristic_dist

        dominant_emotion = max(emotion_pct, key=lambda k: emotion_pct[k])
        return {
            "has_audio": True,
            "bpm": bpm,
            "energy": energy_score,
            "energy_level": energy_level,
            "pitch": pitch_val,
            "spectral_value": spectral_val,
            "spectral_rolloff": spectral_rolloff,
            "mfccs": mfcc_means,
            "chroma": chroma,
            "dominant_emotion": dominant_emotion,
            "emotions": emotion_pct,
            "feature_vector": feature_vector,
        }

    def analyze(self, video_path: str) -> dict[str, Any]:
        """Extract audio directly from a video path when called standalone."""
        tmp_fd, wav_path = tempfile.mkstemp(suffix=".wav")
        os.close(tmp_fd)
        try:
            if not self._extract_wav(video_path, wav_path):
                return self._empty_result()
            return self.analyze_wav(wav_path)
        finally:
            try:
                if os.path.exists(wav_path):
                    os.remove(wav_path)
            except OSError:
                pass
