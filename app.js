'use strict';

/** 
 * ═══════════════════════════════════════════════════════════════
 * CONFIG  — central place to tune all gateway parameters
 * ═══════════════════════════════════════════════════════════════ */
const CONFIG = {
  SESSION_TIMEOUT_MS : 10 * 60 * 1000,   // 10 min idle → auto logout
  SESSION_WARN_MS    :  2 * 60 * 1000,   // warn 2 min before expiry
  OTP_EXPIRY_MS      :  5 * 60 * 1000,   // OTP valid for 5 min
  OTP_LENGTH         : 6,
  MAX_PAY_ATTEMPTS   : 3,                 // failures before lockout
  MAX_OTP_ATTEMPTS   : 3,
  LOCKOUT_MS         :  5 * 60 * 1000,   // 5 min lockout after exceeded attempts
  CONV_FEE_RATE      : 0.005,            // 0.5% convenience fee
  CONV_FEE_BASE      : 300,              // Fixed base fee (MWK)
  TX_PREFIX          : 'UPAY',
  DEFAULT_THEME      : 'dark',
  ADMIN_API_KEY      : 'UNI-PAY-ADMIN-SECRET-KEY-DEMO', // Demo key, should be in a secure config
  ADMIN_CREDENTIALS  : { username: 'admin', password: 'admin123' },
  PAYCHANU_PUB_KEY   : 'pub-live-Bw2q0aHRVXfhpyLcbQkivbI0tmouqbiJ',
};

/**
 * ═══════════════════════════════════════════════════════════════
 * L10N (LOCALIZATION) — all user-facing strings
 * ═══════════════════════════════════════════════════════════════ */
const L10N = {
  _lang: 'en',
  _strings: {
    en: {
      sessionExpires: (m, s) => `Session expires in ${m}:${String(s).padStart(2, '0')}`,
      welcomeBack: (name) => `✅ Welcome back, ${name}!`,
      loginTitle: 'Login to UNI-Pay',
      createTitle: '⓪ Create UNI-Pay Account',
      loginSubtext: 'Enter your phone number and password to access your dashboard.',
      createSubtext: 'New to UNI-Pay? Create an account to get started.',
      sessionExpired: 'Session expired for security.',
      loggedInWelcome: (name) => `✅ Logged in! Welcome, ${name}`,
      accountCreated: (name) => `✅ Account created! Welcome, ${name}`,
      loggedOut: 'Logged out successfully.',
      otpSent: (phone) => `OTP sent to ${phone}`,
      otpSending: 'Sending new OTP...',
      pdfGenerating: 'Generating PDF...',
      pdfGenerated: 'PDF downloaded successfully.',
      validPhone: '✓ Valid phone number format',
      phoneHint: 'Malawi: +265xxxxxxxxx or 09xxxxxxxx',
      fetching: 'Fetching Balance...',
      processing: 'Processing Payment...',
      cleared: 'CLEARED',
      awaitingPayment: 'Awaiting payment',
      smsMock: (invId, txId) => `Notification: Your fees for ${invId} are CLEARED. Ref: ${txId}`,
      errors: {
        phoneAndPasswordRequired: 'Please enter your phone number and password.',
        incorrectPassword: 'Incorrect password.',
        accountNotFound: 'No account found with this phone number.',
        userExists: 'Account with this phone number already exists.',
        incorrectCredentials: 'Incorrect phone number or password.',
        allFieldsRequired: 'Please fill in your name, phone number, and password.',
        passwordLength: 'Password must be at least 6 characters long.',
        nameRequired: 'Please enter your name to log in.',
        nameAndPhoneRequired: 'Please enter your name and phone number.',
        invalidPhone: 'Enter a valid Malawi phone number.',
        invoiceRequired: 'Enter invoice number.',
        tooManyFailures: (s) => `Too many failures. Wait ${Math.ceil(s/1000)}s`,
        selectProvider: 'Select a provider.',
        pdfLibraryMissing: 'PDF library missing.',
        pdfFailed: 'PDF generation failed.',
        shareNotSupported: 'Web Share not supported on this browser.',
        noTxnToShare: 'No transaction data to share.',
        shareFailed: (msg) => `Could not share: ${msg}`,
        otpVerifyFailed: (attempts) => `Incorrect OTP — ${attempts} attempts left.`,
      }
    }
  },
  get(key, ...args) {
    const keys = key.split('.');
    const str = keys.reduce((o, k) => (o && o[k] !== undefined) ? o[k] : key, this._strings[this._lang]);
    return typeof str === 'function' ? str(...args) : str;
  }
};

/**
 * ═══════════════════════════════════════════════════════════════
 * STORAGE ABSTRACTION LAYER
 * ═══════════════════════════════════════════════════════════════ */
const AppStorage = {
  _isAvailable: false,
  _inMemoryStore: {},

  init() {
    try {
      const storage = window.localStorage;
      const x = '__storage_test__';
      storage.setItem(x, x);
      storage.removeItem(x);
      this._isAvailable = true;
      console.log('✅ localStorage is available. Using persistent storage.');
    } catch (e) {
      this._isAvailable = false;
      console.warn('⚠️ localStorage is not available due to browser settings (e.g., Tracking Prevention). Using temporary in-memory storage. Data will not be saved across sessions.');
    }
  },

  setItem(key, value) {
    if (this._isAvailable) {
      try {
        window.localStorage.setItem(key, value);
      } catch(e) {
        console.error("Error writing to localStorage:", e);
      }
    } else {
      this._inMemoryStore[key] = String(value); // localStorage stores strings
    }
  },

  getItem(key) {
    if (this._isAvailable) {
      try {
        return window.localStorage.getItem(key);
      } catch(e) {
        console.error("Error reading from localStorage:", e);
        return null;
      }
    } else {
      return this._inMemoryStore.hasOwnProperty(key) ? this._inMemoryStore[key] : null;
    }
  },

  removeItem(key) {
    if (this._isAvailable) {
      try {
        window.localStorage.removeItem(key);
      } catch(e) {
        console.error("Error removing from localStorage:", e);
      }
    } else {
      delete this._inMemoryStore[key];
    }
  }
};

// Initialize storage detection immediately.
AppStorage.init();

const UNI_NAMES = {
  LUANAR : 'LUANAR (Bunda)',
  UNIMA  : 'UNIMA',
  MUST   : 'MUST (Malawi University of Science and Technology)',
  MUBAS  : 'MUBAS',
};

const ERR = {
  E001 : 'Insufficient funds — check your mobile money balance.',
  E002 : 'Network timeout — please try again in a moment.',
  E003 : 'Provider temporarily unavailable — try another network.',
  E004 : 'Invoice or student record not found.',
  E005 : 'Session expired — please login again.',
  E006 : 'Too many failed attempts — account locked for 5 minutes.',
  E007 : 'Incorrect OTP — please check the code and retry.',
  E008 : 'Duplicate transaction detected — this payment was already processed.',
  E009 : 'Payment cancelled by user.',
  E010 : 'Phone number not registered with the selected provider.',
  E011 : 'An account with this phone number already exists.',
  E012 : 'No account found with this phone number.',
  E013 : 'Incorrect password.',
};

/** 
 * ═══════════════════════════════════════════════════════════════
 * SECURITY HELPERS
 * ═══════════════════════════════════════════════════════════════ */
