export interface EmotionDistribution {
  happy: number;
  sad: number;
  angry: number;
  surprise: number;
  fear: number;
  disgust: number;
  neutral: number;
}

export interface AnalysisResult {
  analysis_id: string;
  filename: string;
  processing_time_seconds: number;
  report_id?: string;
  report_url?: string;
  er_records?: Record<string, string>;
  video_analysis: {
    info: {
      duration: number;
      fps: number;
      total_frames: number;
      frames_analyzed: number;
      width: number;
      height: number;
    };
    facial_emotions: {
      dominant_emotion: string;
      faces_detected: number;
      emotions: EmotionDistribution;
    };
    scene_colors: {
      brightness: number;
      contrast: number;
      saturation: number;
      warmth: number;
      edge_density?: number;
      mood_hint: string;
      palette_hex: string;
    };
    motion: {
      level: string;
      average_intensity: number;
      peak_intensity: number;
      timeline: Array<{ time_sec: number; intensity: number }>;
    };
  };
  audio_analysis: {
    has_audio: boolean;
    bpm: number;
    energy: number;
    energy_level: string;
    pitch: number;
    spectral_value: number;
    spectral_rolloff?: number;
    mfccs: number[];
    chroma?: number[];
    dominant_emotion: string;
    emotions: EmotionDistribution;
  };
  text_analysis: {
    raw_text: string;
    ocr_text: string;
    combined_text: string;
    has_text: boolean;
    sentiment: {
      label: string;
      polarity: number;
      positive: number;
      negative: number;
      neutral: number;
    };
    keywords: string[];
    hashtags: string[];
    dominant_emotion: string;
    emotions: EmotionDistribution;
  };
  fusion_result: {
    fusion_method?: string;
    mood: {
      dominant_mood: string;
      dominant_percentage: number;
      secondary_mood: string;
      secondary_percentage: number;
      mood_label: string;
      intensity: number;
      intensity_label: string;
      sentiment_polarity: number;
      sentiment_label: string;
      emotion_distribution: EmotionDistribution;
    };
    modality_contributions: {
      video: number;
      audio: number;
      text: number;
    };
    individual_predictions: {
      video: string;
      audio: string;
      text: string;
    };
    engagement: {
      engagement_score: number;
      virality_score?: number;
      virality_potential: string;
      likes_likelihood: number;
      shares_likelihood: number;
      comments_likelihood: number;
      drivers: string[];
      performance_insights?: string[];
    };
    explanation: {
      summary: string;
      contribution_insight: string;
      overall_emotion_insight: string;
      secondary_emotion_insight: string;
      engagement_drivers: string[];
      modality_predictions: {
        video: string;
        audio: string;
        text: string;
      };
      consistency_note: string;
    };
  };
}

export interface HistoryItem {
  analysis_id: string;
  video_id?: string;
  filename: string;
  dominant_mood: string;
  fusion_method?: string;
  engagement_score: number;
  virality_score?: number;
  report_id?: string;
  history_id?: string;
  notes?: string;
  created_at: string;
}
