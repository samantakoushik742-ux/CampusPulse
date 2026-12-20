import { Hono } from 'hono';
import { type Env, padToken, uid } from '../types';

const queues = new Hono<{ Bindings: Env }>();

interface CounterRow {
  id: string;
  name: string;
  department: string;
  location: string;
  prefix: string;
  current_token: string;
  last_issued: number;
  avg_service_mins: number;
  status: string;
  qr_code: string;
  waiting_count: number;
}

interface ActiveTokenRow {
  id: string;
  counter_id: string;
  counter_name: string;
  counter_location: string;
  department: string;
  prefix: string;
  token_number: string;
  student_roll: string;
  student_name: string;
  purpose: string;
  priority: string;
  status: string;
  booked_at: string;
  checked_in_at: string | null;
  served_at: string | null;
}

async function syncCounterCurrentToken(db: D1Database, counterId: string, tokenNumber: string) {
  await db.prepare(
    `UPDATE queues_counters SET current_token = '---' WHERE id = ? AND current_token = ?`
  ).bind(counterId, tokenNumber).run();
}

// GET /api/queues - active counters + active (non-completed) tokens + next_up + optional filter by roll
queues.get('/', async (c) => {
  const roll = c.req.query('roll')?.trim();
  const countersRes = await c.env.DB.prepare(
    `SELECT c.*,
      (SELECT COUNT(*) FROM queues_tokens t WHERE t.counter_id = c.id AND t.status IN ('waiting','checked_in','called') AND t.token_date = date('now')) AS waiting_count
     FROM queues_counters c
     ORDER BY c.id ASC`
  ).all<CounterRow>();

  const tokensRes = await c.env.DB.prepare(
    `SELECT t.*, c.name AS counter_name, c.location AS counter_location, c.department, c.prefix
     FROM queues_tokens t
     JOIN queues_counters c ON c.id = t.counter_id
     WHERE t.token_date = date('now') AND t.status IN ('waiting','checked_in','called','serving')
     ORDER BY
       CASE t.status WHEN 'serving' THEN 0 WHEN 'checked_in' THEN 1 WHEN 'called' THEN 2 ELSE 3 END ASC,
       CASE t.priority WHEN 'pwd' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END ASC,
       t.booked_at ASC`
  ).all<ActiveTokenRow>();

  const activeTokens = tokensRes.results ?? [];

  const counters = (countersRes.results ?? []).map((counter) => {
    const serving = activeTokens.find((t) => t.counter_id === counter.id && t.status === 'serving');
    const nextUp = activeTokens.find(
      (t) => t.counter_id === counter.id && (t.status === 'checked_in' || t.status === 'called' || t.status === 'waiting')
    );
    const nowServing = serving ? serving.token_number : '---';
    return {
      ...counter,
      current_token: nowServing,
      now_serving: nowServing,
      now_serving_id: serving ? serving.id : null,
      next_up: nextUp ? nextUp.token_number : null,
      next_up_id: nextUp ? nextUp.id : null,
    };
  });

  const myTokens = roll
    ? activeTokens.filter((t) => t.student_roll === roll)
    : [];

  return c.json({
    counters,
    tokens: activeTokens,
    myTokens,
  });
});

// GET /api/queues/my-token - active (non-completed) tokens for a specific student roll
queues.get('/my-token', async (c) => {
  const roll = c.req.query('roll')?.trim();
  if (!roll) return c.json({ tokens: [] });

  const res = await c.env.DB.prepare(
    `SELECT t.*, c.name AS counter_name, c.location AS counter_location, c.department, c.prefix
     FROM queues_tokens t
     JOIN queues_counters c ON c.id = t.counter_id
     WHERE t.token_date = date('now')
       AND t.student_roll = ?
       AND t.status IN ('waiting','checked_in','called','serving')
     ORDER BY t.booked_at ASC`
  ).bind(roll).all<ActiveTokenRow>();

  return c.json({ tokens: res.results ?? [] });
});

// GET /api/queues/history - completed/skipped/cancelled tokens ordered by completed_at DESC
queues.get('/history', async (c) => {
  const department = c.req.query('department')?.trim();
  const studentRoll = c.req.query('student_roll')?.trim();

  const clauses: string[] = [`t.status IN ('completed','skipped','cancelled')`];
  const binds: string[] = [];

  if (department && department !== 'all') {
    clauses.push(`(c.department = ? OR c.id = ?)`);
    binds.push(department, department);
  }
  if (studentRoll) {
    clauses.push(`t.student_roll = ?`);
    binds.push(studentRoll);
  }

  const sql = `
    SELECT t.*, c.name AS counter_name, c.location AS counter_location, c.department, c.prefix
    FROM queues_tokens t
    JOIN queues_counters c ON c.id = t.counter_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY COALESCE(t.completed_at, t.booked_at) DESC
    LIMIT 100
  `;

  const stmt = c.env.DB.prepare(sql);
  const res = binds.length > 0 ? await stmt.bind(...binds).all() : await stmt.all();

  return c.json({ history: res.results ?? [] });
});

