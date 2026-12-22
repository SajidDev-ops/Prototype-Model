// DealMind app: signup/login API backed by MySQL. Used by server.js (local/Railway) and by the Netlify function.
try { require('dotenv').config(); } catch {}
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mysql = require('mysql2/promise');

// Works with your own .env (DB_*) or with Railway's MySQL variables (MYSQL*), whichever is set.
const env = process.env;
const PORT = env.PORT || 3000;
const DB_HOST = env.DB_HOST || env.MYSQLHOST || 'localhost';
const DB_PORT = env.DB_PORT || env.MYSQLPORT || 3306;
const DB_USER = env.DB_USER || env.MYSQLUSER || 'root';
const DB_PASSWORD = env.DB_PASSWORD || env.MYSQLPASSWORD || '';
const DB_NAME = env.DB_NAME || env.MYSQLDATABASE || 'dealmind';

// Aiven and other cloud MySQL give one "Service URI" like mysql://user:pass@host:port/defaultdb?ssl-mode=REQUIRED
let dbConf = { host: DB_HOST, port: +DB_PORT, user: DB_USER, password: DB_PASSWORD, database: DB_NAME };
if (env.DATABASE_URL) {
  const u = new URL(env.DATABASE_URL);
  dbConf = { host: u.hostname, port: +(u.port || 3306), user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password), database: u.pathname.slice(1) || 'defaultdb' };
}
const useSSL = env.DB_SSL === 'true' || /ssl-mode=required/i.test(env.DATABASE_URL || '');
// Hostinger gives "localhost"; Node.js should use 127.0.0.1 (localhost can resolve to IPv6, which the DB user may not allow).
if (dbConf.host === 'localhost') dbConf.host = '127.0.0.1';
// Login cookie key: JWT_SECRET if set, else derived on the server from the database password (never shown to anyone).
const JWT_SECRET = env.JWT_SECRET || (dbConf.password
  ? require('crypto').createHmac('sha256', dbConf.password).update('dealmind-login-key-v1').digest('hex')
  : undefined);
if (useSSL) dbConf.ssl = env.DB_CA ? { ca: env.DB_CA.replace(/\\n/g, '\n') } : { rejectUnauthorized: false };
const COOKIE_SECURE = env.COOKIE_SECURE || (env.RAILWAY_ENVIRONMENT || env.AWS_LAMBDA_FUNCTION_NAME || env.NETLIFY ? 'true' : 'false');

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('Set JWT_SECRET to a random string of at least 32 characters.');
}

const db = mysql.createPool({ ...dbConf, waitForConnections: true, connectionLimit: 5 });

const app = express();
const api = express.Router();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false })); // pages use Google Fonts and inline scripts
app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());

