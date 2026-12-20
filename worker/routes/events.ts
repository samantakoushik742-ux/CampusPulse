import { Hono } from 'hono';
import { type Env, uid } from '../types';

const events = new Hono<{ Bindings: Env }>();

// GET /api/events - events, registrations for roll, active alerts, lost & found
events.get('/', async (c) => {
  const roll = c.req.query('roll')?.trim();
  const [eventsRes, regsRes, alertsRes, lfRes] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM events_list ORDER BY event_date ASC, start_time ASC`).all(),
    c.env.DB.prepare(
      `SELECT r.*, e.title AS event_title
       FROM events_registrations r
       JOIN events_list e ON e.id = r.event_id
       ORDER BY r.created_at DESC`
    ).all(),
    c.env.DB.prepare(
      `SELECT * FROM events_alerts WHERE is_archived = 0 ORDER BY created_at DESC`
    ).all(),
    c.env.DB.prepare(
      `SELECT * FROM events_lost_found ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END ASC, created_at DESC`
    ).all(),
  ]);

  const myRegs = roll
    ? (regsRes.results ?? []).filter((r: Record<string, unknown>) => r.student_roll === roll)
    : [];

  return c.json({
    events: eventsRes.results ?? [],
    registrations: regsRes.results ?? [],
    myRegs,
    alerts: alertsRes.results ?? [],
    lostFound: lfRes.results ?? [],
  });
});

// POST /api/events/register - Student registers for an event
events.post('/register', async (c) => {
  const body = await c.req.json<{ event_id: string; student_roll: string; student_name: string }>();
  if (!body.event_id || !body.student_roll) return c.json({ error: 'event_id and student_roll required' }, 400);

  const existing = await c.env.DB.prepare(
    `SELECT id FROM events_registrations WHERE event_id = ? AND student_roll = ?`
  ).bind(body.event_id, body.student_roll.trim()).first();

  if (existing) return c.json({ ok: true, already_registered: true });

  const id = uid('er');
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO events_registrations (id, event_id, student_roll, student_name, checked_in, created_at)
       VALUES (?, ?, ?, ?, 0, datetime('now'))`
    ).bind(id, body.event_id, body.student_roll.trim(), (body.student_name || 'Student').trim()),
    c.env.DB.prepare(`UPDATE events_list SET registered_count = registered_count + 1 WHERE id = ?`).bind(body.event_id),
  ]);

  return c.json({ ok: true, id }, 201);
});