// POST /api/queues/book - book a token at a counter
queues.post('/book', async (c) => {
  const body = await c.req.json<{
    counter_id: string;
    student_roll: string;
    student_name: string;
    purpose: string;
    priority?: 'normal' | 'pwd' | 'urgent';
  }>();

  if (!body.counter_id || !body.student_roll || !body.purpose) {
    return c.json({ error: 'counter_id, student_roll, and purpose are required' }, 400);
  }

  const counter = await c.env.DB.prepare(
    `SELECT * FROM queues_counters WHERE id = ?`
  ).bind(body.counter_id).first<{ id: string; prefix: string; last_issued: number; status: string }>();

  if (!counter) return c.json({ error: 'Counter not found' }, 404);
  if (counter.status === 'closed') return c.json({ error: 'Counter is currently closed' }, 400);

  const nextNum = (counter.last_issued ?? 0) + 1;
  const tokenNumber = padToken(counter.prefix, nextNum);
  const id = uid('qt');

  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE queues_counters SET last_issued = ? WHERE id = ?`).bind(nextNum, counter.id),
    c.env.DB.prepare(
      `INSERT INTO queues_tokens (id, counter_id, token_number, student_roll, student_name, purpose, priority, status, token_date, booked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'waiting', date('now'), datetime('now'))`
    ).bind(
      id,
      counter.id,
      tokenNumber,
      body.student_roll.trim(),
      (body.student_name || 'Student').trim(),
      body.purpose.trim(),
      body.priority || 'normal'
    ),
  ]);

  const created = await c.env.DB.prepare(`SELECT * FROM queues_tokens WHERE id = ?`).bind(id).first();
  return c.json({ token: created }, 201);
});

// POST /api/queues/checkin - QR check-in (or complete) by token_id or desk qr_code + student_roll
queues.post('/checkin', async (c) => {
  const body = await c.req.json<{ token_id?: string; qr_code?: string; student_roll?: string; action?: 'checkin' | 'complete' }>();

  if (body.token_id) {
    const token = await c.env.DB.prepare(
      `SELECT id, counter_id, token_number, status FROM queues_tokens WHERE id = ?`
    ).bind(body.token_id).first<{ id: string; counter_id: string; token_number: string; status: string }>();
    if (!token) return c.json({ error: 'Token not found' }, 404);

    if (body.action === 'complete') {
      if (!['waiting', 'called', 'checked_in', 'serving'].includes(token.status)) {
        return c.json({ error: `Token ${token.token_number} is already ${token.status}` }, 400);
      }
      await c.env.DB.prepare(
        `UPDATE queues_tokens SET status = 'completed', completed_at = datetime('now') WHERE id = ?`
      ).bind(body.token_id).run();
      await syncCounterCurrentToken(c.env.DB, token.counter_id, token.token_number);
      return c.json({
        ok: true,
        token_number: token.token_number,
        message: `Token ${token.token_number} completed and moved to History`,
      });
    }

    const res = await c.env.DB.prepare(
      `UPDATE queues_tokens SET status = 'checked_in', checked_in_at = datetime('now')
       WHERE id = ? AND status IN ('waiting','called')`
    ).bind(body.token_id).run();
    if (!res.meta.changes) return c.json({ error: `Token ${token.token_number} is ${token.status}, not eligible for check-in` }, 400);
    return c.json({ ok: true, token_number: token.token_number, message: `Checked in ${token.token_number} via Token QR` });
  }

  if (body.qr_code && body.student_roll) {
    const counterId = body.qr_code.startsWith('CP-DESK:') ? body.qr_code.replace('CP-DESK:', '') : body.qr_code;
    const token = await c.env.DB.prepare(
      `SELECT id, token_number FROM queues_tokens
       WHERE counter_id = ? AND student_roll = ? AND token_date = date('now') AND status IN ('waiting','called')
       ORDER BY booked_at ASC LIMIT 1`
    ).bind(counterId, body.student_roll.trim()).first<{ id: string; token_number: string }>();

    if (!token) return c.json({ error: 'No active waiting token found for this desk & roll number' }, 404);

    await c.env.DB.prepare(
      `UPDATE queues_tokens SET status = 'checked_in', checked_in_at = datetime('now') WHERE id = ?`
    ).bind(token.id).run();

    return c.json({ ok: true, token_number: token.token_number, message: `Checked in ${token.token_number}` });
  }

  return c.json({ error: 'Provide token_id or (qr_code + student_roll)' }, 400);
});

// POST /api/queues/complete - Authority explicitly marks a token completed
queues.post('/complete', async (c) => {
  const { token_id } = await c.req.json<{ token_id: string }>();
  if (!token_id) return c.json({ error: 'token_id required' }, 400);

  const token = await c.env.DB.prepare(
    `SELECT id, counter_id, token_number, status FROM queues_tokens WHERE id = ?`
  ).bind(token_id).first<{ id: string; counter_id: string; token_number: string; status: string }>();
  if (!token) return c.json({ error: 'Token not found' }, 404);

  if (!['waiting', 'called', 'checked_in', 'serving'].includes(token.status)) {
    return c.json({ error: `Token ${token.token_number} is already ${token.status}` }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE queues_tokens SET status = 'completed', completed_at = datetime('now') WHERE id = ?`
  ).bind(token_id).run();
  await syncCounterCurrentToken(c.env.DB, token.counter_id, token.token_number);

  return c.json({
    ok: true,
    token_number: token.token_number,
    message: `Token ${token.token_number} completed and moved to History`,
  });
});

