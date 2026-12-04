/* ==========================================================================
   ReelXtract Login Controller (Validation, Mock Handlers & 3D Panda Wiring)
   ========================================================================== */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STORAGE_KEY = 'reelxtract_user';
const TOKEN_KEY = 'reelxtract_token';
const IS_FILE_PROTOCOL = window.location.protocol === 'file:';

const CHECK_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
const INFO_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>';
const ERROR_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" x2="9" y1="9" y2="15"/><line x1="9" x2="15" y1="9" y2="15"/></svg>';

const formCard = document.getElementById('formCard');
const loginView = document.getElementById('loginView');
const alreadyLoggedView = document.getElementById('alreadyLoggedView');
const loggedInUserLabel = document.getElementById('loggedInUserLabel');

const backBtn = document.getElementById('backBtn');
const loginForm = document.getElementById('loginForm');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const eyeToggleBtn = document.getElementById('eyeToggleBtn');
const rememberCheckbox = document.getElementById('rememberMe');
const forgotPasswordBtn = document.getElementById('forgotPasswordBtn');
const termsLink = document.getElementById('termsLink');

const emailError = document.getElementById('emailError');
const passwordError = document.getElementById('passwordError');
const formAuthError = document.getElementById('formAuthError');

const connectBtn = document.getElementById('connectBtn');
const connectSpinner = document.getElementById('connectSpinner');
const connectLabel = document.getElementById('connectLabel');

const googleBtn = document.getElementById('googleBtn');
const facebookBtn = document.getElementById('facebookBtn');
const continueBtn = document.getElementById('continueBtn');
const logoutBtn = document.getElementById('logoutBtn');

const toastEl = document.getElementById('toast');
const toastIcon = document.getElementById('toastIcon');
const toastText = document.getElementById('toastText');

const pandaCanvas = document.getElementById('pandaCanvas');
const pandaLoader = document.getElementById('pandaLoader');
const speechBubble = document.getElementById('speechBubble');
const speechBubbleText = document.getElementById('speechBubbleText');
const pandaLiveRegion = document.getElementById('pandaLiveRegion');

const devToggleBtn = document.getElementById('devToggleBtn');
const devPanel = document.getElementById('devPanel');

const shownErrors = { email: false, password: false };
let isSubmitting = false;
let wasFormValid = false;
let shouldRedirectAfterGreet = false;
let toastTimer = null;
let panda = null;

function showToast(message, type = 'info') {
  toastIcon.innerHTML =
    type === 'success' ? CHECK_ICON : type === 'error' ? ERROR_ICON : INFO_ICON;
  toastText.textContent = message;
  toastEl.className = `toast is-visible toast-${type}`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3000);
}

function setBubbleText(text) {
  if (!text) {
    speechBubble.classList.remove('is-visible');
    pandaLiveRegion.textContent = '';
    return;
  }
  speechBubbleText.textContent = text;
  speechBubble.classList.add('is-visible');
  pandaLiveRegion.textContent = text;
}

function shakeFormCard() {
  formCard.classList.remove('is-shaking');
  void formCard.offsetWidth;
  formCard.classList.add('is-shaking');
}

function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

function getStoredUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearStoredSession() {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}

function saveStoredSession(user, token, remember) {
  clearStoredSession();
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem(STORAGE_KEY, JSON.stringify(user));
  if (token) {
    storage.setItem(TOKEN_KEY, token);
  }
}

function redirectToDashboard() {
  if (IS_FILE_PROTOCOL) {
    console.log('[Mock Redirect] Greet sequence complete -> redirect to /');
    showToast('Preview mode: login complete (start server for /)', 'success');
    return;
  }
  window.location.assign('/');
}

async function verifyStoredSession() {
  const user = getStoredUser();
  if (IS_FILE_PROTOCOL) {
    return user;
  }
  const token = getStoredToken();
  if (!token) {
    clearStoredSession();
    return null;
  }
  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      clearStoredSession();
      return null;
    }
    const serverUser = await res.json();
    const targetStorage = localStorage.getItem(TOKEN_KEY) ? localStorage : sessionStorage;
    targetStorage.setItem(STORAGE_KEY, JSON.stringify(serverUser));
    return serverUser;
  } catch {
    return null;
  }
}

function showAlreadyLoggedInUI(user) {
  loginView.classList.add('is-hidden');
  alreadyLoggedView.classList.remove('is-hidden');
  loggedInUserLabel.textContent = user?.name || user?.email || 'Creator';
}

function showLoginFormUI() {
  alreadyLoggedView.classList.add('is-hidden');
  loginView.classList.remove('is-hidden');
}

