import React, { useEffect, useRef, useState } from 'react';
import { upload } from '@vercel/blob/client';
import { Film, History, UploadCloud, X } from 'lucide-react';
import type { AnalysisResult, HistoryItem } from '../types/analysis';
import { ResultsDashboard } from './ResultsDashboard';

const ACCEPTED_EXT = ['.mp4', '.avi', '.mov', '.mkv', '.webm', '.m4v', '.flv'];
const DIRECT_UPLOAD_LIMIT_BYTES = 3.5 * 1024 * 1024;

interface AnalyzerWorkspaceProps {
  theme?: 'light' | 'dark';
}

export const AnalyzerWorkspace: React.FC<AnalyzerWorkspaceProps> = ({ theme = 'light' }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dashboardTopRef = useRef<HTMLDivElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [notes, setNotes] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeStage, setActiveStage] = useState<number>(-1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const getAuthHeaders = (): Record<string, string> => {
    const token =
      localStorage.getItem('reelxtract_token') || sessionStorage.getItem('reelxtract_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const loadHistory = async () => {
    try {
      const res = await fetch('/api/history', { headers: getAuthHeaders() });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.ok) {
        const data: HistoryItem[] = await res.json();
        setHistory(data);
      }
    } catch {
      // History is optional if backend is offline during static preview
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleFileSelect = (file: File | undefined) => {
    if (!file) return;
    const dotIdx = file.name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
    if (!ext || !ACCEPTED_EXT.includes(ext)) {
      setErrorMsg(`Unsupported format "${ext || 'unknown'}". Use MP4, AVI, MOV, MKV, or WebM.`);
      return;
    }
    if (file.size === 0) {
      setErrorMsg('Selected video file is empty.');
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setErrorMsg('File exceeds the 100 MB limit.');
      return;
    }
    setErrorMsg(null);
    setSelectedFile(file);
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const runAnalysis = async () => {
    if (!selectedFile || isAnalyzing) return;
    setIsAnalyzing(true);
    setErrorMsg(null);
    setActiveStage(0);

    const stageTimer = window.setInterval(() => {
      setActiveStage((prev) => (prev < 6 ? prev + 1 : prev));
    }, 650);

    try {
      let useBlobUpload = selectedFile.size > DIRECT_UPLOAD_LIMIT_BYTES;
      if (useBlobUpload) {
        const healthRes = await fetch('/api/health').catch(() => null);
        const healthJson = healthRes && healthRes.ok ? await healthRes.json().catch(() => null) : null;
        if (!healthJson?.blob_upload_enabled) {
          useBlobUpload = false;
        }
      }

      let response: Response;
      if (useBlobUpload) {
        const safeName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const blob = await upload(`reels/${Date.now()}-${safeName}`, selectedFile, {
          access: 'public',
          handleUploadUrl: '/api/blob/upload',
          headers: getAuthHeaders(),
          multipart: selectedFile.size > 5 * 1024 * 1024,
        });

        response = await fetch('/api/analyze-url', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            blob_url: blob.url,
            filename: selectedFile.name,
            caption,
            notes,
          }),
        });
      } else {
        const formData = new FormData();
        formData.append('video', selectedFile);
        formData.append('caption', caption);
        formData.append('notes', notes);

        response = await fetch('/api/analyze', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: formData,
        });
      }

      if (response.status === 401) {
        window.location.replace('/login');
        return;
      }

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.detail || `Server responded with ${response.status}`);
      }

      const data: AnalysisResult = await response.json();
      setActiveStage(7);
      setResult(data);
      await loadHistory();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Analysis failed';
      setErrorMsg(message);
    } finally {
      window.clearInterval(stageTimer);
      setIsAnalyzing(false);
    }
  };

  const loadHistoryResult = async (analysisId: string) => {
    try {
      const res = await fetch(`/api/results/${analysisId}`, {
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (!res.ok) return;
      const data: AnalysisResult = await res.json();
      setErrorMsg(null);
      setResult(data);
      dashboardTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch {
      setErrorMsg('Could not load saved analysis result.');
    }
  };

  const stages = [
    '2.0 Preprocess: Frames, WAV & OCR',
    '3.0 Visual: Faces, Scene & Motion',
    '4.0 Audio: MFCC, Chroma & Pitch',
    '5.0 Text: NLP Sentiment & Keywords',
    '6.0 Fusion: Hybrid Feature + Decision',
    '7.0 Engagement & Virality Model',
    '8.0 Report & ER Persistence',
  ];

  return (
    <section id="workspace" className="workspace-section">
      <div className="container">
        <div className="workspace-header">
          <div>
            <div className="eyebrow">Live Multimodal Studio</div>
            <h2 className="section-title">Analyze Your Reel</h2>
            <p className="lead" style={{ marginBottom: 0 }}>
              Upload a short-form video to inspect facial expressions, audio energy, caption
              sentiment, predicted engagement, and plain-language AI explanations.
            </p>
          </div>
        </div>

        <div className="panel">
          <div
            className={`dropzone ${isDragging ? 'dropzone--active' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFileSelect(e.dataTransfer.files[0]);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
          >
            <UploadCloud size={30} color="#e1306c" />
            <div className="dropzone-title">Drop your reel here or browse</div>
            <div className="dropzone-sub">
              Supports MP4, AVI, MOV, MKV, WebM · Max 100 MB
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/avi,video/quicktime,video/x-matroska,video/webm,.mp4,.avi,.mov,.mkv,.webm"
            style={{ display: 'none' }}
            onChange={(e) => handleFileSelect(e.target.files?.[0])}
          />

          {selectedFile && (
            <div className="file-pill">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Film size={18} color="#e1306c" />
                <div>
                  <div style={{ fontSize: '0.94rem', fontWeight: 500 }}>{selectedFile.name}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Remove selected video"
                onClick={clearSelectedFile}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--muted)',
                  padding: '6px',
                }}
              >
                <X size={18} />
              </button>
            </div>
          )}

          <div className="caption-box">
            <label htmlFor="reel-caption">
              Caption / Description (optional — strengthens NLP &amp; context fusion)
            </label>
            <textarea
              id="reel-caption"
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Paste the reel caption, hashtags, or description..."
            />
          </div>

          <div className="caption-box" style={{ marginTop: '12px' }}>
            <label htmlFor="reel-notes">
              History Notes (optional — saved in ANALYSIS_HISTORY)
            </label>
            <textarea
              id="reel-notes"
              rows={1}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Campaign tag, creator note, or A/B test label..."
            />
          </div>

          {errorMsg && (
            <div
              style={{
                marginTop: '14px',
                padding: '12px 14px',
                borderRadius: '14px',
                background: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                color: theme === 'light' ? '#b91c1c' : '#fca5a5',
                fontSize: '0.9rem',
              }}
            >
              {errorMsg}
            </div>
          )}

          <div style={{ marginTop: '20px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-primary"
              disabled={!selectedFile || isAnalyzing}
              onClick={runAnalysis}
            >
              {isAnalyzing ? 'Analyzing Reel...' : 'Analyze Reel'}
            </button>
          </div>

          {(isAnalyzing || activeStage >= 0) && (
            <div className="stage-list">
              {stages.map((label, idx) => {
                const isDone = activeStage > idx;
                const isCurrent = activeStage === idx && isAnalyzing;
                return (
                  <div
                    key={label}
                    className={`stage-item ${isCurrent ? 'stage-item--active' : ''} ${
                      isDone ? 'stage-item--done' : ''
                    }`}
                  >
                    <div
                      style={{
                        fontSize: '0.74rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                        color: isDone || isCurrent ? 'var(--accent)' : 'var(--muted)',
                        marginBottom: '4px',
                      }}
                    >
                      {isDone ? 'Complete' : isCurrent ? 'Processing' : 'Queued'}
                    </div>
                    <div>{label}</div>
                  </div>
                );
              })}
            </div>
          )}
          {isAnalyzing && (
            <div className="skeleton-group" aria-hidden="true">
              <div className="skeleton-line" style={{ width: '58%' }} />
              <div className="skeleton-line" style={{ width: '82%' }} />
              <div className="skeleton-line" style={{ width: '44%' }} />
            </div>
          )}
        </div>

        <div ref={dashboardTopRef}>{result && <ResultsDashboard result={result} theme={theme} />}</div>

        {history.length > 0 && (
          <div className="panel" style={{ marginTop: '24px' }}>
            <div className="eyebrow">
              <History size={14} /> Recent Analyses
            </div>
            <div className="history-list">
              {history.slice(0, 6).map((item) => (
                <button
                  key={item.analysis_id}
                  type="button"
                  className="history-item"
                  onClick={() => loadHistoryResult(item.analysis_id)}
                >
                  <span>
                    <strong>{item.filename}</strong> ·{' '}
                    <span style={{ color: 'var(--muted)', textTransform: 'capitalize' }}>
                      {item.dominant_mood}
                    </span>
                  </span>
                  <span className="accent-text" style={{ fontWeight: 600 }}>
                    {item.engagement_score}/100
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
