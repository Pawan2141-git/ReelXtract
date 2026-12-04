# ReelXtract — Multimodal Reel Mood & Engagement Predictor

ReelXtract analyzes short-form videos (Instagram Reels, YouTube Shorts, Facebook Reels) across **Video**, **Audio**, and **Text** modalities to predict dominant emotion, sentiment polarity, engagement score, virality potential, and Explainable AI (XAI) modality attribution.

## Architecture (DFD 1.0–8.0 & 10-Table ER Schema)

- **1.0 User Interface (`frontend/`)**: React + TypeScript + Vite + Three.js (`@react-three/fiber`) + GSAP ScrollTrigger + Chart.js light-themed dashboard with social-media watermark backdrop and upload studio.
- **2.0 Video Preprocessing (`backend/preprocessor.py` → D1)**: Validates video uploads, extracts aspect-preserved frames, extracts mono WAV audio via `imageio-ffmpeg`, and extracts on-screen OCR text.
- **3.0 Visual Analysis (`backend/video_analyzer.py`)**: Face detection, facial expression geometry, scene color/warmth/brightness/edge density, motion timeline, and `models/visual_emotion_model.pkl`.
- **4.0 Audio Analysis (`backend/audio_analyzer.py`)**: Computes 13 MFCCs, 12 Chroma bins, F0 pitch, tempo (BPM), RMS energy, spectral centroid/rolloff, ZCR, and `models/audio_emotion_model.pkl`.
- **5.0 Text Analysis (`backend/text_analyzer.py`)**: Preprocessing, VADER sentiment polarity, emotion lexicon, hashtag/keyword extraction, and `models/text_emotion_model.pkl`.
- **6.0 Multimodal Fusion (`backend/fusion.py`)**: Hybrid feature-level (`models/fusion_meta_model.pkl`) + adaptive decision-level ensemble fusion with Explainable AI summaries.
- **7.0 Engagement & Virality Prediction (`backend/engagement_predictor.py`)**: `models/engagement_model.pkl` predicting engagement score, virality score, like/share/comment probabilities, and performance insights.
- **8.0 Results Generation & Persistence (`backend/report_generator.py`, `backend/database.py` → D2)**: Generates downloadable HTML reports (`storage/d2_reports/`) and persists all 10 normalized ER tables in SQLite (`USER`, `VIDEO`, `EXTRACTED_DATA`, `VIDEO_ANALYSIS`, `AUDIO_ANALYSIS`, `TEXT_ANALYSIS`, `FUSION_RESULT`, `ENGAGEMENT_PREDICTION`, `REPORT`, `ANALYSIS_HISTORY`).

## Quick Start

### 1. Install Dependencies
```powershell
pip install -r requirements.txt
cd frontend
npm install
npm run build
cd ..
```

### 2. Download Datasets & Train Models (Optional — pre-trained `.pkl` models are in `models/`)
```powershell
python -m training.download_datasets
python -m training.train_models --ravdess-dir datasets/RAVDESS --text-csv datasets/text_emotions.csv
```

### 3. Run the Application
```powershell
python -m uvicorn app:app --host 0.0.0.0 --port 8000
```
Open **`http://localhost:8000`** in your browser (or **`http://localhost:8000/docs`** for FastAPI Swagger docs).

### 4. Run Tests
```powershell
python -m pytest tests/test_pipeline.py -v
```
