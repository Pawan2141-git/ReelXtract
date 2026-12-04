import React, { Suspense, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Moon, Sparkles, Sun } from 'lucide-react';

const Panda3DCanvas = React.lazy(() => import('./Panda3DCanvas'));

interface LoginPageProps {
  theme: 'light' | 'dark';
  reducedMotion: boolean;
  webglReady: boolean;
  onToggleTheme: () => void;
  onAuthSuccess: (user: { id: number; name: string; email: string }) => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const LoginPage: React.FC<LoginPageProps> = ({
  theme,
  reducedMotion,
  webglReady,
  onToggleTheme,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [agreeTerms, setAgreeTerms] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [shake, setShake] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(
    null
  );

  const [touched, setTouched] = useState({
    name: false,
    email: false,
    password: false,
    confirm: false,
    terms: false,
  });

  const showToast = (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ msg, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3200);
  };

  const triggerShake = () => {
    setShake(false);
    window.requestAnimationFrame(() => setShake(true));
  };

  const getStrength = (pw: string) => {
    let score = 0;
    if (pw.length >= 8) score += 1;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
    if (/\d/.test(pw)) score += 1;
    if (/[^A-Za-z0-9]/.test(pw) && pw.length >= 10) score += 1;
    const labels = ['—', 'Weak', 'Fair', 'Good', 'Strong'];
    const colors = ['transparent', '#ef4444', '#f59e0b', '#eab308', '#22c55e'];
    return { score, label: pw ? labels[score] : '—', color: colors[score] };
  };

  const strength = getStrength(password);

  const nameError =
    mode === 'signup' && fullName.trim().length < 2
      ? 'Please enter your full name.'
      : '';
  const emailError = !EMAIL_REGEX.test(email.trim())
    ? 'Enter a valid email address.'
    : '';
  const passwordError =
    password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)
      ? 'Use at least 8 characters with 1 letter and 1 number.'
      : '';
  const confirmError =
    mode === 'signup' && (!confirmPassword || confirmPassword !== password)
      ? 'Passwords do not match.'
      : '';
  const termsError =
    mode === 'signup' && !agreeTerms
      ? 'Please agree to the Terms of Use and Privacy Policy.'
      : '';

  const isFormValid =
    !nameError && !emailError && !passwordError && !confirmError && !termsError;