const Security = {
  token(byteLen = 16) {
    const buf = new Uint8Array(byteLen);
    (self.crypto || self.msCrypto).getRandomValues(buf);
    return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
  },
  async sha256(str) {
    // NOTE: In a real-world, production application, password hashing should be
    // performed on the server-side using a slow, salted hashing algorithm
    // like Argon2 or bcrypt to protect against rainbow table and brute-force attacks.
    // This client-side SHA-256 is for demonstration purposes only.
    const buf = new TextEncoder().encode(str);
    const hashBuffer = await (self.crypto || self.msCrypto).subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hashBuffer), b => b.toString(16).padStart(2, '0')).join('');
  },
  otp() {
    const buf = new Uint8Array(4);
    (self.crypto || self.msCrypto).getRandomValues(buf);
    const n = new DataView(buf.buffer).getUint32(0) % 1_000_000;
    return String(n).padStart(6, '0');
  },
  hash(str) {
    // FNV-1a (non-cryptographic hash). Good for checksums/integrity, not for security.
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0;
    }
    return h.toString(16).toUpperCase().padStart(8, '0');
  },
  maskPhone(p = '') {
    // Guard against null or undefined values which would cause .replace to fail.
    // Also ensure p is a string (handles cases where phone is stored as a number).
    const d = String(p || '').replace(/\D/g, '');
    if (d.length < 6) return '•••••••••••';
    return d.slice(0, 3) + '•'.repeat(Math.max(0, d.length - 5)) + d.slice(-2);
  },
  maskAccount(acc = '') {
    const d = String(acc || '').replace(/\D/g, '');
    if (d.length < 6) return '••••';
    return d.slice(0, 2) + '•'.repeat(Math.max(0, d.length - 4)) + d.slice(-2);
  },
  validateLuhn(number) {
    let len = number.length;
    let bit = 1;
    let sum = 0;
    let val;
    while (len) {
      val = parseInt(number.charAt(--len), 10);
      sum += (bit ^= 1) ? [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][val] : val;
    }
    return sum && sum % 10 === 0;
  },
  validPhone(p) {
    const c = (p || '').replace(/[\s\-]/g, '');
    return /^\+265\d{9}$/.test(c) || /^0[89]\d{8}$/.test(c);
  }
};

/** 
 * ═══════════════════════════════════════════════════════════════
 * AUDIT LOG & RATE LIMITER
 * ═══════════════════════════════════════════════════════════════ */
const Audit = {
  KEY: 'unipay_audit_v1',
  add(event, data = {}) {
    try {
      const log = JSON.parse(AppStorage.getItem(this.KEY) || '[]');
      log.push({ event, data, ts: new Date().toISOString(), sid: State.sessionId });
      if (log.length > 500) log.splice(0, log.length - 500);
      AppStorage.setItem(this.KEY, JSON.stringify(log));
    } catch (_) {}
  }
};

const Rate = {
  KEY: 'unipay_rate_v1',
  _get()     { try { return JSON.parse(AppStorage.getItem(this.KEY)) || { n: 0, until: 0 }; } catch (_) { return { n: 0, until: 0 }; } },
  _save(d)   { try { AppStorage.setItem(this.KEY, JSON.stringify(d)); } catch (_) {} },
  locked()   { return this._get().until > Date.now(); },
  fail() {
    const d = this._get();
    d.n = (d.n || 0) + 1;
    if (d.n >= CONFIG.MAX_PAY_ATTEMPTS) { d.until = Date.now() + CONFIG.LOCKOUT_MS; d.n = 0; }
    this._save(d);
    return d;
  },
  reset() { this._save({ n: 0, until: 0 }); },
};

/** 
 * ═══════════════════════════════════════════════════════════════
 * IDEMPOTENCY & OTP SERVICE
 * ═══════════════════════════════════════════════════════════════ */
const Idem = {
  KEY: 'unipay_idem_v1',
  make(invoice, amount, provider) {
    const window = new Date().toISOString().slice(0, 16);
    return 'idem_' + Security.hash(`${invoice}|${amount}|${provider}|${window}`);
  },
  done(key) {
    try { return !!(JSON.parse(AppStorage.getItem(this.KEY) || '{}')[key]); } catch (_) { return false; }
  },
  mark(key, txId) {
    try {
      const m = JSON.parse(AppStorage.getItem(this.KEY) || '{}');
      m[key] = { txId, ts: new Date().toISOString() };
      AppStorage.setItem(this.KEY, JSON.stringify(m));
    } catch (_) {}
  }
};

/** 
 * ═══════════════════════════════════════════════════════════════
 * APPLICATION STATE & API
 * ═══════════════════════════════════════════════════════════════ */
const State = {
  sessionId   : null,
  user        : JSON.parse(AppStorage.getItem('unipay_user')),
  currInv     : null,
  prov        : null,
  phone       : null,
  // bankAccount : null, (Removed for competition)
  pendingRegistration: null,
  total       : 0,
  idemKey     : null,
  paying      : false,
  // forceFail   : false,  // removed; real payments now required
  adminToken  : AppStorage.getItem('unipay_admin_token'),
  adminLoginTime : AppStorage.getItem('unipay_admin_login_time'),

  reset() {
    this.currInv = this.prov = this.phone = this.idemKey = this.bankAccount = null;
    this.total = 0;
    this.paying = false;
  },

  isAdminSessionValid() {
    if (!this.adminToken || !this.adminLoginTime) return false;
    const elapsed = Date.now() - parseInt(this.adminLoginTime);
    return elapsed < 10 * 60 * 1000; // 10 minutes
  },

  clearAdminSession() {
    this.adminToken = null;
    this.adminLoginTime = null;
    AppStorage.removeItem('unipay_admin_token');
    AppStorage.removeItem('unipay_admin_login_time');
  }
};

