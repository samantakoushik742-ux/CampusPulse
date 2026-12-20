import { Hono } from 'hono';
import { type Env, uid } from '../types';

const maintenance = new Hono<{ Bindings: Env }>();

// GET /api/maintenance - faults, upvote status for roll, block heatmap
maintenance.get('/', async (c) => {
  const roll = c.req.query('roll')?.trim() || '';
  const [faultsRes, upvotesRes, heatmapRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT * FROM maintenance_faults
       ORDER BY CASE status WHEN 'reported' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END ASC, upvotes DESC, created_at DESC`
    ).all(),
    roll
      ? c.env.DB.prepare(`SELECT fault_id FROM maintenance_upvotes WHERE student_roll = ?`).bind(roll).all()
      : Promise.resolve({ results: [] }),
    c.env.DB.prepare(
      `SELECT block,
        COUNT(*) AS total_faults,
        SUM(CASE WHEN status != 'fixed' THEN 1 ELSE 0 END) AS open_faults,
        SUM(upvotes) AS total_upvotes
       FROM maintenance_faults
       GROUP BY block
       ORDER BY open_faults DESC, total_upvotes DESC`
    ).all(),
  ]);

  const myUpvotedIds = (upvotesRes.results ?? []).map((r: Record<string, unknown>) => r.fault_id as string);

  return c.json({
    faults: faultsRes.results ?? [],
    myUpvotedIds,
    heatmap: heatmapRes.results ?? [],
  });
});

// POST /api/maintenance/report - 3-step fault report (or via asset QR)
maintenance.post('/report', async (c) => {
  const body = await c.req.json<{
    asset_code: string;
    location: string;
    block: string;
    category: string;
    title: string;
    description: string;
    severity?: 'low' | 'medium' | 'high';
    reported_by: string;
  }>();

  if (!body.title || !body.location || !body.block) {
    return c.json({ error: 'title, location, and block are required' }, 400);
  }

  const id = uid('mf');
  const roll = (body.reported_by || 'CSE-2026-042').trim();

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO maintenance_faults (id, asset_code, location, block, category, title, description, severity, status, upvotes, reported_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'reported', 1, ?, datetime('now'))`
    ).bind(
      id,
      (body.asset_code || 'AST-GEN-001').trim(),
      body.location.trim(),
      body.block.trim(),
      body.category || 'IT/Projector',
      body.title.trim(),
      (body.description || '').trim(),
      body.severity || 'medium',
      roll
    ),
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO maintenance_upvotes (fault_id, student_roll, created_at) VALUES (?, ?, datetime('now'))`
    ).bind(id, roll),
  ]);

  const created = await c.env.DB.prepare(`SELECT * FROM maintenance_faults WHERE id = ?`).bind(id).first();
  return c.json({ fault: created }, 201);
});

// POST /api/maintenance/upvote - +1 upvote (idempotent per roll)
maintenance.post('/upvote', async (c) => {
  const { fault_id, student_roll } = await c.req.json<{ fault_id: string; student_roll: string }>();
  if (!fault_id || !student_roll) return c.json({ error: 'fault_id and student_roll required' }, 400);

  const existing = await c.env.DB.prepare(
    `SELECT 1 FROM maintenance_upvotes WHERE fault_id = ? AND student_roll = ?`
  ).bind(fault_id, student_roll.trim()).first();

  if (existing) {
    return c.json({ ok: true, already_upvoted: true });
  }

  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO maintenance_upvotes (fault_id, student_roll, created_at) VALUES (?, ?, datetime('now'))`)
      .bind(fault_id, student_roll.trim()),
    c.env.DB.prepare(`UPDATE maintenance_faults SET upvotes = upvotes + 1 WHERE id = ?`).bind(fault_id),
  ]);

  return c.json({ ok: true });
});

// PATCH /api/maintenance/:id - Authority updates fault status & fix notes
maintenance.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const { status, fix_notes } = await c.req.json<{ status: 'reported' | 'in_progress' | 'fixed'; fix_notes?: string }>();

  await c.env.DB.prepare(
    `UPDATE maintenance_faults
     SET status = ?,
         fix_notes = COALESCE(?, fix_notes),
         fixed_at = CASE WHEN ? = 'fixed' THEN datetime('now') ELSE fixed_at END
     WHERE id = ?`
  ).bind(status, fix_notes ?? null, status, id).run();

  return c.json({ ok: true });
});

export default maintenance;
