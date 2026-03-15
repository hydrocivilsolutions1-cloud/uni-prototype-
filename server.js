const express = require('express');
const cors = require('cors');
const axios = require('axios'); // For making HTTP requests to PayChanu
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
const PORT = 3000;

// Environment variables
const ADMIN_API_KEY = process.env.ADMIN_API_KEY || 'UNI-PAY-ADMIN-SECRET-KEY-DEMO';

// Admin credentials (in production, store these in environment variables)
const ADMIN_CREDENTIALS = {
  username: process.env.ADMIN_USERNAME || 'admin',
  password: process.env.ADMIN_PASSWORD || 'admin123'
};

// PayChangu Credentials
const PAYCHANGU_CREDENTIALS = {
  publicKey: process.env.PAYCHANGU_PUBLIC_KEY || 'pub-live-Bw2q0aHRVXfhpyLcbQkivbI0tmouqbiJ',
  secretKey: process.env.PAYCHANGU_SECRET_KEY || 'sec-live-Gt2QfeDp7bmMgRnuBJuIMQN793bZTL6k'
};

// Twilio SMS functionality has been removed; OTPs are logged/returned by API.
// In-memory store for OTPs. In production, use Redis or a database.
const otpStore = {}; // { "phoneNumber": { code: "123456", expires: 1234567890 } }

// Middleware
app.use(cors()); // Allow requests from your HTML file
app.use(express.json());

// Load Database (data.json)
const DATA_FILE = path.join(__dirname, 'data.json');
const USERS_FILE = path.join(__dirname, 'users.json');
const TRANSACTIONS_FILE = path.join(__dirname, 'transactions.json');
let db = {};
let usersDb = {};
let transactionsDb = [];

// Default data to use if data.json is missing (Matches app.js MOCK_DB)
const DEFAULT_DB = {
  LUANAR: {
    'INV-2026-001': { name: 'Alex Banda', student: 'BUN/IRR/2025/001', semester: '2026/1', balance: 250000, due: '2026-04-15', feeType: 'Tuition Fee' },
    'INV-2026-002': { name: 'Jane Phiri', student: 'BUN/AGR/2025/045', semester: '2026/1', balance: 180000, due: '2026-03-20', feeType: 'Tuition Fee' },
    'INV-2026-003': { name: 'Alex Banda', student: 'BUN/IRR/2025/001', semester: '2026/1', balance: 50000, due: '2026-04-15', feeType: 'Union Fee' },
    'INV-2026-004': { name: 'Alex Banda', student: 'BUN/IRR/2025/001', semester: '2026-04-15', balance: 30000, due: '2026-04-15', feeType: 'Library Fee' }
  },
  UNIMA: {
    'INV-UNI-456': { name: 'John Smith', student: 'UNIMA/ENG/2024/123', semester: '2026/1', balance: 320000, due: '2026-04-10', feeType: 'Tuition Fee' },
    'INV-UNI-457': { name: 'Grace Mwale', student: 'UNIMA/LAW/2024/078', semester: '2026/1', balance: 290000, due: '2026-04-05', feeType: 'Tuition Fee' },
    'INV-UNI-458': { name: 'John Smith', student: 'UNIMA/ENG/2024/123', semester: '2026/1', balance: 60000, due: '2026-04-10', feeType: 'Union Fee' },
    'INV-UNI-459': { name: 'John Smith', student: 'UNIMA/ENG/2024/123', semester: '2026/1', balance: 40000, due: '2026-04-10', feeType: 'Library Fee' }
  },
  MUST: {
    'INV-MST-901': { name: 'Kelvin Chalamira', student: 'MUST/BIT/2025/001', semester: '2026/1', balance: 450000, due: '2026-05-10', feeType: 'Tuition Fee' },
    'INV-MST-902': { name: 'Loveness Kapichi', student: 'MUST/BSC/2025/045', semester: '2026/1', balance: 400000, due: '2026-04-20', feeType: 'Tuition Fee' },
    'INV-MST-903': { name: 'Kelvin Chalamira', student: 'MUST/BIT/2025/001', semester: '2026/1', balance: 70000, due: '2026-05-10', feeType: 'Union Fee' },
    'INV-MST-904': { name: 'Kelvin Chalamira', student: 'MUST/BIT/2025/001', semester: '2026/1', balance: 50000, due: '2026-05-10', feeType: 'Library Fee' }
  },
  MUBAS: {
    'INV-MUB-101': { name: 'Patrick Chirwa', student: 'MUBAS/BUS/2025/034', semester: '2026/1', balance: 195000, due: '2026-04-20', feeType: 'Tuition Fee' },
    'INV-MUB-102': { name: 'Veronica Lungu', student: 'MUBAS/IT/2025/067', semester: '2026/1', balance: 210000, due: '2026-04-12', feeType: 'Tuition Fee' },
    'INV-MUB-103': { name: 'Patrick Chirwa', student: 'MUBAS/BUS/2025/034', semester: '2026/1', balance: 35000, due: '2026-04-20', feeType: 'Union Fee' },
    'INV-MUB-104': { name: 'Patrick Chirwa', student: 'MUBAS/BUS/2025/034', semester: '2026/1', balance: 25000, due: '2026-04-20', feeType: 'Library Fee' }
  }
};