// POST /api/queues/skip - Authority marks a token skipped (no-show) and moves it to History
queues.post('/skip', async (c) => {
  const { token_id } = await c.req.json<{ token_id: string }>();
  if (!token_id) return c.json({ error: 'token_id required' }, 400);

  const token = await c.env.DB.prepare(
    `SELECT id, counter_id, token_number, status FROM queues_tokens WHERE id = ?`
  ).bind(token_id).first<{ id: string; counter_id: string; token_number: string; status: string }>();
  if (!token) return c.json({ error: 'Token not found' }, 404);

  await c.env.DB.prepare(
    `UPDATE queues_tokens SET status = 'skipped', completed_at = datetime('now') WHERE id = ?`
  ).bind(token_id).run();
  await syncCounterCurrentToken(c.env.DB, token.counter_id, token.token_number);

  return c.json({
    ok: true,
    token_number: token.token_number,
    message: `Token ${token.token_number} marked skipped and moved to History`,
  });
});

// POST /api/queues/call-next - Authority completes current serving token and calls next
queues.post('/call-next', async (c) => {
  const { counter_id } = await c.req.json<{ counter_id: string }>();
  if (!counter_id) return c.json({ error: 'counter_id required' }, 400);

  const currentServing = await c.env.DB.prepare(
    `SELECT id, token_number FROM queues_tokens WHERE counter_id = ? AND status = 'serving' AND token_date = date('now')`
  ).bind(counter_id).all<{ id: string; token_number: string }>();

  // Complete currently serving token(s) at this counter
  await c.env.DB.prepare(
    `UPDATE queues_tokens SET status = 'completed', completed_at = datetime('now')
     WHERE counter_id = ? AND status = 'serving' AND token_date = date('now')`
  ).bind(counter_id).run();

  // Pick next: prioritize checked_in, then called, then pwd/urgent, then earliest
  const next = await c.env.DB.prepare(
    `SELECT * FROM queues_tokens
     WHERE counter_id = ? AND token_date = date('now') AND status IN ('checked_in','waiting','called')
     ORDER BY
       CASE status WHEN 'checked_in' THEN 0 WHEN 'called' THEN 1 ELSE 2 END ASC,
       CASE priority WHEN 'pwd' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END ASC,
       booked_at ASC
     LIMIT 1`
  ).bind(counter_id).first<{ id: string; token_number: string }>();

  const completedToken = currentServing.results?.[0]?.token_number || null;

  if (!next) {
    await c.env.DB.prepare(
      `UPDATE queues_counters SET current_token = '---' WHERE id = ?`
    ).bind(counter_id).run();
    return c.json({
      ok: true,
      completed: completedToken,
      called: null,
      message: completedToken
        ? `Token ${completedToken} completed and moved to History`
        : 'Queue is clear',
    });
  }

  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE queues_tokens SET status = 'serving', served_at = datetime('now') WHERE id = ?`
    ).bind(next.id),
    c.env.DB.prepare(
      `UPDATE queues_counters SET current_token = ? WHERE id = ?`
    ).bind(next.token_number, counter_id),
  ]);

  return c.json({ ok: true, completed: completedToken, called: next });
});

// POST /api/queues/recall - Authority re-announces the currently serving token
queues.post('/recall', async (c) => {
  const { counter_id } = await c.req.json<{ counter_id: string }>();
  if (!counter_id) return c.json({ error: 'counter_id required' }, 400);

  const serving = await c.env.DB.prepare(
    `SELECT * FROM queues_tokens
     WHERE counter_id = ? AND token_date = date('now') AND status = 'serving'
     ORDER BY served_at DESC LIMIT 1`
  ).bind(counter_id).first<{ id: string; token_number: string; student_roll: string }>();

  if (!serving) {
    return c.json({ error: 'No active serving token to recall' }, 404);
  }

  await c.env.DB.prepare(
    `UPDATE queues_tokens SET served_at = datetime('now') WHERE id = ?`
  ).bind(serving.id).run();

  return c.json({
    ok: true,
    recalled: serving,
    message: `Recalled ${serving.token_number} (${serving.student_roll}) to counter`,
  });
});

// POST /api/queues/push-back - Student pushes a waiting token back by N spots (default 3)
queues.post('/push-back', async (c) => {
  const body = await c.req.json<{ token_id: string; spots?: number }>();
  if (!body.token_id) return c.json({ error: 'token_id required' }, 400);

  const spots = Math.max(1, Math.min(10, Math.floor(body.spots || 3)));

  const token = await c.env.DB.prepare(
    `SELECT id, counter_id, token_number, status, booked_at FROM queues_tokens WHERE id = ?`
  ).bind(body.token_id).first<{ id: string; counter_id: string; token_number: string; status: string; booked_at: string }>();

  if (!token) return c.json({ error: 'Token not found' }, 404);
  if (!['waiting', 'checked_in'].includes(token.status)) {
    return c.json({ error: `Cannot push back a token that is ${token.status}` }, 400);
  }

  const waitingRes = await c.env.DB.prepare(
    `SELECT id, booked_at FROM queues_tokens
     WHERE counter_id = ? AND token_date = date('now') AND status IN ('waiting','checked_in','called')
     ORDER BY
       CASE status WHEN 'checked_in' THEN 0 WHEN 'called' THEN 1 ELSE 2 END ASC,
       CASE priority WHEN 'pwd' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END ASC,
       booked_at ASC`
  ).bind(token.counter_id).all<{ id: string; booked_at: string }>();

  const list = waitingRes.results ?? [];
  const idx = list.findIndex((t) => t.id === token.id);
  if (idx === -1) return c.json({ error: 'Token not found in active waiting queue' }, 404);
  if (idx >= list.length - 1) {
    return c.json({ ok: true, moved: 0, token_number: token.token_number, message: `${token.token_number} is already at the back of the queue` });
  }

  const targetIdx = Math.min(idx + spots, list.length - 1);
  const reordered = [...list];
  const [moved] = reordered.splice(idx, 1);
  reordered.splice(targetIdx, 0, moved);

  // Assign deterministic strictly increasing booked_at timestamps preserving the new order
  const baseEpoch = Date.now() - reordered.length * 60000;
  const stmts = reordered.map((row, i) => {
    const iso = new Date(baseEpoch + i * 30000).toISOString().replace('T', ' ').slice(0, 19);
    return c.env.DB.prepare(`UPDATE queues_tokens SET booked_at = ? WHERE id = ?`).bind(iso, row.id);
  });

  await c.env.DB.batch(stmts);

  const actualMoved = targetIdx - idx;
  return c.json({
    ok: true,
    moved: actualMoved,
    token_number: token.token_number,
    message: `Pushed ${token.token_number} back ${actualMoved} spot${actualMoved === 1 ? '' : 's'}`,
  });
});

// PATCH /api/queues/counter/:id - toggle counter open/paused/closed
queues.patch('/counter/:id', async (c) => {
  const id = c.req.param('id');
  const { status } = await c.req.json<{ status: 'open' | 'paused' | 'closed' }>();
  await c.env.DB.prepare(`UPDATE queues_counters SET status = ? WHERE id = ?`).bind(status, id).run();
  return c.json({ ok: true });
});

// POST /api/queues/cancel - student cancels their token
queues.post('/cancel', async (c) => {
  const { token_id } = await c.req.json<{ token_id: string }>();
  await c.env.DB.prepare(
    `UPDATE queues_tokens SET status = 'cancelled', completed_at = datetime('now')
     WHERE id = ? AND status IN ('waiting','checked_in')`
  ).bind(token_id).run();
  return c.json({ ok: true });
});

export default queues;
