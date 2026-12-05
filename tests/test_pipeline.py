"""End-to-end tests verifying JWT auth, rate limiting, /login page, DFD 1.0-8.0, and ER persistence."""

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
from backend.auth import _login_attempts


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


def test_health_and_pages_and_auth_guards() -> None:
    client = TestClient(app)
    health = client.get("/api/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "healthy"
    assert all(body["models_loaded"].values()), body["models_loaded"]

    home = client.get("/")
    assert home.status_code == 200
    assert "ReelXtract" in home.text

    login_page = client.get("/login")
    assert login_page.status_code == 200
    assert "Log in" in login_page.text
    assert "js/auth.js" in login_page.text

    # Protected endpoints reject unauthenticated requests
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/history").status_code == 401
    assert (
        client.post(
            "/api/analyze",
            files={"video": ("a.mp4", b"dummy", "video/mp4")},
        ).status_code
        == 401
    )


def test_auth_register_login_duplicate_and_rate_limit() -> None:
    _login_attempts.clear()
    client = TestClient(app)
    email = f"auth_{uuid.uuid4().hex[:6]}@reelxtract.local"

    reg = client.post(
        "/api/auth/register",
        json={"name": "Pawan Pal", "email": email, "password": "Password123"},
    )
    assert reg.status_code == 201, reg.text
    reg_body = reg.json()
    assert reg_body["token_type"] == "bearer"
    assert reg_body["user"]["email"] == email

    # Duplicate email rejected with HTTP 409
    dup = client.post(
        "/api/auth/register",
        json={"name": "Pawan Pal", "email": email, "password": "Password123"},
    )
    assert dup.status_code == 409

    # /api/auth/me validates Bearer JWT
    me = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {reg_body['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["name"] == "Pawan Pal"

    # Valid login succeeds
    ok_login = client.post(
        "/api/auth/login",
        json={"email": email, "password": "Password123", "remember_me": True},
    )
    assert ok_login.status_code == 200

    # Generic 401 on wrong credentials & 429 on 6th attempt within window
    _login_attempts.clear()
    for _ in range(5):
        bad = client.post(
            "/api/auth/login",
            json={"email": email, "password": "WrongPassword9"},
        )
        assert bad.status_code == 401
        assert bad.json()["detail"] == "Invalid email or password."

    rate_limited = client.post(
        "/api/auth/login",
        json={"email": email, "password": "WrongPassword9"},
    )
    assert rate_limited.status_code == 429
    _login_attempts.clear()


def test_authenticated_uploads_and_full_dfd_pipeline() -> None:
    _login_attempts.clear()
    client = TestClient(app)
    email = f"pipe_{uuid.uuid4().hex[:6]}@reelxtract.local"
    reg = client.post(
        "/api/auth/register",
        json={"name": "Pipeline Tester", "email": email, "password": "Password123"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    assert client.post("/api/analyze", headers=headers, files={"video": ("notes.txt", b"not a video", "text/plain")}).status_code == 400
    assert client.post("/api/analyze", headers=headers, files={"video": ("empty.mp4", b"", "video/mp4")}).status_code == 400
    assert client.post("/api/analyze", headers=headers, files={"video": ("corrupt.mp4", b"bad-bytes", "video/mp4")}).status_code == 400
    assert client.get("/api/results/bad!id", headers=headers).status_code == 400

    fd, tmp_video = tempfile.mkstemp(suffix=".mp4")
    os.close(fd)
    try:
        _create_sample_mp4_with_audio(tmp_video)
        with open(tmp_video, "rb") as fh:
            resp = client.post(
                "/api/analyze",
                headers=headers,
                files={"video": ("sample_reel.mp4", fh, "video/mp4")},
                data={"caption": "Amazing sunny vibes! #happy #reel", "notes": "Campaign A"},
            )
        assert resp.status_code == 200, resp.text
        data = resp.json()
        analysis_id = data["analysis_id"]

        assert data["audio_analysis"]["has_audio"] is True
        assert len(data["audio_analysis"]["mfccs"]) == 13
        assert len(data["audio_analysis"]["chroma"]) == 12
        assert data["text_analysis"]["sentiment"]["label"] == "positive"
        assert data["fusion_result"]["fusion_method"] == "hybrid_feature_decision_ensemble"

        er = client.get(f"/api/er-records/{analysis_id}", headers=headers)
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

        rep = client.get(data["report_url"])
        assert rep.status_code == 200
        assert "ReelXtract Multimodal Emotion" in rep.text

        upd = client.patch(
            f"/api/history/{er_data['history_id']}/notes",
            headers=headers,
            json={"notes": "Updated review note"},
        )
        assert upd.status_code == 200
        assert upd.json()["notes"] == "Updated review note"
    finally:
        if os.path.exists(tmp_video):
            os.remove(tmp_video)


def test_blob_token_and_url_ssrf_guards(monkeypatch) -> None:
    _login_attempts.clear()
    client = TestClient(app)
    email = f"blob_{uuid.uuid4().hex[:6]}@reelxtract.local"
    reg = client.post(
        "/api/auth/register",
        json={"name": "Blob Tester", "email": email, "password": "Password123"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    monkeypatch.setenv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_storetest123_secretpart")
    assert client.get("/api/health").json()["blob_upload_enabled"] is True

    bad_ext = client.post(
        "/api/blob/upload",
        headers=headers,
        json={"type": "blob.generate-client-token", "payload": {"pathname": "reels/doc.txt"}},
    )
    assert bad_ext.status_code == 400

    tok = client.post(
        "/api/blob/upload",
        headers=headers,
        json={"type": "blob.generate-client-token", "payload": {"pathname": "reels/test.mp4"}},
    )
    assert tok.status_code == 200, tok.text
    assert tok.json()["clientToken"].startswith("vercel_blob_client_storetest123_")

    ssrf = client.post(
        "/api/analyze-url",
        headers=headers,
        json={"blob_url": "https://evil.example.com/reel.mp4", "filename": "reel.mp4"},
    )
    assert ssrf.status_code == 400

    wrong_store = client.post(
        "/api/analyze-url",
        headers=headers,
        json={"blob_url": "https://otherstore.public.blob.vercel-storage.com/reel.mp4", "filename": "reel.mp4"},
    )
    assert wrong_store.status_code == 400