function validateForm(forceShow = false) {
  let firstInvalid = null;

  const emailOk = EMAIL_REGEX.test(emailInput.value.trim());
  if (!emailOk) {
    firstInvalid = emailInput;
    if (shownErrors.email || forceShow) {
      emailError.textContent = 'Enter a valid email address.';
      emailInput.setAttribute('aria-invalid', 'true');
    } else {
      emailError.textContent = '';
      emailInput.setAttribute('aria-invalid', 'false');
    }
  } else {
    emailError.textContent = '';
    emailInput.setAttribute('aria-invalid', 'false');
  }

  const pwOk = passwordInput.value.length >= 8;
  if (!pwOk) {
    if (!firstInvalid) firstInvalid = passwordInput;
    if (shownErrors.password || forceShow) {
      passwordError.textContent = 'Password must be at least 8 characters.';
      passwordInput.setAttribute('aria-invalid', 'true');
    } else {
      passwordError.textContent = '';
      passwordInput.setAttribute('aria-invalid', 'false');
    }
  } else {
    passwordError.textContent = '';
    passwordInput.setAttribute('aria-invalid', 'false');
  }

  const isValid = emailOk && pwOk;
  connectBtn.disabled = !isValid || isSubmitting;

  if (isValid && !wasFormValid && panda) {
    panda.happyHop();
  }
  wasFormValid = isValid;

  return { isValid, firstInvalid };
}

function deriveNameFromEmail(email) {
  const local = email.split('@')[0] || 'Creator';
  const clean = local.replace(/[._-]+/g, ' ').trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

// TODO: Replace mock OAuth handlers with real Google & Facebook OAuth 2.0 endpoints
function handleGoogleLogin() {
  showToast('Google sign-in integration coming soon', 'info');
}

function handleFacebookLogin() {
  showToast('Facebook sign-in integration coming soon', 'info');
}

/* ---- Form & Input Event Listeners ---- */
backBtn.addEventListener('click', () => {
  window.history.back();
});

emailInput.addEventListener('focus', () => {
  if (panda) {
    panda.coverEyes(false);
    panda.lookAt(0.5, -0.15);
  }
});

emailInput.addEventListener('input', () => {
  formAuthError.textContent = '';
  validateForm(false);
  if (panda) {
    const progress = Math.min(1, emailInput.value.length / 26);
    panda.lookAt(0.25 + progress * 0.65, -0.15);
  }
});

emailInput.addEventListener('blur', () => {
  shownErrors.email = true;
  validateForm(false);
  if (panda) panda.lookAt(0, 0);
});

passwordInput.addEventListener('focus', () => {
  if (panda) {
    panda.coverEyes(true);
    panda.peek(passwordInput.type === 'text');
  }
});

passwordInput.addEventListener('input', () => {
  formAuthError.textContent = '';
  validateForm(false);
});

passwordInput.addEventListener('blur', () => {
  shownErrors.password = true;
  validateForm(false);
  if (panda) panda.coverEyes(false);
});

eyeToggleBtn.addEventListener('click', () => {
  const showing = passwordInput.type === 'text';
  passwordInput.type = showing ? 'password' : 'text';
  eyeToggleBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  eyeToggleBtn.querySelector('.icon-eye').classList.toggle('is-hidden', !showing);
  eyeToggleBtn.querySelector('.icon-eye-off').classList.toggle('is-hidden', showing);
  if (panda && document.activeElement === passwordInput) {
    panda.peek(!showing);
  }
});

forgotPasswordBtn.addEventListener('click', () => {
  showToast('Password reset link coming soon', 'info');
});

termsLink.addEventListener('click', (e) => {
  e.preventDefault();
  showToast('Terms of Use preview', 'info');
});

googleBtn.addEventListener('click', handleGoogleLogin);
facebookBtn.addEventListener('click', handleFacebookLogin);

continueBtn.addEventListener('click', () => {
  if (!IS_FILE_PROTOCOL && !getStoredToken()) {
    clearStoredSession();
    showLoginFormUI();
    showToast('Session expired, please log in again.', 'error');
    return;
  }
  showToast('Redirecting to ReelXtract…', 'success');
  redirectToDashboard();
});

logoutBtn.addEventListener('click', () => {
  shouldRedirectAfterGreet = false;
  clearStoredSession();
  showLoginFormUI();
  if (panda) panda.play('idle');
  emailInput.focus();
  showToast('Logged out', 'info');
});

function finishLoginSuccess(user, token, remember) {
  const displayName = user?.name || deriveNameFromEmail(user?.email || 'Creator');
  saveStoredSession({ id: user?.id, name: displayName, email: user?.email }, token, remember);
  showToast(`Welcome, ${displayName}!`, 'success');

  if (panda) {
    shouldRedirectAfterGreet = true;
    panda.setUserName(displayName);
    panda.greetNewLogin();
    setTimeout(() => {
      if (shouldRedirectAfterGreet) {
        shouldRedirectAfterGreet = false;
        redirectToDashboard();
      }
    }, 5500);
  } else {
    setTimeout(redirectToDashboard, 400);
  }
  validateForm(false);
}

function failLoginWithMessage(message) {
  shakeFormCard();
  formAuthError.textContent = message;
  if (panda) panda.sad();
  validateForm(false);
}

async function authenticateWithBackend(emailVal, pwVal, userName, remember) {
  const loginRes = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: emailVal, password: pwVal, remember_me: remember }),
  });

  if (loginRes.ok) {
    return await loginRes.json();
  }

  // First-time user connecting from the single form: register automatically if email isn't taken
  if (loginRes.status === 401) {
    const regRes = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: userName,
        email: emailVal,
        password: pwVal,
        remember_me: remember,
      }),
    });

    if (regRes.ok) {
      return await regRes.json();
    }
    if (regRes.status === 409) {
      throw new Error('Invalid email or password.');
    }
    const regErr = await regRes.json().catch(() => ({}));
    throw new Error(regErr.detail || 'Could not create account.');
  }

  const loginErr = await loginRes.json().catch(() => ({}));
  throw new Error(loginErr.detail || 'Authentication failed.');
}

