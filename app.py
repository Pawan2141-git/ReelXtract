"""ReelXtract FastAPI server implementing DFD processes 1.0-8.0 and the 10-table ER schema."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import shutil
import time
import traceback
import uuid
from typing import Any
from urllib.parse import urlparse

import httpx
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.audio_analyzer import AudioAnalyzer
from backend.auth import get_current_user, router as auth_router, set_auth_db
from backend.database import Database
from backend.engagement_predictor import EngagementPredictor
from backend.fusion import MultimodalFusion
from backend.preprocessor import VideoPreprocessor
from backend.report_generator import ReportGenerator
from backend.text_analyzer import TextAnalyzer
from backend.video_analyzer import VideoAnalyzer

MAX_UPLOAD_BYTES = 100 * 1024 * 1024  # 100 MB

app = FastAPI(
    title="ReelXtract API",
    description="AI-Powered Multimodal Reel Mood & Engagement Predictor (DFD 1.0-8.0 + ER Schema)",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("REELXTRACT_DATA_DIR") or (
    "/tmp/reelxtract" if os.environ.get("VERCEL") else BASE_DIR
)
STORAGE_DIR = os.path.join(DATA_DIR, "storage")
D1_VIDEOS_DIR = os.path.join(STORAGE_DIR, "d1_videos")
D2_REPORTS_DIR = os.path.join(STORAGE_DIR, "d2_reports")
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads")
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")
DIST_DIR = os.path.join(FRONTEND_DIR, "dist")
DIST_ASSETS_DIR = os.path.join(DIST_DIR, "assets")

os.makedirs(D1_VIDEOS_DIR, exist_ok=True)
os.makedirs(D2_REPORTS_DIR, exist_ok=True)
os.makedirs(UPLOAD_DIR, exist_ok=True)

if os.path.isdir(DIST_ASSETS_DIR):
    app.mount("/assets", StaticFiles(directory=DIST_ASSETS_DIR), name="assets")
if os.path.isdir(os.path.join(FRONTEND_DIR, "css")):
    app.mount("/css", StaticFiles(directory=os.path.join(FRONTEND_DIR, "css")), name="css")
if os.path.isdir(os.path.join(FRONTEND_DIR, "js")):
    app.mount("/js", StaticFiles(directory=os.path.join(FRONTEND_DIR, "js")), name="js")
if os.path.isdir(FRONTEND_DIR):
    app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")

print("[ReelXtract] Initializing DFD 2.0-8.0 modules...")
preprocessor = VideoPreprocessor(d1_root=D1_VIDEOS_DIR)
video_analyzer = VideoAnalyzer()
audio_analyzer = AudioAnalyzer()
text_analyzer = TextAnalyzer()
fusion_engine = MultimodalFusion()
engagement_predictor = EngagementPredictor()
report_generator = ReportGenerator(reports_dir=D2_REPORTS_DIR)

db = Database()
set_auth_db(db)
app.include_router(auth_router)
db.log("INFO", "ReelXtract API v2.0 Initialized")
print("[ReelXtract] All modules and trained ML models loaded.")


class UserRegisterRequest(BaseModel):
    name: str
    email: str
    password: str
    contact_no: str = ""
    role: str = "creator"


class UserLoginRequest(BaseModel):
    email: str
    password: str


class NotesUpdateRequest(BaseModel):
    notes: str


class AnalyzeUrlRequest(BaseModel):
    blob_url: str
    filename: str = "reel.mp4"
    caption: str = ""
    description: str = ""
    user_id: str = ""
    notes: str = ""


class BlobUploadEvent(BaseModel):
    type: str
    payload: dict[str, Any] = {}


@app.get("/")
async def serve_frontend() -> FileResponse:
    """DFD 1.0: Serve the built React frontend or fall back to source index.html."""
    dist_index = os.path.join(DIST_DIR, "index.html")
    if os.path.exists(dist_index):
        return FileResponse(dist_index)
    return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))


@app.get("/login")
async def serve_login() -> FileResponse:
    """Serve the dedicated 3D Panda Login page."""
    return FileResponse(os.path.join(FRONTEND_DIR, "login.html"))


@app.get("/api/health")
async def health_check() -> dict[str, object]:
    """Health check endpoint reporting loaded DFD modules and ML models."""
    return {
        "status": "healthy",
        "service": "ReelXtract API",
        "version": "2.0.0",
        "analyzers": {
            "preprocessor": "loaded",
            "video": "loaded",
            "audio": "loaded",
            "text": "loaded",
            "fusion": "loaded",
            "engagement": "loaded",
            "report": "loaded",
        },
        "blob_upload_enabled": bool(os.environ.get("BLOB_READ_WRITE_TOKEN")),
        "models_loaded": {
            "visual_ml": video_analyzer.ml_model is not None,
            "audio_ml": audio_analyzer.ml_model is not None,
            "text_ml": text_analyzer.ml_model is not None,
            "fusion_meta_ml": fusion_engine.meta_model is not None,
            "engagement_ml": engagement_predictor.model_bundle is not None,
        },
    }


@app.post("/api/users/register")
async def register_user(payload: UserRegisterRequest) -> JSONResponse:
    """Register a user in the ER USER table."""
    try:
        user = db.register_user(
            name=payload.name,
            email=payload.email,
            password=payload.password,
            contact_no=payload.contact_no,
            role=payload.role,
        )
        return JSONResponse(content=user, status_code=201)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Registration failed: {exc}") from exc


@app.post("/api/users/login")
async def login_user(payload: UserLoginRequest) -> JSONResponse:
    """Authenticate a user against the ER USER table."""
    user = db.authenticate_user(payload.email, payload.password)
    if user is None:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return JSONResponse(content=user)


def _parse_blob_store_id(rw_token: str) -> str:
    parts = rw_token.split("_")
    return parts[3] if len(parts) >= 4 else ""


def _generate_blob_client_token(rw_token: str, pathname: str) -> str:
    store_id = _parse_blob_store_id(rw_token)
    if not store_id:
        raise HTTPException(status_code=500, detail="Invalid BLOB_READ_WRITE_TOKEN configuration.")
    payload_obj = {
        "pathname": pathname,
        "addRandomSuffix": True,
        "maximumSizeInBytes": MAX_UPLOAD_BYTES,
        "validUntil": int((time.time() + 3600) * 1000),
    }
    payload_b64 = base64.b64encode(
        json.dumps(payload_obj, separators=(",", ":")).encode("utf-8")
    ).decode("ascii")
    secured_key = hmac.new(
        rw_token.encode("utf-8"), payload_b64.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    outer = base64.b64encode(f"{secured_key}.{payload_b64}".encode("utf-8")).decode("ascii")
    return f"vercel_blob_client_{store_id}_{outer}"


async def _delete_vercel_blob(blob_url: str, rw_token: str) -> None:
    if not blob_url or not rw_token:
        return
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            await client.post(
                "https://vercel.com/api/blob/delete",
                headers={
                    "Authorization": f"Bearer {rw_token}",
                    "Content-Type": "application/json",
                },
                json={"urls": [blob_url]},
            )
    except Exception:
        pass


def _execute_analysis_pipeline(
    *,
    analysis_id: str,
    video_path: str,
    filename: str,
    caption: str,
    description: str,
    user_id: str,
    notes: str,
    current_user: dict[str, Any],
    start_time: float,
) -> JSONResponse:
    """Execute the full DFD 2.0 -> 8.0 pipeline and persist all 10 ER tables."""
    try:
        # DFD 2.0: Video Preprocessing Module -> D1
        print(f"\n[Analysis {analysis_id}] DFD 2.0: Video Preprocessing")
        bundle = preprocessor.preprocess(
            analysis_id=analysis_id,
            video_path=video_path,
            caption=caption,
            description=description,
        )

        # DFD 3.0: Visual Analysis Module
        print(f"[Analysis {analysis_id}] DFD 3.0: Visual Analysis")
        video_result = video_analyzer.analyze_frames(bundle.frame_paths, bundle.video_info)

        # DFD 4.0: Audio Analysis Module
        print(f"[Analysis {analysis_id}] DFD 4.0: Audio Analysis")
        audio_result = (
            audio_analyzer.analyze_wav(bundle.audio_path)
            if bundle.has_audio_file
            else audio_analyzer._empty_result()
        )

        # DFD 5.0: Text Analysis Module (NLP)
        print(f"[Analysis {analysis_id}] DFD 5.0: Text Analysis")
        raw_text_input = f"{caption} {description}".strip()
        text_result = text_analyzer.analyze(
            raw_text_input,
            ocr_text_override=bundle.ocr_text,
        )

        # DFD 6.0: Multimodal Fusion Module
        print(f"[Analysis {analysis_id}] DFD 6.0: Multimodal Fusion")
        fusion_result = fusion_engine.fuse(video_result, audio_result, text_result)

        # DFD 7.0: Engagement & Virality Prediction Module
        print(f"[Analysis {analysis_id}] DFD 7.0: Engagement & Virality Prediction")
        engagement_result = engagement_predictor.predict(
            video_result, audio_result, text_result, fusion_result
        )
        fusion_result["engagement"] = engagement_result
        fusion_result["explanation"]["engagement_drivers"] = engagement_result["drivers"]

        elapsed = round(time.time() - start_time, 2)
        report_id = f"rep_{analysis_id}"
        final_result = {
            "analysis_id": analysis_id,
            "filename": filename,
            "processing_time_seconds": elapsed,
            "report_id": report_id,
            "report_url": f"/api/reports/{report_id}",
            "video_analysis": {
                "info": video_result.get("video_info", {}),
                "facial_emotions": video_result.get("facial_emotions", {}),
                "scene_colors": video_result.get("scene_colors", {}),
                "motion": video_result.get("motion", {}),
            },
            "audio_analysis": {
                k: v for k, v in audio_result.items() if k != "feature_vector"
            },
            "text_analysis": text_result,
            "fusion_result": fusion_result,
        }

        # DFD 8.0: Results Generation Module -> D2 Report + ER Persistence
        print(f"[Analysis {analysis_id}] DFD 8.0: Report Generation & ER Persistence")
        report_id, report_path = report_generator.generate_html_report(final_result)
        effective_user_id = user_id or f"usr_auth_{current_user['id']}"
        er_ids = db.save_pipeline_records(
            analysis_id=analysis_id,
            user_id=effective_user_id,
            filename=filename,
            video_file_path=os.path.join(D1_VIDEOS_DIR, bundle.video_id),
            duration=float(bundle.video_info.get("duration", 0.0)),
            frames_path=bundle.frames_dir,
            audio_path=bundle.audio_path if bundle.has_audio_file else "",
            text_content=bundle.combined_text,
            video_result=video_result,
            audio_result=audio_result,
            text_result=text_result,
            fusion_result=fusion_result,
            engagement_result=engagement_result,
            report_id=report_id,
            report_path=report_path,
            full_payload=final_result,
            notes=notes,
        )
        final_result["er_records"] = er_ids
        db.log("INFO", f"Completed DFD 2.0-8.0 analysis {analysis_id} ({filename}) in {elapsed}s")

        print(f"[Analysis {analysis_id}] Complete in {elapsed}s")
        return JSONResponse(content=final_result)

    except ValueError as exc:
        db.log("WARN", f"Invalid video in analysis {analysis_id}: {exc}")
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    except Exception as exc:
        traceback.print_exc()
        db.log("ERROR", f"Analysis {analysis_id} failed: {exc}")
        raise HTTPException(status_code=500, detail=f"Analysis failed: {exc}") from exc

    finally:
        try:
            if os.path.exists(video_path):
                os.remove(video_path)
        except OSError:
            pass


@app.post("/api/blob/upload")
async def handle_blob_upload_token(
    event: BlobUploadEvent,
    _: dict[str, Any] = Depends(get_current_user),
) -> JSONResponse:
    """Issue short-lived client upload tokens for direct browser -> Vercel Blob uploads."""
    rw_token = os.environ.get("BLOB_READ_WRITE_TOKEN", "").strip()
    if not rw_token:
        raise HTTPException(
            status_code=501,
            detail="Vercel Blob storage is not configured on this server.",
        )
    if event.type != "blob.generate-client-token":
        raise HTTPException(status_code=400, detail="Unsupported blob upload event type.")

    pathname = str(event.payload.get("pathname") or "reel.mp4").strip().lstrip("/")
    file_ext = os.path.splitext(pathname)[1].lower()
    if file_ext not in VideoPreprocessor.ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format: {file_ext}. Allowed: {', '.join(sorted(VideoPreprocessor.ALLOWED_EXTENSIONS))}",
        )

    client_token = _generate_blob_client_token(rw_token, pathname)
    return JSONResponse(content={"type": event.type, "clientToken": client_token})


@app.post("/api/analyze-url")
async def analyze_reel_from_blob(
    payload: AnalyzeUrlRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> JSONResponse:
    """Download a direct-uploaded Vercel Blob video and run DFD 2.0 -> 8.0 pipeline."""
    rw_token = os.environ.get("BLOB_READ_WRITE_TOKEN", "").strip()
    parsed = urlparse(payload.blob_url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not host.endswith(".blob.vercel-storage.com"):
        raise HTTPException(status_code=400, detail="Invalid Vercel Blob URL.")
    store_id = _parse_blob_store_id(rw_token).lower() if rw_token else ""
    if store_id and not host.startswith(f"{store_id}."):
        raise HTTPException(status_code=400, detail="Blob URL does not belong to this project store.")

    filename = os.path.basename(payload.filename or parsed.path or "reel.mp4") or "reel.mp4"
    file_ext = os.path.splitext(filename)[1].lower() or os.path.splitext(parsed.path)[1].lower()
    if file_ext not in VideoPreprocessor.ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format: {file_ext}. Allowed: {', '.join(sorted(VideoPreprocessor.ALLOWED_EXTENSIONS))}",
        )

    analysis_id = str(uuid.uuid4())[:8]
    start_time = time.time()
    video_path = os.path.join(UPLOAD_DIR, f"{analysis_id}{file_ext}")

    try:
        total_bytes = 0
        async with httpx.AsyncClient(timeout=120.0, follow_redirects=True) as client:
            async with client.stream("GET", payload.blob_url) as resp:
                if resp.status_code != 200:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Could not fetch uploaded video from storage ({resp.status_code}).",
                    )
                with open(video_path, "wb") as buffer:
                    async for chunk in resp.aiter_bytes(chunk_size=1024 * 256):
                        total_bytes += len(chunk)
                        if total_bytes > MAX_UPLOAD_BYTES:
                            raise HTTPException(status_code=400, detail="File exceeds 100 MB limit.")
                        buffer.write(chunk)

        if total_bytes == 0:
            raise HTTPException(status_code=400, detail="Uploaded video file is empty.")

        return _execute_analysis_pipeline(
            analysis_id=analysis_id,
            video_path=video_path,
            filename=filename,
            caption=payload.caption,
            description=payload.description,
            user_id=payload.user_id,
            notes=payload.notes,
            current_user=current_user,
            start_time=start_time,
        )
    except HTTPException:
        if os.path.exists(video_path):
            os.remove(video_path)
        raise
    except Exception as exc:
        if os.path.exists(video_path):
            os.remove(video_path)
        raise HTTPException(status_code=500, detail=f"Failed to download video: {exc}") from exc
    finally:
        await _delete_vercel_blob(payload.blob_url, rw_token)


@app.post("/api/analyze")
async def analyze_reel(
    video: UploadFile = File(...),
    caption: str = Form(default=""),
    description: str = Form(default=""),
    user_id: str = Form(default=""),
    notes: str = Form(default=""),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> JSONResponse:
    """Execute the full DFD 2.0 -> 8.0 pipeline and persist all 10 ER tables."""
    analysis_id = str(uuid.uuid4())[:8]
    start_time = time.time()

    filename = video.filename or "reel.mp4"
    file_ext = os.path.splitext(filename)[1].lower()
    if file_ext not in VideoPreprocessor.ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format: {file_ext}. Allowed: {', '.join(sorted(VideoPreprocessor.ALLOWED_EXTENSIONS))}",
        )

    video_path = os.path.join(UPLOAD_DIR, f"{analysis_id}{file_ext}")
    try:
        with open(video_path, "wb") as buffer:
            shutil.copyfileobj(video.file, buffer)
        file_size = os.path.getsize(video_path)
        if file_size == 0:
            raise HTTPException(status_code=400, detail="Uploaded video file is empty.")
        if file_size > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=400, detail="File exceeds 100 MB limit.")
    except HTTPException:
        if os.path.exists(video_path):
            os.remove(video_path)
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to save video: {exc}") from exc

    return _execute_analysis_pipeline(
        analysis_id=analysis_id,
        video_path=video_path,
        filename=filename,
        caption=caption,
        description=description,
        user_id=user_id,
        notes=notes,
        current_user=current_user,
        start_time=start_time,
    )


@app.get("/api/results/{analysis_id}")
async def get_results(
    analysis_id: str,
    _: dict[str, Any] = Depends(get_current_user),
) -> JSONResponse:
    """Retrieve saved analysis results from D2."""
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,32}", analysis_id):
        raise HTTPException(status_code=400, detail="Invalid analysis ID.")
    db_result = db.get_result(analysis_id)
    if db_result is not None:
        return JSONResponse(content=db_result)
    raise HTTPException(status_code=404, detail="Analysis results not found")


@app.get("/api/er-records/{analysis_id}")
async def get_er_records(
    analysis_id: str,
    _: dict[str, Any] = Depends(get_current_user),
) -> JSONResponse:
    """Inspect all linked ER primary/foreign keys for an analysis."""
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,32}", analysis_id):
        raise HTTPException(status_code=400, detail="Invalid analysis ID.")
    summary = db.get_er_record_summary(analysis_id)
    if summary is None:
        raise HTTPException(status_code=404, detail="ER records not found")
    return JSONResponse(content=summary)


@app.get("/api/reports/{report_id}")
async def download_report(report_id: str) -> FileResponse:
    """DFD 8.0: Serve the generated HTML report from D2."""
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", report_id):
        raise HTTPException(status_code=400, detail="Invalid report ID.")
    report_path = db.get_report_path(report_id)
    if not report_path or not os.path.exists(report_path):
        raise HTTPException(status_code=404, detail="Report not found")
    return FileResponse(
        report_path,
        media_type="text/html",
        filename=f"{report_id}.html",
    )


@app.get("/api/history")
async def get_history(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, object]]:
    """Retrieve recent analysis history joined across ER tables."""
    return db.get_history()


@app.patch("/api/history/{history_id}/notes")
async def update_history_notes(
    history_id: str,
    payload: NotesUpdateRequest,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, object]:
    """Update notes on an ANALYSIS_HISTORY row."""
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", history_id):
        raise HTTPException(status_code=400, detail="Invalid history ID.")
    updated = db.update_history_notes(history_id, payload.notes)
    if not updated:
        raise HTTPException(status_code=404, detail="History entry not found")
    return {"status": "updated", "history_id": history_id, "notes": payload.notes.strip()}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
