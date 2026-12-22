import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';

const directory = path.dirname(fileURLToPath(import.meta.url));
const publicDirectory = path.join(directory, 'public');
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || Buffer.byteLength(jwtSecret) < 32) {
  throw new Error('JWT_SECRET must be set to a random value at least 32 bytes long.');
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL must be set to a PostgreSQL connection string.');
}

const { Pool } = pg;
const pool = new Pool({
  connectionString: databaseUrl,
  max: 10,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 10000,
});
if (process.env.VERCEL === '1') attachDatabasePool(pool);

const app = express();
const cookieName = 'leadloop_session';
const sessionDurationMs = 8 * 60 * 60 * 1000;
const resetTokenLifetimeMinutes = 30;
const allowedStages = new Set(['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost']);
const allowedStatuses = new Set(['Active', 'Customer', 'Inactive']);
const dummyPasswordHash = bcrypt.hashSync('invalid-password-for-timing', 12);
let mailTransporter;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: null,
    },
  },
}));
app.use(express.json({ limit: '16kb' }));
app.use(cookieParser());

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many failed sign-in attempts. Try again later.' },
});

const signupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many sign-up attempts. Try again later.' },
});

const passwordResetRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Try again later.' },
});

const passwordResetSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many password reset attempts. Try again later.' },
});

const publicLeadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many submissions. Try again later.' },
});

const asyncRoute = handler => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

const cleanString = value => typeof value === 'string' ? value.trim() : '';

function requireString(value, field, maxLength) {
  const result = cleanString(value);
  if (!result || result.length > maxLength) {
    throw new HttpError(400, `${field} is required and must be at most ${maxLength} characters.`);
  }
  return result;
}

function requirePassword(value) {
  const password = typeof value === 'string' ? value : '';
  if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new HttpError(400, 'Password must be at least 8 characters and no more than 72 bytes.');
  }
  return password;
}

function getMailTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  const from = process.env.SMTP_FROM?.trim();
  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD;
  const port = Number(process.env.SMTP_PORT || 587);

  if (!host || !from) {
    throw new HttpError(503, 'Password reset email is not configured. Set SMTP_HOST and SMTP_FROM in .env.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new HttpError(503, 'SMTP_PORT must be a valid TCP port.');
  }
  if (Boolean(user) !== Boolean(password)) {
    throw new HttpError(503, 'Set both SMTP_USER and SMTP_PASSWORD, or leave both empty.');
  }

  if (!mailTransporter) {
    mailTransporter = nodemailer.createTransport({
      host,
      port,
      secure: process.env.SMTP_SECURE === 'true',
      ...(user ? { auth: { user, pass: password } } : {}),
      ...(user ? { requireTLS: process.env.SMTP_SECURE !== 'true' } : {}),
    });
  }
  return { transporter: mailTransporter, from };
}

