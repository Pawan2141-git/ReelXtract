"""SQLite relational persistence implementing the full 10-table ReelXtract ER schema."""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _hash_password(password: str, salt: str | None = None) -> str:
    salt_val = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_val.encode("utf-8"), 100_000)
    return f"{salt_val}${digest.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    if "$" not in stored:
        return False
    salt_val, _ = stored.split("$", 1)
    return secrets.compare_digest(_hash_password(password, salt_val), stored)


class Database:
    """Manages the 10-table ER schema (USER, VIDEO, EXTRACTED_DATA, analyses, fusion, engagement, report, history)."""

    DEFAULT_USER_ID = "usr_default"

    def __init__(self, db_path: str | None = None) -> None:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        data_root = os.environ.get("REELXTRACT_DATA_DIR") or (
            "/tmp/reelxtract" if os.environ.get("VERCEL") else base_dir
        )
        self.db_path = db_path or os.path.join(data_root, "reelxtract.db")
        db_dir = os.path.dirname(os.path.abspath(self.db_path))
        if db_dir:
            os.makedirs(db_dir, exist_ok=True)
        self._init_tables()
        self._ensure_default_user()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_tables(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS USER (
                    user_id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    email TEXT UNIQUE NOT NULL,
                    password TEXT NOT NULL,
                    contact_no TEXT DEFAULT '',
                    role TEXT NOT NULL DEFAULT 'creator',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS VIDEO (
                    video_id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    duration REAL DEFAULT 0.0,
                    upload_date TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'uploaded',
                    FOREIGN KEY (user_id) REFERENCES USER(user_id)
                );

                CREATE TABLE IF NOT EXISTS EXTRACTED_DATA (
                    data_id TEXT PRIMARY KEY,
                    video_id TEXT NOT NULL,
                    frames_path TEXT NOT NULL,
                    audio_path TEXT NOT NULL,
                    text_content TEXT DEFAULT '',
                    extraction_date TEXT NOT NULL,
                    FOREIGN KEY (video_id) REFERENCES VIDEO(video_id)
                );

                CREATE TABLE IF NOT EXISTS VIDEO_ANALYSIS (
                    video_analysis_id TEXT PRIMARY KEY,
                    data_id TEXT NOT NULL,
                    dominant_emotion TEXT NOT NULL,
                    emotion_scores TEXT NOT NULL,
                    visual_features TEXT NOT NULL,
                    analysis_date TEXT NOT NULL,
                    FOREIGN KEY (data_id) REFERENCES EXTRACTED_DATA(data_id)
                );

                CREATE TABLE IF NOT EXISTS AUDIO_ANALYSIS (
                    audio_analysis_id TEXT PRIMARY KEY,
                    data_id TEXT NOT NULL,
                    dominant_emotion TEXT NOT NULL,
                    emotion_scores TEXT NOT NULL,
                    audio_features TEXT NOT NULL,
                    analysis_date TEXT NOT NULL,
                    FOREIGN KEY (data_id) REFERENCES EXTRACTED_DATA(data_id)
                );

                CREATE TABLE IF NOT EXISTS TEXT_ANALYSIS (
                    text_analysis_id TEXT PRIMARY KEY,
                    data_id TEXT NOT NULL,
                    sentiment TEXT NOT NULL,
                    sentiment_score REAL NOT NULL,
                    keywords TEXT NOT NULL,
                    analysis_date TEXT NOT NULL,
                    FOREIGN KEY (data_id) REFERENCES EXTRACTED_DATA(data_id)
                );

                CREATE TABLE IF NOT EXISTS FUSION_RESULT (
                    fusion_id TEXT PRIMARY KEY,
                    video_id TEXT NOT NULL,
                    final_emotion TEXT NOT NULL,
                    emotion_scores TEXT NOT NULL,
                    sentiment_score REAL NOT NULL,
                    fusion_method TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (video_id) REFERENCES VIDEO(video_id)
                );

                CREATE TABLE IF NOT EXISTS ENGAGEMENT_PREDICTION (
                    prediction_id TEXT PRIMARY KEY,
                    fusion_id TEXT NOT NULL,
                    engagement_score REAL NOT NULL,
                    virality_score REAL NOT NULL,
                    like_probability REAL NOT NULL,
                    share_probability REAL NOT NULL,
                    comment_probability REAL NOT NULL,
                    prediction_date TEXT NOT NULL,
                    FOREIGN KEY (fusion_id) REFERENCES FUSION_RESULT(fusion_id)
                );

                CREATE TABLE IF NOT EXISTS REPORT (
                    report_id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    video_id TEXT NOT NULL,
                    fusion_id TEXT NOT NULL,
                    report_path TEXT NOT NULL,
                    generated_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES USER(user_id),
                    FOREIGN KEY (video_id) REFERENCES VIDEO(video_id),
                    FOREIGN KEY (fusion_id) REFERENCES FUSION_RESULT(fusion_id)
                );

                CREATE TABLE IF NOT EXISTS ANALYSIS_HISTORY (
                    history_id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    video_id TEXT NOT NULL,
                    fusion_id TEXT NOT NULL,
                    viewed_at TEXT NOT NULL,
                    notes TEXT DEFAULT '',
                    FOREIGN KEY (user_id) REFERENCES USER(user_id),
                    FOREIGN KEY (video_id) REFERENCES VIDEO(video_id),
                    FOREIGN KEY (fusion_id) REFERENCES FUSION_RESULT(fusion_id)
                );

                -- D2 full-payload store for rapid dashboard hydration
                CREATE TABLE IF NOT EXISTS ANALYSIS_PAYLOADS (
                    analysis_id TEXT PRIMARY KEY,
                    video_id TEXT NOT NULL,
                    fusion_id TEXT NOT NULL,
                    report_id TEXT NOT NULL,
                    result_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS LOGS (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    level TEXT NOT NULL,
                    message TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )
            conn.commit()

    def _ensure_default_user(self) -> None:
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT user_id FROM USER WHERE user_id = ?", (self.DEFAULT_USER_ID,)
            ).fetchone()
            if existing is None:
                conn.execute(
                    """
                    INSERT INTO USER (user_id, name, email, password, contact_no, role, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        self.DEFAULT_USER_ID,
                        "Studio Creator",
                        "creator@reelxtract.local",
                        _hash_password("reelxtract-local"),
                        "",
                        "creator",
                        _utc_now(),
                    ),
                )
                conn.commit()

    def create_auth_user(self, name: str, email: str, password_hash: str) -> dict[str, Any]:
        """Insert a new user into the `users` table and mirror into ER `USER` table."""
        now = _utc_now()
        clean_name = name.strip()
        clean_email = email.strip().lower()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO users (name, email, password_hash, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (clean_name, clean_email, password_hash, now),
            )
            auth_id = int(cur.lastrowid)
            er_user_id = f"usr_auth_{auth_id}"
            conn.execute(
                """
                INSERT OR IGNORE INTO USER (user_id, name, email, password, contact_no, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (er_user_id, clean_name, clean_email, password_hash, "", "creator", now),
            )
            conn.commit()
        return {
            "id": auth_id,
            "name": clean_name,
            "email": clean_email,
            "created_at": now,
        }

    def get_auth_user_by_email(self, email: str) -> dict[str, Any] | None:
        """Fetch an authenticated user row by email from `users`."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT id, name, email, password_hash, created_at FROM users WHERE email = ?",
                (email.strip().lower(),),
            ).fetchone()
        return dict(row) if row else None

    def get_auth_user_by_id(self, user_id: int) -> dict[str, Any] | None:
        """Fetch an authenticated user row by integer ID from `users`."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT id, name, email, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        return dict(row) if row else None

    def register_user(
        self, name: str, email: str, password: str, contact_no: str = "", role: str = "creator"
    ) -> dict[str, Any]:
        """Create a new USER row."""
        user_id = f"usr_{uuid.uuid4().hex[:8]}"
        now = _utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO USER (user_id, name, email, password, contact_no, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (user_id, name.strip(), email.strip().lower(), _hash_password(password), contact_no.strip(), role, now),
            )
            conn.commit()
        return {"user_id": user_id, "name": name.strip(), "email": email.strip().lower(), "role": role, "created_at": now}

    def authenticate_user(self, email: str, password: str) -> dict[str, Any] | None:
        """Verify email & password against USER table."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT user_id, name, email, password, role, created_at FROM USER WHERE email = ?",
                (email.strip().lower(),),
            ).fetchone()
        if row is None or not _verify_password(password, row["password"]):
            return None
        return {
            "user_id": row["user_id"],
            "name": row["name"],
            "email": row["email"],
            "role": row["role"],
            "created_at": row["created_at"],
        }

    def log(self, level: str, message: str) -> None:
        """Record an application log entry."""
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO LOGS (level, message, created_at) VALUES (?, ?, ?)",
                (level.upper(), message, _utc_now()),
            )
            conn.commit()

    def save_pipeline_records(
        self,
        *,
        analysis_id: str,
        user_id: str,
        filename: str,
        video_file_path: str,
        duration: float,
        frames_path: str,
        audio_path: str,
        text_content: str,
        video_result: dict[str, Any],
        audio_result: dict[str, Any],
        text_result: dict[str, Any],
        fusion_result: dict[str, Any],
        engagement_result: dict[str, Any],
        report_id: str,
        report_path: str,
        full_payload: dict[str, Any],
        notes: str = "",
    ) -> dict[str, str]:
        """Persist all ER diagram tables atomically for a completed reel analysis."""
        now = _utc_now()
        uid = user_id or self.DEFAULT_USER_ID
        video_id = f"vid_{analysis_id}"
        data_id = f"dat_{analysis_id}"
        va_id = f"va_{analysis_id}"
        aa_id = f"aa_{analysis_id}"
        ta_id = f"ta_{analysis_id}"
        fusion_id = f"fus_{analysis_id}"
        pred_id = f"prd_{analysis_id}"
        hist_id = f"his_{analysis_id}"

        with self._connect() as conn:
            # Fallback to default user if unknown user_id passed
            usr = conn.execute("SELECT user_id FROM USER WHERE user_id = ?", (uid,)).fetchone()
            if usr is None:
                uid = self.DEFAULT_USER_ID

            conn.execute(
                """
                INSERT OR REPLACE INTO VIDEO (video_id, user_id, title, file_path, duration, upload_date, status)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (video_id, uid, filename, video_file_path, float(duration), now, "completed"),
            )
            conn.execute(
                """
                INSERT OR REPLACE INTO EXTRACTED_DATA (data_id, video_id, frames_path, audio_path, text_content, extraction_date)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (data_id, video_id, frames_path, audio_path, text_content, now),
            )
            conn.execute(
                """
                INSERT OR REPLACE INTO VIDEO_ANALYSIS (video_analysis_id, data_id, dominant_emotion, emotion_scores, visual_features, analysis_date)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    va_id,
                    data_id,
                    video_result["facial_emotions"]["dominant_emotion"],
                    json.dumps(video_result["facial_emotions"]["emotions"]),
                    json.dumps({
                        "scene_colors": video_result.get("scene_colors", {}),
                        "motion": video_result.get("motion", {}),
                        "feature_vector": video_result.get("feature_vector", []),
                    }),
                    now,
                ),
            )
            conn.execute(
                """
                INSERT OR REPLACE INTO AUDIO_ANALYSIS (audio_analysis_id, data_id, dominant_emotion, emotion_scores, audio_features, analysis_date)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    aa_id,
                    data_id,
                    audio_result["dominant_emotion"],
                    json.dumps(audio_result["emotions"]),
                    json.dumps({
                        "bpm": audio_result.get("bpm", 0.0),
                        "energy": audio_result.get("energy", 0.0),
                        "pitch": audio_result.get("pitch", 0.0),
                        "spectral_value": audio_result.get("spectral_value", 0.0),
                        "mfccs": audio_result.get("mfccs", []),
                        "chroma": audio_result.get("chroma", []),
                    }),
                    now,
                ),
            )
            conn.execute(
                """
                INSERT OR REPLACE INTO TEXT_ANALYSIS (text_analysis_id, data_id, sentiment, sentiment_score, keywords, analysis_date)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    ta_id,
                    data_id,
                    text_result["sentiment"]["label"],
                    float(text_result["sentiment"]["polarity"]),
                    json.dumps(text_result.get("keywords", [])),
                    now,
                ),
            )
            conn.execute(
                """
                INSERT OR REPLACE INTO FUSION_RESULT (fusion_id, video_id, final_emotion, emotion_scores, sentiment_score, fusion_method, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    fusion_id,
                    video_id,
                    fusion_result["mood"]["dominant_mood"],
                    json.dumps(fusion_result["mood"]["emotion_distribution"]),
                    float(fusion_result["mood"]["sentiment_polarity"]),
                    fusion_result.get("fusion_method", "hybrid_feature_decision_ensemble"),
                    now,
                ),
            )
            conn.execute(
                """
                INSERT OR REPLACE INTO ENGAGEMENT_PREDICTION
                (prediction_id, fusion_id, engagement_score, virality_score, like_probability, share_probability, comment_probability, prediction_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    pred_id,
                    fusion_id,
                    float(engagement_result["engagement_score"]),
                    float(engagement_result["virality_score"]),
                    float(engagement_result["likes_likelihood"]),
                    float(engagement_result["shares_likelihood"]),
                    float(engagement_result["comments_likelihood"]),
                    now,
                ),
            )
            conn.execute(
                """
                INSERT OR REPLACE INTO REPORT (report_id, user_id, video_id, fusion_id, report_path, generated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (report_id, uid, video_id, fusion_id, report_path, now),
            )
            conn.execute(
                """
                INSERT OR REPLACE INTO ANALYSIS_HISTORY (history_id, user_id, video_id, fusion_id, viewed_at, notes)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (hist_id, uid, video_id, fusion_id, now, notes),
            )
            conn.execute(
                """
                INSERT OR REPLACE INTO ANALYSIS_PAYLOADS (analysis_id, video_id, fusion_id, report_id, result_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (analysis_id, video_id, fusion_id, report_id, json.dumps(full_payload, default=str), now),
            )
            conn.commit()

        return {
            "user_id": uid,
            "video_id": video_id,
            "data_id": data_id,
            "video_analysis_id": va_id,
            "audio_analysis_id": aa_id,
            "text_analysis_id": ta_id,
            "fusion_id": fusion_id,
            "prediction_id": pred_id,
            "report_id": report_id,
            "history_id": hist_id,
        }

    def get_history(self, limit: int = 20) -> list[dict[str, Any]]:
        """Return recent analyses joined across VIDEO, FUSION_RESULT, ENGAGEMENT_PREDICTION, REPORT, and ANALYSIS_HISTORY."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT
                    REPLACE(v.video_id, 'vid_', '') AS analysis_id,
                    v.video_id,
                    v.title AS filename,
                    f.final_emotion AS dominant_mood,
                    f.fusion_method,
                    e.engagement_score,
                    e.virality_score,
                    r.report_id,
                    h.history_id,
                    h.notes,
                    h.viewed_at AS created_at
                FROM ANALYSIS_HISTORY h
                JOIN VIDEO v ON h.video_id = v.video_id
                JOIN FUSION_RESULT f ON h.fusion_id = f.fusion_id
                LEFT JOIN ENGAGEMENT_PREDICTION e ON e.fusion_id = f.fusion_id
                LEFT JOIN REPORT r ON r.fusion_id = f.fusion_id
                ORDER BY h.viewed_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [dict(row) for row in rows]

    def update_history_notes(self, history_id: str, notes: str) -> bool:
        """Update user notes on an ANALYSIS_HISTORY entry."""
        with self._connect() as conn:
            cur = conn.execute(
                "UPDATE ANALYSIS_HISTORY SET notes = ?, viewed_at = ? WHERE history_id = ?",
                (notes.strip(), _utc_now(), history_id),
            )
            conn.commit()
            return cur.rowcount > 0

    def get_result(self, analysis_id: str) -> dict[str, Any] | None:
        """Retrieve a full analysis payload by analysis_id."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT result_json FROM ANALYSIS_PAYLOADS WHERE analysis_id = ?",
                (analysis_id,),
            ).fetchone()
        if row is None:
            return None
        return json.loads(row["result_json"])

    def get_report_path(self, report_id: str) -> str | None:
        """Look up report file path by report_id."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT report_path FROM REPORT WHERE report_id = ?",
                (report_id,),
            ).fetchone()
        return row["report_path"] if row else None

    def get_er_record_summary(self, analysis_id: str) -> dict[str, Any] | None:
        """Fetch relational IDs and summary rows across ER tables for inspection."""
        video_id = f"vid_{analysis_id}"
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT v.video_id, v.user_id, v.duration, v.status,
                       d.data_id, va.video_analysis_id, aa.audio_analysis_id,
                       ta.text_analysis_id, f.fusion_id, ep.prediction_id,
                       r.report_id, h.history_id
                FROM VIDEO v
                LEFT JOIN EXTRACTED_DATA d ON d.video_id = v.video_id
                LEFT JOIN VIDEO_ANALYSIS va ON va.data_id = d.data_id
                LEFT JOIN AUDIO_ANALYSIS aa ON aa.data_id = d.data_id
                LEFT JOIN TEXT_ANALYSIS ta ON ta.data_id = d.data_id
                LEFT JOIN FUSION_RESULT f ON f.video_id = v.video_id
                LEFT JOIN ENGAGEMENT_PREDICTION ep ON ep.fusion_id = f.fusion_id
                LEFT JOIN REPORT r ON r.fusion_id = f.fusion_id
                LEFT JOIN ANALYSIS_HISTORY h ON h.fusion_id = f.fusion_id
                WHERE v.video_id = ?
                """,
                (video_id,),
            ).fetchone()
        return dict(row) if row else None
