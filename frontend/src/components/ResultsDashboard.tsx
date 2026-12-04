import React, { useEffect, useRef } from 'react';
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Filler,
  Tooltip,
} from 'chart.js';
import { motion } from 'motion/react';
import { Activity, AudioLines, Download, Eye, FileText, Sparkles, TrendingUp } from 'lucide-react';
import type { AnalysisResult, EmotionDistribution } from '../types/analysis';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Filler,
  Tooltip
);

interface ResultsDashboardProps {
  result: AnalysisResult;
  theme?: 'light' | 'dark';
}

const EMOTION_LABELS: Array<keyof EmotionDistribution> = [
  'happy',
  'sad',
  'angry',
  'surprise',
  'fear',
  'disgust',
  'neutral',
];

const EmotionBarChart: React.FC<{
  emotions: EmotionDistribution;
  accentColor: string;
  theme: 'light' | 'dark';
}> = ({ emotions, accentColor, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const tickColor = theme === 'light' ? '#5b6475' : '#a1a8b8';
    const gridColor = theme === 'light' ? 'rgba(31,36,48,0.07)' : 'rgba(244,244,246,0.07)';
    const chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: EMOTION_LABELS.map((k) => k.charAt(0).toUpperCase() + k.slice(1)),
        datasets: [
          {
            data: EMOTION_LABELS.map((k) => emotions[k] ?? 0),
            backgroundColor: accentColor,
            borderRadius: 6,
            barPercentage: 0.62,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: {
            ticks: { color: tickColor, font: { size: 11 } },
            grid: { display: false },
          },
          y: {
            beginAtZero: true,
            max: 100,
            ticks: { color: tickColor, font: { size: 11 } },
            grid: { color: gridColor },
          },
        },
      },
    });
    return () => chart.destroy();
  }, [emotions, accentColor, theme]);

  return (
    <div className="chart-box">
      <canvas ref={canvasRef} />
    </div>
  );
};

const MotionTimelineChart: React.FC<{
  timeline: Array<{ time_sec: number; intensity: number }>;
  theme: 'light' | 'dark';
}> = ({ timeline, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || timeline.length === 0) return;
    const tickColor = theme === 'light' ? '#5b6475' : '#a1a8b8';
    const gridColor = theme === 'light' ? 'rgba(31,36,48,0.07)' : 'rgba(244,244,246,0.07)';
    const chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: timeline.map((pt) => `${pt.time_sec}s`),
        datasets: [
          {
            data: timeline.map((pt) => pt.intensity),
            borderColor: '#e1306c',
            backgroundColor: 'rgba(225, 48, 108, 0.12)',
            borderWidth: 2.2,
            pointRadius: 2.5,
            tension: 0.35,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: {
            ticks: { color: tickColor, maxTicksLimit: 8, font: { size: 11 } },
            grid: { display: false },
          },
          y: {
            beginAtZero: true,
            ticks: { color: tickColor, font: { size: 11 } },
            grid: { color: gridColor },
          },
        },
      },
    });
    return () => chart.destroy();
  }, [timeline, theme]);

  if (timeline.length === 0) {
    return (
      <div
        className="chart-box"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--muted)',
          fontSize: '0.86rem',
        }}
      >
        No frame motion samples available.
      </div>
    );
  }

  return (
    <div className="chart-box">
      <canvas ref={canvasRef} />
    </div>
  );
};

