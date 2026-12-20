import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  CloudOff,
  History,
  QrCode,
  RefreshCw,
  ScanLine,
  SkipForward,
  Ticket,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../shared/api';
import { QrDisplayModal, QrScannerModal } from '../../shared/QrModal';
import { StatusPill } from '../../shared/StatusPill';
import { useToast } from '../../shared/ToastChime';
import { type AppRole, type StudentProfile, type SubAppId } from '../../shared/types';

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
const CHIME_KEY = 'campuspulse_chime_enabled';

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

function getCounterTarget(counterId: string): { label: string; app: SubAppId | 'book' } {
  switch (counterId) {
    case 'qc-accounts':
      return { label: 'Open Accounts', app: 'accounts' };
    case 'qc-library':
      return { label: 'Open Library', app: 'library' };
    case 'qc-canteen':
      return { label: 'Open Canteen', app: 'canteen' };
    default:
      return { label: 'Book Exam Token', app: 'book' };
  }
}

export function QueuesApp({
  role,
  onNavigate,
  profile,
}: {
  role: AppRole;
  onRoleChange: (r: AppRole) => void;
  onNavigate: (app: SubAppId) => void;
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

  const [boardTab, setBoardTab] = useState<'active' | 'history' | 'book'>('active');
  const [historyDept, setHistoryDept] = useState<string>('all');
  const [chimeEnabled, setChimeEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CHIME_KEY) !== 'off';
    } catch {
      return true;
    }
  });

  const [selectedCounter, setSelectedCounter] = useState('qc-accounts');
  const [purpose, setPurpose] = useState('');
  const [priority, setPriority] = useState<'normal' | 'pwd' | 'urgent'>('normal');
  const [booking, setBooking] = useState(false);

  const [qrModal, setQrModal] = useState<{ title: string; subtitle: string; value: string; badge: string } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [authorityScanOpen, setAuthorityScanOpen] = useState(false);
  const [authorityScanAction, setAuthorityScanAction] = useState<'checkin' | 'complete'>('checkin');
  const [pendingCheckins, setPendingCheckins] = useState<PendingCheckin[]>(readPendingCheckins);
  const [syncingOffline, setSyncingOffline] = useState(false);

  const prevMyTokensRef = useRef<Map<string, string>>(new Map());
  const tabsRef = useRef<HTMLElement>(null);

  const toggleChime = () => {
    setChimeEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CHIME_KEY, next ? 'on' : 'off');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const openBookTab = (counterId?: string) => {
    if (counterId) setSelectedCounter(counterId);
    setBoardTab('book');
    setTimeout(() => tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
  };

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

      if (!isAuthority && prevMyTokensRef.current.size > 0) {
        const currentIds = new Set(nextMyTokens.map((t) => t.id));
        for (const [prevId, prevNum] of prevMyTokensRef.current.entries()) {
          if (!currentIds.has(prevId)) {
            const moved = nextHistory.find((h) => h.id === prevId);
            if (moved && moved.status === 'completed') {
              notify(`Token ${prevNum} completed and moved to History`, 'success', chimeEnabled);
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
      if (nextCounters.length > 0 && !nextCounters.some((c) => c.id === selectedCounter)) {
        setSelectedCounter(nextCounters[0].id);
      }
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [profile.roll, isAuthority, historyDept, selectedCounter, chimeEnabled, notify]);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 10000);
    return () => clearInterval(interval);
  }, [loadData]);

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
      notify(`Synced ${syncedCount} offline QR check-in${syncedCount > 1 ? 's' : ''} to D1`, 'success', chimeEnabled);
      await loadData();
    }
  }, [syncingOffline, chimeEnabled, notify, loadData]);

  useEffect(() => {
    const onOnline = () => {
      flushPendingCheckins();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushPendingCheckins]);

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
      setBoardTab('active');
      notify(`Token ${res.token.token_number} booked`, 'success', chimeEnabled);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setBooking(false);
    }
  };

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
      notify(res.message, 'success', chimeEnabled);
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
      notify(res.message, 'success', chimeEnabled);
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
        notify(`${prefix}Now serving ${res.called.token_number} (${res.called.student_roll})`, 'success', chimeEnabled);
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
      notify(res.message, 'success', chimeEnabled);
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

  const handlePushBack = async (tokenId: string) => {
    try {
      const res = await apiFetch<{ message: string }>('/api/queues/push-back', {
        method: 'POST',
        body: JSON.stringify({ token_id: tokenId, spots: 3 }),
      });
      notify(res.message, 'info', chimeEnabled);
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

  // Primary pinned active token for Student top preface strip
  const primaryToken = myTokens[0] || null;
  const primaryCounter = primaryToken ? counters.find((c) => c.id === primaryToken.counter_id) : null;
  const primaryAhead = primaryToken
    ? tokens.filter(
        (x) =>
          x.counter_id === primaryToken.counter_id &&
          x.status !== 'serving' &&
          x.id !== primaryToken.id &&
          x.booked_at < primaryToken.booked_at
      ).length
    : 0;
  const primaryEta = primaryToken
    ? primaryToken.status === 'serving'
      ? 0
      : (primaryAhead + 1) * (primaryCounter?.avg_service_mins || 4)
    : 0;

  return (
    <div className="space-y-5">
      {/* Compact Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            {isAuthority ? 'Live Queue Console' : 'Campus Overview'}
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
            {isAuthority
              ? 'Manage active campus tokens, QR verification, and completed history.'
              : 'Live counter status, active token tracking, and quick campus actions.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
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
          {isAuthority && (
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
          )}
          <button
            type="button"
            onClick={loadData}
            className="cp-btn cp-btn-secondary p-2"
            aria-label="Refresh queues"
            title="Refresh live data"
          >
            <RefreshCw size={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* 1. Pinned Active Token Bar (Student only — hidden completely if no active token) */}
      {!isAuthority && primaryToken && (
        <div
          className="rounded-xl px-4 py-3 border flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--cp-surface-2)',
            borderColor: primaryToken.status === 'serving' ? 'var(--cp-sage)' : 'var(--cp-border)',
          }}
        >
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="font-mono-num text-xl font-bold tracking-tight" style={{ color: 'var(--cp-clay)' }}>
              {primaryToken.token_number}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold truncate">{primaryToken.counter_name}</span>
                <StatusPill tone={primaryToken.status === 'serving' || primaryToken.status === 'checked_in' ? 'ok' : 'info'}>
                  {primaryToken.status === 'checked_in' ? 'Checked In' : primaryToken.status}
                </StatusPill>
                {myTokens.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBoardTab('active');
                      tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="font-mono-num text-[11px] font-medium cursor-pointer"
                    style={{ color: 'var(--cp-burgundy)' }}
                  >
                    +{myTokens.length - 1} more
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono-num mt-0.5" style={{ color: 'var(--cp-muted)' }}>
                <span>{primaryToken.status === 'serving' ? 'Proceed to counter' : `#${primaryAhead + 1} in line`}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock size={11} strokeWidth={1.5} />
                  {primaryToken.status === 'serving' ? 'Now' : `~${primaryEta}m`}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleChime}
              className="cp-btn cp-btn-secondary p-1.5"
              title={chimeEnabled ? 'Mute token chime' : 'Enable token chime'}
              aria-label={chimeEnabled ? 'Mute token chime' : 'Enable token chime'}
            >
              {chimeEnabled ? <Volume2 size={14} strokeWidth={1.5} /> : <VolumeX size={14} strokeWidth={1.5} />}
            </button>
            <button
              type="button"
              onClick={() =>
                setQrModal({
                  title: `Token ${primaryToken.token_number}`,
                  subtitle: `${primaryToken.counter_name} · ${primaryToken.student_roll}`,
                  value: `CP-TOKEN:${primaryToken.id}:${primaryToken.token_number}`,
                  badge: primaryToken.status.toUpperCase(),
                })
              }
              className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <QrCode size={13} strokeWidth={1.5} />
              <span>QR Pass</span>
            </button>
            {primaryToken.status === 'waiting' && (
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="cp-btn cp-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
              >
                <CheckCircle2 size={13} strokeWidth={1.6} />
                <span>Check In</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. 4-Card Live Counter Summary Grid */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {loading && counters.length === 0 ? (
          <div className="cp-card p-6 col-span-full text-center text-xs" style={{ color: 'var(--cp-muted)' }}>
            Loading live counters from D1...
          </div>
        ) : (
          counters.map((c) => {
            const serving = c.now_serving || c.current_token || '---';
            const target = getCounterTarget(c.id);
            return (
              <div key={c.id} className="cp-card p-4 h-full flex flex-col justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium truncate" style={{ color: 'var(--cp-muted)' }}>
                      {c.department}
                    </span>
                    <StatusPill tone={c.status === 'open' ? 'ok' : c.status === 'paused' ? 'warn' : 'err'}>
                      {c.status}
                    </StatusPill>
                  </div>
                  <h3 className="text-sm font-semibold leading-snug">{c.name}</h3>
                </div>

                <div className="flex items-end justify-between gap-2 rounded-lg px-3 py-2.5" style={{ backgroundColor: 'var(--cp-wash)' }}>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider font-medium" style={{ color: 'var(--cp-slate)' }}>
                      Now Serving
                    </div>
                    <div
                      className="font-mono-num text-xl font-bold leading-tight mt-0.5"
                      style={{ color: serving === '---' ? 'var(--cp-muted)' : 'var(--cp-clay)' }}
                    >
                      {serving}
                    </div>
                  </div>
                  <div className="text-right font-mono-num text-xs" style={{ color: 'var(--cp-muted)' }}>
                    <div className="font-medium" style={{ color: 'var(--cp-text)' }}>{c.waiting_count} waiting</div>
                    <div>~{c.waiting_count > 0 ? c.waiting_count * c.avg_service_mins : 0}m</div>
                  </div>
                </div>

                {isAuthority ? (
                  <div className="space-y-2">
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
                        <QrCode size={14} strokeWidth={1.5} />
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
                    onClick={() => (target.app === 'book' ? openBookTab(c.id) : onNavigate(target.app))}
                    className="inline-flex items-center justify-between text-xs font-medium pt-1 cursor-pointer hover:opacity-80 transition-opacity"
                    style={{ color: 'var(--cp-slate)' }}
                  >
                    <span>{target.label}</span>
                    <ArrowRight size={13} strokeWidth={1.6} />
                  </button>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* 3. 2-Column Bottom Split: Flash Alerts (60%) + Quick Actions (40%) — Student View */}
      {!isAuthority && (
        <section className="grid lg:grid-cols-12 gap-5 items-stretch">
          {/* Left (~60%): Flash Alerts & Deadlines */}
          <div className="lg:col-span-7 cp-card p-5 h-full flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <BellRing size={15} strokeWidth={1.6} style={{ color: 'var(--cp-clay)' }} />
                <span>Flash Alerts &amp; Deadlines</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('events')}
                className="text-xs font-medium cursor-pointer hover:opacity-80"
                style={{ color: 'var(--cp-slate)' }}
              >
                View all →
              </button>
            </div>

            <div className="divide-y flex-1" style={{ borderColor: 'var(--cp-border)' }}>
              {(overview?.alerts || []).slice(0, 3).map((a) => (
                <div key={a.id} className="py-2.5 first:pt-1 last:pb-0 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{a.title}</div>
                    <p className="text-[11px] mt-0.5 line-clamp-1" style={{ color: 'var(--cp-muted)' }}>
                      {a.message}
                    </p>
                  </div>
                  <StatusPill
                    tone={a.severity === 'urgent' ? 'err' : a.severity === 'deadline' ? 'clay' : 'info'}
                    className="shrink-0"
                  >
                    {a.severity}
                  </StatusPill>
                </div>
              ))}
              {(!overview?.alerts || overview.alerts.length === 0) && (
                <p className="text-xs py-4 text-center" style={{ color: 'var(--cp-muted)' }}>
                  No urgent alerts or deadlines right now.
                </p>
              )}
            </div>
          </div>

          {/* Right (~40%): Crisp 2x2 Quick Actions */}
          <div className="lg:col-span-5 cp-card p-5 h-full flex flex-col justify-between gap-3">
            <h2 className="text-sm font-semibold">Quick Actions</h2>
            <div className="grid grid-cols-2 gap-3 flex-1">
              <button
                type="button"
                onClick={() => openBookTab()}
                className="cp-btn cp-btn-primary p-3.5 text-left flex flex-col justify-between gap-2 rounded-xl"
              >
                <Ticket size={16} strokeWidth={1.6} />
                <span className="text-xs font-semibold">Book Token</span>
              </button>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="cp-btn cp-btn-secondary p-3.5 text-left flex flex-col justify-between gap-2 rounded-xl"
              >
                <ScanLine size={16} strokeWidth={1.6} />
                <span className="text-xs font-semibold">Scan Desk QR</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('maintenance')}
                className="cp-btn cp-btn-secondary p-3.5 text-left flex flex-col justify-between gap-2 rounded-xl"
              >
                <Wrench size={16} strokeWidth={1.6} />
                <span className="text-xs font-semibold">Report Fault</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('faculty')}
                className="cp-btn cp-btn-secondary p-3.5 text-left flex flex-col justify-between gap-2 rounded-xl"
              >
                <Users size={16} strokeWidth={1.6} />
                <span className="text-xs font-semibold">Find Faculty</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 4. Compact Tabbed Queue Drawer: Active | History | Book Token */}
      <section ref={tabsRef} className="cp-card overflow-hidden">
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--cp-border)', backgroundColor: 'var(--cp-surface-2)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBoardTab('active')}
              className="cp-btn px-3 py-1.5 text-xs border inline-flex items-center gap-1.5"
              style={{
                backgroundColor: boardTab === 'active' ? 'var(--cp-burgundy-tint)' : 'var(--cp-surface)',
                borderColor: boardTab === 'active' ? 'var(--cp-burgundy)' : 'var(--cp-border)',
                color: boardTab === 'active' ? 'var(--cp-burgundy)' : 'var(--cp-text)',
              }}
            >
              <Ticket size={13} strokeWidth={1.5} />
              <span>Active ({isAuthority ? tokens.length : myTokens.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setBoardTab('history')}
              className="cp-btn px-3 py-1.5 text-xs border inline-flex items-center gap-1.5"
              style={{
                backgroundColor: boardTab === 'history' ? 'var(--cp-burgundy-tint)' : 'var(--cp-surface)',
                borderColor: boardTab === 'history' ? 'var(--cp-burgundy)' : 'var(--cp-border)',
                color: boardTab === 'history' ? 'var(--cp-burgundy)' : 'var(--cp-text)',
              }}
            >
              <History size={13} strokeWidth={1.5} />
              <span>History ({history.length})</span>
            </button>
            {!isAuthority && (
              <button
                type="button"
                onClick={() => setBoardTab('book')}
                className="cp-btn px-3 py-1.5 text-xs border inline-flex items-center gap-1.5"
                style={{
                  backgroundColor: boardTab === 'book' ? 'var(--cp-burgundy-tint)' : 'var(--cp-surface)',
                  borderColor: boardTab === 'book' ? 'var(--cp-burgundy)' : 'var(--cp-border)',
                  color: boardTab === 'book' ? 'var(--cp-burgundy)' : 'var(--cp-text)',
                }}
              >
                <span>+ Book Token</span>
              </button>
            )}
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

        {boardTab === 'book' && !isAuthority ? (
          <form onSubmit={handleBook} className="p-5 grid sm:grid-cols-12 gap-3 items-end">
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
                placeholder="e.g. Bonafide, Book Issue, Revaluation"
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
              <button type="submit" disabled={booking} className="cp-btn cp-btn-primary w-full py-2 text-xs">
                {booking ? 'Booking...' : 'Get Token'}
              </button>
            </div>
          </form>
        ) : boardTab === 'active' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--cp-border)' }}>
                  <th className="py-2.5 px-4 font-medium">Token</th>
                  <th className="py-2.5 px-4 font-medium">Counter</th>
                  {isAuthority && <th className="py-2.5 px-4 font-medium">Roll No.</th>}
                  <th className="py-2.5 px-4 font-medium">Purpose</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(isAuthority ? tokens : myTokens).map((t) => (
                  <tr key={t.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--cp-border)' }}>
                    <td
                      className="py-2.5 px-4 font-mono-num font-semibold"
                      style={{ color: t.status === 'serving' ? 'var(--cp-clay)' : 'var(--cp-text)' }}
                    >
                      {t.token_number}
                    </td>
                    <td className="py-2.5 px-4">{t.counter_name}</td>
                    {isAuthority && <td className="py-2.5 px-4 font-mono-num">{t.student_roll}</td>}
                    <td className="py-2.5 px-4" style={{ color: 'var(--cp-muted)' }}>{t.purpose}</td>
                    <td className="py-2.5 px-4">
                      <StatusPill tone={t.status === 'serving' || t.status === 'checked_in' ? 'ok' : 'warn'}>
                        {t.status === 'checked_in' ? 'Checked In' : t.status}
                      </StatusPill>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {isAuthority ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleMarkComplete(t.id)}
                            className="cp-btn cp-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                          >
                            <CheckCircle2 size={12} strokeWidth={1.6} />
                            <span>Complete</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSkipToken(t.id)}
                            className="cp-btn cp-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                          >
                            <SkipForward size={12} strokeWidth={1.5} />
                            <span>Skip</span>
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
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
                            className="cp-btn cp-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                          >
                            <QrCode size={12} strokeWidth={1.5} />
                            <span>QR</span>
                          </button>
                          {['waiting', 'checked_in'].includes(t.status) && (
                            <button
                              type="button"
                              onClick={() => handlePushBack(t.id)}
                              className="cp-btn cp-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                              title="Push back 3 spots"
                            >
                              <ArrowDownToLine size={12} strokeWidth={1.5} />
                              <span>+3</span>
                            </button>
                          )}
                          {t.status !== 'serving' && (
                            <button
                              type="button"
                              onClick={() => handleCancel(t.id)}
                              className="cp-btn cp-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                              style={{ color: 'var(--cp-err-text)' }}
                              aria-label="Cancel token"
                            >
                              <XCircle size={12} strokeWidth={1.5} />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
                {(isAuthority ? tokens : myTokens).length === 0 && (
                  <tr>
                    <td colSpan={isAuthority ? 6 : 5} className="py-6 text-center" style={{ color: 'var(--cp-muted)' }}>
                      {isAuthority
                        ? 'All caught up — no active tokens in queue.'
                        : 'No active tokens yet. Use "Book Token" above to join a queue.'}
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
                <tr className="border-b" style={{ borderColor: 'var(--cp-border)' }}>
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
                      <StatusPill tone={h.status === 'completed' ? 'ok' : h.status === 'skipped' ? 'warn' : 'err'}>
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
