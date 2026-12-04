"""DFD 8.0 Results Generation Module.

Builds detailed standalone HTML analysis reports stored in D2 (storage/d2_reports)
and referenced in the ER REPORT table.
"""

from __future__ import annotations

import html
import os
from datetime import datetime, timezone
from typing import Any


class ReportGenerator:
    """DFD 8.0: Generates downloadable detailed emotion & engagement reports."""

    def __init__(self, reports_dir: str) -> None:
        self.reports_dir = reports_dir
        os.makedirs(self.reports_dir, exist_ok=True)

    def generate_html_report(self, result: dict[str, Any]) -> tuple[str, str]:
        """Write an HTML report for the completed analysis and return (report_id, report_path)."""
        analysis_id = result["analysis_id"]
        report_id = f"rep_{analysis_id}"
        report_path = os.path.join(self.reports_dir, f"{report_id}.html")

        va = result["video_analysis"]
        aa = result["audio_analysis"]
        ta = result["text_analysis"]
        fr = result["fusion_result"]
        mood = fr["mood"]
        eng = fr["engagement"]
        exp = fr["explanation"]
        contrib = fr["modality_contributions"]
        generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

        emotion_rows = "".join(
            f"<tr><td>{html.escape(k.title())}</td><td>{v}%</td></tr>"
            for k, v in mood["emotion_distribution"].items()
        )
        drivers_html = "".join(f"<li>{html.escape(d)}</li>" for d in eng["drivers"])
        insights_html = "".join(
            f"<li>{html.escape(i)}</li>" for i in eng.get("performance_insights", [])
        )

        doc = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>ReelXtract Report #{html.escape(analysis_id)}</title>
  <style>
    body {{ font-family: Inter, system-ui, sans-serif; background: #0b0c10; color: #f4f4f5; margin: 0; padding: 36px 20px; line-height: 1.6; }}
    .wrap {{ max-width: 880px; margin: 0 auto; }}
    h1, h2, h3 {{ margin: 0 0 12px; letter-spacing: -0.02em; }}
    .muted {{ color: #8b8f9a; font-size: 14px; }}
    .accent {{ color: #f2a65a; }}
    .card {{ background: #12141b; border: 1px solid rgba(244,244,245,0.1); border-radius: 12px; padding: 20px; margin-top: 20px; }}
    .grid {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }}
    table {{ width: 100%; border-collapse: collapse; margin-top: 8px; }}
    td, th {{ padding: 8px 6px; border-bottom: 1px solid rgba(244,244,245,0.08); text-align: left; font-size: 14px; }}
    @media (max-width: 640px) {{ .grid {{ grid-template-columns: 1fr; }} }}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="muted">ReelXtract Multimodal Emotion &amp; Engagement Report · {generated_at}</div>
    <h1>{html.escape(result["filename"])} <span class="accent">({html.escape(mood["mood_label"])})</span></h1>
    <p class="muted">Analysis ID: {html.escape(analysis_id)} · Fusion Method: {html.escape(fr.get("fusion_method", "hybrid"))} · Processed in {result["processing_time_seconds"]}s</p>

    <div class="card">
      <h2>Executive Summary</h2>
      <p>{html.escape(exp["summary"])}</p>
      <p class="muted">{html.escape(exp["consistency_note"])}</p>
    </div>

    <div class="grid">
      <div class="card">
        <h3>Multimodal Fusion &amp; Sentiment</h3>
        <table>
          <tr><td>Dominant Emotion</td><td><strong>{html.escape(mood["dominant_mood"].title())} ({mood["dominant_percentage"]}%)</strong></td></tr>
          <tr><td>Secondary Emotion</td><td>{html.escape(mood["secondary_mood"].title())} ({mood["secondary_percentage"]}%)</td></tr>
          <tr><td>Emotion Intensity</td><td>{mood["intensity"]}/100 ({html.escape(mood["intensity_label"])})</td></tr>
          <tr><td>Sentiment Polarity</td><td>{html.escape(mood["sentiment_label"])} ({mood["sentiment_polarity"]})</td></tr>
          <tr><td>Modality Weights</td><td>Video {contrib["video"]}% · Audio {contrib["audio"]}% · Text {contrib["text"]}%</td></tr>
        </table>
      </div>

      <div class="card">
        <h3>Engagement &amp; Virality Prediction</h3>
        <table>
          <tr><td>Engagement Score</td><td><strong class="accent">{eng["engagement_score"]}/100</strong></td></tr>
          <tr><td>Virality Score</td><td>{eng.get("virality_score", eng["engagement_score"])}/100 ({html.escape(eng["virality_potential"])})</td></tr>
          <tr><td>Like Probability</td><td>{eng["likes_likelihood"]}%</td></tr>
          <tr><td>Share Probability</td><td>{eng["shares_likelihood"]}%</td></tr>
          <tr><td>Comment Probability</td><td>{eng["comments_likelihood"]}%</td></tr>
        </table>
      </div>
    </div>

    <div class="grid">
      <div class="card">
        <h3>Fused Emotion Distribution</h3>
        <table>{emotion_rows}</table>
      </div>
      <div class="card">
        <h3>Modality Breakdown</h3>
        <table>
          <tr><td>Video (3.0)</td><td>{html.escape(va["facial_emotions"]["dominant_emotion"].title())} · {va["info"]["frames_analyzed"]} frames · {va["facial_emotions"]["faces_detected"]} faces</td></tr>
          <tr><td>Audio (4.0)</td><td>{html.escape(aa["dominant_emotion"].title())} · {aa["bpm"]} BPM · {aa["pitch"]} Hz</td></tr>
          <tr><td>Text (5.0)</td><td>{html.escape(ta["sentiment"]["label"].title())} ({ta["sentiment"]["polarity"]}) · {html.escape(ta["dominant_emotion"].title())}</td></tr>
        </table>
        <h3 style="margin-top:16px;">Drivers &amp; Insights</h3>
        <ul>{drivers_html}{insights_html}</ul>
      </div>
    </div>
  </div>
</body>
</html>
"""
        with open(report_path, "w", encoding="utf-8") as f:
            f.write(doc)
        return report_id, report_path