  const switchMode = (nextMode: 'login' | 'signup') => {
    setMode(nextMode);
    setTouched({ name: false, email: false, password: false, confirm: false, terms: false });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setTouched({ name: true, email: true, password: true, confirm: true, terms: true });
    if (!isFormValid) {
      triggerShake();
      return;
    }

    setIsSubmitting(true);
    const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
    const useRemember = mode === 'login' ? rememberMe : true;
    const payload =
      mode === 'login'
        ? { email: email.trim(), password, remember_me: useRemember }
        : { name: fullName.trim(), email: email.trim(), password, remember_me: true };

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.detail || 'Authentication failed.');
      }

      localStorage.removeItem('reelxtract_token');
      localStorage.removeItem('reelxtract_user');
      sessionStorage.removeItem('reelxtract_token');
      sessionStorage.removeItem('reelxtract_user');

      const storage = useRemember ? localStorage : sessionStorage;
      storage.setItem('reelxtract_token', body.access_token);
      storage.setItem('reelxtract_user', JSON.stringify(body.user));

      showToast(
        mode === 'login' ? 'Welcome back! Opening ReelXtract…' : 'Account created! Opening ReelXtract…',
        'success'
      );
      window.setTimeout(() => {
        window.history.pushState({}, '', '/');
        onAuthSuccess(body.user);
      }, 450);
    } catch (err) {
      triggerShake();
      showToast(err instanceof Error ? err.message : 'Unable to sign in.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-stage">
      {toast && (
        <div
          className={`login-toast login-toast--${toast.type}`}
          role="status"
          aria-live="polite"
        >
          {toast.msg}
        </div>
      )}

      <div className="login-duo">
        {/* Left Mascot Showcase Card (Same Light/Instagram-Gradient Website Theme) */}
        <section className="panel login-mascot-card" aria-label="ReelXtract 3D Mascot">
          <div className="login-mascot-top">
            <span className="brand">
              <span className="brand-mark" />
              <span>ReelXtract</span>
              <span className="brand-tag">AI v1.0</span>
            </span>
            <span className="hi-bubble">
              <Sparkles size={14} /> Hii! Ready to analyze?
            </span>
          </div>

          <div className="login-panda-canvas">
            {webglReady ? (
              <Suspense
                fallback={
                  <div className="panda-fallback">
                    <Sparkles size={28} color="#e1306c" />
                  </div>
                }
              >
                <Panda3DCanvas reducedMotion={reducedMotion} theme={theme} />
              </Suspense>
            ) : (
              <div className="panda-fallback">
                <Sparkles size={28} color="#e1306c" />
              </div>
            )}
          </div>

          <div className="login-mascot-copy">
            <h2 style={{ fontSize: '1.65rem', marginBottom: '8px' }}>
              Decode the <span className="accent-text">emotion</span> behind every reel.
            </h2>
            <p style={{ fontSize: '0.92rem', color: 'var(--muted)' }}>
              Computer vision, audio signal DSP, and NLP combined into one explainable virality
              verdict.
            </p>
          </div>
        </section>

        {/* Right Clean Auth Card */}
        <section
          className={`panel login-form-card ${shake ? 'is-shaking' : ''}`}
          onAnimationEnd={() => setShake(false)}
          aria-label="Authentication"
        >
          <div className="login-card-topbar">
            <button
              type="button"
              className="login-icon-btn"
              aria-label="Back to sign in"
              onClick={() => switchMode('login')}
            >
              <ArrowLeft size={18} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span className="brand-tag mobile-only-tag">ReelXtract</span>
              <button
                type="button"
                className="theme-toggle"
                aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
                onClick={onToggleTheme}
              >
                {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
              </button>
            </div>
          </div>

          <h1 style={{ fontSize: '1.85rem', fontWeight: 700, marginBottom: '6px' }}>
            {mode === 'login' ? (
              <>
                Log <span className="accent-text">in</span>
              </>
            ) : (
              <>
                Create <span className="accent-text">account</span>
              </>
            )}
          </h1>
          <p style={{ fontSize: '0.88rem', color: 'var(--muted)', marginBottom: '20px' }}>
            {mode === 'login'
              ? 'By logging in, you agree to our Terms of Use.'
              : 'Start decoding emotions in your reels in seconds.'}
          </p>

          <form className="login-form" onSubmit={handleSubmit} noValidate>
            {mode === 'signup' && (
              <div className="login-field">
                <label htmlFor="login-fullname">Full name</label>
                <input
                  id="login-fullname"
                  type="text"
                  className="login-input"
                  placeholder="Alex Rivera"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                  aria-invalid={touched.name && Boolean(nameError)}
                />
                {touched.name && nameError && (
                  <div className="login-error" aria-live="polite">
                    {nameError}
                  </div>
                )}
              </div>
            )}

            <div className="login-field">
              <label htmlFor="login-email">Email</label>
              <input
                id="login-email"
                type="email"
                className="login-input"
                placeholder="Your email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                aria-invalid={touched.email && Boolean(emailError)}
              />
              {touched.email && emailError && (
                <div className="login-error" aria-live="polite">
                  {emailError}
                </div>
              )}
            </div>

            <div className="login-field">
              <label htmlFor="login-password">Password</label>
              <div className="login-pw-wrap">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="login-input"
                  style={{ paddingRight: '44px' }}
                  placeholder="Your password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                  aria-invalid={touched.password && Boolean(passwordError)}
                />
                <button
                  type="button"
                  className="login-eye-btn"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((s) => !s)}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {touched.password && passwordError && (
                <div className="login-error" aria-live="polite">
                  {passwordError}
                </div>
              )}

              {mode === 'signup' && (
                <div className="login-strength">
                  <div className="login-strength-bars">
                    {[1, 2, 3, 4].map((step) => (
                      <span
                        key={step}
                        style={{
                          background:
                            password && step <= strength.score ? strength.color : 'var(--border)',
                        }}
                      />
                    ))}
                  </div>
                  <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                    Strength: {strength.label}
                  </span>
                </div>
              )}
            </div>

            {mode === 'signup' && (
              <div className="login-field">
                <label htmlFor="login-confirm">Confirm password</label>
                <div className="login-pw-wrap">
                  <input
                    id="login-confirm"
                    type={showConfirm ? 'text' : 'password'}
                    className="login-input"
                    style={{ paddingRight: '44px' }}
                    placeholder="Confirm password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, confirm: true }))}
                    aria-invalid={touched.confirm && Boolean(confirmError)}
                  />
                  <button
                    type="button"
                    className="login-eye-btn"
                    aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    onClick={() => setShowConfirm((s) => !s)}
                  >
                    {showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                {touched.confirm && confirmError && (
                  <div className="login-error" aria-live="polite">
                    {confirmError}
                  </div>
                )}
              </div>
            )}

            {mode === 'login' ? (
              <div className="login-options-row">
                <label className="login-check-label">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  className="login-text-btn"
                  onClick={() => showToast('Password reset link feature coming soon', 'info')}
                >
                  Forgot password?
                </button>
              </div>
            ) : (
              <div className="login-field">
                <label className="login-check-label">
                  <input
                    type="checkbox"
                    checked={agreeTerms}
                    onChange={(e) => {
                      setAgreeTerms(e.target.checked);
                      setTouched((t) => ({ ...t, terms: true }));
                    }}
                  />
                  <span>I agree to the Terms of Use and Privacy Policy</span>
                </label>
                {touched.terms && termsError && (
                  <div className="login-error" aria-live="polite">
                    {termsError}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              className="btn-primary"
              style={{ width: '100%', marginTop: '4px' }}
              disabled={!isFormValid || isSubmitting}
            >
              {isSubmitting
                ? mode === 'login'
                  ? 'Logging in…'
                  : 'Creating account…'
                : mode === 'login'
                ? 'Connect'
                : 'Create account'}
            </button>
          </form>

          <div className="login-or-divider">
            <span>Or</span>
          </div>

          <div className="login-social-stack">
            <button
              type="button"
              className="login-social-btn"
              onClick={() => showToast('Google OAuth integration coming soon', 'info')}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
              <span>Sign in with Google</span>
            </button>

            <button
              type="button"
              className="login-social-btn"
              onClick={() => showToast('Facebook OAuth integration coming soon', 'info')}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="11" fill="#1877F2" />
                <path
                  d="M13.6 19.5v-6.7h2.2l.35-2.6H13.6V8.6c0-.76.22-1.28 1.32-1.28h1.36V5.02c-.24-.03-1.05-.1-1.99-.1-1.98 0-3.33 1.2-3.33 3.42v1.86H8.75v2.6h2.21v6.7h2.64Z"
                  fill="#FFFFFF"
                />
              </svg>
              <span>Sign in with Facebook</span>
            </button>
          </div>

          <div className="login-switch-footer">
            <span>{mode === 'login' ? 'New to ReelXtract?' : 'Already have an account?'}</span>
            <button
              type="button"
              className="login-accent-btn"
              onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
            >
              {mode === 'login' ? 'Create an account' : 'Log in'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};

export default LoginPage;
