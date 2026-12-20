import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  BellRing,
  CheckCircle2,
  Clock,
  History,
  Pause,
  Play,
  QrCode,
  ScanLine,
  SkipForward,
  Ticket,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../shared/api';
import { QrDisplayModal, QrScannerModal } from '../../shared/QrModal';
import { StatusPill } from '../../shared/StatusPill';
import { useToast } from '../../shared/ToastChime';
import { type StudentProfile } from '../../shared/types';

interface CounterInfo {
  id: string;
  name: string;
  department: string;
  location: string;
  prefix: string;
  current_token: string;
  now_serving?: string;
  next_up?: string | null;
  avg_service_mins: number;
  status: 'open' | 'paused' | 'closed';
  qr_code: string;
  waiting_count: number;
}

interface LibToken {
  id: string;
  counter_id: string;
  counter_name: string;
  token_number: string;
  student_roll: string;
  student_name: string;
  purpose: string;
  priority: string;
  status: string;
  booked_at: string;
  checked_in_at: string | null;
  completed_at?: string | null;
}

const LIB_SERVICES = ['Book Issue', 'Book Return', 'Re-issue / Fine'] as const;

function formatUtcTimestamp(ts: string | null | undefined): string {
  if (!ts) return '—';
  const iso = ts.includes('T') || ts.endsWith('Z') ? ts : `${ts.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function LibraryQueuePanel({
  isAuthority,
  profile,
}: {
  isAuthority: boolean;
  profile: StudentProfile;
}) {
  const { notify } = useToast();
  const [counter, setCounter] = useState<CounterInfo | null>(null);
  const [tokens, setTokens] = useState<LibToken[]>([]);
  const [history, setHistory] = useState<LibToken[]>([]);
  const [service, setService] = useState<(typeof LIB_SERVICES)[number]>('Book Issue');
  const [booking, setBooking] = useState(false);
  const [boardTab, setBoardTab] = useState<'active' | 'history'>('active');

  const [qrModal, setQrModal] = useState<{ title: string; subtitle: string; value: string; badge: string } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanAction, setScanAction] = useState<'checkin' | 'complete'>('checkin');
  const prevMyTokenRef = useRef<Map<string, string>>(new Map());

  const loadQueue = useCallback(async () => {
    try {
      const [qData, hData] = await Promise.all([
        apiFetch<{ counters: CounterInfo[]; tokens: LibToken[]; myTokens: LibToken[] }>(
          `/api/queues?roll=${encodeURIComponent(profile.roll)}`
        ),
        apiFetch<{ history: LibToken[] }>(
          isAuthority
            ? `/api/queues/history?department=qc-library`
            : `/api/queues/history?department=qc-library&student_roll=${encodeURIComponent(profile.roll)}`
        ),
      ]);

      const libCounter = (qData.counters || []).find((c) => c.id === 'qc-library') || null;
      const libTokens = (qData.tokens || []).filter((t) => t.counter_id === 'qc-library');
      const libHistory = Array.isArray(hData?.history) ? hData.history : [];

      if (!isAuthority && prevMyTokenRef.current.size > 0) {
        const myCurrentIds = new Set(libTokens.filter((t) => t.student_roll === profile.roll).map((t) => t.id));
        for (const [prevId, prevNum] of prevMyTokenRef.current.entries()) {
          if (!myCurrentIds.has(prevId)) {
            const moved = libHistory.find((h) => h.id === prevId);
            if (moved?.status === 'completed') {
              notify(`Library token ${prevNum} completed and moved to History`, 'success', true);
            }
          }
        }
      }
      prevMyTokenRef.current = new Map(
        libTokens.filter((t) => t.student_roll === profile.roll).map((t) => [t.id, t.token_number])
      );

      setCounter(libCounter);
      setTokens(libTokens);
      setHistory(libHistory);
    } catch {
      // silent retry on background poll
    }
  }, [isAuthority, profile.roll, notify]);

  useEffect(() => {
    loadQueue();
    const poll = setInterval(loadQueue, 8000);
    return () => clearInterval(poll);
  }, [loadQueue]);

  if (!counter) return null;

  const myLibTokens = tokens.filter((t) => t.student_roll === profile.roll);
  const waitingCount = counter.waiting_count ?? 0;
  const traffic = waitingCount >= 5 ? 'High' : waitingCount >= 2 ? 'Moderate' : 'Low';
  const trafficTone = traffic === 'High' ? 'err' : traffic === 'Moderate' ? 'warn' : 'ok';
  const estWaitMins = waitingCount > 0 ? waitingCount * (counter.avg_service_mins || 4) : 0;
  const nowServing = counter.now_serving || counter.current_token || '---';

  const handleBookToken = async () => {
    setBooking(true);
    try {
      const res = await apiFetch<{ token: LibToken }>('/api/queues/book', {
        method: 'POST',
        body: JSON.stringify({
          counter_id: 'qc-library',
          student_roll: profile.roll,
          student_name: profile.name,
          purpose: service,
          priority: 'normal',
        }),
      });
      notify(`Library token ${res.token.token_number} booked (${service})`, 'success', true);
      await loadQueue();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setBooking(false);
    }
  };

  const handlePushBack = async (tokenId: string) => {
    try {
      const res = await apiFetch<{ message: string }>('/api/queues/push-back', {
        method: 'POST',
        body: JSON.stringify({ token_id: tokenId, spots: 3 }),
      });
      notify(res.message, 'info', true);
      await loadQueue();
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
      notify('Library token cancelled', 'info');
      await loadQueue();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleCallNext = async () => {
    try {
      const res = await apiFetch<{ completed?: string | null; called: LibToken | null; message?: string }>(
        '/api/queues/call-next',
        { method: 'POST', body: JSON.stringify({ counter_id: 'qc-library' }) }
      );
      if (res.called) {
        const prefix = res.completed ? `Token ${res.completed} completed → ` : '';
        notify(`${prefix}Now serving ${res.called.token_number} (${res.called.student_roll})`, 'success', true);
      } else {
        notify(res.message || 'Library queue is clear', 'info');
      }
      await loadQueue();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleRecall = async () => {
    try {
      const res = await apiFetch<{ message: string }>('/api/queues/recall', {
        method: 'POST',
        body: JSON.stringify({ counter_id: 'qc-library' }),
      });
      notify(res.message, 'info', true);
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleTogglePause = async () => {
    const nextStatus = counter.status === 'paused' ? 'open' : 'paused';
    try {
      await apiFetch(`/api/queues/counter/qc-library`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      notify(`Library Desk ${nextStatus === 'paused' ? 'paused' : 'resumed'}`, 'info');
      await loadQueue();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleComplete = async (tokenId: string) => {
    try {
      const res = await apiFetch<{ message: string }>('/api/queues/complete', {
        method: 'POST',
        body: JSON.stringify({ token_id: tokenId }),
      });
      notify(res.message, 'success', true);
      await loadQueue();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleSkip = async (tokenId: string) => {
    try {
      const res = await apiFetch<{ message: string }>('/api/queues/skip', {
        method: 'POST',
        body: JSON.stringify({ token_id: tokenId }),
      });
      notify(res.message, 'info');
      await loadQueue();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleScan = async (decoded: string) => {
    const raw = decoded.trim();
    try {
      if (isAuthority) {
        const parts = raw.startsWith('CP-TOKEN:') ? raw.split(':') : ['', raw, ''];
        const tokenId = parts[1] || raw;
        const res = await apiFetch<{ message: string }>('/api/queues/checkin', {
          method: 'POST',
          body: JSON.stringify({ token_id: tokenId, action: scanAction }),
        });
        notify(res.message, 'success', true);
      } else {
        const res = await apiFetch<{ message: string }>('/api/queues/checkin', {
          method: 'POST',
          body: JSON.stringify({ qr_code: raw, student_roll: profile.roll }),
        });
        notify(res.message, 'success', true);
      }
      await loadQueue();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <section className="cp-card overflow-hidden">
      {/* Top Status Summary */}
      <div className="p-4 flex flex-wrap items-center justify-between gap-4 border-b" style={{ borderColor: 'var(--cp-border)' }}>
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Ticket size={15} strokeWidth={1.6} style={{ color: 'var(--cp-sage)' }} />
              <h2 className="text-sm font-semibold">Library Desk Queue</h2>
              <StatusPill tone={counter.status === 'open' ? 'ok' : counter.status === 'paused' ? 'warn' : 'err'}>
                {counter.status.toUpperCase()}
              </StatusPill>
              <StatusPill tone={trafficTone}>{traffic} Traffic</StatusPill>
            </div>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--cp-muted)' }}>
              {counter.location} · Book Issue, Return &amp; Re-issue / Fine
            </p>
          </div>
        </div>

        <div className="flex items-center gap-5 font-mono-num">
          <div>
            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--cp-muted)' }}>
              Now Serving
            </div>
            <div
              className="text-xl font-bold"
              style={{ color: nowServing === '---' ? 'var(--cp-muted)' : 'var(--cp-clay)' }}
            >
              {nowServing}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--cp-muted)' }}>
              Next Up
            </div>
            <div className="text-sm font-semibold" style={{ color: 'var(--cp-sage)' }}>
              {counter.next_up || '—'}
            </div>
          </div>
          <div className="text-right text-xs" style={{ color: 'var(--cp-muted)' }}>
            <div>{waitingCount} waiting</div>
            <div className="flex items-center justify-end gap-1">
              <Clock size={12} strokeWidth={1.5} /> ~{estWaitMins}m
            </div>
          </div>
        </div>
      </div>

      {/* Student Controls & Active L-XXX Token */}
      {!isAuthority ? (
        <div className="p-4 space-y-3">
          {myLibTokens.length > 0 && (
            <div className="grid sm:grid-cols-2 gap-3">
              {myLibTokens.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl border space-y-2.5"
                  style={{
                    borderColor: t.status === 'serving' ? 'var(--cp-sage)' : 'var(--cp-border)',
                    backgroundColor: 'var(--cp-bg)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-2xl font-bold" style={{ color: 'var(--cp-clay)' }}>
                          {t.token_number}
                        </span>
                        <StatusPill tone={t.status === 'serving' || t.status === 'checked_in' ? 'ok' : 'warn'}>
                          {t.status === 'checked_in' ? 'Checked In' : t.status.toUpperCase()}
                        </StatusPill>
                      </div>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
                        {t.purpose} · {profile.roll}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--cp-border)' }}>
                    <button
                      type="button"
                      onClick={() =>
                        setQrModal({
                          title: `Library Token ${t.token_number}`,
                          subtitle: `${t.purpose} · ${t.student_roll}`,
                          value: `CP-TOKEN:${t.id}:${t.token_number}`,
                          badge: t.status.toUpperCase(),
                        })
                      }
                      className="cp-btn cp-btn-secondary px-2.5 py-1 text-[11px] flex items-center gap-1"
                    >
                      <QrCode size={12} strokeWidth={1.5} />
                      <span>QR Pass</span>
                    </button>
                    {t.status === 'waiting' && (
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="cp-btn cp-btn-primary px-2.5 py-1 text-[11px] flex items-center gap-1"
                      >
                        <CheckCircle2 size={12} strokeWidth={1.6} />
                        <span>Check In</span>
                      </button>
                    )}
                    {['waiting', 'checked_in'].includes(t.status) && (
                      <button
                        type="button"
                        onClick={() => handlePushBack(t.id)}
                        className="cp-btn cp-btn-secondary px-2.5 py-1 text-[11px] flex items-center gap-1"
                      >
                        <ArrowDownToLine size={12} strokeWidth={1.5} />
                        <span>Push Back 3 Spots</span>
                      </button>
                    )}
                    {t.status !== 'serving' && (
                      <button
                        type="button"
                        onClick={() => handleCancel(t.id)}
                        className="cp-btn cp-btn-secondary px-2 py-1 text-[11px] ml-auto flex items-center gap-1"
                        style={{ color: 'var(--cp-err-text)' }}
                      >
                        <XCircle size={12} strokeWidth={1.5} />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {LIB_SERVICES.map((svc) => (
                <button
                  key={svc}
                  type="button"
                  onClick={() => setService(svc)}
                  className="cp-btn px-2.5 py-1.5 text-xs border"
                  style={{
                    backgroundColor: service === svc ? 'var(--cp-sage-tint)' : 'var(--cp-bg)',
                    borderColor: service === svc ? 'var(--cp-sage)' : 'var(--cp-border)',
                    color: service === svc ? 'var(--cp-sage)' : 'var(--cp-text)',
                  }}
                >
                  {svc}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={booking || counter.status === 'closed'}
              onClick={handleBookToken}
              className="cp-btn cp-btn-primary px-4 py-1.5 text-xs"
            >
              {booking ? 'Booking...' : 'Get Library Token'}
            </button>
          </div>
        </div>
      ) : (
        /* Library Authority Live Queue Controls */
        <div className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={handleCallNext} className="cp-btn cp-btn-primary px-3 py-1.5 text-xs">
                Call Next
              </button>
              <button
                type="button"
                onClick={handleRecall}
                className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
              >
                <BellRing size={13} strokeWidth={1.5} />
                <span>Recall</span>
              </button>
              <button
                type="button"
                onClick={handleTogglePause}
                className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
              >
                {counter.status === 'paused' ? <Play size={13} strokeWidth={1.5} /> : <Pause size={13} strokeWidth={1.5} />}
                <span>{counter.status === 'paused' ? 'Resume Counter' : 'Pause Counter'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setQrModal({
                    title: 'Library Desk QR',
                    subtitle: 'Display at issue desk for student self check-in',
                    value: counter.qr_code,
                    badge: counter.qr_code,
                  })
                }
                className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
              >
                <QrCode size={13} strokeWidth={1.5} />
                <span>Desk QR Code</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={scanAction}
                onChange={(e) => setScanAction(e.target.value as 'checkin' | 'complete')}
                className="cp-input px-2 py-1.5 text-xs"
                aria-label="Scan mode"
              >
                <option value="checkin">Mode: Check-In</option>
                <option value="complete">Mode: Complete</option>
              </select>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="cp-btn cp-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5"
              >
                <ScanLine size={13} strokeWidth={1.6} />
                <span>Scan Student Token QR</span>
              </button>
            </div>
          </div>

          {/* Active vs Completed History Tabs */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBoardTab('active')}
              className="cp-btn px-3 py-1 text-xs border"
              style={{
                backgroundColor: boardTab === 'active' ? 'var(--cp-sage-tint)' : 'transparent',
                borderColor: boardTab === 'active' ? 'var(--cp-sage)' : 'var(--cp-border)',
                color: boardTab === 'active' ? 'var(--cp-sage)' : 'var(--cp-text)',
              }}
            >
              Active Queue ({tokens.length})
            </button>
            <button
              type="button"
              onClick={() => setBoardTab('history')}
              className="cp-btn px-3 py-1 text-xs border flex items-center gap-1"
              style={{
                backgroundColor: boardTab === 'history' ? 'var(--cp-sage-tint)' : 'transparent',
                borderColor: boardTab === 'history' ? 'var(--cp-sage)' : 'var(--cp-border)',
                color: boardTab === 'history' ? 'var(--cp-sage)' : 'var(--cp-text)',
              }}
            >
              <History size={12} strokeWidth={1.5} />
              <span>Completed History ({history.length})</span>
            </button>
          </div>

          <div className="overflow-x-auto border rounded-lg" style={{ borderColor: 'var(--cp-border)' }}>
            {boardTab === 'active' ? (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b" style={{ borderColor: 'var(--cp-border)', color: 'var(--cp-muted)' }}>
                    <th className="py-2 px-3 font-medium">Token</th>
                    <th className="py-2 px-3 font-medium">Roll No.</th>
                    <th className="py-2 px-3 font-medium">Service</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((t) => (
                    <tr key={t.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--cp-border)' }}>
                      <td className="py-2 px-3 font-mono-num font-bold" style={{ color: t.status === 'serving' ? 'var(--cp-clay)' : 'var(--cp-text)' }}>
                        {t.token_number}
                      </td>
                      <td className="py-2 px-3 font-mono-num">{t.student_roll}</td>
                      <td className="py-2 px-3" style={{ color: 'var(--cp-muted)' }}>{t.purpose}</td>
                      <td className="py-2 px-3">
                        <StatusPill tone={t.status === 'serving' || t.status === 'checked_in' ? 'ok' : 'warn'}>
                          {t.status === 'checked_in' ? 'Checked In' : t.status}
                        </StatusPill>
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleComplete(t.id)}
                            className="cp-btn cp-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                          >
                            <CheckCircle2 size={12} strokeWidth={1.6} />
                            <span>Mark Complete</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSkip(t.id)}
                            className="cp-btn cp-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                          >
                            <SkipForward size={12} strokeWidth={1.5} />
                            <span>Skip</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {tokens.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-5 text-center" style={{ color: 'var(--cp-muted)' }}>
                        Library queue is clear.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b" style={{ borderColor: 'var(--cp-border)', color: 'var(--cp-muted)' }}>
                    <th className="py-2 px-3 font-medium">Token</th>
                    <th className="py-2 px-3 font-medium">Roll No.</th>
                    <th className="py-2 px-3 font-medium">Service</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium">Check-In</th>
                    <th className="py-2 px-3 font-medium text-right">Completed At</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--cp-border)' }}>
                      <td className="py-2 px-3 font-mono-num font-semibold">{h.token_number}</td>
                      <td className="py-2 px-3 font-mono-num">{h.student_roll}</td>
                      <td className="py-2 px-3" style={{ color: 'var(--cp-muted)' }}>{h.purpose}</td>
                      <td className="py-2 px-3">
                        <StatusPill tone={h.status === 'completed' ? 'ok' : h.status === 'skipped' ? 'warn' : 'err'}>
                          {h.status === 'completed' ? 'Completed' : h.status === 'skipped' ? 'Skipped' : 'Cancelled'}
                        </StatusPill>
                      </td>
                      <td className="py-2 px-3">
                        <StatusPill tone={h.checked_in_at ? 'ok' : 'neutral'}>
                          {h.checked_in_at ? 'QR Verified' : 'Direct'}
                        </StatusPill>
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num" style={{ color: 'var(--cp-muted)' }}>
                        {formatUtcTimestamp(h.completed_at || h.booked_at)}
                      </td>
                    </tr>
                  ))}
                  {history.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-5 text-center" style={{ color: 'var(--cp-muted)' }}>
                        No completed library tokens yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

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
        title={isAuthority ? 'Scan Library Student Token QR' : 'Scan Library Desk QR'}
        hint={
          isAuthority
            ? 'Scan a student CP-TOKEN QR pass to check in or complete.'
            : 'Scan the QR code posted at the Library Issue Desk.'
        }
        presets={
          isAuthority
            ? tokens.slice(0, 5).map((t) => ({
                label: `${t.token_number} · ${t.student_roll} (${t.status})`,
                value: `CP-TOKEN:${t.id}:${t.token_number}`,
              }))
            : [{ label: 'Library Desk QR', value: counter.qr_code }]
        }
        onScan={handleScan}
      />
    </section>
  );
}