const COOKIE = 'dm_session';
const cookieOpts = { httpOnly: true, sameSite: 'lax', secure: COOKIE_SECURE === 'true', maxAge: 7 * 24 * 3600 * 1000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Slow down password guessing: 10 tries per 15 minutes per IP on login/signup.
// Visitor IP: Netlify puts it in a header, elsewhere Express finds it.
const clientIp = req => req.get('x-nf-client-connection-ip') || req.ip || (req.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => ipKeyGenerator(clientIp(req)), validate: false,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.' } });

function logEvent(userId, email, event, req) {
  return db.execute(
    'INSERT INTO login_events (user_id, email, event, ip, user_agent) VALUES (?, ?, ?, ?, ?)',
    [userId, email, event, clientIp(req), (req.get('user-agent') || '').slice(0, 255)]
  ).catch(err => console.error('log event failed:', err.message));
}

function startSession(res, user) {
  const token = jwt.sign({ uid: user.id }, JWT_SECRET, { expiresIn: '7d' });
  res.cookie(COOKIE, token, cookieOpts);
}

function requireUser(req, res, next) {
  try {
    req.uid = jwt.verify(req.cookies[COOKIE] || '', JWT_SECRET).uid;
    next();
  } catch {
    res.status(401).json({ error: 'Not logged in' });
  }
}

// ---------- Sign up ----------
api.post('/signup', authLimiter, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const phone = String(req.body.phone || '').replace(/[^\d+]/g, '');
  const password = String(req.body.password || '');

  if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'Please enter your name.' });
  if (!EMAIL_RE.test(email) || email.length > 190) return res.status(400).json({ error: 'Please enter a valid email.' });
  if (phone && !/^\+?\d{10,15}$/.test(phone)) return res.status(400).json({ error: 'Please enter a valid phone number.' });
  if (password.length < 8 || password.length > 72) return res.status(400).json({ error: 'Password must be 8 to 72 characters.' });

  try {
    const hash = await bcrypt.hash(password, 12);
    const [r] = await db.execute(
      'INSERT INTO users (name, email, phone, password_hash, last_login_at) VALUES (?, ?, ?, ?, NOW())',
      [name, email, phone || null, hash]
    );
    await logEvent(r.insertId, email, 'signup', req);
    startSession(res, { id: r.insertId });
    res.status(201).json({ ok: true, user: { name, email } });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
    console.error('signup failed:', err.message);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

// ---------- Log in ----------
api.post('/login', authLimiter, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });

  try {
    const [rows] = await db.execute('SELECT id, name, email, password_hash FROM users WHERE email = ?', [email]);
    const user = rows[0];
    const ok = user && await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      await logEvent(user ? user.id : null, email, 'login_failed', req);
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    await db.execute('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
    await logEvent(user.id, email, 'login_ok', req);
    startSession(res, user);
    res.json({ ok: true, user: { name: user.name, email: user.email } });
  } catch (err) {
    console.error('login failed:', err.message);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

// ---------- Who am I / log out ----------
// Visitors who are not logged in get { user: null } (not an error, so browsers don't log one on every page).
api.get('/me', (req, res, next) => optionalUser(req, res, next), async (req, res) => {
  if (!req.uid) return res.json({ user: null });
  const [rows] = await db.execute(
    'SELECT name, email, phone, created_at, last_login_at FROM users WHERE id = ?', [req.uid]);
  res.json({ user: rows[0] || null });
});

api.post('/logout', async (req, res) => {
  try {
    const { uid } = jwt.verify(req.cookies[COOKIE] || '', JWT_SECRET);
    const [rows] = await db.execute('SELECT email FROM users WHERE id = ?', [uid]);
    if (rows[0]) await logEvent(uid, rows[0].email, 'logout', req);
  } catch { /* already logged out */ }
  res.clearCookie(COOKIE, { ...cookieOpts, maxAge: undefined });
  res.json({ ok: true });
});


// ---------- AI shopping assistant (Claude + live web search) ----------
// Needs ANTHROPIC_API_KEY in the server's environment variables. Without it the chatbot shows demo answers.
const { DEAL_SYSTEM, linksPrompt } = require('./prompts');
const AI_MODEL = env.AI_MODEL || 'claude-sonnet-5-5';
// Google retires older Gemini models for new keys, so try a list and remember the first one that works.
const GEMINI_MODELS = (env.GEMINI_MODEL ? [env.GEMINI_MODEL] : []).concat(['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3-flash-preview']);
let geminiModelOk = null;
// Which AI to use: Claude (ANTHROPIC_API_KEY), then Groq (GROQ_API_KEY), then Google Gemini (GEMINI_API_KEY / GOOGLE_API_KEY).
const geminiKey = () => env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
const aiReady = () => !!(env.ANTHROPIC_API_KEY || env.GROQ_API_KEY || geminiKey());
const optionalUser = (req, res, next) => {
  try { req.uid = jwt.verify(req.cookies[COOKIE] || '', JWT_SECRET).uid; } catch { req.uid = null; }
  next();
};
// Free questions per day: 5 for visitors, 50 for logged-in members (protects your AI bill from abuse).
const askLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, standardHeaders: true, legacyHeaders: false, validate: false,
  limit: req => (req.uid ? +(env.AI_DAILY_LIMIT_MEMBER || 50) : +(env.AI_DAILY_LIMIT_GUEST || 5)),
  keyGenerator: req => (req.uid ? 'u:' + req.uid : 'ip:' + ipKeyGenerator(clientIp(req))),
  handler: (req, res) => res.status(429).json({ code: 'limit', loggedIn: !!req.uid,
    error: req.uid ? "You've used today's AI questions. Please come back tomorrow."
                   : "You've used today's free AI questions. Sign up free to get 50 a day." })
});

// Google Gemini with Google Search grounding. Search links come back as Google redirect links,
// so we follow each one to learn the real store page (used to check the AI's store links).
async function resolveRedirect(u) {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(u, { method: 'HEAD', redirect: 'manual', signal: ctl.signal });
    clearTimeout(t);
    return r.headers.get('location') || u;
  } catch { return u; }
}
async function callGemini(system, userText) {
  const base = env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
  const models = geminiModelOk ? [geminiModelOk] : [...new Set(GEMINI_MODELS)];
  let data = null, lastErr = null;
  for (const model of models) {
    const r = await fetch(`${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 4096 }
      })
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { data = d; if (geminiModelOk !== model) { geminiModelOk = model; console.log('Using Gemini model', model); } break; }
    lastErr = new Error((d.error && d.error.message) || 'AI request failed'); lastErr.status = r.status;
    // 404 / "not found" / "no longer available": try the next model. Anything else (bad key, quota): stop.
    // 404 / retired model, or 429 quota on this model (new free keys often have 0 quota on bigger models): try the next one.
    const tryNext = r.status === 404 || /not (found|supported)|no longer available/i.test(lastErr.message) || (r.status === 429 && /quota/i.test(lastErr.message));
    if (!tryNext) throw lastErr;
    console.error('Gemini model unavailable, trying next:', model);
    if (geminiModelOk === model) geminiModelOk = null;
  }
  if (!data) throw lastErr || new Error('No Gemini model available');
  const cand = (data.candidates || [])[0] || {};
  const text = ((cand.content && cand.content.parts) || []).map(p => p.text || '').join('');
  const chunks = ((cand.groundingMetadata && cand.groundingMetadata.groundingChunks) || []).map(c => c.web && c.web.uri).filter(Boolean).slice(0, 15);
  const sources = await Promise.all(chunks.map(u => /vertexaisearch|grounding-api-redirect/.test(u) ? resolveRedirect(u) : u));
  return { text, sources: [...new Set(sources)] };
}
async function callAI(system, userText, maxSearches) {
  if (env.ANTHROPIC_API_KEY) return callClaude(system, userText, maxSearches);
  if (env.GROQ_API_KEY) return callGroq(system, userText);
  return callGemini(system, userText);
}

// Groq: OpenAI's open GPT-OSS models with Groq's built-in browser search (live web pages).
const GROQ_MODELS = (env.GROQ_MODEL ? [env.GROQ_MODEL] : []).concat(['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
let groqModelOk = null;
function urlsIn(x, out = []) {
  if (typeof x === 'string') { for (const m of x.match(/https?:\/\/[^\s"'<>)\]】]+/g) || []) out.push(m.replace(/[.,;]+$/, '')); }
  else if (Array.isArray(x)) x.forEach(v => urlsIn(v, out));
  else if (x && typeof x === 'object') Object.values(x).forEach(v => urlsIn(v, out));
  return out;
}
async function callGroq(system, userText) {
  const base = env.GROQ_BASE_URL || 'https://api.groq.com';
  const models = [...new Set([groqModelOk, ...GROQ_MODELS].filter(Boolean))];
  let lastErr = null;
  for (const model of models) {
    const r = await fetch(`${base}/openai/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.GROQ_API_KEY },
      body: JSON.stringify({
        model, temperature: 0.3, max_completion_tokens: 6000, reasoning_effort: 'low',
        messages: [{ role: 'system', content: system }, { role: 'user', content: userText }],
        tools: [{ type: 'browser_search' }], tool_choice: 'required'
      })
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      if (groqModelOk !== model) { groqModelOk = model; console.log('Using Groq model', model); }
      const msg = ((d.choices || [])[0] || {}).message || {};
      // Citation marks like 【2†L6-L10】 are removed so the JSON answer parses cleanly.
      const text = String(msg.content || '').replace(/【[^】]*】/g, '');
      // Real page addresses the browser search visited (used to check the store links the AI gives).
      const sources = [...new Set(urlsIn([msg.executed_tools, msg.tool_calls]))].slice(0, 40);
      return { text, sources };
    }
    lastErr = new Error((d.error && d.error.message) || 'AI request failed'); lastErr.status = r.status;
    const tryNext = r.status === 404 || r.status === 429 || /not (found|supported)|does not exist|decommissioned/i.test(lastErr.message);
    if (!tryNext) throw lastErr;
    console.error('Groq model unavailable, trying next:', model, r.status);
    if (groqModelOk === model) groqModelOk = null;
  }
  throw lastErr || new Error('No Groq model available');
}

