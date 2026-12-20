import { useEffect, useState } from 'react';
import { Activity, ArrowLeft, Clock } from 'lucide-react';
import { apiFetch } from '../../shared/api';
import { StatusPill } from '../../shared/StatusPill';

interface KioskCounter {
  id: string;
  name: string;
  department: string;
  location: string;
  current_token: string;
  now_serving?: string;
  next_up?: string | null;
  avg_service_mins: number;
  status: 'open' | 'paused' | 'closed';
  waiting_count: number;
}

export function KioskDisplay({ onExit }: { onExit: () => void }) {
  const [counters, setCounters] = useState<KioskCounter[]>([]);
  const [now, setNow] = useState(() => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiFetch<{ counters: KioskCounter[] }>('/api/queues');
        setCounters(res.counters);
      } catch {
        // silent retry on kiosk
      }
    };
    load();
    const poll = setInterval(load, 5000);
    const clock = setInterval(() => {
      setNow(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, []);

  return (
    <div className="min-h-screen p-6 md:p-10 flex flex-col justify-between" style={{ backgroundColor: 'var(--cp-bg)', color: 'var(--cp-text)' }}>
      <header className="flex items-center justify-between border-b pb-4" style={{ borderColor: 'var(--cp-border)' }}>
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ backgroundColor: 'var(--cp-sage)', color: '#FFF' }}>
            <Activity size={20} />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight">CampusPulse · Live Counter Display</h1>
            <p className="text-xs" style={{ color: 'var(--cp-muted)' }}>
              Active queue only — completed tokens are automatically cleared and moved to History.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5 font-mono-num text-lg font-semibold">
            <Clock size={18} style={{ color: 'var(--cp-sage)' }} />
            <span>{now}</span>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
          >
            <ArrowLeft size={14} />
            <span>Exit Kiosk</span>
          </button>
        </div>
      </header>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 my-auto py-8">
        {counters.map((c) => {
          const serving = c.now_serving || c.current_token || '---';
          const isIdle = serving === '---';
          return (
            <div
              key={c.id}
              className="cp-card p-6 flex flex-col justify-between gap-5"
              style={{ borderColor: !isIdle && c.status === 'open' ? 'var(--cp-sage)' : 'var(--cp-border)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--cp-muted)' }}>{c.department}</div>
                  <h2 className="text-lg font-semibold mt-0.5">{c.name}</h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>{c.location}</p>
                </div>
                <StatusPill tone={c.status === 'open' ? 'ok' : c.status === 'paused' ? 'warn' : 'err'}>
                  {c.status.toUpperCase()}
                </StatusPill>
              </div>

              <div className="py-4 rounded-xl text-center space-y-2" style={{ backgroundColor: 'var(--cp-surface-2)' }}>
                <div className="text-[11px] uppercase tracking-widest font-semibold" style={{ color: 'var(--cp-muted)' }}>
                  Now Serving
                </div>
                <div
                  className="font-mono-num text-5xl font-bold tracking-tight"
                  style={{ color: isIdle ? 'var(--cp-muted)' : 'var(--cp-clay)' }}
                >
                  {serving}
                </div>
                <div className="pt-1 flex items-center justify-center gap-1.5 text-xs">
                  <span style={{ color: 'var(--cp-muted)' }}>Next Up:</span>
                  <span
                    className="font-mono-num font-semibold px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor: c.next_up ? 'var(--cp-sage-tint)' : 'transparent',
                      color: c.next_up ? 'var(--cp-sage)' : 'var(--cp-muted)',
                    }}
                  >
                    {c.next_up || 'None'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between font-mono-num text-xs" style={{ color: 'var(--cp-muted)' }}>
                <span>Waiting: <strong style={{ color: 'var(--cp-text)' }}>{c.waiting_count}</strong></span>
                <span>Est: ~{c.waiting_count > 0 ? c.waiting_count * c.avg_service_mins : 0} min</span>
              </div>
            </div>
          );
        })}
      </div>

      <footer className="text-center text-xs border-t pt-4" style={{ borderColor: 'var(--cp-border)', color: 'var(--cp-muted)' }}>
        Auto-refreshes every 5 seconds · Only active Now Serving &amp; Next Up tokens are displayed
      </footer>
    </div>
  );
}