// POST /api/events/checkin - QR attendance check-in
events.post('/checkin', async (c) => {
  const body = await c.req.json<{ event_id?: string; qr_secret?: string; student_roll: string; student_name?: string }>();
  if (!body.student_roll) return c.json({ error: 'student_roll required' }, 400);

  let eventId = body.event_id;
  if (!eventId && body.qr_secret) {
    const ev = await c.env.DB.prepare(`SELECT id FROM events_list WHERE qr_secret = ?`)
      .bind(body.qr_secret.trim())
      .first<{ id: string }>();
    if (!ev) return c.json({ error: 'Invalid Event QR code' }, 404);
    eventId = ev.id;
  }

  if (!eventId) return c.json({ error: 'event_id or qr_secret required' }, 400);

  const existing = await c.env.DB.prepare(
    `SELECT id FROM events_registrations WHERE event_id = ? AND student_roll = ?`
  ).bind(eventId, body.student_roll.trim()).first<{ id: string }>();

  if (existing) {
    await c.env.DB.prepare(
      `UPDATE events_registrations SET checked_in = 1, checked_in_at = datetime('now') WHERE id = ?`
    ).bind(existing.id).run();
  } else {
    const id = uid('er');
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO events_registrations (id, event_id, student_roll, student_name, checked_in, checked_in_at, created_at)
         VALUES (?, ?, ?, ?, 1, datetime('now'), datetime('now'))`
      ).bind(id, eventId, body.student_roll.trim(), (body.student_name || 'Walk-in Student').trim()),
      c.env.DB.prepare(`UPDATE events_list SET registered_count = registered_count + 1 WHERE id = ?`).bind(eventId),
    ]);
  }

  return c.json({ ok: true, event_id: eventId });
});

// GET /api/events/:id/export - Attendance CSV export
events.get('/:id/export', async (c) => {
  const id = c.req.param('id');
  const regs = await c.env.DB.prepare(
    `SELECT student_roll, student_name, checked_in, checked_in_at, created_at
     FROM events_registrations WHERE event_id = ? ORDER BY checked_in DESC, student_roll ASC`
  ).bind(id).all();

  const rows = (regs.results ?? []) as Array<{
    student_roll: string;
    student_name: string;
    checked_in: number;
    checked_in_at: string | null;
    created_at: string;
  }>;

  const header = 'Roll Number,Student Name,Checked In,Checked In At,Registered At';
  const csvLines = rows.map((r) =>
    [
      `"${r.student_roll}"`,
      `"${r.student_name.replace(/"/g, '""')}"`,
      r.checked_in ? 'YES' : 'NO',
      `"${r.checked_in_at || ''}"`,
      `"${r.created_at}"`,
    ].join(',')
  );

  return new Response([header, ...csvLines].join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="attendance-${id}.csv"`,
    },
  });
});

// POST /api/events - Authority creates a new event
events.post('/', async (c) => {
  const body = await c.req.json<{
    title: string;
    organizer: string;
    category: string;
    venue: string;
    event_date: string;
    start_time: string;
    end_time: string;
    capacity: number;
    description: string;
  }>();

  if (!body.title?.trim() || !body.venue?.trim() || !body.event_date?.trim()) {
    return c.json({ error: 'title, venue, and event_date are required' }, 400);
  }

  const id = uid('ev');
  const qrSecret = `CP-EVT:${id}:2026`;
  const capacity = Math.max(10, Math.floor(Number(body.capacity) || 100));

  await c.env.DB.prepare(
    `INSERT INTO events_list (id, title, organizer, category, venue, event_date, start_time, end_time, capacity, registered_count, qr_secret, description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).bind(
    id,
    body.title.trim(),
    (body.organizer || 'Student Council').trim(),
    (body.category || 'Tech').trim(),
    body.venue.trim(),
    body.event_date.trim(),
    (body.start_time || '10:00').trim(),
    (body.end_time || '12:00').trim(),
    capacity,
    qrSecret,
    (body.description || '').trim()
  ).run();

  const created = await c.env.DB.prepare(`SELECT * FROM events_list WHERE id = ?`).bind(id).first();
  return c.json({ ok: true, event: created }, 201);
});

// POST /api/events/alerts - Authority publishes flash alert
events.post('/alerts', async (c) => {
  const body = await c.req.json<{ title: string; message: string; severity: 'info' | 'urgent' | 'deadline'; hours?: number }>();
  const id = uid('ea');
  const hrs = body.hours || 24;
  await c.env.DB.prepare(
    `INSERT INTO events_alerts (id, title, message, severity, is_archived, expires_at, created_at)
     VALUES (?, ?, ?, ?, 0, datetime('now', '+' || ? || ' hours'), datetime('now'))`
  ).bind(id, body.title.trim(), body.message.trim(), body.severity || 'info', String(hrs)).run();
  return c.json({ ok: true, id }, 201);
});

// PATCH /api/events/alerts/:id/archive - Authority manually archives an active flash alert
events.patch('/alerts/:id/archive', async (c) => {
  const id = c.req.param('id');
  const res = await c.env.DB.prepare(`UPDATE events_alerts SET is_archived = 1 WHERE id = ?`).bind(id).run();
  if (!res.meta.changes) return c.json({ error: 'Alert not found' }, 404);
  return c.json({ ok: true });
});

// POST /api/events/lost-found - Post lost or found item
events.post('/lost-found', async (c) => {
  const body = await c.req.json<{
    item_name: string;
    item_type: 'lost' | 'found';
    location: string;
    description: string;
    contact_roll: string;
  }>();
  const id = uid('lf');
  await c.env.DB.prepare(
    `INSERT INTO events_lost_found (id, item_name, item_type, location, description, contact_roll, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', datetime('now'))`
  ).bind(id, body.item_name.trim(), body.item_type, body.location.trim(), (body.description || '').trim(), body.contact_roll.trim()).run();
  return c.json({ ok: true, id }, 201);
});

// PATCH /api/events/lost-found/:id - Mark claimed
events.patch('/lost-found/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare(`UPDATE events_lost_found SET status = 'claimed' WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

export default events;
