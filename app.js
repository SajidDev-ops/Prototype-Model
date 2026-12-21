// DealMind app: signup/login API backed by MySQL. Used by server.js (local/Railway) and by the Netlify function.
try { require('dotenv').config(); } catch {}
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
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
  keyGenerator: clientIp, validate: false,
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
api.get('/me', requireUser, async (req, res) => {
  const [rows] = await db.execute(
    'SELECT name, email, phone, created_at, last_login_at FROM users WHERE id = ?', [req.uid]);
  if (!rows[0]) return res.status(401).json({ error: 'Not logged in' });
  res.json({ user: rows[0] });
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

let readyPromise = null;
const ready = () => (readyPromise ||= setupTables().catch(e => { readyPromise = null; throw e; }));
const whenReady = (req, res, next) => ready().then(() => next()).catch(err => {
  console.error('database not ready:', err.message);
  res.status(503).json({ error: 'Database is not reachable. Check the database settings.' });
});
app.use('/api', whenReady, api);
app.use('/.netlify/functions/api', whenReady, api);

// ---------- Website pages ----------
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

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