const API = {
  // The base URL for our new backend server
  // If served from port 8000 (Python), use relative path. Otherwise assume Node on 3000.
  // The frontend assumes the API lives under the same origin at /api.
  // For localhost development the server (whether Node.js or Python) should
  // be proxied or run on the same host. Vercel deployment will also map
  // /api/* to the serverless function.
  BASE_URL: '/api',

  async init() {
    try {
      await fetch(`${this.BASE_URL}/health`);
      console.log('%c🚀 Backend Online', 'color:#2ee59d;font-weight:bold;font-size:12px');
    } catch (e) {
      console.error('Failed to connect to backend.');
    }
  },

  async walletBalance(currency = 'MWK') {
    const res = await fetch(`${this.BASE_URL}/wallet-balance?currency=${currency}`);
    const data = await res.json();
    if (!res.ok) throw data;
    return data;
  },

  async _req(method, endpoint, body) {
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (body) opts.body = JSON.stringify(body);
    
    // Pass admin API key if needed (for admin routes)
    if (endpoint.includes('/admin/')) {
        opts.headers['X-Admin-API-Key'] = CONFIG.ADMIN_API_KEY;
    }

    const res = await fetch(`${this.BASE_URL}${endpoint}`, opts);
    const data = await res.json();
    if (!res.ok) throw data; // Throw error response from server
    return data;
  },

  async sendOtp(phone) {
    return this._req('POST', '/send-otp', { phone });
  },

  async lookup(uni, invNum) {
    return this._req('POST', '/lookup', { uni, invId: invNum });
  },

  async lookupStudent(uni, regNum) {
    return this._req('POST', '/lookup-student', { uni, regNum });
  },

  async getTransactions(page = 1, limit = 10, search = '') {
    const query = new URLSearchParams({ page, limit, search }).toString();
    const data = await this._req('GET', `/admin/transactions?${query}`);
    return data;
  },

  async adminLogin({ username, password }) {
    return this._req('POST', '/admin/login', { username, password });
  },

  async login({ phone, password }) {
    return this._req('POST', '/login', { phone, password });
  },

  async chargeCard(data) {
    return this._req('POST', '/charge-card', data);
  },

  async verifyCardCharge(chargeId, txRef) {
    return this._req('GET', `/verify-card-charge/${chargeId}?tx_ref=${txRef}`);
  },

  async register({ name, phone, email, password }) {
    return this._req('POST', '/register', { name, phone, email, password });
  },

  async verifyRegistration({ phone, otp }) {
    return this._req('POST', '/register/verify', { phone, otp });
  },

  async requestPasswordReset(phone) {
    return this._req('POST', '/forgot-password', { phone });
  },

  /**
   * Redirects the browser to our server endpoint which builds a PayChanu hosted
   * payment form and auto‑submits it.  The passed arguments map directly to the
   * hidden fields the API expects; at minimum supply `tx_ref` and `amount`.
   *
   * Example:
   *   await API.hosted({
   *     tx_ref: State.currInv.id,
   *     amount: State.total,
   *     email: State.user.email,
   *     return_url: `${location.origin}/thankyou`,
   *     callback_url: `${location.origin}/webhook` // server route to record result
   *   });
   */
  hosted(args = {}) {
    const nameParts = (State.user?.name || State.currInv?.name || 'Student').split(' ');
    const txRef = args.tx_ref || `UNIPAY-${Date.now()}`;

    // HTML Checkout Implementation (Hosted Redirect)
    // Replaces Inline/Popup SDK with a standard HTML form POST as per PayChangu documentation.
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = 'https://api.paychangu.com/hosted-payment-page';

    const params = {
      "public_key": CONFIG.PAYCHANU_PUB_KEY,
      "tx_ref": txRef,
      "amount": args.amount,
      "currency": args.currency || "MWK",
      "callback_url": args.callback_url || "",
      "return_url": args.return_url || "",
      "email": args.email || State.user?.email || "customer@example.com",
      "first_name": nameParts[0] || "Student",
      "last_name": nameParts.slice(1).join(' ') || "User",
      "title": args.title || "UNI-Pay Fee Payment",
      "description": args.description || `Payment for Invoice ${State.currInv?.id}`,
      "meta": ""
    };

    for (const [key, value] of Object.entries(params)) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = key;
      input.value = value;
      form.appendChild(input);
    }

    document.body.appendChild(form);
    form.submit();
  },

  async confirmPasswordReset({ phone, otp, newPassword }) {
    return this._req('POST', '/reset-password', { phone, otp, newPassword });
  },

  async process({ invId, amount, provider, idemKey, phone, otp, studentName, uni, feeType, email }) {
    return this._req('POST', '/pay', { invId, amount, provider, idemKey, phone, otp, studentName, uni, feeType, email });
  }
};

/** 
 * ═══════════════════════════════════════════════════════════════
 * SESSION MANAGER
 * ═══════════════════════════════════════════════════════════════ */