function loadData() {
  // Load Invoice DB
  if (fs.existsSync(DATA_FILE)) {
    try {
      db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      console.log('✅ Database loaded from data.json');
    } catch (e) { db = DEFAULT_DB; }
  } else {
    db = DEFAULT_DB;
    console.log('ℹ️ data.json not found. Using default mock data.');
  }

  // Load Users DB
  if (fs.existsSync(USERS_FILE)) {
    try {
      usersDb = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
      console.log('✅ Users database loaded from users.json');
    } catch (e) { usersDb = {}; }
  } else {
    usersDb = {};
    console.log('ℹ️ users.json not found. Starting with empty users.');
  }

  // Load Transactions DB
  if (fs.existsSync(TRANSACTIONS_FILE)) {
    try {
      transactionsDb = JSON.parse(fs.readFileSync(TRANSACTIONS_FILE, 'utf8'));
      console.log('✅ Transactions database loaded from transactions.json');
    } catch (e) { transactionsDb = []; }
  } else {
    transactionsDb = [];
    console.log('✨ Initializing transactions.json.');
  }
}

// Helper: Generate a secure random OTP
function generateOtp(length = 6) {
  return crypto.randomInt(0, 10 ** length).toString().padStart(length, '0');
}

// Helper: SHA256 Hash for passwords
function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function saveUsers() {
  fs.writeFileSync(USERS_FILE, JSON.stringify(usersDb, null, 2));
}

function saveTransactions() {
  fs.writeFileSync(TRANSACTIONS_FILE, JSON.stringify(transactionsDb, null, 2));
}

// Helper: FNV-1a Hash for integrity (matches frontend logic)
function generateHash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0;
  }
  return h.toString(16).toUpperCase().padStart(8, '0');
}

// Routes
app.get('/api/health', (req, res) => {
  res.json({ status: 'online', timestamp: new Date().toISOString() });
});

