# Stage 1: Build React + Vite + Three.js frontend
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Python FastAPI + OpenCV + ML runtime
FROM python:3.12-slim
WORKDIR /app

# System libs required by OpenCV & audio/video decoding
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    ffmpeg \
    tesseract-ocr \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py ./
COPY backend/ ./backend/
COPY models/ ./models/
COPY training/ ./training/
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist
COPY frontend/login.html ./frontend/login.html
COPY frontend/css/ ./frontend/css/
COPY frontend/js/ ./frontend/js/

ENV PORT=8000
EXPOSE 8000

CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000}"]
