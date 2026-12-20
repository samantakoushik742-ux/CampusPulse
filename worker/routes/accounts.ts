import { Hono } from 'hono';
import { type Env, padToken, uid } from '../types';

const accounts = new Hono<{ Bindings: Env }>();

// GET /api/accounts - counters, active tokens, scholarships, applications
accounts.get('/', async (c) => {
  const roll = c.req.query('roll')?.trim();
  const [countersRes, tokensRes, scholRes, appsRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT ac.*,
        (SELECT COUNT(*) FROM accounts_tokens t WHERE t.counter_id = ac.id AND t.status = 'waiting' AND t.token_date = date('now')) AS waiting_count
       FROM accounts_counters ac ORDER BY ac.window_no ASC`
    ).all(),
    c.env.DB.prepare(
      `SELECT t.*, ac.name AS counter_name, ac.window_no
       FROM accounts_tokens t
       JOIN accounts_counters ac ON ac.id = t.counter_id
       WHERE t.token_date = date('now') AND t.status IN ('waiting','called')
       ORDER BY t.created_at ASC`
    ).all(),
    c.env.DB.prepare(`SELECT * FROM accounts_scholarships ORDER BY deadline ASC`).all(),
    c.env.DB.prepare(
      `SELECT a.*, s.name AS scholarship_name, s.amount_inr, s.provider
       FROM accounts_scholarship_apps a
       JOIN accounts_scholarships s ON s.id = a.scholarship_id
       ORDER BY a.updated_at DESC`
    ).all(),
  ]);

  const myTokens = roll
    ? (tokensRes.results ?? []).filter((t: Record<string, unknown>) => t.student_roll === roll)
    : [];
  const myApps = roll
    ? (appsRes.results ?? []).filter((a: Record<string, unknown>) => a.student_roll === roll)
    : [];

  return c.json({
    counters: countersRes.results ?? [],
    tokens: tokensRes.results ?? [],
    scholarships: scholRes.results ?? [],
    applications: appsRes.results ?? [],
    myTokens,
    myApps,
  });
});

// POST /api/accounts/book - book an accounts counter token with checklist confirmation
accounts.post('/book', async (c) => {
  const body = await c.req.json<{
    counter_id: string;
    student_roll: string;
    student_name: string;
    checklist_done: boolean;
  }>();

  const counter = await c.env.DB.prepare(`SELECT * FROM accounts_counters WHERE id = ?`)
    .bind(body.counter_id)
    .first<{ id: string; window_no: string; current_token: string; last_issued: number; status: string }>();

  if (!counter) return c.json({ error: 'Counter not found' }, 404);
  if (counter.status === 'closed') return c.json({ error: 'Window is closed' }, 400);

  const prefix = counter.current_token.split('-')[0] || 'W';
  const nextNum = (counter.last_issued ?? 0) + 1;
  const tokenNumber = padToken(prefix, nextNum);
  const id = uid('at');

  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE accounts_counters SET last_issued = ? WHERE id = ?`).bind(nextNum, counter.id),
    c.env.DB.prepare(
      `INSERT INTO accounts_tokens (id, counter_id, token_number, student_roll, student_name, checklist_done, status, token_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'waiting', date('now'), datetime('now'))`
    ).bind(id, counter.id, tokenNumber, body.student_roll.trim(), (body.student_name || 'Student').trim(), body.checklist_done ? 1 : 0),
  ]);

  const created = await c.env.DB.prepare(`SELECT * FROM accounts_tokens WHERE id = ?`).bind(id).first();
  return c.json({ token: created }, 201);
});

// POST /api/accounts/call-next - Authority calls next accounts token
accounts.post('/call-next', async (c) => {
  const { counter_id } = await c.req.json<{ counter_id: string }>();
  await c.env.DB.prepare(
    `UPDATE accounts_tokens SET status = 'completed' WHERE counter_id = ? AND status = 'called' AND token_date = date('now')`
  ).bind(counter_id).run();

  const next = await c.env.DB.prepare(
    `SELECT * FROM accounts_tokens WHERE counter_id = ? AND status = 'waiting' AND token_date = date('now') ORDER BY created_at ASC LIMIT 1`
  ).bind(counter_id).first<{ id: string; token_number: string }>();

  if (!next) return c.json({ ok: true, called: null });

  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE accounts_tokens SET status = 'called' WHERE id = ?`).bind(next.id),
    c.env.DB.prepare(`UPDATE accounts_counters SET current_token = ? WHERE id = ?`).bind(next.token_number, counter_id),
  ]);

  return c.json({ ok: true, called: next });
});

// PATCH /api/accounts/counter/:id - open/lunch/closed
accounts.patch('/counter/:id', async (c) => {
  const id = c.req.param('id');
  const { status } = await c.req.json<{ status: 'open' | 'lunch' | 'closed' }>();
  await c.env.DB.prepare(`UPDATE accounts_counters SET status = ? WHERE id = ?`).bind(status, id).run();
  return c.json({ ok: true });
});

// POST /api/accounts/scholarships/apply - Student logs/tracks a scholarship application
accounts.post('/scholarships/apply', async (c) => {
  const body = await c.req.json<{
    scholarship_id: string;
    student_roll: string;
    student_name: string;
    remarks?: string;
  }>();

  const existing = await c.env.DB.prepare(
    `SELECT id FROM accounts_scholarship_apps WHERE scholarship_id = ? AND student_roll = ?`
  ).bind(body.scholarship_id, body.student_roll.trim()).first();

  if (existing) return c.json({ error: 'Application already tracked for this roll' }, 409);

  const id = uid('sa');
  await c.env.DB.prepare(
    `INSERT INTO accounts_scholarship_apps (id, scholarship_id, student_roll, student_name, status, remarks, updated_at)
     VALUES (?, ?, ?, ?, 'Submitted', ?, datetime('now'))`
  ).bind(id, body.scholarship_id, body.student_roll.trim(), (body.student_name || 'Student').trim(), body.remarks || 'Submitted via CampusPulse tracker').run();

  return c.json({ ok: true, id }, 201);
});

// PATCH /api/accounts/scholarships/app/:id - Authority updates scholarship application status
accounts.patch('/scholarships/app/:id', async (c) => {
  const id = c.req.param('id');
  const { status, remarks } = await c.req.json<{ status: string; remarks?: string }>();
  await c.env.DB.prepare(
    `UPDATE accounts_scholarship_apps SET status = ?, remarks = COALESCE(?, remarks), updated_at = datetime('now') WHERE id = ?`
  ).bind(status, remarks ?? null, id).run();
  return c.json({ ok: true });
});

export default accounts;
