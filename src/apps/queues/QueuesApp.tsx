import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  CloudOff,
  History,
  Monitor,
  QrCode,
  RefreshCw,
  ScanLine,
  SkipForward,
  Ticket,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../shared/api';
import { QrDisplayModal, QrScannerModal } from '../../shared/QrModal';
import { StatusPill } from '../../shared/StatusPill';
import { useToast } from '../../shared/ToastChime';
import { type AppRole, ROLES, type StudentProfile, type SubAppId } from '../../shared/types';

interface Counter {
  id: string;
  name: string;
  department: string;
  location: string;
  prefix: string;
  current_token: string;
  now_serving?: string;
  next_up?: string | null;
  last_issued: number;
  avg_service_mins: number;
  status: 'open' | 'paused' | 'closed';
  qr_code: string;
  waiting_count: number;
}

interface QueueToken {
  id: string;
  counter_id: string;
  counter_name: string;
  counter_location: string;
  department?: string;
  token_number: string;
  student_roll: string;
  student_name: string;
  purpose: string;
  priority: 'normal' | 'pwd' | 'urgent';
  status: string;
  booked_at: string;
  checked_in_at: string | null;
  completed_at?: string | null;
}

function formatUtcTimestamp(ts: string | null | undefined): string {
  if (!ts) return '—';
  const iso = ts.includes('T') || ts.endsWith('Z') ? ts : `${ts.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface OverviewData {
  activeTokens: number;
  canteenCrowd: string;
  openFaults: number;
  myBooks: number;
  myScholarships: number;
  alerts: Array<{ id: string; title: string; message: string; severity: string }>;
}

interface PendingCheckin {
  id: string;
  payload: { token_id?: string; qr_code?: string; student_roll?: string; action?: 'checkin' | 'complete' };
  label: string;
  queued_at: string;
}

const OFFLINE_KEY = 'campuspulse_offline_checkins';

function readPendingCheckins(): PendingCheckin[] {
  try {
    const raw = localStorage.getItem(OFFLINE_KEY);
    return raw ? (JSON.parse(raw) as PendingCheckin[]) : [];
  } catch {
    return [];
  }
}

function writePendingCheckins(items: PendingCheckin[]) {
  try {
    if (items.length === 0) localStorage.removeItem(OFFLINE_KEY);
    else localStorage.setItem(OFFLINE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export function QueuesApp({
  role,
  onRoleChange,
  onNavigate,
  onOpenKiosk,
  profile,
}: {
  role: AppRole;
  onRoleChange: (r: AppRole) => void;
  onNavigate: (app: SubAppId) => void;
  onOpenKiosk: () => void;
  profile: StudentProfile;
}) {
  const { notify } = useToast();
  const isAuthority = role !== 'student';

  const [counters, setCounters] = useState<Counter[]>([]);
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [myTokens, setMyTokens] = useState<QueueToken[]>([]);
  const [history, setHistory] = useState<QueueToken[]>([]);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [boardTab, setBoardTab] = useState<'active' | 'history'>('active');
  const [historyDept, setHistoryDept] = useState<string>('all');
  const prevMyTokensRef = useRef<Map<string, string>>(new Map());

  const [selectedCounter, setSelectedCounter] = useState('qc-admin');
  const [purpose, setPurpose] = useState('');
  const [priority, setPriority] = useState<'normal' | 'pwd' | 'urgent'>('normal');
  const [booking, setBooking] = useState(false);

  const [qrModal, setQrModal] = useState<{ title: string; subtitle: string; value: string; badge: string } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [authorityScanOpen, setAuthorityScanOpen] = useState(false);
  const [authorityScanAction, setAuthorityScanAction] = useState<'checkin' | 'complete'>('checkin');
  const [pendingCheckins, setPendingCheckins] = useState<PendingCheckin[]>(readPendingCheckins);
  const [syncingOffline, setSyncingOffline] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const historyParams = new URLSearchParams();
      if (!isAuthority) {
        historyParams.set('student_roll', profile.roll);
      } else if (historyDept !== 'all') {
        historyParams.set('department', historyDept);
      }

      const [qData, hData, ovData] = await Promise.all([
        apiFetch<{ counters: Counter[]; tokens: QueueToken[]; myTokens: QueueToken[] }>(
          `/api/queues?roll=${encodeURIComponent(profile.roll)}`
        ),
        apiFetch<{ history: QueueToken[] }>(
          `/api/queues/history${historyParams.toString() ? `?${historyParams.toString()}` : ''}`
        ),
        apiFetch<OverviewData>(`/api/overview?roll=${encodeURIComponent(profile.roll)}`),
      ]);

      const nextCounters = Array.isArray(qData?.counters) ? qData.counters : [];
      const nextTokens = Array.isArray(qData?.tokens) ? qData.tokens : [];
      const nextMyTokens = Array.isArray(qData?.myTokens) ? qData.myTokens : [];
      const nextHistory = Array.isArray(hData?.history) ? hData.history : [];

      // Notify student immediately when a previously pinned active token gets completed
      if (!isAuthority && prevMyTokensRef.current.size > 0) {
        const currentIds = new Set(nextMyTokens.map((t) => t.id));
        for (const [prevId, prevNum] of prevMyTokensRef.current.entries()) {
          if (!currentIds.has(prevId)) {
            const moved = nextHistory.find((h) => h.id === prevId);
            if (moved && moved.status === 'completed') {
              notify(`Token ${prevNum} completed and moved to History`, 'success', true);
            } else if (moved && moved.status === 'skipped') {
              notify(`Token ${prevNum} marked skipped and moved to History`, 'info');
            }
          }
        }
      }
      prevMyTokensRef.current = new Map(nextMyTokens.map((t) => [t.id, t.token_number]));

      setCounters(nextCounters);
      setTokens(nextTokens);
      setMyTokens(nextMyTokens);
      setHistory(nextHistory);
      setOverview(ovData ?? null);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [profile.roll, isAuthority, historyDept, notify]);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 10000);
    return () => clearInterval(interval);
  }, [loadData]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purpose.trim()) {
      notify('Enter a short purpose for your token', 'error');
      return;
    }
    setBooking(true);
    try {
      const res = await apiFetch<{ token: QueueToken }>('/api/queues/book', {
        method: 'POST',
        body: JSON.stringify({
          counter_id: selectedCounter,
          student_roll: profile.roll,
          student_name: profile.name,
          purpose: purpose.trim(),
          priority,
        }),
      });
      setPurpose('');
      notify(`Token ${res.token.token_number} booked`, 'success', true);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setBooking(false);
    }
  };

  const queueOfflineCheckin = useCallback(
    (item: PendingCheckin) => {
      setPendingCheckins((prev) => {
        const next = [...prev, item];
        writePendingCheckins(next);
        return next;
      });
      notify(`Offline: queued ${item.label} for auto-sync`, 'info');
    },
    [notify]
  );

  const flushPendingCheckins = useCallback(async () => {
    const queued = readPendingCheckins();
    if (!queued.length || syncingOffline) return;
    setSyncingOffline(true);
    const remaining: PendingCheckin[] = [];
    let syncedCount = 0;

    for (const item of queued) {
      try {
        await apiFetch<{ message: string }>('/api/queues/checkin', {
          method: 'POST',
          body: JSON.stringify(item.payload),
        });
        syncedCount += 1;
      } catch (err) {
        const msg = (err as Error).message;
        // Keep only network/offline failures for retry; drop server validation rejections
        if (!navigator.onLine || msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
          remaining.push(item);
        } else {
          notify(`Dropped queued ${item.label}: ${msg}`, 'error');
        }
      }
    }

    writePendingCheckins(remaining);
    setPendingCheckins(remaining);
    setSyncingOffline(false);

    if (syncedCount > 0) {
      notify(`Synced ${syncedCount} offline QR check-in${syncedCount > 1 ? 's' : ''} to D1`, 'success', true);
      await loadData();
    }
  }, [syncingOffline, notify, loadData]);

  useEffect(() => {
    const onOnline = () => {
      flushPendingCheckins();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushPendingCheckins]);

  const handleQrScan = async (decoded: string) => {
    const payload = { qr_code: decoded.trim(), student_roll: profile.roll };
    if (!navigator.onLine) {
      queueOfflineCheckin({
        id: `${Date.now()}`,
        payload,
        label: decoded.replace('CP-DESK:', ''),
        queued_at: new Date().toISOString(),
      });
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/api/queues/checkin', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      notify(res.message, 'success', true);
      await loadData();
    } catch (err) {
      const msg = (err as Error).message;
      if (!navigator.onLine || msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
        queueOfflineCheckin({
          id: `${Date.now()}`,
          payload,
          label: decoded.replace('CP-DESK:', ''),
          queued_at: new Date().toISOString(),
        });
      } else {
        notify(msg, 'error');
      }
    }
  };

  const handleAuthorityTokenScan = async (decoded: string) => {
    // Expected format: CP-TOKEN:<token_id>:<token_number> or raw <token_id>
    const raw = decoded.trim();
    const parts = raw.startsWith('CP-TOKEN:') ? raw.split(':') : ['', raw, ''];
    const tokenId = parts[1] || raw;
    const tokenLabel = parts[2] || tokenId;
    if (!tokenId) {
      notify('Invalid student token QR payload', 'error');
      return;
    }
    const payload = { token_id: tokenId, action: authorityScanAction };
    if (!navigator.onLine) {
      queueOfflineCheckin({
        id: `${Date.now()}`,
        payload,
        label: tokenLabel,
        queued_at: new Date().toISOString(),
      });
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/api/queues/checkin', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      notify(res.message, 'success', true);
      await loadData();
    } catch (err) {
      const msg = (err as Error).message;
      if (!navigator.onLine || msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
        queueOfflineCheckin({
          id: `${Date.now()}`,
          payload,
          label: tokenLabel,
          queued_at: new Date().toISOString(),
        });
      } else {
        notify(msg, 'error');
      }
    }
  };

  const handleCallNext = async (counterId: string) => {
    try {
      const res = await apiFetch<{ completed?: string | null; called: QueueToken | null; message?: string }>('/api/queues/call-next', {
        method: 'POST',
        body: JSON.stringify({ counter_id: counterId }),
      });
      if (res.called) {
        const prefix = res.completed ? `Token ${res.completed} completed → ` : '';
        notify(`${prefix}Now serving ${res.called.token_number} (${res.called.student_roll})`, 'success', true);
      } else {
        notify(res.message || 'Queue is currently clear', 'info');
      }
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleMarkComplete = async (tokenId: string) => {
    try {
      const res = await apiFetch<{ message: string }>('/api/queues/complete', {
        method: 'POST',
        body: JSON.stringify({ token_id: tokenId }),
      });
      notify(res.message, 'success', true);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleSkipToken = async (tokenId: string) => {
    try {
      const res = await apiFetch<{ message: string }>('/api/queues/skip', {
        method: 'POST',
        body: JSON.stringify({ token_id: tokenId }),
      });
      notify(res.message, 'info');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleCounterStatus = async (counterId: string, status: 'open' | 'paused' | 'closed') => {
    try {
      await apiFetch(`/api/queues/counter/${counterId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify(`Counter marked ${status}`, 'info');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleCancel = async (tokenId: string) => {
    try {
      await apiFetch('/api/queues/cancel', {
        method: 'POST',
        body: JSON.stringify({ token_id: tokenId }),
      });
      notify('Token cancelled', 'info');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Quick Landing Role Strip */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Smart Token Hub</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
            Aadhaar Seva Kendra–style zero-wait campus counters, QR check-in &amp; live display.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pendingCheckins.length > 0 && (
            <button
              type="button"
              onClick={flushPendingCheckins}
              disabled={syncingOffline}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-medium cursor-pointer border"
              style={{
                backgroundColor: 'var(--cp-warn-bg)',
                color: 'var(--cp-warn-text)',
                borderColor: 'var(--cp-border)',
              }}
              title="Click to sync queued offline QR check-ins now"
            >
              <CloudOff size={13} strokeWidth={1.6} />
              <span className="font-mono-num">
                {syncingOffline ? 'Syncing...' : `Pending Sync (${pendingCheckins.length})`}
              </span>
            </button>
          )}
          {isAuthority ? (
            <div className="flex items-center gap-1.5">
              <select
                value={authorityScanAction}
                onChange={(e) => setAuthorityScanAction(e.target.value as 'checkin' | 'complete')}
                className="cp-input px-2 py-1.5 text-xs"
                aria-label="Scan action"
              >
                <option value="checkin">Mode: Check-In</option>
                <option value="complete">Mode: Complete</option>
              </select>
              <button
                type="button"
                onClick={() => setAuthorityScanOpen(true)}
                className="cp-btn cp-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5"
              >
                <ScanLine size={14} strokeWidth={1.6} />
                <span>Scan Student Token QR</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="cp-btn cp-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5"
            >
              <ScanLine size={14} strokeWidth={1.6} />
              <span>Scan Desk QR</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenKiosk}
            className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
          >
            <Monitor size={14} strokeWidth={1.5} />
            <span>TV Kiosk</span>
          </button>
          <button
            type="button"
            onClick={loadData}
            className="cp-btn cp-btn-secondary p-1.5"
            aria-label="Refresh queues"
          >
            <RefreshCw size={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Landing Quick-Switch & Pulse Strip (Student View) */}
      {!isAuthority && overview && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('canteen')}
            className="cp-card p-3 text-left cursor-pointer hover:border-[var(--cp-sage)]"
          >
            <div className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>Canteen Crowd</div>
            <div className="text-sm font-semibold capitalize mt-0.5 flex items-center justify-between">
              <span>{overview.canteenCrowd}</span>
              <StatusPill tone={overview.canteenCrowd === 'high' ? 'err' : overview.canteenCrowd === 'moderate' ? 'warn' : 'ok'}>
                Live
              </StatusPill>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="cp-card p-3 text-left cursor-pointer hover:border-[var(--cp-sage)]"
          >
            <div className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>My Issued Books</div>
            <div className="text-sm font-semibold font-mono-num mt-0.5">{overview.myBooks} Active</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('accounts')}
            className="cp-card p-3 text-left cursor-pointer hover:border-[var(--cp-sage)]"
          >
            <div className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>Scholarships</div>
            <div className="text-sm font-semibold font-mono-num mt-0.5">{overview.myScholarships} Tracked</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('maintenance')}
            className="cp-card p-3 text-left cursor-pointer hover:border-[var(--cp-sage)]"
          >
            <div className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>Open Faults</div>
            <div className="text-sm font-semibold font-mono-num mt-0.5">{overview.openFaults} Reported</div>
          </button>
        </div>
      )}

      {/* Quick Role Switcher Strip on Landing */}
      {!isAuthority && (
        <div className="cp-card p-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium" style={{ color: 'var(--cp-muted)' }}>
            Quick Demo Switch:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {ROLES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onRoleChange(r.id)}
                className="cp-btn px-2.5 py-1 text-[11px] border"
                style={{
                  backgroundColor: r.id === role ? 'var(--cp-sage-tint)' : 'var(--cp-bg)',
                  color: r.id === role ? 'var(--cp-sage)' : 'var(--cp-text)',
                  borderColor: 'var(--cp-border)',
                }}
              >
                {r.shortLabel}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Flash Alert Banner */}
      {overview && overview.alerts.length > 0 && (
        <button
          type="button"
          onClick={() => onNavigate('events')}
          className="w-full cp-card px-3.5 py-2.5 text-left flex items-center justify-between gap-3 cursor-pointer"
          style={{ backgroundColor: 'var(--cp-clay-tint)', borderColor: 'var(--cp-clay)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <BellRing size={15} strokeWidth={1.6} style={{ color: 'var(--cp-clay)' }} className="shrink-0" />
            <span className="text-xs font-medium truncate">
              <strong>{overview.alerts[0].title}:</strong> {overview.alerts[0].message}
            </span>
          </div>
          <span className="text-[11px] font-medium shrink-0" style={{ color: 'var(--cp-clay)' }}>
            View Alerts →
          </span>
        </button>
      )}

      {/* Student Active Tokens */}
      {!isAuthority && myTokens.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--cp-muted)' }}>
            Your Active Tokens ({profile.roll})
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {myTokens.map((t) => {
              const counter = counters.find((c) => c.id === t.counter_id);
              const ahead = tokens.filter(
                (x) => x.counter_id === t.counter_id && x.status !== 'serving' && x.booked_at < t.booked_at
              ).length;
              const estMins = (ahead + 1) * (counter?.avg_service_mins || 4);

              return (
                <div
                  key={t.id}
                  className="cp-card p-4 flex flex-col justify-between gap-3"
                  style={{ borderColor: t.status === 'serving' ? 'var(--cp-sage)' : 'var(--cp-border)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-2xl font-bold tracking-tight" style={{ color: 'var(--cp-clay)' }}>
                          {t.token_number}
                        </span>
                        <StatusPill
                          tone={
                            t.status === 'serving'
                              ? 'ok'
                              : t.status === 'checked_in'
                                ? 'ok'
                                : 'warn'
                          }
                        >
                          {t.status === 'checked_in' ? 'Checked In' : t.status.toUpperCase()}
                        </StatusPill>
                      </div>
                      <p className="text-sm font-medium mt-1">{t.counter_name}</p>
                      <p className="text-xs" style={{ color: 'var(--cp-muted)' }}>
                        {t.purpose} · {t.counter_location}
                      </p>
                    </div>
                    <div className="text-right font-mono-num text-xs" style={{ color: 'var(--cp-muted)' }}>
                      <div>Serving: <strong style={{ color: 'var(--cp-text)' }}>{counter?.current_token}</strong></div>
                      <div className="mt-0.5 flex items-center justify-end gap-1">
                        <Clock size={12} /> ~{estMins}m
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--cp-border)' }}>
                    <button
                      type="button"
                      onClick={() =>
                        setQrModal({
                          title: `Token ${t.token_number}`,
                          subtitle: `${t.counter_name} · ${t.student_roll}`,
                          value: `CP-TOKEN:${t.id}:${t.token_number}`,
                          badge: t.status.toUpperCase(),
                        })
                      }
                      className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
                    >
                      <QrCode size={14} />
                      <span>QR Pass</span>
                    </button>
                    {t.status === 'waiting' && (
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="cp-btn cp-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5"
                      >
                        <CheckCircle2 size={14} />
                        <span>Check In</span>
                      </button>
                    )}
                    {t.status !== 'serving' && (
                      <button
                        type="button"
                        onClick={() => handleCancel(t.id)}
                        className="cp-btn cp-btn-secondary px-2.5 py-1.5 text-xs ml-auto flex items-center gap-1"
                        style={{ color: 'var(--cp-err-text)' }}
                      >
                        <XCircle size={14} />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Counters Grid */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {loading && counters.length === 0 ? (
          <div className="cp-card p-6 col-span-full text-center text-xs" style={{ color: 'var(--cp-muted)' }}>
            Loading live counters from D1...
          </div>
        ) : (
          counters.map((c) => (
            <div key={c.id} className="cp-card p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium" style={{ color: 'var(--cp-muted)' }}>
                    {c.department}
                  </span>
                  <StatusPill tone={c.status === 'open' ? 'ok' : c.status === 'paused' ? 'warn' : 'err'}>
                    {c.status}
                  </StatusPill>
                </div>
                <h3 className="text-sm font-semibold mt-1">{c.name}</h3>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--cp-muted)' }}>{c.location}</p>
              </div>

              <div className="flex items-end justify-between pt-2 border-t" style={{ borderColor: 'var(--cp-border)' }}>
                <div>
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--cp-muted)' }}>
                    Serving
                  </div>
                  <div
                    className="font-mono-num text-xl font-bold"
                    style={{ color: c.current_token === '---' ? 'var(--cp-muted)' : 'var(--cp-sage)' }}
                  >
                    {c.now_serving || c.current_token}
                  </div>
                </div>
                <div className="text-right font-mono-num text-xs" style={{ color: 'var(--cp-muted)' }}>
                  <div>Next: <strong style={{ color: 'var(--cp-text)' }}>{c.next_up || '—'}</strong></div>
                  <div>{c.waiting_count} waiting · ~{c.waiting_count > 0 ? c.waiting_count * c.avg_service_mins : 0}m</div>
                </div>
              </div>

              {isAuthority ? (
                <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--cp-border)' }}>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCallNext(c.id)}
                      className="cp-btn cp-btn-primary flex-1 py-1.5 text-xs"
                    >
                      Call Next
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setQrModal({
                          title: c.name,
                          subtitle: 'Print or display at desk for student QR check-in',
                          value: c.qr_code,
                          badge: c.qr_code,
                        })
                      }
                      className="cp-btn cp-btn-secondary px-2.5 py-1.5 text-xs"
                      title="Show Desk QR"
                    >
                      <QrCode size={14} />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['open', 'paused', 'closed'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleCounterStatus(c.id, st)}
                        className="cp-btn py-1 text-[10px] capitalize border"
                        style={{
                          backgroundColor: c.status === st ? 'var(--cp-sage-tint)' : 'transparent',
                          borderColor: 'var(--cp-border)',
                          color: c.status === st ? 'var(--cp-sage)' : 'var(--cp-muted)',
                        }}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedCounter(c.id)}
                  className="cp-btn py-1.5 text-xs border"
                  style={{
                    backgroundColor: selectedCounter === c.id ? 'var(--cp-sage-tint)' : 'var(--cp-bg)',
                    borderColor: selectedCounter === c.id ? 'var(--cp-sage)' : 'var(--cp-border)',
                    color: selectedCounter === c.id ? 'var(--cp-sage)' : 'var(--cp-text)',
                  }}
                >
                  {selectedCounter === c.id ? 'Selected for Booking' : 'Select Counter'}
                </button>
              )}
            </div>
          ))
        )}
      </section>

      {/* Book Token Form (Student) */}
      {!isAuthority && (
        <section className="cp-card p-4">
          <div className="flex items-center gap-2 mb-3">
            <Ticket size={16} strokeWidth={1.6} style={{ color: 'var(--cp-sage)' }} />
            <h2 className="text-sm font-semibold">Book Counter Token</h2>
          </div>
          <form onSubmit={handleBook} className="grid sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>
                Counter
              </label>
              <select
                value={selectedCounter}
                onChange={(e) => setSelectedCounter(e.target.value)}
                className="cp-input w-full px-3 py-2 text-xs"
              >
                {counters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.status})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>
                Purpose (1 line)
              </label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="e.g. Bonafide Certificate, ID Card Renewal"
                className="cp-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'normal' | 'pwd' | 'urgent')}
                className="cp-input w-full px-3 py-2 text-xs"
              >
                <option value="normal">Standard</option>
                <option value="pwd">PwD / Priority</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={booking}
                className="cp-btn cp-btn-primary w-full py-2 text-xs"
              >
                {booking ? 'Booking...' : 'Book Token'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Active Queue / History Tabs */}
      <section className="cp-card overflow-hidden">
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--cp-border)' }}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBoardTab('active')}
              className="cp-btn px-3 py-1.5 text-xs border flex items-center gap-1.5"
              style={{
                backgroundColor: boardTab === 'active' ? 'var(--cp-sage-tint)' : 'transparent',
                borderColor: boardTab === 'active' ? 'var(--cp-sage)' : 'var(--cp-border)',
                color: boardTab === 'active' ? 'var(--cp-sage)' : 'var(--cp-text)',
              }}
            >
              <Ticket size={13} strokeWidth={1.5} />
              <span>Active Queue ({tokens.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setBoardTab('history')}
              className="cp-btn px-3 py-1.5 text-xs border flex items-center gap-1.5"
              style={{
                backgroundColor: boardTab === 'history' ? 'var(--cp-sage-tint)' : 'transparent',
                borderColor: boardTab === 'history' ? 'var(--cp-sage)' : 'var(--cp-border)',
                color: boardTab === 'history' ? 'var(--cp-sage)' : 'var(--cp-text)',
              }}
            >
              <History size={13} strokeWidth={1.5} />
              <span>{isAuthority ? `Completed History (${history.length})` : `History (${history.length})`}</span>
            </button>
          </div>

          {boardTab === 'history' && isAuthority && (
            <select
              value={historyDept}
              onChange={(e) => setHistoryDept(e.target.value)}
              className="cp-input px-2.5 py-1 text-xs"
              aria-label="Filter history by counter"
            >
              <option value="all">All Departments</option>
              {counters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {boardTab === 'active' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--cp-border)', color: 'var(--cp-muted)' }}>
                  <th className="py-2.5 px-4 font-medium">Token</th>
                  <th className="py-2.5 px-4 font-medium">Counter</th>
                  <th className="py-2.5 px-4 font-medium">Roll No.</th>
                  <th className="py-2.5 px-4 font-medium">Purpose</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  {isAuthority && <th className="py-2.5 px-4 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {tokens.map((t) => (
                  <tr key={t.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--cp-border)' }}>
                    <td className="py-2.5 px-4 font-mono-num font-semibold" style={{ color: t.status === 'serving' ? 'var(--cp-clay)' : 'var(--cp-text)' }}>
                      {t.token_number}
                    </td>
                    <td className="py-2.5 px-4">{t.counter_name}</td>
                    <td className="py-2.5 px-4 font-mono-num">{t.student_roll}</td>
                    <td className="py-2.5 px-4" style={{ color: 'var(--cp-muted)' }}>{t.purpose}</td>
                    <td className="py-2.5 px-4">
                      <StatusPill
                        tone={t.status === 'serving' || t.status === 'checked_in' ? 'ok' : 'warn'}
                      >
                        {t.status === 'checked_in' ? 'Checked In' : t.status}
                      </StatusPill>
                    </td>
                    {isAuthority && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleMarkComplete(t.id)}
                            className="cp-btn cp-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                          >
                            <CheckCircle2 size={12} strokeWidth={1.6} />
                            <span>Mark Complete</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSkipToken(t.id)}
                            className="cp-btn cp-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                            title="Skip no-show token"
                          >
                            <SkipForward size={12} strokeWidth={1.5} />
                            <span>Skip</span>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {tokens.length === 0 && (
                  <tr>
                    <td colSpan={isAuthority ? 6 : 5} className="py-6 text-center" style={{ color: 'var(--cp-muted)' }}>
                      All caught up — no active tokens in queue.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--cp-border)', color: 'var(--cp-muted)' }}>
                  <th className="py-2.5 px-4 font-medium">Token</th>
                  <th className="py-2.5 px-4 font-medium">Department / Service</th>
                  {isAuthority && <th className="py-2.5 px-4 font-medium">Roll No.</th>}
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Check-In</th>
                  <th className="py-2.5 px-4 font-medium text-right">Completed At</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--cp-border)' }}>
                    <td className="py-2.5 px-4 font-mono-num font-semibold">{h.token_number}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium">{h.counter_name}</div>
                      <div className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>{h.purpose}</div>
                    </td>
                    {isAuthority && <td className="py-2.5 px-4 font-mono-num">{h.student_roll}</td>}
                    <td className="py-2.5 px-4">
                      <StatusPill
                        tone={h.status === 'completed' ? 'ok' : h.status === 'skipped' ? 'warn' : 'err'}
                      >
                        {h.status === 'completed' ? 'Completed' : h.status === 'skipped' ? 'Skipped' : 'Cancelled'}
                      </StatusPill>
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusPill tone={h.checked_in_at ? 'ok' : 'neutral'}>
                        {h.checked_in_at ? 'QR Verified' : 'Direct'}
                      </StatusPill>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num" style={{ color: 'var(--cp-muted)' }}>
                      {formatUtcTimestamp(h.completed_at || h.booked_at)}
                    </td>
                  </tr>
                ))}
                {history.length === 0 && (
                  <tr>
                    <td colSpan={isAuthority ? 6 : 5} className="py-6 text-center" style={{ color: 'var(--cp-muted)' }}>
                      No completed or skipped tokens in history yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {qrModal && (
        <QrDisplayModal
          open={true}
          onClose={() => setQrModal(null)}
          title={qrModal.title}
          subtitle={qrModal.subtitle}
          value={qrModal.value}
          badge={qrModal.badge}
        />
      )}

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Desk QR Check-In"
        hint="Scan the QR code posted at the counter to mark your arrival. Queues offline automatically."
        presets={counters.map((c) => ({ label: `${c.prefix} · ${c.name}`, value: c.qr_code }))}
        onScan={handleQrScan}
      />

      <QrScannerModal
        open={authorityScanOpen}
        onClose={() => setAuthorityScanOpen(false)}
        title={authorityScanAction === 'complete' ? 'Scan Token QR to Complete' : 'Scan Student Token QR'}
        hint="Scan a student's CP-TOKEN QR pass to verify check-in or mark served complete."
        presets={tokens.slice(0, 6).map((t) => ({
          label: `${t.token_number} · ${t.student_roll} (${t.status})`,
          value: `CP-TOKEN:${t.id}:${t.token_number}`,
        }))}
        onScan={handleAuthorityTokenScan}
      />
    </div>
  );
}