async function callClaude(system, userText, maxSearches) {
  const messages = [{ role: 'user', content: userText }];
  for (let turn = 0; turn < 4; turn++) {
    const r = await fetch((env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') + '/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: AI_MODEL, max_tokens: 4096, system, messages,
        tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: maxSearches,
          user_location: { type: 'approximate', country: 'IN', timezone: 'Asia/Kolkata' } }]
      })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error((data.error && data.error.message) || 'AI request failed'); e.status = r.status; throw e; }
    if (data.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: data.content }); continue; }
    // Real page addresses that came back from the web search (used to check the store links the AI gives).
    const sources = [];
    for (const b of data.content || []) {
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) b.content.forEach(r => r && r.url && sources.push(r.url));
      if (b.type === 'text' && Array.isArray(b.citations)) b.citations.forEach(c => c && c.url && sources.push(c.url));
    }
    for (const m of messages) if (Array.isArray(m.content)) for (const b of m.content)
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) b.content.forEach(r => r && r.url && sources.push(r.url));
    return { text: (data.content || []).filter(b => b.type === 'text').map(b => b.text).join(''), sources: [...new Set(sources)] };
  }
  throw new Error('AI took too long');
}
function parseJSON(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('AI did not return JSON');
  return JSON.parse(text.slice(a, b + 1));
}
const clip = (v, n) => String(v == null ? '' : v).slice(0, n);

