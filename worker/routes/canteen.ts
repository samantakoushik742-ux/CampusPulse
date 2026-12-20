import { Hono } from 'hono';
import { type Env, uid } from '../types';

const canteen = new Hono<{ Bindings: Env }>();

// GET /api/canteen - live menu, crowd meta, recent orders
canteen.get('/', async (c) => {
  const [itemsRes, metaRes, ordersRes] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM canteen_items ORDER BY category ASC, name ASC`).all(),
    c.env.DB.prepare(`SELECT key, value FROM canteen_meta`).all(),
    c.env.DB.prepare(`SELECT * FROM canteen_orders ORDER BY created_at DESC LIMIT 25`).all(),
  ]);

  const meta: Record<string, string> = {};
  for (const row of (metaRes.results ?? []) as Array<{ key: string; value: string }>) {
    meta[row.key] = row.value;
  }

  return c.json({
    items: itemsRes.results ?? [],
    meta,
    orders: ordersRes.results ?? [],
  });
});

// POST /api/canteen/order - place single or group/split pickup token order with stock validation & atomic decrement
canteen.post('/order', async (c) => {
  const body = await c.req.json<{
    student_roll: string;
    student_name: string;
    items: Array<{ id: string; name: string; qty: number; price: number }>;
    is_group_order?: boolean;
    group_members?: string;
    split_count?: number;
  }>();

  if (!body.student_roll || !body.items?.length) {
    return c.json({ error: 'student_roll and at least one item are required' }, 400);
  }

  // Validate stock & prices against D1
  const dbStatements = [];
  let serverTotal = 0;
  const validatedItems: Array<{ id: string; name: string; qty: number; price: number }> = [];

  for (const reqItem of body.items) {
    const qty = Math.max(0, Math.floor(Number(reqItem.qty) || 0));
    if (qty <= 0) return c.json({ error: 'Item quantity must be at least 1' }, 400);

    const dbItem = await c.env.DB.prepare(
      `SELECT id, name, price_inr, is_sold_out, stock_qty FROM canteen_items WHERE id = ?`
    ).bind(reqItem.id).first<{ id: string; name: string; price_inr: number; is_sold_out: number; stock_qty: number }>();

    if (!dbItem) {
      return c.json({ error: `Menu item not found: ${reqItem.name || reqItem.id}` }, 400);
    }
    if (dbItem.is_sold_out === 1 || dbItem.stock_qty <= 0) {
      return c.json({ error: `${dbItem.name} is currently Sold Out` }, 400);
    }
    if (dbItem.stock_qty < qty) {
      return c.json({ error: `Only ${dbItem.stock_qty} left for ${dbItem.name}` }, 400);
    }

    const nextQty = dbItem.stock_qty - qty;
    const isSoldOut = nextQty <= 0 ? 1 : 0;
    const isLowStock = nextQty > 0 && nextQty <= 6 ? 1 : 0;
    const isAvailable = isSoldOut ? 0 : 1;

    dbStatements.push(
      c.env.DB.prepare(
        `UPDATE canteen_items
         SET stock_qty = ?, is_available = ?, is_low_stock = ?, is_sold_out = ?, updated_at = datetime('now')
         WHERE id = ? AND stock_qty >= ?`
      ).bind(nextQty, isAvailable, isLowStock, isSoldOut, dbItem.id, qty)
    );

    serverTotal += dbItem.price_inr * qty;
    validatedItems.push({ id: dbItem.id, name: dbItem.name, qty, price: dbItem.price_inr });
  }

  const splitCount = Math.max(1, body.split_count || 1);
  const id = uid('co');
  const tokenNum = Math.floor(10 + Math.random() * 89);
  const tokenCode = `C-${tokenNum}`;

  dbStatements.push(
    c.env.DB.prepare(
      `INSERT INTO canteen_orders (id, token_code, student_roll, student_name, is_group_order, group_members, items_json, total_inr, split_count, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'preparing', datetime('now'))`
    ).bind(
      id,
      tokenCode,
      body.student_roll.trim(),
      (body.student_name || 'Student').trim(),
      body.is_group_order ? 1 : 0,
      (body.group_members || '').trim(),
      JSON.stringify(validatedItems),
      serverTotal,
      splitCount
    )
  );

  await c.env.DB.batch(dbStatements);

  const created = await c.env.DB.prepare(`SELECT * FROM canteen_orders WHERE id = ?`).bind(id).first();
  return c.json({ order: created }, 201);
});

// PATCH /api/canteen/item/:id - Authority toggles stock status
canteen.patch('/item/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{
    stock_status: 'available' | 'low_stock' | 'sold_out';
    stock_qty?: number;
  }>();

  const isAvail = body.stock_status !== 'sold_out' ? 1 : 0;
  const isLow = body.stock_status === 'low_stock' ? 1 : 0;
  const isSold = body.stock_status === 'sold_out' ? 1 : 0;
  const qty = body.stock_qty ?? (isSold ? 0 : isLow ? 5 : 30);

  await c.env.DB.prepare(
    `UPDATE canteen_items
     SET is_available = ?, is_low_stock = ?, is_sold_out = ?, stock_qty = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).bind(isAvail, isLow, isSold, qty, id).run();

  return c.json({ ok: true });
});

// PATCH /api/canteen/crowd - Authority updates live crowd meter
canteen.patch('/crowd', async (c) => {
  const body = await c.req.json<{ crowd_level: 'low' | 'moderate' | 'high'; wait_mins: number; active_diners: number }>();
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT OR REPLACE INTO canteen_meta (key, value, updated_at) VALUES ('crowd_level', ?, datetime('now'))`).bind(body.crowd_level),
    c.env.DB.prepare(`INSERT OR REPLACE INTO canteen_meta (key, value, updated_at) VALUES ('wait_mins', ?, datetime('now'))`).bind(String(body.wait_mins)),
    c.env.DB.prepare(`INSERT OR REPLACE INTO canteen_meta (key, value, updated_at) VALUES ('active_diners', ?, datetime('now'))`).bind(String(body.active_diners)),
  ]);
  return c.json({ ok: true });
});

// PATCH /api/canteen/order/:id - Authority advances order status
canteen.patch('/order/:id', async (c) => {
  const id = c.req.param('id');
  const { status } = await c.req.json<{ status: 'preparing' | 'ready' | 'picked_up' | 'cancelled' }>();
  await c.env.DB.prepare(`UPDATE canteen_orders SET status = ? WHERE id = ?`).bind(status, id).run();
  return c.json({ ok: true });
});

export default canteen;