/* ---- Login Submit (Backend API with file:// preview fallback) ---- */
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (isSubmitting) return;

  shownErrors.email = true;
  shownErrors.password = true;
  formAuthError.textContent = '';
  const { isValid, firstInvalid } = validateForm(true);

  if (!isValid) {
    shakeFormCard();
    if (firstInvalid) firstInvalid.focus();
    return;
  }

  isSubmitting = true;
  connectBtn.disabled = true;
  connectSpinner.classList.remove('is-hidden');
  connectLabel.textContent = 'Connecting...';
  if (panda) panda.thinking(true);

  const emailVal = emailInput.value.trim();
  const pwVal = passwordInput.value;
  const userName = deriveNameFromEmail(emailVal);
  const remember = rememberCheckbox.checked;

  if (IS_FILE_PROTOCOL) {
    setTimeout(() => {
      isSubmitting = false;
      connectSpinner.classList.add('is-hidden');
      connectLabel.textContent = 'Connect';
      if (panda) panda.thinking(false);

      if (pwVal === 'wrong123') {
        failLoginWithMessage('Invalid email or password.');
        return;
      }
      finishLoginSuccess({ name: userName, email: emailVal }, null, remember);
    }, 1000);
    return;
  }

  try {
    const data = await authenticateWithBackend(emailVal, pwVal, userName, remember);
    isSubmitting = false;
    connectSpinner.classList.add('is-hidden');
    connectLabel.textContent = 'Connect';
    if (panda) panda.thinking(false);
    finishLoginSuccess(data.user || { name: userName, email: emailVal }, data.access_token, remember);
  } catch (err) {
    isSubmitting = false;
    connectSpinner.classList.add('is-hidden');
    connectLabel.textContent = 'Connect';
    if (panda) panda.thinking(false);
    failLoginWithMessage(err?.message || 'Unable to connect right now.');
  }
});

/* ---- Hidden Dev Panel Controls ---- */
devToggleBtn.addEventListener('click', () => {
  devPanel.classList.toggle('is-hidden');
});

document.addEventListener('keydown', (e) => {
  if (
    e.key.toLowerCase() === 'd' &&
    document.activeElement?.tagName !== 'INPUT' &&
    document.activeElement?.tagName !== 'TEXTAREA'
  ) {
    devPanel.classList.toggle('is-hidden');
  }
});

devPanel.addEventListener('click', (e) => {
  const btn = e.target.closest('.dev-state-btn');
  if (!btn || !panda) return;
  const targetState = btn.getAttribute('data-state');
  if (targetState === 'idle') panda.play('idle');
  if (targetState === 'greet') {
    shouldRedirectAfterGreet = false;
    panda.setUserName(emailInput.value.trim() ? deriveNameFromEmail(emailInput.value.trim()) : 'Alex');
    panda.greetNewLogin();
  }
  if (targetState === 'namaste') {
    panda.setUserName(emailInput.value.trim() ? deriveNameFromEmail(emailInput.value.trim()) : 'Alex');
    panda.namasteWelcome();
  }
  if (targetState === 'sad') panda.sad();
  if (targetState === 'thinking') panda.thinking(true);
});

/* ---- Mouse Cursor Tracking for Idle Head Follow ---- */
window.addEventListener(
  'mousemove',
  (e) => {
    if (!panda || document.activeElement === emailInput || document.activeElement === passwordInput) {
      return;
    }
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = (e.clientY / window.innerHeight) * 2 - 1;
    panda.lookAt(nx, ny);
  },
  { passive: true }
);

/* ---- Lazy-Load 3D Panda Module ---- */
async function bootPanda() {
  const existingUser = await verifyStoredSession();
  if (existingUser) {
    showAlreadyLoggedInUI(existingUser);
  }

  try {
    const { Panda } = await import('./panda.js');
    panda = new Panda(pandaCanvas, {
      glbUrl: '/assets/panda.glb',
      onBubble: setBubbleText,
      onSequenceComplete: () => {
        if (shouldRedirectAfterGreet) {
          shouldRedirectAfterGreet = false;
          redirectToDashboard();
        }
      },
    });
    await panda.ready;
    pandaLoader.classList.add('is-ready');

    if (existingUser) {
      panda.setUserName(existingUser.name || deriveNameFromEmail(existingUser.email || 'Creator'));
      panda.namasteWelcome();
    } else {
      panda.play('idle');
    }
  } catch (err) {
    pandaLoader.classList.add('is-ready');
    console.warn('3D Panda failed to initialize:', err);
  }
}

window.addEventListener('beforeunload', () => {
  if (panda) panda.dispose();
});

validateForm(false);
bootPanda();