api.post('/ask', optionalUser, askLimiter, async (req, res) => {
  if (!aiReady()) return res.status(503).json({ code: 'ai_not_configured', error: 'AI is not set up yet.' });
  try {
    if (req.body.mode === 'links') {
      const product = clip(req.body.product, 200);
      const stores = (Array.isArray(req.body.stores) ? req.body.stores : []).slice(0, 6).map(x => clip(x, 40)).filter(Boolean);
      if (!product || !stores.length) return res.status(400).json({ error: 'Missing product or stores.' });
      const out = await callAI('You find exact product listing links on Indian online stores. Reply with JSON only.', linksPrompt(product, stores), 4);
      return res.json({ value: parseJSON(out.text), sources: out.sources });
    }
    const q = clip(req.body.q, 500).trim();
    if (!q) return res.status(400).json({ error: 'Ask a question.' });
    const history = (Array.isArray(req.body.history) ? req.body.history : []).slice(-8)
      .map(m => (m && m.r === 'u' ? 'Shopper: ' : 'DealMind: ') + clip(m && m.t, 600)).join('\n');
    const out = await callAI(DEAL_SYSTEM,
      `Today is ${new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'long' })}.\n\nConversation so far:\n${history}\nShopper: ${q}\n\nAnswer the shopper's last message.`, 6);
    res.json({ value: parseJSON(out.text), sources: out.sources });
  } catch (err) {
    console.error('ask failed:', err.status || '', err.message);
    const busy = err.status === 429 || err.status === 529;
    res.status(busy ? 503 : 502).json({ code: busy ? 'busy' : 'ai_error',
      error: busy ? 'The AI is busy right now. Please try again in a minute.' : 'The AI could not answer that. Please try again.' });
  }
});

// ---------- Price tracker (paste a link, price history, deals feed, price-drop alerts) ----------
const trackerApi = require('./tracker')({ api, db, callAI, parseJSON, clip, optionalUser, requireUser, askLimiter, aiReady, resolveRedirect });

let readyPromise = null;
const ready = () => (readyPromise ||= setupTables().then(() => trackerApi.setupTrackerTables()).catch(e => { readyPromise = null; throw e; }));
const whenReady = (req, res, next) => ready().then(() => next()).catch(err => {
  console.error('database not ready:', err.message);
  res.status(503).json({ error: 'Database is not reachable. Check the database settings.' });
});
app.use('/api', whenReady, api);
app.use('/.netlify/functions/api', whenReady, api);

app.use('/api', (err, req, res, next) => { console.error('api error:', err.message); res.status(500).json({ error: 'Something went wrong. Please try again.' }); });

// ---------- Website pages ----------
// Sitemap for Google: home, deals (each category) and every tracked product page.
app.get('/sitemap.xml', async (req, res) => {
  const base = 'https://' + (req.get('host') || 'trydealmind.store').replace(/[^a-z0-9.:-]/gi, '');
  const urls = [base + '/', base + '/deals', ...trackerApi.CATEGORIES.map(c => base + '/deals?category=' + encodeURIComponent(c))];
  try {
    await ready();
    const [rows] = await db.query('SELECT id, last_checked_at FROM products WHERE last_checked_at > NOW() - INTERVAL 30 DAY ORDER BY id LIMIT 5000');
    rows.forEach(r => urls.push(base + '/product?id=' + r.id));
  } catch {}
  const esc = u => u.replace(/&/g, '&amp;');
  res.type('application/xml').set('cache-control', 'public, max-age=3600').send(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + urls.map(u => `  <url><loc>${esc(u)}</loc></url>`).join('\n') + '\n</urlset>\n');
});
app.get('/favicon.ico', (req, res) => res.redirect(301, '/favicon.svg'));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], maxAge: '1h' }));

// Create the tables on first start, so no manual SQL step is needed.
async function setupTables() {
  await db.query(`CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(190) NOT NULL UNIQUE,
    phone VARCHAR(20) NULL,
    password_hash VARCHAR(100) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login_at TIMESTAMP NULL)`);
  await db.query(`CREATE TABLE IF NOT EXISTS login_events (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NULL,
    email VARCHAR(190) NOT NULL,
    event ENUM('signup','login_ok','login_failed','logout') NOT NULL,
    ip VARCHAR(45) NULL,
    user_agent VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (user_id), INDEX (email),
    CONSTRAINT fk_events_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL)`);
}

module.exports = { app, db, ready };