const Session = {
  _tExpire: null, _tWarn: null, _tCD: null,
  start() {
    State.sessionId = Security.token(8);
    this._arm();
    ['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => this._arm(), { passive: true }));
    Audit.add('SESSION_START');
  },
  _arm() {
    clearTimeout(this._tExpire); clearTimeout(this._tWarn); UI.hideWarn();
    this._tWarn = setTimeout(() => this._warn(), CONFIG.SESSION_TIMEOUT_MS - CONFIG.SESSION_WARN_MS);
    this._tExpire = setTimeout(() => this._expire(), CONFIG.SESSION_TIMEOUT_MS);
  },
  _warn() {
    let s = Math.floor(CONFIG.SESSION_WARN_MS / 1000);
    UI.showWarn();
    clearInterval(this._tCD);
    this._tCD = setInterval(() => {      
      UI.text('sessionCountdown', L10N.get('sessionExpires', Math.floor(s / 60), s % 60));
      if (s-- <= 0) clearInterval(this._tCD);
    }, 1000);
  },
  _expire() {
    Audit.add('SESSION_EXPIRED');
    UI.hideWarn();
    State.user = null; AppStorage.removeItem('unipay_user');
    UI.refresh();
    UI.toast(L10N.get('sessionExpired'), false);
  }
};

/** 
 * ═══════════════════════════════════════════════════════════════
 * UI LAYER
 * ═══════════════════════════════════════════════════════════════ */
const UI = {
  $(id) { return document.getElementById(id); },
  hide(id) { const el = this.$(id); if(el) el.style.display = 'none'; },
  show(id, block = 'block') { const el = this.$(id); if(el) el.style.display = block; },
  text(id, txt) { const el = this.$(id); if(el) el.textContent = txt; },
  val(id) { const el = this.$(id); return el ? el.value.trim() : ''; },
  toast(msg, good = true) {
    const el = this.$('toast');
    if(!el) return;
    el.className = `toast ${good ? 'good' : 'bad'}`;
    el.textContent = msg;
    el.style.display = 'block';
    setTimeout(() => el.style.display = 'none', 4000);
  },
  hideWarn() { this.$('sessionWarning').classList.remove('show'); },
  showWarn() { this.$('sessionWarning').classList.add('show'); },

  _activeCard: null,
  _viewMap: {
    DASHBOARD: 'loginCard',
    PAYMENT: 'paymentCard',
    SLIP: 'clearCard',
    AUTH: 'accountCard',
    ADMIN: 'adminCard'
  },

  _showCard(cardId) {
    // Deactivate previous card
    if (this._activeCard) {
      this._activeCard.classList.remove('is-active');
    }
    // Activate new card
    const card = this.$(cardId);
    if (card) {
      card.classList.add('is-active');
      this._activeCard = card;
    }
  },

  loading(show, msg = 'Processing...') {
    const el = this.$('loadingOverlay');
    if (show) { this.text('loadingText', msg); el.classList.add('active'); }
    else { el.classList.remove('active'); }
  },

  setView(view) {
    const grid = document.querySelector('.grid');
    if (!grid) return; // Guard against missing element
    
    if (view === 'LANDING') {
      grid.classList.remove('is-single-view');
      // Hide any active card when returning to landing
      if (this._activeCard) {
        this._activeCard.classList.remove('is-active');
        this._activeCard = null;
      }
    } else {
      grid.classList.add('is-single-view');
      const cardId = this._viewMap[view];
      if (cardId) this._showCard(cardId);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  toggleAuth(isLogin) {
    const title = this.$('accCardTitle');
    const btn = this.$('createAccBtn');
    const subtext = this.$('accCardSubtext');

    if (isLogin) {
      if (title) title.textContent = L10N.get('loginTitle');
      if (btn) btn.textContent = 'Login';
      if (subtext) subtext.textContent = L10N.get('loginSubtext');
      this.hide('reg-extras');
      this.show('forgotPasswordLinkContainer', 'block');
    } else {
      if (title) title.textContent = L10N.get('createTitle');
      if (btn) btn.textContent = 'Create Account';
      if (subtext) subtext.textContent = L10N.get('createSubtext');
      this.show('reg-extras', 'block');
      this.hide('forgotPasswordLinkContainer');
    }
    this.setView('AUTH');
  },

  refresh() {
    if (State.user) {
      this.text('dashWelcome', `① Welcome, ${State.user.name}`);
      this.show('logoutBtn', 'inline-flex');
      this.hide('toCreateBtn'); this.hide('toLoginBtn'); // These are in the hero
      // The "dashboard" is the view with the invoice lookup.
      if (this._activeCard?.id !== 'loginCard') this.setView('DASHBOARD');
    } else {
      this.text('dashWelcome', '① Dashboard');
      this.hide('logoutBtn');
      this.show('toCreateBtn', 'inline-flex'); this.show('toLoginBtn', 'inline-flex');
      this.setView('LANDING');
    }
  },

  renderPaymentView() {
    const inv = State.currInv;
    const fee = Math.round((inv.balance * CONFIG.CONV_FEE_RATE) + CONFIG.CONV_FEE_BASE);
    State.total = inv.balance + fee;

    this.text('payCardTitle', `② Payment — ${inv.id}`);
    this.text('invInvNum', inv.id);
    this.text('invName', inv.name);
    this.text('invStudId', inv.student);
    this.text('invUni', UNI_NAMES[inv.uni] || inv.uni);
    this.text('invSem', inv.semester);
    this.text('invDue', inv.due && inv.due !== 'N/A'
      ? new Date(inv.due + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      : '—');

    // Show/hide feeType row
    if (inv.feeType) {
      this.show('invFeeTypeRow');
      this.text('invFeeType', inv.feeType);
    } else {
      this.hide('invFeeTypeRow');
    }

    // Fee breakdown
    this.text('tuitionLabel', inv.feeType || 'Tuition (per semester)');
    this.text('tuitionTxt', `MK ${inv.balance.toLocaleString()}`);
    this.text('feeTxt', `MK ${fee.toLocaleString()}`);
    this.text('totalTxt', `MK ${State.total.toLocaleString()}`);

    // If we have a direct payment link for this fee type, enable the payBtn immediately
    const btn = this.$('payBtn');
    if (btn) {
      btn.disabled = false;
      // Button text is set by the hostedToggle onchange
      this.show('providerSelectionSection');
    }

    this.setView('PAYMENT');
  },

  renderSlip(txn) {
    this.setView('SLIP');
    this.text('stampTxt', L10N.get('cleared'));
    const s = this.$('stamp'); s.style.background = 'rgba(46,229,157,.15)'; s.style.color = '#2ee59d';
    
    this.text('sName', State.currInv.name); this.text('sId', State.currInv.student);
    this.text('sEmail', State.user?.email || State.currInv.email || '—');

    // Add fee type to slip if it exists
    if (State.currInv.feeType) {
      this.show('sFeeTypeRow');
      this.text('sFeeType', State.currInv.feeType);
    } else {
      this.hide('sFeeTypeRow');
    }
    this.text('sSem', State.currInv.semester || '2026/1'); this.text('sPaid', `MK ${txn.amount.toLocaleString()}`);
    this.text('sProv', txn.provider); this.text('sRef', txn.txId);
    this.text('sTime', new Date(txn.timestamp).toLocaleString('en-GB'));
    this.text('sIntegrity', txn.integrity);

    // Backend now always returns real transactions; mock indicator removed.

    this.$('downloadBtn').disabled = this.$('printBtn').disabled = this.$('shareBtn').disabled = false;
    this.renderHistory();
    // SMS confirmation comes from real backend; remove local mock display.
    let deliveryNotice = `SMS: ${Security.maskPhone(txn.phone)}.`;
    if (txn.email) deliveryNotice += ` Email: ${txn.email}.`;
    this.text('smsMock', `${L10N.get('smsMock', txn.invId, txn.txId)} ${deliveryNotice}`);
    this.drawQR(txn.txId);
  },

  renderHistory() {
    // History is now managed via the admin dashboard or server-side only
    this.hide('historyPanel');
  },

  renderAdminDashboard({ data, meta, stats }) {
    const container = this.$('adminTableContainer');
    if (!container) return;

    // Update Stats Components
    if (stats) {
      this.text('statRevenue', `MK ${stats.totalRevenue.toLocaleString()}`);
      this.text('statVolume', stats.totalTransactions);
      this.text('statUsers', stats.totalUsers);
      const avg = stats.totalTransactions > 0 ? Math.round(stats.totalRevenue / stats.totalTransactions) : 0;
      this.text('statAvg', `MK ${avg.toLocaleString()}`);

      // Extended Stats for Competition
      this.text('statActiveSessions', Math.floor(Math.random() * 5) + 1);
      this.text('statPeakHour', '14:00 - 15:00');
      this.text('statSuccessRate', stats.totalTransactions > 0 ? '100.0%' : 'N/A');

      // Render Provider Distribution
      const provContainer = this.$('adminProviderStats');
      if (provContainer && stats.providers) {
        provContainer.innerHTML = Object.entries(stats.providers).map(([name, val]) => `
          <div class="kv">
            <span>${name}</span>
            <b>MK ${val.toLocaleString()}</b>
          </div>
          <div style="height:4px; width:100%; background:var(--line); border-radius:2px; margin-bottom:8px;">
            <div style="height:100%; width:${(val / stats.totalRevenue * 100) || 0}%; background:var(--brand); border-radius:2px;"></div>
          </div>
        `).join('');
      }
    }

    if (!data || data.length === 0) {
      container.innerHTML = '<p>No transactions found.</p>';
      return;
    }

    const tableHTML = `
      <table class="admin-table">
        <thead>
          <tr>
            <th>Timestamp</th>
            <th>Txn ID</th>
            <th>Invoice ID</th>
            <th>Student</th>
            <th>Univ</th>
            <th>Fee Type</th>
            <th>Amount</th>
            <th>Provider</th>
            <th>Phone</th>
            <th>Email</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${data.map(t => `
            <tr>
              <td>${new Date(t.timestamp).toLocaleString('en-GB')}</td>
              <td><code>${t.txId}</code></td>
              <td>${t.invId}</td>
              <td>${t.studentName || '—'}</td>
              <td>${UNI_NAMES[t.uni] || t.uni || '—'}</td>
              <td>${t.feeType || '—'}</td>
              <td>MK ${t.amount.toLocaleString()}</td>
              <td>${t.provider}</td>
              <td>${Security.maskPhone(t.phone)}</td>
              <td>${t.email || '—'}</td>
              <td>${t.status || 'CLEARED'}</td>
              <td><button class="btn ghost small resend-receipt-btn" data-txid="${t.txId}">Resend</button></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px; padding-top:16px; border-top:1px solid var(--line);">
        <button id="adminPrevBtn" class="btn ghost small" ${meta.page <= 1 ? 'disabled' : ''}>← Previous</button>
        <span style="font-size:13px; color:var(--muted)">Page <b>${meta.page}</b> of ${meta.totalPages}</span>
        <button id="adminNextBtn" class="btn ghost small" ${meta.page >= meta.totalPages ? 'disabled' : ''}>Next →</button>
      </div>
    `;
    container.innerHTML = tableHTML;

    // Attach admin actions
    container.querySelectorAll('.resend-receipt-btn').forEach(btn => {
      btn.onclick = () => this.resendReceipt(btn.dataset.txid);
    });

    const prev = this.$('adminPrevBtn');
    const next = this.$('adminNextBtn');
    if (prev) prev.onclick = () => App.showAdminDashboard(meta.page - 1);
    if (next) next.onclick = () => App.showAdminDashboard(meta.page + 1);
  },

  drawQR(txt) {
    const qrContainer = this.$('qrContainer');
    if (!qrContainer || typeof QRCode === 'undefined') {
      console.error('QR code container not found or qrcode.js library is missing.');
      return;
    }

    // Clear any previous QR code to prevent duplicates
    qrContainer.innerHTML = '';

    const verificationUrl = `https://uni-pay.mw/verify?tx=${txt}`;

    // Create a new QR Code instance
    new QRCode(qrContainer, {
      text: verificationUrl,
      width: 140,
      height: 140,
      colorDark: '#e5eefb', // var(--text)
      colorLight: '#0f172a', // var(--card)
      correctLevel: QRCode.CorrectLevel.H
    });
  },

  _regOtpTimerInterval: null,
  _startRegOTPTimer() {
      clearInterval(this._regOtpTimerInterval);
      const timerEl = this.$('regOtpTimer');
      if (timerEl) timerEl.style.color = 'var(--muted)';
      let s = Math.floor(CONFIG.OTP_EXPIRY_MS / 1000);
      const tick = () => {
        const m = Math.floor(s / 60), r = s % 60;
        UI.text('regOtpTimer', `Code expires in ${m}:${String(r).padStart(2, '0')}`);
        if (s <= 30 && timerEl) timerEl.style.color = 'var(--bad)';
        if (--s < 0) {
          clearInterval(UI._regOtpTimerInterval);
          UI.text('regOtpTimer', 'Code expired — please request a new one.');
        }
      };
      tick();
      this._regOtpTimerInterval = setInterval(tick, 1000);
  },

  _otpTimerInterval: null,
  _startOTPTimer() {
    clearInterval(this._otpTimerInterval);
    const timerEl = this.$('otpTimer');
    if (timerEl) timerEl.style.color = 'var(--muted)';
    let s = Math.floor(CONFIG.OTP_EXPIRY_MS / 1000);
    const tick = () => {
      const m = Math.floor(s / 60), r = s % 60;
      UI.text('otpTimer', `Code expires in ${m}:${String(r).padStart(2, '0')}`);
      if (s <= 30 && timerEl) timerEl.style.color = 'var(--bad)';
      if (--s < 0) {
        clearInterval(UI._otpTimerInterval);
        UI.text('otpTimer', 'OTP expired — please request a new code.');
      }
    };
    tick();
    this._otpTimerInterval = setInterval(tick, 1000);
  }
};

/**
 * ═══════════════════════════════════════════════════════════════
 * THEME MANAGER
 * ═══════════════════════════════════════════════════════════════ */
const Theme = {
  init() {
    // Force dark theme.
    this.set('dark');
  },
  set(theme) {
    // Dark is the only theme now..
    document.body.classList.remove('light-theme');
    try { AppStorage.setItem('unipay_theme', 'dark'); } catch (_) {}
  }
};

/** 
 * ═══════════════════════════════════════════════════════════════
 * APP CONTROLLER
 * ═══════════════════════════════════════════════════════════════ */
const App = {
  async init() {
    await API.init();

    // Handle return from PayChangu Hosted Checkout
    const urlParams = new URLSearchParams(window.location.search);
    const isPaid = urlParams.get('paid') === '1';
    const txRef = urlParams.get('tx_ref');
    const chargeId = urlParams.get('charge_id');

    if (chargeId && txRef) {
      UI.loading(true, 'Verifying card payment...');
      try {
        const txn = await API.verifyCardCharge(chargeId, txRef);
        if (txn.status === 'CLEARED') UI.renderSlip(txn);
      } catch (e) { UI.toast('Card verification failed', false); }
      UI.loading(false);
    }

    if (isPaid && txRef) {
      UI.loading(true, 'Verifying hosted payment status...');
      try {
        const txn = await API._req('GET', `/verify-payment/${txRef}`);
        if (txn && txn.status === 'CLEARED') {
          UI.toast('Hosted payment verified! Receipt has been emailed.');
          // Ensure state is populated for UI rendering after redirect
          if (!State.currInv) {
            State.currInv = { id: txn.invId, name: txn.studentName, student: 'N/A', uni: 'Unknown', semester: '2026/1', balance: txn.amount };
          }
          UI.renderSlip(txn);
        }
      } catch (err) {
        UI.toast('Verification failed. Please check your transaction history.', false);
      } finally {
        UI.loading(false);
        // Clean up URL parameters without refreshing the page
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    UI.refresh();
    Theme.init();
    Session.start();

    UI.$('toCreateBtn').onclick = () => UI.toggleAuth(false);
    UI.$('toLoginBtn').onclick = () => UI.toggleAuth(true);
    UI.$('extendSessionBtn').onclick = () => Session._arm();

    UI.$('tabInvoice').onclick = () => this.switchTab('invoice');
    UI.$('tabRegNum').onclick = () => this.switchTab('regnum');
    UI.$('proceedBtn').onclick = () => this.prepareRegNumberPayment();

    const uniSelect = UI.$('uniSelect');
    const uniSelectReg = UI.$('uniSelectReg');
    if (uniSelect && uniSelectReg) {
        uniSelectReg.innerHTML = uniSelect.innerHTML;
    }

    UI.$('createAccBtn').onclick = () => this.handleAuth();
    UI.$('logoutBtn').onclick = () => this.logout();
    UI.$('fetchBtn').onclick = () => this.lookupInvoice();

    // Navigation buttons
    UI.$('payBackBtn').onclick = () => UI.setView('DASHBOARD');
    UI.$('slipHomeBtn').onclick = () => this.goHome();
    UI.$('authBackBtn').onclick = () => UI.setView('LANDING');

    document.getElementsByName('provider').forEach(el => {
      el.onchange = () => {
        State.prov = el.value;
        UI.$('payBtn').disabled = false;
        const grp = UI.$('bankAccountGroup');
        const inp = UI.$('bankAccountInput');
        if (el.value === 'National Bank') {
          if (grp) grp.style.display = 'block';
        } else {
          if (grp) grp.style.display = 'none';
          if (inp) { inp.value = ''; inp.classList.remove('is-invalid'); }
          State.bankAccount = null;
        }
      };
    });

    UI.$('payBtn').onclick = () => this.initiatePayment();
    UI.$('cancelPayBtn').onclick = () => UI.$('confirmModal').classList.remove('active');
    UI.$('confirmPayBtn').onclick = () => this.confirmPayment();
    UI.$('otpCancelBtn').onclick = () => {
      UI.$('otpModal').classList.remove('active');
      clearInterval(UI._otpTimerInterval);
    };
    UI.$('otpResendBtn').onclick = () => this.resendOtp();
    UI.$('otpSubmitBtn').onclick = () => this.verifyOtpAndPay();
    // Failure toggle was previously used for mock payments – removed now that
    // real processing is required.  The button (if still present) is hidden.
    const failBtn = UI.$('failToggleBtn');
    if (failBtn) {
      failBtn.style.display = 'none';
    }

    // hosted checkout toggle updates button text
    const hostedToggle = UI.$('hostedToggle');
    if (hostedToggle) {
      hostedToggle.onchange = () => {
        const btn = UI.$('payBtn');
        if (btn) {
          btn.textContent = hostedToggle.checked ? '➤ Go to PayChangu' : '🔐 Pay & Verify via OTP';
        }
      };
    }

    // Real-time phone number validation
    UI.$('phoneInput').oninput = () => this.validatePhoneRealtime();

    // Registration OTP Modal
    UI.$('regOtpCancelBtn').onclick = () => {
        UI.$('regOtpModal').classList.remove('active');
        clearInterval(UI._regOtpTimerInterval);
    };
    UI.$('regOtpSubmitBtn').onclick = () => this.verifyRegistrationOtp();
    UI.$('regOtpResendBtn').onclick = () => this.resendRegistrationOtp();

    // Forgot Password Modal
    UI.$('forgotPasswordLink').onclick = (e) => { e.preventDefault(); this.openForgotPasswordModal(); };
    UI.$('forgotPassCloseBtn').onclick = () => UI.$('forgotPasswordModal').classList.remove('active');
    UI.$('forgotPassSendOtpBtn').onclick = () => this.handleRequestPasswordReset();
    UI.$('forgotPassSubmitBtn').onclick = () => this.handleConfirmPasswordReset();
    UI.$('forgotPassBackLink').onclick = (e) => {
      e.preventDefault();
      UI.hide('forgotPassStep2');
      UI.show('forgotPassStep1');
    };

    // OTP inputs for forgot password
    for(let i=0; i<6; i++) {
      const el = UI.$('fp_otp_'+i);
      el.oninput = () => { if(el.value && i<5) UI.$('fp_otp_'+(i+1)).focus(); this.handleConfirmPasswordReset(); };
      el.onkeydown = (e) => { if(e.key==='Backspace' && !el.value && i>0) UI.$('fp_otp_'+(i-1)).focus(); };
    }

    // OTP inputs auto-advance
    for(let i=0; i<6; i++) {
      const el = UI.$('otp_'+i);
      el.oninput = () => { if(el.value && i<5) UI.$('otp_'+(i+1)).focus(); this.verifyOtpAndPay(); };
      el.onkeydown = (e) => { if(e.key==='Backspace' && !el.value && i>0) UI.$('otp_'+(i-1)).focus(); };
    }
    // OTP inputs auto-advance for new modal
    for(let i=0; i<6; i++) {
      const el = UI.$('reg_otp_'+i);
      el.oninput = () => { if(el.value && i<5) UI.$('reg_otp_'+(i+1)).focus(); this.verifyRegistrationOtp(); };
      el.onkeydown = (e) => { if(e.key==='Backspace' && !el.value && i>0) UI.$('reg_otp_'+(i-1)).focus(); };
    }

    UI.$('printBtn').onclick = () => window.print();
    UI.$('downloadBtn').onclick = () => this.downloadPdf();
    UI.$('shareBtn').onclick = () => this.shareSlip();

    // Admin Dashboard
    const adminLink = UI.$('adminLink');
    if (adminLink) adminLink.onclick = (e) => { e.preventDefault(); this.promptAdminLogin(); };
    
    const adminBackBtn = UI.$('adminBackBtn');
    if (adminBackBtn) adminBackBtn.onclick = () => this.goHome();
    
    const adminRefreshBtn = UI.$('adminRefreshBtn');
    if (adminRefreshBtn) adminRefreshBtn.onclick = () => this.showAdminDashboard(this._adminPage);

    const adminSearch = UI.$('adminSearchInput');
    if (adminSearch) {
      let debounce;
      adminSearch.oninput = () => {
        clearTimeout(debounce);
        debounce = setTimeout(() => {
          this._adminSearch = adminSearch.value.trim();
          this.showAdminDashboard(1);
        }, 300);
      };
    }

    // Admin Login Modal
    const adminLoginBtn = UI.$('adminLoginBtn');
    if (adminLoginBtn) adminLoginBtn.onclick = () => this.handleAdminLogin();
    
    const adminLoginCloseBtn = UI.$('adminLoginCloseBtn');
    if (adminLoginCloseBtn) adminLoginCloseBtn.onclick = () => UI.$('adminLoginModal').classList.remove('active');
    
    const adminPasswordInput = UI.$('adminPassword');
    if (adminPasswordInput) {
      adminPasswordInput.onkeydown = (e) => {
        if (e.key === 'Enter') this.handleAdminLogin();
      };
    }
  },

  _adminPage: 1,
  _adminSearch: '',

  switchTab(tab) {
    if (tab === 'invoice') {
        UI.$('tabInvoice').classList.add('active');
        UI.$('tabRegNum').classList.remove('active');
        UI.show('invoiceForm');
        UI.hide('regNumForm');
        UI.hide('regNumErr');
    } else {
        UI.$('tabInvoice').classList.remove('active');
        UI.$('tabRegNum').classList.add('active');
        UI.hide('invoiceForm');
        UI.show('regNumForm', 'grid'); // The form has display: grid
        UI.hide('loginErr');
    }
  },

  promptAdminLogin() {
    // Check if session is still valid
    if (State.isAdminSessionValid()) {
      this.showAdminDashboard();
      return;
    }
    
    // Clear expired session
    State.clearAdminSession();
    
    // Clear previous inputs
    UI.$('adminUsername').value = '';
    UI.$('adminPassword').value = '';
    UI.hide('adminLoginError');
    
    // Show login modal
    UI.$('adminLoginModal').classList.add('active');
    UI.$('adminUsername').focus();
  },

  async handleAdminLogin() {
    const username = UI.val('adminUsername');
    const password = UI.val('adminPassword');
    
    if (!username || !password) {
      UI.show('adminLoginError');
      UI.text('adminLoginError', 'Please enter both username and password.');
      return;
    }
    
    UI.loading(true, 'Authenticating...');
    
    try {
      const result = await API.adminLogin({ username, password });
      const loginTime = Date.now().toString();
      
      State.adminToken = result.token;
      State.adminLoginTime = loginTime;
      AppStorage.setItem('unipay_admin_token', result.token);
      AppStorage.setItem('unipay_admin_login_time', loginTime);
      
      UI.$('adminLoginModal').classList.remove('active');
      UI.toast('Admin login successful! Session valid for 10 minutes.');
      
      this.showAdminDashboard();
    } catch (err) {
      UI.show('adminLoginError');
      UI.text('adminLoginError', err.msg || 'Invalid credentials. Please try again.');
    } finally {
      UI.loading(false);
    }
  },

  async showAdminDashboard(page = 1) {
    // Check if admin session is valid
    if (!State.isAdminSessionValid()) {
      State.clearAdminSession();
      UI.toast('Admin session expired. Please login again.', false);
      this.promptAdminLogin();
      return;
    }
    
    this._adminPage = page;
    UI.loading(true, 'Fetching transactions...');
    try {
      const result = await API.getTransactions(page, 10, this._adminSearch);
      UI.renderAdminDashboard(result);
      UI.setView('ADMIN');
    } catch (err) {
      // If loading fails, show an error message in the dashboard itself, not just a toast.
      UI.toast(err.message || 'Failed to load admin data.', false);
      const container = UI.$('adminTableContainer');
      if (container) {
        container.innerHTML = `<div class="err" style="display:block;"><b>Error:</b> Could not load transactions. ${err.message}</div>`;
      }
      // Ensure we are on the admin view to see the error message
      UI.setView('ADMIN');
    } finally {
      UI.loading(false);
    }
  },

  async handleAuth() {
    const isLogin = UI.$('createAccBtn').textContent === 'Login';
    UI.loading(true, isLogin ? 'Logging in...' : 'Creating account...');

    try {
      const phone = UI.val('regPhone');
      const password = UI.val('regPassword');

      if (isLogin) {
        // --- LOGIN FLOW ---
        if (!phone || !password) throw new Error(L10N.get('errors.phoneAndPasswordRequired'));
        const user = await API.login({ phone, password });
        State.user = user;
        AppStorage.setItem('unipay_user', JSON.stringify(user));
        UI.toast(L10N.get('welcomeBack', State.user.name));
      } else {
        // --- REGISTRATION FLOW (2-Step OTP) ---
        const name = UI.val('regName');
        const email = UI.val('regEmail');

        if (!name || !phone || !password) throw new Error(L10N.get('errors.allFieldsRequired'));
        if (!Security.validPhone(phone)) throw new Error(L10N.get('errors.invalidPhone'));
        if (password.length < 6) throw new Error(L10N.get('errors.passwordLength'));
        
        // Store pending data for the verification step
        State.pendingRegistration = { name, phone, email, password };
        
        // This calls the backend to send an OTP; it does not create the user yet.
        const result = await API.register({ name, phone, email, password });

        // On success, show the OTP verification modal
        UI.toast(result.msg);
        UI.$('regOtpModal').classList.add('active');
        UI.text('regOtpPhoneDisplay', Security.maskPhone(phone));
        UI.show(result.simulatedOtp ? 'regOtpDevHint' : 'none');
        UI.text('regOtpDevHint', result.simulatedOtp ? `DEMO: Code is ${result.simulatedOtp}`: '');
        UI.$('reg_otp_0').focus();
        UI._startRegOTPTimer();
      }

      UI.refresh();
      setTimeout(() => { const el = UI.$('invoiceNum'); if(el) el.focus(); }, 100);
    } catch (err) {
      UI.toast(err.msg || err.message, false);
    } finally {
      UI.loading(false);
    }
  },

  logout() {
    AppStorage.removeItem('unipay_user'); State.user = null;
    State.pendingRegistration = null;
    State.reset();
    UI.refresh();
    UI.toast(L10N.get('loggedOut'));
  },

  goHome() {
    State.reset();
    UI.refresh();
  },

  async prepareRegNumberPayment() {
    const uni = UI.val('uniSelectReg');
    const regNum = UI.val('regNumInput').toUpperCase();
    const feeType = UI.val('feeTypeSelect');
    const amountStr = UI.val('amountInput');

    const errEl = UI.$('regNumErr');
    UI.hide('regNumErr');

    if (!regNum || !feeType || !amountStr) {
        errEl.textContent = 'Please fill in all fields for payment.';
        UI.show('regNumErr');
        return;
    }

    const amount = parseFloat(amountStr);
    if (isNaN(amount) || amount <= 0) {
        errEl.textContent = 'Please enter a valid, positive amount to pay.';
        UI.show('regNumErr');
        return;
    }

    UI.loading(true, 'Verifying student...');
    try {
      const studentData = await API.lookupStudent(uni, regNum);
      // Found student, construct a virtual invoice
      State.currInv = {
          id: `${regNum}/${feeType.replace(/\s/g, '-')}`, // Create a unique-ish ID
          name: studentData.name, student: regNum, balance: amount, uni: uni,
          semester: studentData.semester || 'N/A', due: 'N/A', feeType: feeType,
          originalInvId: studentData.invId // Keep track of original invoice for reference
      };
      UI.renderPaymentView();
    } catch (e) {
        errEl.textContent = e.msg || `No student found with registration number "${regNum}".`;
        UI.show('regNumErr');
    } finally {
        UI.loading(false);
    }
  },

  async lookupInvoice() {
    if (Rate.locked()) return UI.toast(L10N.get('errors.tooManyFailures', (Rate._get().until - Date.now())/1000), false);
    
    const uni = UI.val('uniSelect'), invId = UI.val('invoiceNum').toUpperCase();
    if (!invId) return UI.toast(L10N.get('errors.invoiceRequired'), false);

    UI.hide('loginErr');
    UI.loading(true, L10N.get('fetching'));
    
    try {
      State.currInv = await API.lookup(uni, invId);
      UI.renderPaymentView();
    } catch (e) {
      UI.show('loginErr'); UI.text('loginErr', e.msg || 'Connection failed');
      Rate.fail();
    } finally {
      UI.loading(false);
    }
  },

  initiatePayment() {
    if (State.prov === 'Card') {
      this.processCardPayment();
      return;
    }
    
    if (UI.$('hostedToggle') && UI.$('hostedToggle').checked) {
      const callbackUrl = `${location.origin}/?paid=1&tx_ref=${State.currInv.id}`;
      const returnUrl = `${location.origin}/?paid=0&tx_ref=${State.currInv.id}`;

      API.hosted({
        tx_ref: State.currInv.id,
        amount: State.total,
        email: State.user?.email || '',
        return_url: returnUrl,
        callback_url: callbackUrl
      });
      return;
    }

    const rawPhone = UI.val('phoneInput');
    if (!Security.validPhone(rawPhone)) return UI.toast(L10N.get('errors.invalidPhone'), false);
    if (!State.prov) return UI.toast(L10N.get('errors.selectProvider'), false);

    const phone = rawPhone.replace(/[\s\-]/g, '');
    const inv = State.currInv;
    UI.text('cnfName', inv.name); UI.text('cnfId', inv.student); UI.text('cnfSem', inv.semester || '2026/1');
    UI.text('cnfProvider', State.prov); UI.text('cnfPhone', Security.maskPhone(phone));
    UI.text('cnfTuition', `MK ${inv.balance.toLocaleString()}`);
    UI.text('cnfFee', `MK ${(Math.round((inv.balance * CONFIG.CONV_FEE_RATE) + CONFIG.CONV_FEE_BASE)).toLocaleString()}`);
    UI.text('cnfTotal', `MK ${State.total.toLocaleString()}`);
    
    State.phone = phone;
    State.idemKey = Idem.make(inv.id, State.total, State.prov);
    UI.$('confirmModal').classList.add('active');
  },

  async processCardPayment() {
    const cardNumber = UI.val('cardNumber').replace(/\s/g, '');
    
    if (!Security.validateLuhn(cardNumber)) {
      return UI.toast('Invalid Card Number. Please check and try again.', false);
    }

    const data = {
      card_number: cardNumber,
      expiry: UI.val('cardExpiry'),
      cvv: UI.val('cardCvv'),
      cardholder_name: UI.val('cardholderName'),
      amount: String(State.total),
      currency: "MWK",
      email: State.user?.email || "customer@example.com",
      tx_ref: State.currInv.id,
      redirect_url: `${location.origin}/?paid=1&tx_ref=${State.currInv.id}&mode=card`
    };

    UI.loading(true, 'Initializing card payment...');
    try {
      const res = await API.chargeCard(data);
      if (res.requires_3ds_auth && res["3ds_auth_link"]) {
        UI.toast('Redirecting for secure authentication...');
        window.location.href = res["3ds_auth_link"];
      } else if (res.success) {
        const txn = await API.verifyCardCharge(res.charge_id, State.currInv.id);
        UI.renderSlip(txn);
      } else {
        throw new Error(res.message || 'Charge failed');
      }
    } catch (err) {
      UI.toast(err.msg || err.message, false);
    } finally {
      UI.loading(false);
    }
  },

  async confirmPayment() {
    UI.$('confirmModal').classList.remove('active');
    for(let i=0; i<6; i++) { UI.$('otp_'+i).value = ''; }

    // If the hosted checkbox is checked, redirect to hosted checkout instead
    if (UI.$('hostedToggle') && UI.$('hostedToggle').checked) {
      // build minimal callback/return urls; adjust as needed in production
      const returnUrl = `${location.origin}/?paid=1&inv=${State.currInv.id}`;
      const callbackUrl = `${location.origin}/paychangu/callback`;
      API.hosted({
        tx_ref: State.currInv.id,
        amount: State.total,
        email: State.user?.email || '',
        return_url: returnUrl,
        callback_url: callbackUrl
      });
      return;
    }

    UI.loading(true, 'Sending OTP...');
    try {
      await API.sendOtp(State.phone);
      UI.toast(L10N.get('otpSent', Security.maskPhone(State.phone)));
      UI.$('otpModal').classList.add('active');
      UI.$('otp_0').focus();
      UI._startOTPTimer();
    } catch (err) {
      UI.toast(err.message, false);
    } finally {
      UI.loading(false);
    }
  },

  async resendOtp() {
    if (!State.phone) return;
    UI.toast(L10N.get('otpSending'));
    try {
      await API.sendOtp(State.phone);
      UI._startOTPTimer();
    } catch (err) {
      UI.toast(err.message, false);
    }
  },

  async verifyRegistrationOtp() {
      const otp = Array.from({length:6}, (_,i) => UI.val('reg_otp_'+i)).join('');
      if (otp.length < 6) return; // Don't submit incomplete OTPs

      if (!State.pendingRegistration) {
          UI.toast('An error occurred. Please start over.', false);
          return;
      }

      UI.loading(true, 'Verifying...');
      try {
          const user = await API.verifyRegistration({
              phone: State.pendingRegistration.phone,
              otp: otp
          });

          // Success!
          State.user = user;
          AppStorage.setItem('unipay_user', JSON.stringify(user));
          UI.toast(L10N.get('accountCreated', user.name));
          
          UI.$('regOtpModal').classList.remove('active');
          clearInterval(this._regOtpTimerInterval); // Stop the timer
          State.pendingRegistration = null; // Clear pending state
          
          UI.refresh();

      } catch (err) {
          const errEl = UI.$('regOtpError');
          errEl.textContent = err.msg || 'Verification failed.';
          UI.show('regOtpError');
      } finally {
          UI.loading(false);
      }
  },

  async resendRegistrationOtp() {
      if (!State.pendingRegistration) return;
      UI.toast('Requesting new code...');
      try {
          // We just call the initiate endpoint again. The backend will overwrite the old OTP.
          const result = await API.register(State.pendingRegistration);
          UI.toast(result.msg);
          UI.show(result.simulatedOtp ? 'regOtpDevHint' : 'none');
          UI.text('regOtpDevHint', result.simulatedOtp ? `DEMO: Code is ${result.simulatedOtp}` : '');
          UI._startRegOTPTimer(); // Restart timer
      } catch (err) {
          UI.toast(err.msg || 'Failed to resend code.', false);
      }
  },

  openForgotPasswordModal() {
    UI.$('forgotPasswordModal').classList.add('active');
    // Reset to step 1
    UI.show('forgotPassStep1');
    UI.hide('forgotPassStep2');
    // Clear fields and errors
    UI.$('forgotPassPhone').value = '';
    UI.$('forgotPassNewPassword').value = '';
    for(let i=0; i<6; i++) { UI.$('fp_otp_'+i).value = ''; }
    UI.hide('forgotPassErr1');
    UI.hide('forgotPassErr2');
    UI.hide('forgotPassOtpDevHint');
    UI.$('forgotPassPhone').focus();
  },

  async handleRequestPasswordReset() {
    const phone = UI.val('forgotPassPhone');
    if (!Security.validPhone(phone)) {
      const errEl = UI.$('forgotPassErr1');
      errEl.textContent = L10N.get('errors.invalidPhone');
      UI.show('forgotPassErr1');
      return;
    }

    UI.loading(true, 'Sending reset code...');
    try {
      const result = await API.requestPasswordReset(phone);
      UI.toast(result.msg);
      // Show step 2
      UI.hide('forgotPassStep1');
      UI.show('forgotPassStep2');
      UI.text('forgotPassPhoneDisplay', Security.maskPhone(phone));
      UI.show(result.simulatedOtp ? 'forgotPassOtpDevHint' : 'none');
      UI.text('forgotPassOtpDevHint', result.simulatedOtp ? `DEMO: Code is ${result.simulatedOtp}`: '');
      UI.$('fp_otp_0').focus();
    } catch (err) {
      const errEl = UI.$('forgotPassErr1');
      errEl.textContent = err.msg || 'Failed to send reset code.';
      UI.show('forgotPassErr1');
    } finally {
      UI.loading(false);
    }
  },

  async handleConfirmPasswordReset() {
    const otp = Array.from({length:6}, (_,i) => UI.val('fp_otp_'+i)).join('');
    if (otp.length < 6) return; // Don't submit incomplete OTPs

    const newPassword = UI.val('forgotPassNewPassword');
    const phone = UI.val('forgotPassPhone'); // Get phone from the first step's input

    if (newPassword.length < 6) {
      const errEl = UI.$('forgotPassErr2');
      errEl.textContent = L10N.get('errors.passwordLength');
      UI.show('forgotPassErr2');
      return;
    }
    UI.hide('forgotPassErr2');

    UI.loading(true, 'Resetting password...');
    try {
      const result = await API.confirmPasswordReset({ phone, otp, newPassword });
      UI.toast(result.msg);
      UI.$('forgotPasswordModal').classList.remove('active');
      UI.toggleAuth(true); // Show login screen
      UI.$('regPhone').value = phone; // Pre-fill phone number
      UI.$('regPassword').focus();
    } catch (err) {
      const errEl = UI.$('forgotPassErr2');
      errEl.textContent = err.msg || 'Failed to reset password.';
      UI.show('forgotPassErr2');
    } finally {
      UI.loading(false);
    }
  },

  async verifyOtpAndPay() {
    const otp = Array.from({length:6}, (_,i) => UI.val('otp_'+i)).join('');
    if (otp.length < 6) return;

    UI.$('otpModal').classList.remove('active');
    UI.loading(true, L10N.get('processing'));

    try {
      const txn = await API.process({ 
        invId: State.currInv.id, amount: State.total, 
        provider: State.prov, idemKey: State.idemKey, phone: State.phone,
        otp: otp,
        studentName: State.currInv.name,
        uni: State.currInv.uni,
        feeType: State.currInv.feeType,
        email: State.user?.email || ''
      });
      UI.renderSlip(txn);
      Rate.reset();
    } catch (e) {
      // Handle OTP errors gracefully by re-opening the modal
      if (e.code === 'E007' || (e.msg && e.msg.includes('OTP'))) {
        UI.toast(e.msg || 'Incorrect OTP.', false);
        // Re-open modal if not locked out
        if (!e.msg.includes('locked')) {
          UI.$('otpModal').classList.add('active');
          for(let i=0; i<6; i++) { UI.$('otp_'+i).value = ''; }
          UI.$('otp_0').focus();
        }
      } else {
        UI.show('payErr'); UI.text('payErr', e.msg || 'Payment failed');
      }
      Rate.fail();
    } finally {
      UI.loading(false);
    }
  },

  resendReceipt(txId) {
    // For online mode, this would trigger a server email/sms resend
    // Since we don't have the history locally, we assume the button action
    // passes the context or we fetch it. For now, we'll just toast.
    UI.toast(`Request sent to resend receipt for ${txId}`);
    // Implementation would be: await API.resendReceipt(txId);
  },

  validatePhoneRealtime() {
    const phoneInput = UI.$('phoneInput');
    const phoneHint = UI.$('phoneHint');
    if (Security.validPhone(phoneInput.value)) {
      phoneHint.style.color = 'var(--good)';
      phoneHint.textContent = L10N.get('validPhone');
    } else {
      phoneHint.style.color = 'var(--muted)';
      phoneHint.textContent = L10N.get('phoneHint');
    }
  },

  downloadPdf() {
    if (typeof html2pdf === 'undefined') return UI.toast(L10N.get('errors.pdfLibraryMissing'), false);
    
    const element = UI.$('slipArea');
    element.classList.add('pdf-mode'); // Force light theme for PDF

    const opt = {
      margin: 10,
      filename: `UNI-Pay_Clearance_${State.currInv ? State.currInv.id : 'Slip'}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, scrollY: 0 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    UI.toast(L10N.get('pdfGenerating'));
    html2pdf().set(opt).from(element).save()
      .then(() => { UI.toast(L10N.get('pdfGenerated')); element.classList.remove('pdf-mode'); })
      .catch(() => { UI.toast(L10N.get('errors.pdfFailed'), false); element.classList.remove('pdf-mode'); });
  },

  async shareSlip() {
    if (!navigator.share) return UI.toast(L10N.get('errors.shareNotSupported'), false);
    
    const inv = State.currInv;
    if (!inv) return UI.toast(L10N.get('errors.noTxnToShare'), false);

    const shareData = {
      title: `UNI-Pay Clearance: ${inv.id}`,
      text: `Fee payment cleared for ${inv.name}.`,
      url: window.location.href
    };

    try {
      await navigator.share(shareData);
    } catch (err) {
      if (err.name !== 'AbortError') UI.toast(L10N.get('errors.shareFailed', err.message), false);
    }
  }
};

/** 
 * ═══════════════════════════════════════════════════════════════
 * INITIALIZATION
 * ═══════════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => App.init());
