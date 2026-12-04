"""End-to-end tests verifying DFD 1.0-8.0 pipeline, 10-table ER schema, and trained ML models."""

from __future__ import annotations

import os
import subprocess
import tempfile
import uuid

import cv2
import imageio_ffmpeg
import numpy as np
import soundfile as sf
from fastapi.testclient import TestClient

from app import app


def _create_sample_mp4_with_audio(path: str, frames: int = 24, fps: int = 12) -> None:
    raw_video = path + ".raw.mp4"
    raw_wav = path + ".raw.wav"
    writer = cv2.VideoWriter(
        raw_video,
        cv2.VideoWriter_fourcc(*"mp4v"),
        fps,
        (320, 240),
    )
    for idx in range(frames):
        frame = np.zeros((240, 320, 3), dtype=np.uint8)
        cv2.rectangle(frame, (20 + idx * 4, 40), (140 + idx * 4, 180), (90, 170, 240), -1)
        writer.write(frame)
    writer.release()

    sr = 22050
    t = np.linspace(0, frames / fps, int(sr * (frames / fps)), endpoint=False)
    wave = (0.25 * np.sin(2 * np.pi * 260.0 * t)).astype(np.float32)
    sf.write(raw_wav, wave, sr)

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    subprocess.run(
        [
            ffmpeg_exe,
            "-y",
            "-i",
            raw_video,
            "-i",
            raw_wav,
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-shortest",
            path,
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=True,
    )
    for tmp in (raw_video, raw_wav):
        if os.path.exists(tmp):
            os.remove(tmp)


def test_health_and_models_loaded() -> None:
    client = TestClient(app)
    health = client.get("/api/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "healthy"
    assert all(body["models_loaded"].values()), body["models_loaded"]

    home = client.get("/")
    assert home.status_code == 200
    assert "ReelXtract" in home.text


def test_invalid_and_empty_uploads() -> None:
    client = TestClient(app)
    assert client.post("/api/analyze", files={"video": ("notes.txt", b"not a video", "text/plain")}).status_code == 400
    assert client.post("/api/analyze", files={"video": ("empty.mp4", b"", "video/mp4")}).status_code == 400
    assert client.post("/api/analyze", files={"video": ("corrupt.mp4", b"bad-bytes", "video/mp4")}).status_code == 400
    assert client.get("/api/results/bad!id").status_code == 400


def test_full_dfd_and_er_pipeline() -> None:
    client = TestClient(app)
    unique_email = f"tester_{uuid.uuid4().hex[:6]}@reelxtract.local"
    reg = client.post(
        "/api/users/register",
        json={"name": "Test Creator", "email": unique_email, "password": "secret-pass"},
    )
    assert reg.status_code == 201
    user_id = reg.json()["user_id"]

    login = client.post(
        "/api/users/login",
        json={"email": unique_email, "password": "secret-pass"},
    )
    assert login.status_code == 200
    assert login.json()["user_id"] == user_id

    fd, tmp_video = tempfile.mkstemp(suffix=".mp4")
    os.close(fd)
    try:
        _create_sample_mp4_with_audio(tmp_video)
        with open(tmp_video, "rb") as fh:
            resp = client.post(
                "/api/analyze",
                files={"video": ("sample_reel.mp4", fh, "video/mp4")},
                data={
                    "caption": "Amazing sunny vibes! #happy #reel",
                    "user_id": user_id,
                    "notes": "Campaign A",
                },
            )
        assert resp.status_code == 200, resp.text
        data = resp.json()

        analysis_id = data["analysis_id"]
        assert data["audio_analysis"]["has_audio"] is True
        assert len(data["audio_analysis"]["mfccs"]) == 13
        assert len(data["audio_analysis"]["chroma"]) == 12
        assert data["text_analysis"]["sentiment"]["label"] == "positive"
        assert data["fusion_result"]["fusion_method"] == "hybrid_feature_decision_ensemble"
        assert round(sum(data["fusion_result"]["modality_contributions"].values()), 1) == 100.0
        assert "virality_score" in data["fusion_result"]["engagement"]

        # Verify all 10 ER table links exist
        er = client.get(f"/api/er-records/{analysis_id}")
        assert er.status_code == 200
        er_data = er.json()
        for key in (
            "user_id",
            "video_id",
            "data_id",
            "video_analysis_id",
            "audio_analysis_id",
            "text_analysis_id",
            "fusion_id",
            "prediction_id",
            "report_id",
            "history_id",
        ):
            assert er_data.get(key), f"Missing ER key: {key}"

        # Verify DFD 8.0 downloadable HTML report
        rep = client.get(data["report_url"])
        assert rep.status_code == 200
        assert "ReelXtract Multimodal Emotion" in rep.text

        # Verify ANALYSIS_HISTORY notes update
        upd = client.patch(
            f"/api/history/{er_data['history_id']}/notes",
            json={"notes": "Updated review note"},
        )
        assert upd.status_code == 200
        assert upd.json()["notes"] == "Updated review note"
    finally:
        if os.path.exists(tmp_video):
            os.remove(tmp_video)
