import { Hono } from 'hono';
import { type Env, uid } from '../types';

const faculty = new Hono<{ Bindings: Env }>();

// GET /api/faculty - problem-domain directory + auto-expired live statuses + queries
faculty.get('/', async (c) => {
  // Auto-reset expired cabin statuses on read for real-time accuracy
  await c.env.DB.prepare(
    `UPDATE faculty_members
     SET status = 'away', status_note = 'Auto-reset after timer expiry', status_expires_at = NULL
     WHERE status_expires_at IS NOT NULL AND status_expires_at < datetime('now') AND status != 'away'`
  ).run();

  const [membersRes, queriesRes] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM faculty_members ORDER BY name ASC`).all(),
    c.env.DB.prepare(
      `SELECT q.*, f.name AS faculty_name, f.cabin_no
       FROM faculty_queries q
       JOIN faculty_members f ON f.id = q.faculty_id
       ORDER BY q.created_at DESC LIMIT 30`
    ).all(),
  ]);

  return c.json({
    faculty: membersRes.results ?? [],
    queries: queriesRes.results ?? [],
  });
});

// PATCH /api/faculty/:id/status - Authority updates cabin status with optional auto-expiry minutes
faculty.patch('/:id/status', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{
    status: 'available' | 'in_class' | 'busy' | 'away';
    status_note?: string;
    expiry_mins?: number;
  }>();

  const mins = body.expiry_mins && body.expiry_mins > 0 ? body.expiry_mins : null;

  if (mins) {
    await c.env.DB.prepare(
      `UPDATE faculty_members
       SET status = ?, status_note = ?, status_expires_at = datetime('now', '+' || ? || ' minutes')
       WHERE id = ?`
    ).bind(body.status, body.status_note ?? '', String(mins), id).run();
  } else {
    await c.env.DB.prepare(
      `UPDATE faculty_members
       SET status = ?, status_note = ?, status_expires_at = NULL
       WHERE id = ?`
    ).bind(body.status, body.status_note ?? '', id).run();
  }

  return c.json({ ok: true });
});

// POST /api/faculty/query - Student sends a 1-line query
faculty.post('/query', async (c) => {
  const body = await c.req.json<{
    faculty_id: string;
    student_roll: string;
    student_name: string;
    message: string;
  }>();

  if (!body.faculty_id || !body.message?.trim()) {
    return c.json({ error: 'faculty_id and message required' }, 400);
  }

  const id = uid('fq');
  await c.env.DB.prepare(
    `INSERT INTO faculty_queries (id, faculty_id, student_roll, student_name, message, reply, status, created_at)
     VALUES (?, ?, ?, ?, ?, '', 'open', datetime('now'))`
  ).bind(id, body.faculty_id, (body.student_roll || 'CSE-2026-042').trim(), (body.student_name || 'Student').trim(), body.message.trim().slice(0, 180)).run();

  return c.json({ ok: true, id }, 201);
});

// PATCH /api/faculty/query/:id - Authority replies to a 1-line query
faculty.patch('/query/:id', async (c) => {
  const id = c.req.param('id');
  const { reply } = await c.req.json<{ reply: string }>();
  await c.env.DB.prepare(
    `UPDATE faculty_queries SET reply = ?, status = 'replied' WHERE id = ?`
  ).bind(reply.trim(), id).run();
  return c.json({ ok: true });
});

export default faculty;
