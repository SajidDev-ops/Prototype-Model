// DealMind server: website + signup/login API backed by MySQL.
require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mysql = require('mysql2/promise');

const {
  PORT = 3000, DB_HOST = 'localhost', DB_PORT = 3306, DB_USER, DB_PASSWORD,
  DB_NAME = 'dealmind', JWT_SECRET, COOKIE_SECURE = 'false'
} = process.env;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('Set JWT_SECRET in .env to a random string of at least 32 characters.');
  process.exit(1);
}

const db = mysql.createPool({
  host: DB_HOST, port: +DB_PORT, user: DB_USER, password: DB_PASSWORD,
  database: DB_NAME, waitForConnections: true, connectionLimit: 10
});

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false })); // pages use Google Fonts and inline scripts
app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());

const COOKIE = 'dm_session';
const cookieOpts = { httpOnly: true, sameSite: 'lax', secure: COOKIE_SECURE === 'true', maxAge: 7 * 24 * 3600 * 1000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Slow down password guessing: 10 tries per 15 minutes per IP on login/signup.
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.' } });

function logEvent(userId, email, event, req) {
  return db.execute(
    'INSERT INTO login_events (user_id, email, event, ip, user_agent) VALUES (?, ?, ?, ?, ?)',
    [userId, email, event, req.ip || null, (req.get('user-agent') || '').slice(0, 255)]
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
app.post('/api/signup', authLimiter, async (req, res) => {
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
app.post('/api/login', authLimiter, async (req, res) => {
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
app.get('/api/me', requireUser, async (req, res) => {
  const [rows] = await db.execute(
    'SELECT name, email, phone, created_at, last_login_at FROM users WHERE id = ?', [req.uid]);
  if (!rows[0]) return res.status(401).json({ error: 'Not logged in' });
  res.json({ user: rows[0] });
});

app.post('/api/logout', async (req, res) => {
  try {
    const { uid } = jwt.verify(req.cookies[COOKIE] || '', JWT_SECRET);
    const [rows] = await db.execute('SELECT email FROM users WHERE id = ?', [uid]);
    if (rows[0]) await logEvent(uid, rows[0].email, 'logout', req);
  } catch { /* already logged out */ }
  res.clearCookie(COOKIE, { ...cookieOpts, maxAge: undefined });
  res.json({ ok: true });
});

// ---------- Website pages ----------
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

db.query('SELECT 1')
  .then(() => app.listen(PORT, () => console.log(`DealMind running at http://localhost:${PORT}`)))
  .catch(err => { console.error('Cannot connect to MySQL:', err.message, '\nCheck DB_* values in .env and that you ran schema.sql.'); process.exit(1); });
