import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './types';
import queues from './routes/queues';
import canteen from './routes/canteen';
import library from './routes/library';
import accounts from './routes/accounts';
import maintenance from './routes/maintenance';
import faculty from './routes/faculty';
import events from './routes/events';

const app = new Hono<{ Bindings: Env }>();

app.use('/api/*', cors());

app.get('/api/health', async (c) => {
  const dbCheck = await c.env.DB.prepare(`SELECT 1 AS ok`).first();
  return c.json({ status: 'ok', db: Boolean(dbCheck), timestamp: new Date().toISOString() });
});

// Lightweight campus pulse summary for the student home & role switcher
app.get('/api/overview', async (c) => {
  const roll = c.req.query('roll')?.trim() || 'CSE-2026-042';
  const [activeTokens, canteenCrowd, openFaults, activeAlerts, myBooks, myScholarships] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM queues_tokens WHERE token_date = date('now') AND status IN ('waiting','checked_in','serving')`
    ).first<{ cnt: number }>(),
    c.env.DB.prepare(`SELECT value FROM canteen_meta WHERE key = 'crowd_level'`).first<{ value: string }>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM maintenance_faults WHERE status != 'fixed'`).first<{ cnt: number }>(),
    c.env.DB.prepare(`SELECT * FROM events_alerts WHERE is_archived = 0 ORDER BY created_at DESC LIMIT 3`).all(),
    c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM library_loans WHERE student_roll = ? AND returned_at IS NULL`
    ).bind(roll).first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM accounts_scholarship_apps WHERE student_roll = ?`
    ).bind(roll).first<{ cnt: number }>(),
  ]);

  return c.json({
    activeTokens: activeTokens?.cnt ?? 0,
    canteenCrowd: canteenCrowd?.value ?? 'moderate',
    openFaults: openFaults?.cnt ?? 0,
    alerts: activeAlerts.results ?? [],
    myBooks: myBooks?.cnt ?? 0,
    myScholarships: myScholarships?.cnt ?? 0,
  });
});

app.route('/api/queues', queues);
app.route('/api/canteen', canteen);
app.route('/api/library', library);
app.route('/api/accounts', accounts);
app.route('/api/maintenance', maintenance);
app.route('/api/faculty', faculty);
app.route('/api/events', events);

// Static assets & SPA fallback (never return index.html for missing /assets/* files)
app.all('*', async (c) => {
  if (c.env.ASSETS) {
    const res = await c.env.ASSETS.fetch(c.req.raw);
    const url = new URL(c.req.url);
    if (url.pathname.startsWith('/assets/')) {
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('text/html')) {
        return new Response('Asset not found', {
          status: 404,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
    }
    if (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/sw.js' || url.pathname === '/display') {
      const headers = new Headers(res.headers);
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      return new Response(res.body, { status: res.status, headers });
    }
    return res;
  }
  return c.json({ error: 'Not Found' }, 404);
});

async function runDailyMaintenance(db: D1Database) {
  await db.batch([
    // 1. Expire previous days' active queue & accounts tokens
    db.prepare(
      `UPDATE queues_tokens SET status = 'expired'
       WHERE token_date < date('now') AND status IN ('waiting','called','checked_in','serving')`
    ),
    db.prepare(
      `UPDATE accounts_tokens SET status = 'expired'
       WHERE token_date < date('now') AND status IN ('waiting','called')`
    ),
    // 2. Clear canteen Sold Out & Low Stock flags for next morning
    db.prepare(
      `UPDATE canteen_items
       SET is_sold_out = 0, is_low_stock = 0, is_available = 1, stock_qty = 30, updated_at = datetime('now')`
    ),
    // 3. Archive expired flash alerts
    db.prepare(
      `UPDATE events_alerts SET is_archived = 1
       WHERE is_archived = 0 AND expires_at < datetime('now')`
    ),
  ]);
}

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runDailyMaintenance(env.DB));
  },
};