function getResetBaseUrl() {
  const baseUrl = process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 3001}`;
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new HttpError(503, 'APP_BASE_URL must be a valid URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol)
    || (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')) {
    throw new HttpError(503, 'APP_BASE_URL must use HTTPS in production.');
  }
  url.pathname = '/';
  url.search = '';
  return url.toString();
}

function getResetUrl(baseUrl, token) {
  const url = new URL(baseUrl);
  url.hash = `reset?token=${token}`;
  return url.toString();
}

function validateEmail(value) {
  const email = cleanString(value).toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  return email;
}

function validateDate(value, field = 'Due date') {
  const date = cleanString(value);
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!parts) {
    throw new HttpError(400, `${field} must be a valid date.`);
  }
  const [, year, month, day] = parts.map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    throw new HttpError(400, `${field} must be a valid date.`);
  }
  return date;
}

function validateId(value) {
  if (!/^[1-9]\d*$/.test(String(value))) {
    throw new HttpError(400, 'Invalid ID.');
  }
  return String(value);
}

function validateLead(input) {
  input = input || {};
  const name = requireString(input.name, 'Contact name', 120);
  const company = requireString(input.company, 'Company', 160);
  const email = validateEmail(input.email);
  const owner = requireString(input.owner, 'Owner', 120);
  const due = validateDate(input.due);
  const value = Number(input.value);
  if (!Number.isFinite(value) || value < 0 || value > 1_000_000_000) {
    throw new HttpError(400, 'Deal value must be between 0 and 1,000,000,000.');
  }
  return { name, company, email, owner, due, value };
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: sessionDurationMs,
    path: '/api',
  };
}

function setSessionCookie(res, userId) {
  const token = jwt.sign({ sub: String(userId) }, jwtSecret, {
    algorithm: 'HS256',
    expiresIn: '8h',
    issuer: 'leadloop',
  });
  res.cookie(cookieName, token, sessionCookieOptions());
}

function clearSessionCookie(res) {
  res.clearCookie(cookieName, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api',
  });
}

function requireSameOrigin(req, res, next) {
  const origin = req.get('origin');
  if (origin) {
    try {
      if (new URL(origin).host !== req.get('host')) {
        return next(new HttpError(403, 'Cross-origin requests are not allowed.'));
      }
    } catch {
      return next(new HttpError(403, 'Invalid request origin.'));
    }
  }
  next();
}

const authenticate = asyncRoute(async (req, res, next) => {
  const token = req.cookies[cookieName];
  if (!token) {
    throw new HttpError(401, 'Please log in to continue.');
  }

  try {
    const claims = jwt.verify(token, jwtSecret, {
      algorithms: ['HS256'],
      issuer: 'leadloop',
    });
    if (!claims || typeof claims === 'string' || typeof claims.sub !== 'string') {
      throw new HttpError(401, 'Your session is invalid. Please log in again.');
    }
    req.userId = validateId(claims.sub);
    next();
  } catch (error) {
    clearSessionCookie(res);
    if (error instanceof HttpError) throw error;
    throw new HttpError(401, 'Your session has expired. Please log in again.');
  }
});

async function getPublicUser(userId) {
  const { rows } = await pool.query(
    'SELECT id, name, email FROM users WHERE id = $1',
    [userId],
  );
  if (!rows[0]) {
    throw new HttpError(401, 'Your account is no longer available. Please log in again.');
  }
  return { id: String(rows[0].id), name: rows[0].name, email: rows[0].email };
}

async function recordActivity(connection, userId, leadId, description) {
  await connection.query(
    'INSERT INTO lead_activities (user_id, lead_id, description) VALUES ($1, $2, $3)',
    [userId, leadId, description],
  );
}

async function withTransaction(work) {
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');
    const result = await work(connection);
    await connection.query('COMMIT');
    return result;
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
}

async function listLeads(userId) {
  const { rows: leads } = await pool.query(
    `SELECT id, name, company, email, stage, value, owner,
            due_date AS due, status
     FROM leads
     WHERE user_id = $1
     ORDER BY updated_at DESC, id DESC`,
    [userId],
  );
  if (leads.length === 0) return [];

  const ids = leads.map(lead => String(lead.id));
  const { rows: tasks } = await pool.query(
    `SELECT id, lead_id, title, due_date AS due, is_done AS done
     FROM lead_tasks
     WHERE user_id = $1 AND lead_id = ANY($2::bigint[])
     ORDER BY due_date, id`,
    [userId, ids],
  );
  const { rows: activities } = await pool.query(
    `SELECT lead_id, TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS event_date, description
     FROM lead_activities
     WHERE user_id = $1 AND lead_id = ANY($2::bigint[])
     ORDER BY created_at DESC, id DESC`,
    [userId, ids],
  );

  const tasksByLead = new Map();
  for (const task of tasks) {
    const key = String(task.lead_id);
    const list = tasksByLead.get(key) || [];
    list.push({
      id: String(task.id),
      t: task.title,
      d: task.due,
      done: Boolean(task.done),
    });
    tasksByLead.set(key, list);
  }

  const activityByLead = new Map();
  for (const activity of activities) {
    const key = String(activity.lead_id);
    const list = activityByLead.get(key) || [];
    list.push([activity.event_date, activity.description]);
    activityByLead.set(key, list);
  }

  return leads.map(lead => {
    const id = String(lead.id);
    return {
      id,
      name: lead.name,
      company: lead.company,
      email: lead.email,
      stage: lead.stage,
      value: Number(lead.value),
      owner: lead.owner,
      due: lead.due,
      status: lead.status,
      log: activityByLead.get(id) || [],
      tasks: tasksByLead.get(id) || [],
    };
  });
}

async function findLead(userId, leadId) {
  const leads = await listLeads(userId);
  const lead = leads.find(item => item.id === leadId);
  if (!lead) throw new HttpError(404, 'Lead not found.');
  return lead;
}

async function ensureLeadOwner(userId, leadId) {
  const { rows } = await pool.query(
    'SELECT id FROM leads WHERE id = $1 AND user_id = $2',
    [leadId, userId],
  );
  if (!rows[0]) throw new HttpError(404, 'Lead not found.');
}

app.post('/api/auth/signup', signupLimiter, requireSameOrigin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const name = requireString(body.name, 'Full name', 120);
  const email = validateEmail(body.email);
  const password = requirePassword(body.password);
  const passwordHash = await bcrypt.hash(password, 12);
  let userId;
  try {
    const result = await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id',
      [name, email, passwordHash],
    );
    userId = String(result.rows[0].id);
  } catch (error) {
    if (error.code === '23505') {
      throw new HttpError(409, 'An account with that email already exists.');
    }
    throw error;
  }

  const user = await getPublicUser(userId);
  setSessionCookie(res, user.id);
  res.status(201).json({ user });
}));

app.post('/api/auth/login', loginLimiter, requireSameOrigin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const email = validateEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  const { rows } = await pool.query(
    'SELECT id, password_hash FROM users WHERE email = $1',
    [email],
  );
  const candidate = rows[0];
  const passwordMatches = await bcrypt.compare(password, candidate?.password_hash || dummyPasswordHash);
  if (!candidate || !passwordMatches) {
    throw new HttpError(401, 'Email or password is incorrect.');
  }

  const user = await getPublicUser(String(candidate.id));
  setSessionCookie(res, user.id);
  res.json({ user });
}));

app.post('/api/auth/forgot-password', passwordResetRequestLimiter, requireSameOrigin, asyncRoute(async (req, res) => {
  const email = validateEmail(req.body?.email);
  const { transporter, from } = getMailTransporter();
  const resetBaseUrl = getResetBaseUrl();
  const { rows: users } = await pool.query(
    'SELECT id, email FROM users WHERE email = $1',
    [email],
  );

  if (users[0]) {
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const resetUrl = getResetUrl(resetBaseUrl, token);
    const userId = String(users[0].id);
    await withTransaction(async connection => {
      await connection.query(
        'UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND used_at IS NULL',
        [userId],
      );
      await connection.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL '30 minutes')`,
        [userId, tokenHash],
      );
    });

    try {
      await transporter.sendMail({
        from,
        to: users[0].email,
        subject: 'Reset your LeadLoop password',
        text: `Use this one-time link to reset your LeadLoop password. It expires in ${resetTokenLifetimeMinutes} minutes:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      });
    } catch (error) {
      await pool.query(
        'UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE token_hash = $1',
        [tokenHash],
      );
      console.error('Password reset email delivery failed:', error.message);
      throw new HttpError(503, 'The reset email could not be sent. Check the SMTP settings and try again.');
    }
  }

  res.status(202).json({
    message: 'If an account exists for that email, a password reset link will be sent.',
  });
}));

app.post('/api/auth/reset-password', passwordResetSubmitLimiter, requireSameOrigin, asyncRoute(async (req, res) => {
  const token = cleanString(req.body?.token);
  if (!/^[\da-f]{64}$/.test(token)) {
    throw new HttpError(400, 'This reset link is invalid or has expired. Request a new one.');
  }
  const password = requirePassword(req.body?.password);
  const passwordHash = await bcrypt.hash(password, 12);
  const tokenHash = createHash('sha256').update(token).digest('hex');

  await withTransaction(async connection => {
    const { rows: tokens } = await connection.query(
      `SELECT user_id FROM password_reset_tokens
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP
       FOR UPDATE`,
      [tokenHash],
    );
    if (!tokens[0]) {
      throw new HttpError(400, 'This reset link is invalid or has expired. Request a new one.');
    }
    const userId = String(tokens[0].user_id);
    await connection.query(
      'UPDATE users SET password_hash = $1 WHERE id = $2',
      [passwordHash, userId],
    );
    await connection.query(
      'UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND used_at IS NULL',
      [userId],
    );
  });

  clearSessionCookie(res);
  res.json({ message: 'Your password has been reset. Log in with your new password.' });
}));

app.post('/api/auth/logout', requireSameOrigin, (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', authenticate, asyncRoute(async (req, res) => {
  res.json({ user: await getPublicUser(req.userId) });
}));

app.post('/api/public/leads', publicLeadLimiter, requireSameOrigin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const name = requireString(body.name, 'Name', 120);
  const email = validateEmail(body.email);
  const source = cleanString(body.source).slice(0, 120) || 'website';
  const message = requireString(body.message, 'Message', 5000);
  const result = await pool.query(
    'INSERT INTO inbound_leads (name, email, source, message) VALUES ($1, $2, $3, $4) RETURNING id',
    [name, email, source, message],
  );
  res.status(201).json({ id: String(result.rows[0].id), message: 'Your message has been received.' });
}));

app.get('/api/health', asyncRoute(async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
}));

app.use('/api', authenticate);
app.use('/api', requireSameOrigin);

app.get('/api/leads', asyncRoute(async (req, res) => {
  res.json(await listLeads(req.userId));
}));

app.post('/api/leads', asyncRoute(async (req, res) => {
  const lead = validateLead(req.body);
  const id = await withTransaction(async connection => {
    const result = await connection.query(
      `INSERT INTO leads (user_id, name, company, email, stage, value, owner, due_date, status)
       VALUES ($1, $2, $3, $4, 'Lead', $5, $6, $7, 'Active')
       RETURNING id`,
      [req.userId, lead.name, lead.company, lead.email, lead.value, lead.owner, lead.due],
    );
    await recordActivity(connection, req.userId, result.rows[0].id, 'Lead created');
    return String(result.rows[0].id);
  });
  res.status(201).json(await findLead(req.userId, id));
}));

app.patch('/api/leads/:id', asyncRoute(async (req, res) => {
  const id = validateId(req.params.id);
  const body = req.body || {};
  const updates = new Map();
  let activity = null;

  if (Object.hasOwn(body, 'stage')) {
    if (!allowedStages.has(body.stage)) throw new HttpError(400, 'Invalid pipeline stage.');
    updates.set('stage', body.stage);
    activity = `Moved to ${body.stage}`;
    if (body.stage === 'Won') {
      updates.set('status', 'Customer');
    }
  }
  if (Object.hasOwn(body, 'status')) {
    if (!allowedStatuses.has(body.status)) throw new HttpError(400, 'Invalid contact status.');
    updates.set('status', body.status);
  }
  if (updates.size === 0) throw new HttpError(400, 'No supported lead changes were provided.');

  await withTransaction(async connection => {
    const entries = [...updates.entries()];
    const assignments = entries.map(([column], index) => `${column} = $${index + 1}`);
    const values = entries.map(([, value]) => value);
    values.push(id, req.userId);
    const result = await connection.query(
      `UPDATE leads
       SET ${assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE id = $${values.length - 1} AND user_id = $${values.length}`,
      values,
    );
    if (result.rowCount === 0) {
      throw new HttpError(404, 'Lead not found.');
    }
    if (activity) await recordActivity(connection, req.userId, id, activity);
  });
  res.json(await findLead(req.userId, id));
}));

app.delete('/api/leads/:id', asyncRoute(async (req, res) => {
  const id = validateId(req.params.id);
  const result = await pool.query(
    'DELETE FROM leads WHERE id = $1 AND user_id = $2',
    [id, req.userId],
  );
  if (result.rowCount === 0) throw new HttpError(404, 'Lead not found.');
  res.json({ ok: true });
}));

app.get('/api/leads/:id/notes', asyncRoute(async (req, res) => {
  const leadId = validateId(req.params.id);
  await ensureLeadOwner(req.userId, leadId);
  const { rows: notes } = await pool.query(
    `SELECT id, body, TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS created_at
     FROM lead_notes WHERE lead_id = $1 AND user_id = $2
     ORDER BY created_at DESC, id DESC`,
    [leadId, req.userId],
  );
  res.json(notes.map(note => ({ id: String(note.id), body: note.body, createdAt: note.created_at })));
}));

app.post('/api/leads/:id/notes', asyncRoute(async (req, res) => {
  const leadId = validateId(req.params.id);
  const body = requireString(req.body?.body, 'Note', 5000);
  await ensureLeadOwner(req.userId, leadId);
  const id = await withTransaction(async connection => {
    const result = await connection.query(
      'INSERT INTO lead_notes (user_id, lead_id, body) VALUES ($1, $2, $3) RETURNING id',
      [req.userId, leadId, body],
    );
    await recordActivity(connection, req.userId, leadId, `Note: ${body}`);
    return String(result.rows[0].id);
  });
  res.status(201).json({ id, body });
}));

app.post('/api/leads/:id/tasks', asyncRoute(async (req, res) => {
  const leadId = validateId(req.params.id);
  const title = requireString(req.body?.title, 'Follow-up task', 240);
  const due = validateDate(req.body?.due);
  await ensureLeadOwner(req.userId, leadId);
  const id = await withTransaction(async connection => {
    const result = await connection.query(
      'INSERT INTO lead_tasks (user_id, lead_id, title, due_date) VALUES ($1, $2, $3, $4) RETURNING id',
      [req.userId, leadId, title, due],
    );
    await recordActivity(connection, req.userId, leadId, `Follow-up scheduled: ${title}`);
    return String(result.rows[0].id);
  });
  res.status(201).json({ id, t: title, d: due, done: false });
}));

app.patch('/api/tasks/:id', asyncRoute(async (req, res) => {
  const id = validateId(req.params.id);
  if (typeof req.body?.done !== 'boolean') {
    throw new HttpError(400, 'Task completion must be true or false.');
  }
  const { rows: tasks } = await pool.query(
    'SELECT id, lead_id, is_done FROM lead_tasks WHERE id = $1 AND user_id = $2',
    [id, req.userId],
  );
  if (!tasks[0]) throw new HttpError(404, 'Task not found.');

  if (Boolean(tasks[0].is_done) !== req.body.done) {
    await withTransaction(async connection => {
      await connection.query(
        'UPDATE lead_tasks SET is_done = $1 WHERE id = $2 AND user_id = $3',
        [req.body.done, id, req.userId],
      );
      await recordActivity(
        connection,
        req.userId,
        String(tasks[0].lead_id),
        req.body.done ? 'Follow-up completed' : 'Follow-up reopened',
      );
    });
  }
  res.json({ id, done: req.body.done });
}));

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.get('/', (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
app.get('/styles.css', (req, res) => res.sendFile(path.join(publicDirectory, 'styles.css')));
app.get('/app.js', (req, res) => res.sendFile(path.join(publicDirectory, 'app.js')));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Request body must be valid JSON.' });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error('Request failed:', err);
  return res.status(500).json({ error: 'An unexpected server error occurred.' });
});

const port = Number(process.env.PORT || 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port.');
}

const isDirectExecution = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution && process.env.VERCEL !== '1') {
  await pool.query('SELECT 1');
  app.listen(port, () => {
    console.log(`LeadLoop is listening on http://localhost:${port}`);
  });
}

export default app;
