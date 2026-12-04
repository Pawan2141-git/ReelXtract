import React, { Suspense, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowDownRight, LogOut, Moon, Sun, User } from 'lucide-react';
import ReelCoreSvgFallback from './components/ReelCoreSvgFallback';
import type { ScrollStateRef } from './components/ReelCoreCanvas';
import { AnalyzerWorkspace } from './components/AnalyzerWorkspace';
import { LoginPage } from './components/LoginPage';
import { SocialWatermarkBg } from './components/SocialWatermarkBg';

const ReelCoreCanvas = React.lazy(() => import('./components/ReelCoreCanvas'));

gsap.registerPlugin(ScrollTrigger);

function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

export function App() {
  const storyContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollStateRef = useRef<ScrollStateRef>({ progress: 0, mouseX: 0, mouseY: 0 });
  const [webglReady, setWebglReady] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [authUser, setAuthUser] = useState<{ id: number; name: string; email: string } | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const token =
      localStorage.getItem('reelxtract_token') || sessionStorage.getItem('reelxtract_token');
    if (!token) {
      if (window.location.pathname !== '/login') {
        window.location.replace('/login');
        return;
      }
      setAuthChecked(true);
      return;
    }

    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error('Unauthorized');
        return res.json();
      })
      .then((user) => {
        if (!active) return;
        setAuthUser(user);
        if (window.location.pathname === '/login') {
          window.history.replaceState({}, '', '/');
        }
        setAuthChecked(true);
      })
      .catch(() => {
        if (!active) return;
        localStorage.removeItem('reelxtract_token');
        localStorage.removeItem('reelxtract_user');
        sessionStorage.removeItem('reelxtract_token');
        sessionStorage.removeItem('reelxtract_user');
        setAuthUser(null);
        if (window.location.pathname !== '/login') {
          window.location.replace('/login');
          return;
        }
        setAuthChecked(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('reelxtract_token');
    localStorage.removeItem('reelxtract_user');
    sessionStorage.removeItem('reelxtract_token');
    sessionStorage.removeItem('reelxtract_user');
    setAuthUser(null);
    window.location.replace('/login');
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    setWebglReady(isWebGLAvailable());
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onMqChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onMqChange);

    const onMouseMove = (e: MouseEvent) => {
      scrollStateRef.current.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      scrollStateRef.current.mouseY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    return () => {
      mq.removeEventListener('change', onMqChange);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, []);

  useEffect(() => {
    if (!authChecked || !authUser || reducedMotion || !storyContainerRef.current) {
      scrollStateRef.current.progress = 0;
      return;
    }

    const trigger = ScrollTrigger.create({
      trigger: storyContainerRef.current,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 1,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        scrollStateRef.current.progress = self.progress;
      },
    });
    ScrollTrigger.refresh();

    return () => {
      trigger.kill();
    };
  }, [reducedMotion, authChecked, authUser]);

  const scrollToWorkspace = () => {
    document.getElementById('workspace')?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  if (!authChecked) {
    return (
      <>
        <div className="pastel-backdrop" aria-hidden="true" />
        <SocialWatermarkBg />
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--muted)',
            fontFamily: 'var(--font-body)',
          }}
        >
          Verifying session...
        </div>
      </>
    );
  }

  if (!authUser || window.location.pathname === '/login') {
    return (
      <>
        <div className="pastel-backdrop" aria-hidden="true" />
        <SocialWatermarkBg />
        <LoginPage
          theme={theme}
          reducedMotion={reducedMotion}
          webglReady={webglReady}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          onAuthSuccess={(user) => {
            setAuthUser(user);
          }}
        />
      </>
    );
  }

  return (
    <>
      <div className="pastel-backdrop" aria-hidden="true" />
      <SocialWatermarkBg />

      <div className="canvas-stage" aria-hidden="true">
        {webglReady ? (
          <Suspense fallback={<ReelCoreSvgFallback />}>
            <ReelCoreCanvas
              scrollRef={scrollStateRef}
              reducedMotion={reducedMotion}
              theme={theme}
            />
          </Suspense>
        ) : (
          <ReelCoreSvgFallback />
        )}
      </div>

      <header className="topbar">
        <div className="container topbar-inner">
          <a href="#top" className="brand">
            <span className="brand-mark" />
            <span>ReelXtract</span>
            <span className="brand-tag">Multimodal AI</span>
          </a>
          <nav className="nav-links">
            <a href="#modalities" className="hide-mobile">
              Modalities
            </a>
            <a href="#architecture" className="hide-mobile">
              Architecture
            </a>
            <a href="#specs" className="hide-mobile">
              Specs
            </a>
            <button
              type="button"
              className="theme-toggle"
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            {authUser && (
              <span
                className="hide-mobile"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.84rem',
                  color: 'var(--text)',
                  fontWeight: 500,
                }}
              >
                <User size={14} /> {authUser.name}
              </span>
            )}
            <button type="button" className="nav-cta" onClick={scrollToWorkspace}>
              Analyze Reel
            </button>
            {authUser && (
              <button
                type="button"
                className="nav-cta"
                onClick={handleLogout}
                title="Log out"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <LogOut size={14} /> Logout
              </button>
            )}
          </nav>
        </div>
      </header>

      <main id="top" className="page-shell">
        <div ref={storyContainerRef}>
          {/* 0%: Hero */}
          <section className="story-band story-band--hero">
            <div className="container story-grid">
              <div className="story-copy">
                <div className="eyebrow">Multimodal Reel Intelligence</div>
                <h1 className="hero-title">
                  Decode the <span className="accent-text">emotion</span> behind every reel.
                </h1>
                <p className="lead">
                  Views and likes count reach, never feeling. ReelXtract fuses computer vision,
                  audio signal processing, and NLP into one explainable prediction.
                </p>
                <div className="hero-actions">
                  <button type="button" className="btn-primary" onClick={scrollToWorkspace}>
                    Analyze a Reel <ArrowDownRight size={18} />
                  </button>
                  <a href="#architecture" className="btn-secondary">
                    See How It Works
                  </a>
                </div>
              </div>
              <div className="story-spacer" aria-hidden="true" />
            </div>
          </section>

          {/* 25%: Vision & Audio Extraction */}
          <section id="modalities" className="story-band">
            <div className="container story-grid">
              <div className="story-spacer" aria-hidden="true" />
              <div className="story-copy story-copy--right">
                <div className="eyebrow">01 · Signal Extraction</div>
                <h2 className="section-title">Sight and sound read in parallel.</h2>
                <p className="lead">
                  Sampled video frames detect facial expressions, color warmth, and motion pace
                  while acoustic processing extracts pitch, tempo, RMS energy, and MFCC texture.
                </p>
              </div>
            </div>
          </section>

          {/* 50%: Exploded View */}
          <section id="architecture" className="story-band story-band--exploded">
            <div className="container" style={{ display: 'flex', flexDirection: 'column', minHeight: '88vh' }}>
              <div className="exploded-header">
                <div className="eyebrow" style={{ justifyContent: 'center' }}>
                  02 · Multimodal Architecture
                </div>
                <h2 className="section-title">Four layers. One clear verdict.</h2>
              </div>

              <div className="exploded-labels">
                <div className="exploded-label">
                  <span className="exploded-label-tag">video</span>
                  <div className="exploded-label-desc">
                    Facial expressions, brightness, color tone, and frame motion timeline.
                  </div>
                </div>
                <div className="exploded-label">
                  <span className="exploded-label-tag">audio</span>
                  <div className="exploded-label-desc">
                    Speech and music cues via BPM, pitch, spectral centroid, and MFCCs.
                  </div>
                </div>
                <div className="exploded-label">
                  <span className="exploded-label-tag">text</span>
                  <div className="exploded-label-desc">
                    On-screen OCR and caption NLP sentiment polarity and keywords.
                  </div>
                </div>
                <div className="exploded-label">
                  <span className="exploded-label-tag">fusion</span>
                  <div className="exploded-label-desc">
                    Adaptive weighted ensemble producing mood, virality, and XAI attribution.
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 75%: Explainability & Virality */}
          <section className="story-band">
            <div className="container story-grid">
              <div className="story-copy">
                <div className="eyebrow">03 · Explainable Output</div>
                <h2 className="section-title">Transparent attribution, never a black box.</h2>
                <p className="lead">
                  Every prediction reveals exact modality weights, cross-modal agreement, and the
                  emotional drivers behind predicted likes, shares, and comments.
                </p>
              </div>
              <div className="story-spacer" aria-hidden="true" />
            </div>
          </section>

          {/* Specs section (two columns) */}
          <section id="specs" className="specs-section">
            <div className="container">
              <div className="eyebrow">System Specifications</div>
              <h2 className="section-title" style={{ marginBottom: '28px' }}>
                Engineered for Short-Form Media
              </h2>
              <div className="specs-columns">
                <div className="specs-col">
                  <h3>Modality Pipeline</h3>
                  <div className="spec-row">
                    <span>Computer Vision</span>
                    <span>OpenCV · Facial &amp; Motion Cues</span>
                  </div>
                  <div className="spec-row">
                    <span>Audio Signal</span>
                    <span>SoundFile &amp; SciPy · BPM, Pitch, Energy, MFCCs</span>
                  </div>
                  <div className="spec-row">
                    <span>Text &amp; OCR</span>
                    <span>VADER Sentiment · Tesseract OCR</span>
                  </div>
                  <div className="spec-row">
                    <span>Formats Supported</span>
                    <span>MP4, AVI, MOV, MKV, WebM (100 MB)</span>
                  </div>
                </div>
                <div className="specs-col">
                  <h3>Output Intelligence</h3>
                  <div className="spec-row">
                    <span>Emotion Classes</span>
                    <span>Happy, Sad, Angry, Surprise, Fear, Disgust, Neutral</span>
                  </div>
                  <div className="spec-row">
                    <span>Fusion Strategy</span>
                    <span>Adaptive Weighted Ensemble (40 / 35 / 25)</span>
                  </div>
                  <div className="spec-row">
                    <span>Engagement Metrics</span>
                    <span>Score, Virality, Likes / Shares / Comments</span>
                  </div>
                  <div className="spec-row">
                    <span>Backend &amp; Storage</span>
                    <span>FastAPI · SQLite + JSON Persistence</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 100%: Closing beat */}
          <section className="story-band" style={{ minHeight: '62vh' }}>
            <div className="container" style={{ textAlign: 'center', maxWidth: '620px' }}>
              <div className="eyebrow" style={{ justifyContent: 'center' }}>
                Ready to Inspect
              </div>
              <h2 className="section-title">Measure the feeling, not just the click.</h2>
              <p className="lead" style={{ margin: '0 auto 28px' }}>
                Drop a reel into the studio below to run the live multimodal pipeline.
              </p>
              <button type="button" className="btn-primary" onClick={scrollToWorkspace}>
                Open Reel Studio <ArrowDownRight size={18} />
              </button>
            </div>
          </section>
        </div>

        {/* Interactive ReelXtract Upload + Dashboard */}
        <AnalyzerWorkspace theme={theme} />
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <span>ReelXtract · Multimodal Reel Mood &amp; Engagement Predictor</span>
          <span>FastAPI · OpenCV · SciPy · Three.js</span>
        </div>
      </footer>
    </>
  );
}

export default App;
