import { useCallback, useEffect, useState } from 'react';
import { Coffee, Minus, Plus, Search, ShoppingBag, Users } from 'lucide-react';
import { apiFetch } from '../../shared/api';
import { StatusPill } from '../../shared/StatusPill';
import { useToast } from '../../shared/ToastChime';
import { type AppRole, type StudentProfile } from '../../shared/types';

interface CanteenItem {
  id: string;
  name: string;
  category: string;
  price_inr: number;
  prep_mins: number;
  is_veg: number;
  is_available: number;
  is_low_stock: number;
  is_sold_out: number;
  stock_qty: number;
}

interface CanteenOrder {
  id: string;
  token_code: string;
  student_roll: string;
  student_name: string;
  is_group_order: number;
  group_members: string;
  items_json: string;
  total_inr: number;
  split_count: number;
  status: 'preparing' | 'ready' | 'picked_up' | 'cancelled';
  created_at: string;
}

export function CanteenApp({ role, profile }: { role: AppRole; profile: StudentProfile }) {
  const { notify } = useToast();
  const isAuthority = role === 'auth_canteen';

  const [items, setItems] = useState<CanteenItem[]>([]);
  const [meta, setMeta] = useState<{ crowd_level: string; active_diners: string; wait_mins: string }>({
    crowd_level: 'moderate',
    active_diners: '46',
    wait_mins: '9',
  });
  const [orders, setOrders] = useState<CanteenOrder[]>([]);
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');

  // Student cart & group split state
  const [cart, setCart] = useState<Record<string, number>>({});
  const [isGroup, setIsGroup] = useState(false);
  const [splitCount, setSplitCount] = useState(2);
  const [groupMembers, setGroupMembers] = useState('');
  const [placing, setPlacing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{
        items: CanteenItem[];
        meta: Record<string, string>;
        orders: CanteenOrder[];
      }>('/api/canteen');
      setItems(res.items);
      setMeta({
        crowd_level: res.meta.crowd_level || 'moderate',
        active_diners: res.meta.active_diners || '40',
        wait_mins: res.meta.wait_mins || '8',
      });
      setOrders(res.orders);
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }, [notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const categories = ['All', 'Breakfast', 'Lunch', 'Snacks', 'Beverages'];
  const filteredItems = items.filter((it) => {
    const matchCat = category === 'All' || it.category === category;
    const matchQ = !query.trim() || it.name.toLowerCase().includes(query.trim().toLowerCase());
    return matchCat && matchQ;
  });

  const cartEntries = Object.entries(cart)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => {
      const item = items.find((i) => i.id === id);
      return item ? { id: item.id, name: item.name, qty, price: item.price_inr } : null;
    })
    .filter(Boolean) as Array<{ id: string; name: string; qty: number; price: number }>;

  const cartTotal = cartEntries.reduce((s, e) => s + e.price * e.qty, 0);
  const perPerson = isGroup && splitCount > 1 ? Math.ceil(cartTotal / splitCount) : cartTotal;

  const handlePlaceOrder = async () => {
    if (!cartEntries.length) return;
    setPlacing(true);
    try {
      const res = await apiFetch<{ order: CanteenOrder }>('/api/canteen/order', {
        method: 'POST',
        body: JSON.stringify({
          student_roll: profile.roll,
          student_name: profile.name,
          items: cartEntries,
          is_group_order: isGroup,
          split_count: isGroup ? splitCount : 1,
          group_members: isGroup ? groupMembers : '',
        }),
      });
      setCart({});
      setIsGroup(false);
      setGroupMembers('');
      notify(`Pickup Token ${res.order.token_code} confirmed`, 'success', true);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setPlacing(false);
    }
  };

  const handleStockToggle = async (id: string, stock_status: 'available' | 'low_stock' | 'sold_out') => {
    try {
      await apiFetch(`/api/canteen/item/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stock_status }),
      });
      notify(`Updated stock to ${stock_status.replace('_', ' ')}`, 'info');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleCrowdUpdate = async (crowd_level: 'low' | 'moderate' | 'high') => {
    const map = { low: { wait: 4, diners: 18 }, moderate: { wait: 9, diners: 46 }, high: { wait: 18, diners: 85 } };
    try {
      await apiFetch('/api/canteen/crowd', {
        method: 'PATCH',
        body: JSON.stringify({
          crowd_level,
          wait_mins: map[crowd_level].wait,
          active_diners: map[crowd_level].diners,
        }),
      });
      notify(`Crowd level set to ${crowd_level}`, 'info');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleOrderStatus = async (id: string, status: 'preparing' | 'ready' | 'picked_up') => {
    try {
      await apiFetch(`/api/canteen/order/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify(`Order marked ${status}`, 'success', status === 'ready');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Canteen Live &amp; Split Tokens</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
            Real-time stock availability, crowd meter, and group/split pickup tokens.
          </p>
        </div>

        {/* Live Crowd Meter */}
        <div className="cp-card px-3.5 py-2 flex items-center gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--cp-muted)' }}>
              Crowd Meter
            </div>
            <div className="text-xs font-semibold capitalize flex items-center gap-2 mt-0.5">
              <span>{meta.crowd_level}</span>
              <span className="font-mono-num" style={{ color: 'var(--cp-muted)' }}>
                · {meta.active_diners} diners · ~{meta.wait_mins}m
              </span>
            </div>
          </div>
          <StatusPill tone={meta.crowd_level === 'high' ? 'err' : meta.crowd_level === 'moderate' ? 'warn' : 'ok'}>
            {meta.crowd_level.toUpperCase()}
          </StatusPill>
        </div>
      </div>

      {/* Authority Crowd Control */}
      {isAuthority && (
        <div className="cp-card p-3.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold">Set Live Crowd Meter:</span>
          <div className="flex gap-2">
            {(['low', 'moderate', 'high'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => handleCrowdUpdate(lvl)}
                className="cp-btn px-3 py-1.5 text-xs capitalize border"
                style={{
                  backgroundColor: meta.crowd_level === lvl ? 'var(--cp-sage-tint)' : 'var(--cp-bg)',
                  borderColor: meta.crowd_level === lvl ? 'var(--cp-sage)' : 'var(--cp-border)',
                  color: meta.crowd_level === lvl ? 'var(--cp-sage)' : 'var(--cp-text)',
                }}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className="cp-btn px-3 py-1.5 text-xs border"
              style={{
                backgroundColor: category === cat ? 'var(--cp-sage-tint)' : 'var(--cp-surface)',
                borderColor: category === cat ? 'var(--cp-sage)' : 'var(--cp-border)',
                color: category === cat ? 'var(--cp-sage)' : 'var(--cp-text)',
              }}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search menu..."
            className="cp-input w-full pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Main Grid: Menu + Cart/Orders */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 grid sm:grid-cols-2 gap-3">
          {filteredItems.map((it) => {
            const soldOut = it.is_sold_out === 1;
            const lowStock = it.is_low_stock === 1;
            const qtyInCart = cart[it.id] || 0;

            return (
              <div key={it.id} className="cp-card p-3.5 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-sm border inline-block"
                        style={{ borderColor: '#2F5D50', backgroundColor: '#2F5D50' }}
                        title="Vegetarian"
                      />
                      <h3 className="text-sm font-semibold">{it.name}</h3>
                    </div>
                    <p className="text-[11px] mt-0.5 font-mono-num" style={{ color: 'var(--cp-muted)' }}>
                      {it.category} · ~{it.prep_mins}m prep · {it.stock_qty} left
                    </p>
                  </div>
                  <StatusPill tone={soldOut ? 'err' : lowStock ? 'warn' : 'ok'}>
                    {soldOut ? 'Sold Out' : lowStock ? 'Low Stock' : 'Available'}
                  </StatusPill>
                </div>

                <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: 'var(--cp-border)' }}>
                  <span className="font-mono-num text-sm font-bold">₹{it.price_inr}</span>

                  {isAuthority ? (
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => handleStockToggle(it.id, 'available')}
                        className="cp-btn px-2 py-1 text-[10px] border"
                        style={{
                          backgroundColor: !soldOut && !lowStock ? 'var(--cp-ok-bg)' : 'transparent',
                          borderColor: 'var(--cp-border)',
                        }}
                      >
                        Avail
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStockToggle(it.id, 'low_stock')}
                        className="cp-btn px-2 py-1 text-[10px] border"
                        style={{
                          backgroundColor: lowStock ? 'var(--cp-warn-bg)' : 'transparent',
                          borderColor: 'var(--cp-border)',
                        }}
                      >
                        Low
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStockToggle(it.id, 'sold_out')}
                        className="cp-btn px-2 py-1 text-[10px] border"
                        style={{
                          backgroundColor: soldOut ? 'var(--cp-err-bg)' : 'transparent',
                          borderColor: 'var(--cp-border)',
                        }}
                      >
                        Out
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {qtyInCart > 0 ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setCart((c) => ({ ...c, [it.id]: Math.max(0, (c[it.id] || 0) - 1) }))}
                            className="cp-btn cp-btn-secondary p-1"
                            aria-label="Decrease quantity"
                          >
                            <Minus size={13} />
                          </button>
                          <span className="font-mono-num text-xs w-5 text-center font-semibold">{qtyInCart}</span>
                          <button
                            type="button"
                            onClick={() => setCart((c) => ({ ...c, [it.id]: (c[it.id] || 0) + 1 }))}
                            className="cp-btn cp-btn-secondary p-1"
                            aria-label="Increase quantity"
                          >
                            <Plus size={13} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={soldOut}
                          onClick={() => setCart((c) => ({ ...c, [it.id]: 1 }))}
                          className="cp-btn cp-btn-primary px-3 py-1 text-xs"
                        >
                          {soldOut ? 'Unavailable' : 'Add'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Column: Student Cart OR Authority Kitchen Queue */}
        <div className="lg:col-span-4 space-y-4">
          {!isAuthority && (
            <div className="cp-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold flex items-center gap-1.5">
                  <ShoppingBag size={15} style={{ color: 'var(--cp-sage)' }} />
                  <span>Pickup Token Tray</span>
                </h2>
                <span className="font-mono-num text-xs" style={{ color: 'var(--cp-muted)' }}>
                  {cartEntries.length} items
                </span>
              </div>

              {cartEntries.length === 0 ? (
                <p className="text-xs py-3 text-center" style={{ color: 'var(--cp-muted)' }}>
                  Add items from the live menu to generate a canteen pickup token.
                </p>
              ) : (
                <>
                  <div className="space-y-1.5 text-xs">
                    {cartEntries.map((e) => (
                      <div key={e.id} className="flex justify-between">
                        <span>{e.qty}× {e.name}</span>
                        <span className="font-mono-num">₹{e.price * e.qty}</span>
                      </div>
                    ))}
                  </div>

                  {/* Group / Split Token Toggle */}
                  <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--cp-border)' }}>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isGroup}
                        onChange={(e) => setIsGroup(e.target.checked)}
                      />
                      <Users size={13} style={{ color: 'var(--cp-sage)' }} />
                      <span>Group / Split Token</span>
                    </label>
                    {isGroup && (
                      <div className="space-y-2 pl-5">
                        <div className="flex items-center justify-between text-xs">
                          <span style={{ color: 'var(--cp-muted)' }}>Split between:</span>
                          <input
                            type="number"
                            min={2}
                            max={10}
                            value={splitCount}
                            onChange={(e) => setSplitCount(Math.max(2, Number(e.target.value)))}
                            className="cp-input w-16 px-2 py-1 text-xs font-mono-num"
                          />
                        </div>
                        <input
                          type="text"
                          value={groupMembers}
                          onChange={(e) => setGroupMembers(e.target.value)}
                          placeholder="Friend rolls (optional)"
                          className="cp-input w-full px-2.5 py-1 text-xs"
                        />
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t flex items-center justify-between text-sm font-semibold" style={{ borderColor: 'var(--cp-border)' }}>
                    <span>Total</span>
                    <span className="font-mono-num">
                      ₹{cartTotal}
                      {isGroup && splitCount > 1 && (
                        <span className="text-xs font-normal ml-1.5" style={{ color: 'var(--cp-sage)' }}>
                          (₹{perPerson}/head)
                        </span>
                      )}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={placing}
                    onClick={handlePlaceOrder}
                    className="cp-btn cp-btn-primary w-full py-2 text-xs"
                  >
                    {placing ? 'Generating Token...' : 'Book Pickup Token'}
                  </button>
                </>
              )}
            </div>
          )}

          {/* Active Kitchen / Pickup Tokens */}
          <div className="cp-card p-4 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Coffee size={15} style={{ color: 'var(--cp-clay)' }} />
              <span>{isAuthority ? 'Kitchen Pickup Queue' : 'Live Pickup Tokens'}</span>
            </h2>
            <div className="space-y-2.5">
              {orders.slice(0, 8).map((o) => (
                <div key={o.id} className="p-2.5 rounded-lg border text-xs space-y-1.5" style={{ borderColor: 'var(--cp-border)' }}>
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num font-bold text-sm" style={{ color: 'var(--cp-clay)' }}>
                      {o.token_code}
                    </span>
                    <StatusPill tone={o.status === 'ready' ? 'ok' : o.status === 'picked_up' ? 'neutral' : 'warn'}>
                      {o.status.replace('_', ' ')}
                    </StatusPill>
                  </div>
                  <div className="flex justify-between" style={{ color: 'var(--cp-muted)' }}>
                    <span className="font-mono-num">{o.student_roll}</span>
                    <span className="font-mono-num">
                      ₹{o.total_inr}
                      {o.is_group_order === 1 && ` · ÷${o.split_count}`}
                    </span>
                  </div>
                  {isAuthority && o.status !== 'picked_up' && (
                    <div className="flex gap-1.5 pt-1">
                      {o.status === 'preparing' && (
                        <button
                          type="button"
                          onClick={() => handleOrderStatus(o.id, 'ready')}
                          className="cp-btn cp-btn-primary flex-1 py-1 text-[11px]"
                        >
                          Mark Ready
                        </button>
                      )}
                      {o.status === 'ready' && (
                        <button
                          type="button"
                          onClick={() => handleOrderStatus(o.id, 'picked_up')}
                          className="cp-btn cp-btn-secondary flex-1 py-1 text-[11px]"
                        >
                          Mark Picked Up
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