// GET Wallet Balance from PayChangu
app.get('/api/wallet-balance', async (req, res) => {
  const currency = req.query.currency || 'MWK';
  try {
    const response = await axios.get(`https://api.paychangu.com/wallet-balance?currency=${currency}`, {
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${PAYCHANGU_CREDENTIALS.secretKey}`
      }
    });
    res.json(response.data);
  } catch (error) {
    console.error('❌ Error fetching wallet balance:', error.message);
    const status = error.response ? error.response.status : 502;
    const msg = error.response && error.response.data ? error.response.data : { msg: error.message };
    res.status(status).json(msg);
  }
});

// Middleware for admin authentication
const requireAdminAuth = (req, res, next) => {
  const providedKey = req.headers['x-admin-api-key'];
  if (!ADMIN_API_KEY || providedKey !== ADMIN_API_KEY) {
    return res.status(403).json({ code: 'E403', msg: 'Forbidden: Invalid or missing admin API key.' });
  }
  next();
};

// Admin login endpoint
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;

  // --- For Debugging ---
  console.log('\n[DEBUG] Admin Login Attempt:', new Date().toISOString());
  console.log('[DEBUG] Received Body:', req.body);
  console.log(`[DEBUG] Received Username: "${username}" | Expected: "${ADMIN_CREDENTIALS.username}"`);
  console.log(`[DEBUG] Received Password: "${password}" | Expected: "${ADMIN_CREDENTIALS.password}"`);
  console.log('[DEBUG] Match Result:', username === ADMIN_CREDENTIALS.username && password === ADMIN_CREDENTIALS.password, '\n');
  // --- End Debugging ---

  if (!username || !password) {
    return res.status(400).json({ code: 'E400', msg: 'Username and password are required.' });
  }

  if (username === ADMIN_CREDENTIALS.username && password === ADMIN_CREDENTIALS.password) {
    // Generate a session token (in production, use JWT or proper session management)
    const sessionToken = crypto.randomBytes(32).toString('hex');
    res.json({ 
      success: true, 
      token: sessionToken,
      msg: 'Admin login successful.' 
    });
  } else {
    res.status(401).json({ code: 'E401', msg: 'Invalid admin credentials.' });
  }
});

app.post('/api/send-otp', async (req, res) => {
  const { phone } = req.body;
  if (!phone) {
    return res.status(400).json({ msg: 'Phone number is required.' });
  }

  const otp = generateOtp();
  const expires = Date.now() + 5 * 60 * 1000; // 5-minute expiry

  otpStore[phone] = { code: otp, expires };

  // without Twilio we simply return the OTP in the response for display
  res.json({ success: true, msg: `OTP sent to ${phone}`, simulatedOtp: otp });
});

app.get('/api/admin/transactions', requireAdminAuth, (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const search = req.query.search ? req.query.search.toLowerCase() : '';

  const startIndex = (page - 1) * limit;
  const endIndex = page * limit;

  // Return transactions sorted by most recent first
  let sorted = [...transactionsDb].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  if (search) {
    sorted = sorted.filter(t => 
      t.txId.toLowerCase().includes(search) ||
      t.invId.toLowerCase().includes(search) ||
      (t.phone && t.phone.includes(search)) ||
      t.provider.toLowerCase().includes(search)
    );
  }

  const paginatedData = sorted.slice(startIndex, endIndex);

  res.json({
    data: paginatedData,
    meta: {
      total: sorted.length,
      page,
      limit,
      totalPages: Math.ceil(sorted.length / limit) || 1
    }
  });
});

app.post('/api/forgot-password', async (req, res) => {
  const { phone } = req.body;
  if (!usersDb[phone]) {
    // Still return a success-like message to prevent user enumeration
    console.log(`⚠️ Password reset attempt for non-existent user: ${phone}`);
    return res.json({ success: true, msg: `If an account with ${phone} exists, a reset code has been sent.` });
  }

  const otp = generateOtp();
  const expires = Date.now() + 5 * 60 * 1000; // 5-minute expiry

  // Store reset OTP
  otpStore[phone] = {
    code: otp,
    expires,
    purpose: 'reset'
  };

  const message = `Your UNI-Pay password reset code is: ${otp}.`;

  // Twilio removed – return OTP in response
  console.log(`✉️  Password reset OTP for ${phone}: ${otp}`);
  res.json({ success: true, msg: `Password reset code sent to ${phone}`, simulatedOtp: otp });
});

app.post('/api/reset-password', (req, res) => {
  const { phone, otp, newPassword } = req.body;

  if (!phone || !otp || !newPassword || newPassword.length < 6) {
    return res.status(400).json({ msg: 'Phone, valid OTP, and new password (min. 6 chars) are required.' });
  }

  const pendingReset = otpStore[phone];

  if (!pendingReset || pendingReset.expires < Date.now() || pendingReset.purpose !== 'reset' || pendingReset.code !== otp) {
    if (pendingReset) delete otpStore[phone];
    return res.status(400).json({ code: 'E007', msg: 'Reset code is invalid or has expired.' });
  }

  usersDb[phone].passwordHash = sha256(newPassword);
  saveUsers();
  delete otpStore[phone];

  console.log(`✅ Password reset successfully for user: ${phone}`);
  res.json({ success: true, msg: 'Password has been reset successfully. You can now log in.' });
});

app.post('/api/register', async (req, res) => {
  const { name, phone, email, password } = req.body;

  if (!name || !phone || !password) {
    return res.status(400).json({ msg: 'Name, phone, and password are required.' });
  }

  if (usersDb[phone]) {
    return res.status(409).json({ code: 'E011', msg: 'An account with this phone number already exists.' });
  }

  const passwordHash = sha256(password);
  const otp = generateOtp();
  const expires = Date.now() + 5 * 60 * 1000; // 5-minute expiry

  // Store registration data along with OTP
  otpStore[phone] = {
    code: otp,
    expires,
    purpose: 'register',
    userData: { name, email, passwordHash }
  };

  // Twilio removed – return OTP in response only
  console.log(`✉️  Registration OTP for ${phone}: ${otp}`);
  res.json({ success: true, msg: `Verification OTP sent to ${phone}`, simulatedOtp: otp });
});

app.post('/api/register/verify', (req, res) => {
  const { phone, otp } = req.body;
  const pendingUser = otpStore[phone];

  if (!pendingUser || pendingUser.expires < Date.now() || pendingUser.purpose !== 'register') {
    if (pendingUser) delete otpStore[phone];
    return res.status(400).json({ code: 'E007', msg: 'Verification code is invalid or has expired. Please try registering again.' });
  }

  if (pendingUser.code !== otp) {
    return res.status(400).json({ code: 'E007', msg: 'Incorrect verification code.' });
  }

  const { name, email, passwordHash } = pendingUser.userData;
  const newUser = { name, phone, email, passwordHash, joined: new Date().toISOString() };
  usersDb[phone] = newUser;
  saveUsers();
  delete otpStore[phone];
  console.log(`✅ New user verified and registered: ${name} (${phone})`);
  const { passwordHash: _, ...safeUser } = newUser;
  res.status(201).json(safeUser);
});

app.post('/api/login', (req, res) => {
  const { phone, password } = req.body;
  const user = usersDb[phone];

  if (!user) {
    return res.status(404).json({ code: 'E012', msg: 'No account found with this phone number.' });
  }

  const passwordHash = sha256(password);
  if (user.passwordHash !== passwordHash) {
    return res.status(401).json({ code: 'E013', msg: 'Incorrect password.' });
  }

  const { passwordHash: _, ...safeUser } = user;
  res.json(safeUser);
});

app.post('/api/lookup', (req, res) => {
  const { uni, invId } = req.body;
  
  if (!db[uni]) {
    return res.status(404).json({ code: 'E004', msg: 'University not found.' });
  }

  const invoice = db[uni][invId];
  if (!invoice) {
    return res.status(404).json({ code: 'E004', msg: 'Invoice not found.' });
  }

  // Return invoice details
  res.json({ ...invoice, id: invId, uni });
});

app.post('/api/lookup-student', (req, res) => {
  const { uni, regNum } = req.body;

  if (!db[uni]) {
    return res.status(404).json({ code: 'E004', msg: 'University not found.' });
  }

  // Search for student in the university records
  const uniDb = db[uni];
  for (const [invId, record] of Object.entries(uniDb)) {
    if (record.student && record.student.toUpperCase() === regNum.toUpperCase()) {
      return res.json({ ...record, invId, uni });
    }
  }

  res.status(404).json({ code: 'E004', msg: 'Student record not found.' });
});

// ============================================================================
// ROUTE: direct charge via PayChanu API (used by the original app.js logic)
// ============================================================================
app.post('/api/pay', async (req, res) => {
  const { invId, amount, provider, phone, bankAccount, idemKey, otp, studentName, uni, feeType, email } = req.body;

  // --- OTP Verification ---
  const storedOtp = otpStore[phone];
  if (!storedOtp || storedOtp.expires < Date.now()) {
    delete otpStore[phone];
    return res.status(400).json({ code: 'E007', msg: 'OTP is invalid or has expired. Please try again.' });
  }
  if (storedOtp.code !== otp) {
    // NOTE: In a real app, you would add rate limiting for OTP attempts here.
    return res.status(400).json({ code: 'E007', msg: 'Incorrect OTP.' });
  }

  // OTP is correct, clear it so it cannot be re-used
  delete otpStore[phone];

  // --- Process Payment via PayChangu or Bank Transfer ---
  // The payload differs depending on whether we're charging a mobile money
  // number or performing a direct bank transfer.  Check the official PayChangu
  // docs for the correct fields (source_phone vs source_account, etc.).
  const payload = {
    amount: amount,
    currency: 'MWK',
    description: `Fee payment for invoice ${invId}`,
    reference: idemKey
  };

  if (provider === 'National Bank' && bankAccount) {
    // real bank transfer - send account instead of phone
    payload.source_account = bankAccount;
  } else {
    payload.source_phone = phone;
  }

  try {
    const paychanguResponse = await axios.post(
      'https://api.paychangu.com/v1/charges',
      payload,
      {
        headers: {
          'Authorization': `Bearer ${PAYCHANGU_CREDENTIALS.secretKey}`
        }
      }
    );

    // Assuming the API call was successful, use the response to create our transaction record.
    const txId = paychanguResponse.data.id; // <-- Use the actual transaction ID from PayChangu's response
    const timestamp = new Date().toISOString();
    const integrity = generateHash(`${txId}|${invId}|${amount}|${provider}`);

    const transactionRecord = {
      txId,
      invId,
      studentName: studentName || 'Unknown',
      uni: uni || 'Unknown',
      feeType: feeType || 'Unknown',
      amount,
      provider,
      phone,
      email: email || '',
      status: 'CLEARED',
      timestamp,
      integrity
    };

    transactionsDb.push(transactionRecord);
    saveTransactions();
    console.log(`✅ Payment SUCCESS via PayChanu for ${invId}. Ref: ${txId}`);

    res.json(transactionRecord);
  } catch (error) {
    console.error('❌ PayChanu API Error:', error.response ? JSON.stringify(error.response.data, null, 2) : error.message);
    // propagate error to client rather than faking a result
    const status = error.response ? error.response.status : 502;
    const msg = error.response && error.response.data ? error.response.data : { msg: error.message };
    return res.status(status).json({ error: msg });
  }
});

// -------------------------------
// ADDITIONAL PAYCHANGU HELPERS
// -------------------------------

/**
 * Render a simple HTML form pointing at PayChangu's hosted-payment-page endpoint.
 * The client can either navigate to `/paychangu/hosted` with query parameters
 * or the server can build the fields dynamically.  After the form is submitted
 * the user will be redirected to `return_url` and PayChangu will POST to
 * `callback_url` when the transaction state changes.
 *
 * Example usage from browser:
 *   window.location = `/paychangu/hosted?tx_ref=inv123&amount=500&currency=MWK&email=user@example.com`;
 */
app.get('/paychangu/hosted', (req, res) => {
  const {
    tx_ref,
    amount,
    currency = 'MWK',
    email = '',
    first_name = '',
    last_name = '',
    title = '',
    description = '',
    meta = '',
    callback_url = '',
    return_url = ''
  } = req.query;

  if (!tx_ref || !amount) {
    return res.status(400).send('tx_ref and amount are required');
  }

  // Build form HTML (auto-submits when page loads)
  const html = `
    <!doctype html>
    <html><head><meta charset="utf-8"><title>Redirecting to PayChangu...</title></head>
    <body>
    <form id="payForm" method="POST" action="https://api.paychangu.com/hosted-payment-page">
      <input type="hidden" name="public_key" value="${PAYCHANGU_CREDENTIALS.publicKey}" />
      <input type="hidden" name="tx_ref" value="${tx_ref}" />
      <input type="hidden" name="amount" value="${amount}" />
      <input type="hidden" name="currency" value="${currency}" />
      <input type="hidden" name="email" value="${email}" />
      <input type="hidden" name="first_name" value="${first_name}" />
      <input type="hidden" name="last_name" value="${last_name}" />
      <input type="hidden" name="title" value="${title}" />
      <input type="hidden" name="description" value="${description}" />
      <input type="hidden" name="meta" value="${meta}" />
      <input type="hidden" name="callback_url" value="${callback_url}" />
      <input type="hidden" name="return_url" value="${return_url}" />
      <noscript><button type="submit">Continue to payment</button></noscript>
    </form>
    <script>document.getElementById('payForm').submit();</script>
    </body></html>
  `;

  res.send(html);
});

/**
 * Simple webhook endpoint that PayChangu can call after the payment is completed.
 * You should verify the payload signature using the secret key – consult the
 * official docs for the exact method.  This sample just logs the body.
 */
app.post('/paychangu/callback', express.json({
  verify: (req, res, buf) => { req.rawBody = buf; }
}), (req, res) => {
  console.log('🔔 PayChangu webhook received:', req.body);
  const signature = req.headers['x-paychangu-signature'];

  if (!signature) {
    return res.status(401).send('Missing signature');
  }

  const expectedSignature = crypto
    .createHmac('sha512', PAYCHANGU_CREDENTIALS.secretKey)
    .update(req.rawBody)
    .digest('hex');

  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
    console.error('❌ Invalid Webhook Signature');
    return res.status(401).send('Unauthorized');
  }

  res.json({ success: true });
});

// Start Server
loadData();
app.listen(PORT, () => {
  console.log('\n' + '='.repeat(60));
  console.log('🚀 UNI-Pay MW Backend Server Started Successfully!');
  console.log('='.repeat(60));
  console.log(`\n📍 Server URL: http://localhost:${PORT}`);
  console.log(`📍 API Base: http://localhost:${PORT}/api`);
  console.log(`\n🔐 Admin Credentials:`);
  console.log(`   Username: ${ADMIN_CREDENTIALS.username}`);
  console.log(`   Password: ${ADMIN_CREDENTIALS.password}`);
  console.log(`\n✅ Features Enabled:`);
  console.log(`   • User Registration & Login`);
  console.log(`   • Invoice Lookup`);
  console.log(`   • OTP Payment Verification`);
  console.log(`   • Admin Dashboard (Protected)`);
  console.log(`   • Transaction History`);
  console.log(`\n⚠️  Security Notice:`);
  console.log(`   Change admin credentials in .env before production!`);
  console.log('\n' + '='.repeat(60) + '\n');
});