export const ResultsDashboard: React.FC<ResultsDashboardProps> = ({
  result,
  theme = 'light',
}) => {
  const { video_analysis, audio_analysis, text_analysis, fusion_result } = result;
  const { mood, modality_contributions, engagement, explanation } = fusion_result;

  const polarityPct = Math.max(0, Math.min(100, ((mood.sentiment_polarity + 1) / 2) * 100));

  return (
    <motion.div
      className="dashboard"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
    >
      {/* Summary & Modality Contributions */}
      <div className="panel">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '20px',
          }}
        >
          <div>
            <div className="eyebrow" style={{ marginBottom: '6px' }}>
              Analysis #{result.analysis_id} · {result.filename}
            </div>
            <h3 style={{ fontSize: '1.6rem' }}>
              {mood.mood_label}{' '}
              <span className="accent-text">({mood.dominant_mood})</span>
            </h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ fontSize: '0.86rem', color: 'var(--muted)' }}>
              Processed in {result.processing_time_seconds}s ·{' '}
              <span style={{ color: 'var(--text)' }}>
                {fusion_result.fusion_method === 'hybrid_feature_decision_ensemble'
                  ? 'Hybrid Feature + Decision Fusion'
                  : 'Adaptive Decision Fusion'}
              </span>
            </div>
            {result.report_url && (
              <a
                href={result.report_url}
                target="_blank"
                rel="noopener noreferrer"
                className="nav-cta"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Download size={14} /> Detailed Report
              </a>
            )}
          </div>
        </div>

        <div className="metric-strip">
          <div className="metric-cell">
            <div className="metric-label">Dominant Mood</div>
            <div className="metric-value" style={{ textTransform: 'capitalize' }}>
              {mood.dominant_mood} · {mood.dominant_percentage}%
            </div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">Emotion Intensity</div>
            <div className="metric-value">
              {mood.intensity}/100 ({mood.intensity_label})
            </div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">Engagement Score</div>
            <div className="metric-value accent-text">{engagement.engagement_score}/100</div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">Virality Potential</div>
            <div className="metric-value">
              {engagement.virality_score ?? engagement.engagement_score}/100 ({engagement.virality_potential})
            </div>
          </div>
        </div>

        <div style={{ marginTop: '24px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.84rem',
              color: 'var(--muted)',
            }}
          >
            <span>Modality Contributions</span>
            <span>
              Video {modality_contributions.video}% · Audio {modality_contributions.audio}% · Text{' '}
              {modality_contributions.text}%
            </span>
          </div>
          <div className="contrib-bar">
            <div
              style={{ width: `${modality_contributions.video}%`, background: '#e1306c' }}
              title={`Video ${modality_contributions.video}%`}
            />
            <div
              style={{ width: `${modality_contributions.audio}%`, background: '#833ab4' }}
              title={`Audio ${modality_contributions.audio}%`}
            />
            <div
              style={{ width: `${modality_contributions.text}%`, background: '#f77737' }}
              title={`Text ${modality_contributions.text}%`}
            />
          </div>
        </div>

        <div style={{ marginTop: '18px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.84rem',
              color: 'var(--muted)',
            }}
          >
            <span>Sentiment Polarity</span>
            <span>
              {mood.sentiment_label} ({mood.sentiment_polarity >= 0 ? '+' : ''}
              {mood.sentiment_polarity})
            </span>
          </div>
          <div className="polarity-track">
            <div className="polarity-thumb" style={{ left: `${polarityPct}%` }} />
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.76rem',
              color: 'var(--muted)',
            }}
          >
            <span>Negative</span>
            <span>Neutral</span>
            <span>Positive</span>
          </div>
        </div>
      </div>

      {/* Video & Audio Panels */}
      <div className="dashboard-split">
        <div className="panel">
          <div className="eyebrow">
            <Eye size={14} /> Video Analysis
          </div>
          <div className="spec-row">
            <span>Duration / FPS</span>
            <span>
              {video_analysis.info.duration}s · {video_analysis.info.fps} FPS
            </span>
          </div>
          <div className="spec-row">
            <span>Frames / Faces Detected</span>
            <span>
              {video_analysis.info.frames_analyzed} frames ·{' '}
              {video_analysis.facial_emotions.faces_detected} faces
            </span>
          </div>
          <div className="spec-row">
            <span>Motion / Scene Tone</span>
            <span style={{ textTransform: 'capitalize' }}>
              {video_analysis.motion.level} · {video_analysis.scene_colors.mood_hint}
            </span>
          </div>
          <EmotionBarChart
            emotions={video_analysis.facial_emotions.emotions}
            accentColor="#e1306c"
            theme={theme}
          />
        </div>

        <div className="panel">
          <div className="eyebrow">
            <AudioLines size={14} /> Audio Analysis
          </div>
          <div className="spec-row">
            <span>Audio Track</span>
            <span>{audio_analysis.has_audio ? 'Detected' : 'Silent / No Track'}</span>
          </div>
          <div className="spec-row">
            <span>BPM / Energy</span>
            <span>
              {audio_analysis.bpm} BPM · {audio_analysis.energy} ({audio_analysis.energy_level})
            </span>
          </div>
          <div className="spec-row">
            <span>Pitch / Spectral Centroid</span>
            <span>
              {audio_analysis.pitch} Hz · {audio_analysis.spectral_value} Hz
            </span>
          </div>
          {audio_analysis.chroma && audio_analysis.chroma.length === 12 && (
            <div className="spec-row">
              <span>MFCC &amp; Chroma Bins</span>
              <span>
                {audio_analysis.mfccs.length} MFCCs · 12 Chroma bins
              </span>
            </div>
          )}
          <EmotionBarChart emotions={audio_analysis.emotions} accentColor="#833ab4" theme={theme} />
        </div>
      </div>

      {/* Motion Timeline & Text/Engagement */}
      <div className="dashboard-split">
        <div className="panel">
          <div className="eyebrow">
            <Activity size={14} /> Motion Timeline
          </div>
          <p style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
            Frame-to-frame visual energy across the reel (avg {video_analysis.motion.average_intensity}
            , peak {video_analysis.motion.peak_intensity}).
          </p>
          <MotionTimelineChart timeline={video_analysis.motion.timeline} theme={theme} />
        </div>

        <div className="panel">
          <div className="eyebrow">
            <FileText size={14} /> Text &amp; Engagement Prediction
          </div>
          <div className="spec-row">
            <span>Text Sentiment</span>
            <span style={{ textTransform: 'capitalize' }}>
              {text_analysis.has_text
                ? `${text_analysis.sentiment.label} (${text_analysis.sentiment.polarity})`
                : 'No caption or OCR text'}
            </span>
          </div>
          {text_analysis.keywords.length > 0 && (
            <div className="spec-row">
              <span>Detected Keywords</span>
              <span>{text_analysis.keywords.slice(0, 5).join(', ')}</span>
            </div>
          )}
          <div className="spec-row">
            <span>Predicted Likes Likelihood</span>
            <span>{engagement.likes_likelihood}%</span>
          </div>
          <div className="spec-row">
            <span>Predicted Shares Likelihood</span>
            <span>{engagement.shares_likelihood}%</span>
          </div>
          <div className="spec-row">
            <span>Predicted Comments Likelihood</span>
            <span>{engagement.comments_likelihood}%</span>
          </div>
          <div style={{ marginTop: '14px', fontSize: '0.86rem', color: 'var(--muted)' }}>
            <strong style={{ color: 'var(--text)' }}>Drivers:</strong>{' '}
            {engagement.drivers.join(' · ')}
          </div>
          {engagement.performance_insights && engagement.performance_insights.length > 0 && (
            <div style={{ marginTop: '10px', fontSize: '0.85rem', color: 'var(--muted)' }}>
              <strong style={{ color: 'var(--accent)' }}>Performance Insight:</strong>{' '}
              {engagement.performance_insights[0]}
            </div>
          )}
        </div>
      </div>

      {/* Explainable AI Output */}
      <div className="panel">
        <div className="eyebrow">
          <Sparkles size={14} /> Explainable AI Output — Why This Prediction?
        </div>
        <p style={{ fontSize: '1.02rem', marginBottom: '16px' }}>{explanation.summary}</p>
        <div className="dashboard-split">
          <div>
            <div className="spec-row">
              <span>Dominant Modality</span>
              <span>{explanation.contribution_insight}</span>
            </div>
            <div className="spec-row">
              <span>Primary Emotion</span>
              <span>{explanation.overall_emotion_insight}</span>
            </div>
            <div className="spec-row">
              <span>Secondary Emotion</span>
              <span>{explanation.secondary_emotion_insight}</span>
            </div>
          </div>
          <div>
            <div className="spec-row">
              <span>Video Prediction</span>
              <span>{explanation.modality_predictions.video}</span>
            </div>
            <div className="spec-row">
              <span>Audio Prediction</span>
              <span>{explanation.modality_predictions.audio}</span>
            </div>
            <div className="spec-row">
              <span>Text Prediction</span>
              <span>{explanation.modality_predictions.text}</span>
            </div>
          </div>
        </div>
        <div
          style={{
            marginTop: '14px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.88rem',
            color: 'var(--accent)',
          }}
        >
          <TrendingUp size={15} />
          <span>{explanation.consistency_note}</span>
        </div>
      </div>
    </motion.div>
  );
};
