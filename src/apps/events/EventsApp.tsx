import { useCallback, useEffect, useState } from 'react';
import { Archive, BellRing, CalendarDays, Download, PackageSearch, Plus, QrCode, ScanLine } from 'lucide-react';
import { apiFetch } from '../../shared/api';
import { QrDisplayModal, QrScannerModal } from '../../shared/QrModal';
import { StatusPill } from '../../shared/StatusPill';
import { useToast } from '../../shared/ToastChime';
import { type AppRole, type StudentProfile } from '../../shared/types';

interface CampusEvent {
  id: string;
  title: string;
  organizer: string;
  category: string;
  venue: string;
  event_date: string;
  start_time: string;
  end_time: string;
  capacity: number;
  registered_count: number;
  qr_secret: string;
  description: string;
}

interface EventReg {
  id: string;
  event_id: string;
  event_title: string;
  student_roll: string;
  checked_in: number;
}

interface FlashAlert {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'urgent' | 'deadline';
  created_at: string;
}

interface LostFoundItem {
  id: string;
  item_name: string;
  item_type: 'lost' | 'found';
  location: string;
  description: string;
  contact_roll: string;
  status: 'open' | 'claimed';
}

export function EventsApp({ role, profile }: { role: AppRole; profile: StudentProfile }) {
  const { notify } = useToast();
  const isAuthority = role === 'auth_campus';

  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [myRegs, setMyRegs] = useState<EventReg[]>([]);
  const [alerts, setAlerts] = useState<FlashAlert[]>([]);
  const [lostFound, setLostFound] = useState<LostFoundItem[]>([]);
  const [tab, setTab] = useState<'events' | 'alerts' | 'lostfound'>('events');

  const [qrModal, setQrModal] = useState<{ title: string; subtitle: string; value: string; badge: string } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Alert publisher form (Authority)
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMsg, setAlertMsg] = useState('');
  const [alertSev, setAlertSev] = useState<'info' | 'urgent' | 'deadline'>('urgent');

  // Create Event form (Authority)
  const [showCreateEvent, setShowCreateEvent] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evOrg, setEvOrg] = useState('Student Council');
  const [evCat, setEvCat] = useState('Tech');
  const [evVenue, setEvVenue] = useState('');
  const [evDate, setEvDate] = useState(() => new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10));
  const [evStart, setEvStart] = useState('14:00');
  const [evEnd, setEvEnd] = useState('16:30');
  const [evCap, setEvCap] = useState(100);
  const [evDesc, setEvDesc] = useState('');

  // Lost & Found form
  const [lfName, setLfName] = useState('');
  const [lfType, setLfType] = useState<'lost' | 'found'>('lost');
  const [lfLocation, setLfLocation] = useState('');
  const [lfDesc, setLfDesc] = useState('');

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{
        events: CampusEvent[];
        myRegs: EventReg[];
        alerts: FlashAlert[];
        lostFound: LostFoundItem[];
      }>(`/api/events?roll=${encodeURIComponent(profile.roll)}`);
      setEvents(res.events);
      setMyRegs(res.myRegs);
      setAlerts(res.alerts);
      setLostFound(res.lostFound);
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }, [profile.roll, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRegister = async (eventId: string) => {
    try {
      await apiFetch('/api/events/register', {
        method: 'POST',
        body: JSON.stringify({ event_id: eventId, student_roll: profile.roll, student_name: profile.name }),
      });
      notify('Registered for event', 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleQrCheckin = async (qrSecret: string) => {
    try {
      await apiFetch('/api/events/checkin', {
        method: 'POST',
        body: JSON.stringify({ qr_secret: qrSecret, student_roll: profile.roll, student_name: profile.name }),
      });
      notify('Event attendance checked in!', 'success', true);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evVenue.trim() || !evDate) return;
    try {
      await apiFetch('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          title: evTitle,
          organizer: evOrg,
          category: evCat,
          venue: evVenue,
          event_date: evDate,
          start_time: evStart,
          end_time: evEnd,
          capacity: evCap,
          description: evDesc,
        }),
      });
      setEvTitle('');
      setEvVenue('');
      setEvDesc('');
      setShowCreateEvent(false);
      notify('Event created with Venue QR & CSV export ready', 'success', true);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handlePublishAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertTitle.trim() || !alertMsg.trim()) return;
    try {
      await apiFetch('/api/events/alerts', {
        method: 'POST',
        body: JSON.stringify({ title: alertTitle, message: alertMsg, severity: alertSev, hours: 24 }),
      });
      setAlertTitle('');
      setAlertMsg('');
      notify('Flash alert published', 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleArchiveAlert = async (id: string) => {
    try {
      await apiFetch(`/api/events/alerts/${id}/archive`, { method: 'PATCH' });
      notify('Flash alert archived', 'info');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handlePostLostFound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lfName.trim() || !lfLocation.trim()) return;
    try {
      await apiFetch('/api/events/lost-found', {
        method: 'POST',
        body: JSON.stringify({
          item_name: lfName,
          item_type: lfType,
          location: lfLocation,
          description: lfDesc,
          contact_roll: profile.roll,
        }),
      });
      setLfName('');
      setLfLocation('');
      setLfDesc('');
      notify('Posted to Lost & Found board', 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleMarkClaimed = async (id: string) => {
    try {
      await apiFetch(`/api/events/lost-found/${id}`, { method: 'PATCH' });
      notify('Marked as claimed', 'info');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Events, Flash Alerts &amp; Lost &amp; Found</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
            Campus events with QR attendance check-in, CSV export, flash notices &amp; lost/found desk.
          </p>
        </div>
        {isAuthority ? (
          <button
            type="button"
            onClick={() => {
              setTab('events');
              setShowCreateEvent((v) => !v);
            }}
            className="cp-btn cp-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5"
          >
            <Plus size={14} strokeWidth={1.6} />
            <span>{showCreateEvent ? 'Hide Event Form' : 'Create Event'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="cp-btn cp-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5"
          >
            <ScanLine size={14} />
            <span>Scan Event QR</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'events', label: `Events (${events.length})`, icon: CalendarDays },
          { id: 'alerts', label: `Flash Alerts (${alerts.length})`, icon: BellRing },
          { id: 'lostfound', label: `Lost & Found (${lostFound.length})`, icon: PackageSearch },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'events' | 'alerts' | 'lostfound')}
              className="cp-btn px-3 py-1.5 text-xs border flex items-center gap-1.5"
              style={{
                backgroundColor: tab === t.id ? 'var(--cp-sage-tint)' : 'var(--cp-surface)',
                borderColor: tab === t.id ? 'var(--cp-sage)' : 'var(--cp-border)',
                color: tab === t.id ? 'var(--cp-sage)' : 'var(--cp-text)',
              }}
            >
              <Icon size={13} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'events' && (
        <div className="space-y-4">
          {isAuthority && showCreateEvent && (
            <form onSubmit={handleCreateEvent} className="cp-card p-4 grid sm:grid-cols-12 gap-3 items-end text-xs">
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Event Title</label>
                <input required value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="e.g. Cloud Workers Bootcamp" className="cp-input w-full px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Organizer</label>
                <input value={evOrg} onChange={(e) => setEvOrg(e.target.value)} className="cp-input w-full px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Category</label>
                <select value={evCat} onChange={(e) => setEvCat(e.target.value)} className="cp-input w-full px-2.5 py-1.5">
                  <option>Tech</option>
                  <option>Workshop</option>
                  <option>Placement</option>
                  <option>Cultural</option>
                  <option>Sports</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Venue</label>
                <input required value={evVenue} onChange={(e) => setEvVenue(e.target.value)} placeholder="e.g. Seminar Hall 102" className="cp-input w-full px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Date</label>
                <input type="date" required value={evDate} onChange={(e) => setEvDate(e.target.value)} className="cp-input w-full px-2.5 py-1.5 font-mono-num" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Start</label>
                <input type="time" value={evStart} onChange={(e) => setEvStart(e.target.value)} className="cp-input w-full px-2.5 py-1.5 font-mono-num" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>End</label>
                <input type="time" value={evEnd} onChange={(e) => setEvEnd(e.target.value)} className="cp-input w-full px-2.5 py-1.5 font-mono-num" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Capacity</label>
                <input type="number" min={10} max={2000} value={evCap} onChange={(e) => setEvCap(Number(e.target.value))} className="cp-input w-full px-2.5 py-1.5 font-mono-num" />
              </div>
              <div className="sm:col-span-3">
                <button type="submit" className="cp-btn cp-btn-primary w-full py-1.5 text-xs">Publish Event</button>
              </div>
              <div className="sm:col-span-12">
                <input value={evDesc} onChange={(e) => setEvDesc(e.target.value)} placeholder="Short description (optional)..." className="cp-input w-full px-2.5 py-1.5" />
              </div>
            </form>
          )}
          <div className="grid md:grid-cols-2 gap-3">
          {events.map((ev) => {
            const reg = myRegs.find((r) => r.event_id === ev.id);
            return (
              <div key={ev.id} className="cp-card p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <StatusPill tone="neutral">{ev.category}</StatusPill>
                    <span className="font-mono-num text-[11px]" style={{ color: 'var(--cp-muted)' }}>
                      {ev.event_date} · {ev.start_time}–{ev.end_time}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold mt-2">{ev.title}</h3>
                  <p className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>
                    {ev.organizer} · {ev.venue}
                  </p>
                  <p className="text-xs mt-2 leading-relaxed">{ev.description}</p>
                </div>

                <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--cp-border)' }}>
                  <span className="font-mono-num text-xs" style={{ color: 'var(--cp-muted)' }}>
                    {ev.registered_count}/{ev.capacity} seats
                  </span>

                  {isAuthority ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setQrModal({
                            title: ev.title,
                            subtitle: 'Display at venue entrance for student QR attendance',
                            value: ev.qr_secret,
                            badge: ev.qr_secret,
                          })
                        }
                        className="cp-btn cp-btn-secondary px-2.5 py-1 text-xs flex items-center gap-1"
                      >
                        <QrCode size={13} />
                        <span>Venue QR</span>
                      </button>
                      <a
                        href={`/api/events/${ev.id}/export`}
                        className="cp-btn cp-btn-primary px-2.5 py-1 text-xs flex items-center gap-1 no-underline"
                      >
                        <Download size={13} />
                        <span>CSV</span>
                      </a>
                    </div>
                  ) : reg ? (
                    <StatusPill tone={reg.checked_in ? 'ok' : 'warn'}>
                      {reg.checked_in ? 'Checked In' : 'Registered'}
                    </StatusPill>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRegister(ev.id)}
                      className="cp-btn cp-btn-primary px-3 py-1.5 text-xs"
                    >
                      Register
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {tab === 'alerts' && (
        <div className="space-y-4">
          {isAuthority && (
            <form onSubmit={handlePublishAlert} className="cp-card p-4 grid sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Title</label>
                <input value={alertTitle} onChange={(e) => setAlertTitle(e.target.value)} placeholder="e.g. Lab 202 Closed" className="cp-input w-full px-2.5 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Message</label>
                <input value={alertMsg} onChange={(e) => setAlertMsg(e.target.value)} placeholder="Brief notice..." className="cp-input w-full px-2.5 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Severity</label>
                <select value={alertSev} onChange={(e) => setAlertSev(e.target.value as 'info' | 'urgent' | 'deadline')} className="cp-input w-full px-2.5 py-1.5 text-xs">
                  <option value="info">Info</option>
                  <option value="urgent">Urgent</option>
                  <option value="deadline">Deadline</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="cp-btn cp-btn-primary w-full py-1.5 text-xs">Publish Alert</button>
              </div>
            </form>
          )}

          <div className="space-y-2.5">
            {alerts.map((a) => (
              <div key={a.id} className="cp-card p-4 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <StatusPill tone={a.severity === 'urgent' ? 'err' : a.severity === 'deadline' ? 'clay' : 'ok'}>
                      {a.severity.toUpperCase()}
                    </StatusPill>
                    <h3 className="text-sm font-semibold">{a.title}</h3>
                  </div>
                  <p className="text-xs mt-1" style={{ color: 'var(--cp-muted)' }}>{a.message}</p>
                </div>
                {isAuthority && (
                  <button
                    type="button"
                    onClick={() => handleArchiveAlert(a.id)}
                    className="cp-btn cp-btn-secondary px-2.5 py-1 text-[11px] flex items-center gap-1 shrink-0"
                  >
                    <Archive size={12} strokeWidth={1.5} />
                    <span>Archive Alert</span>
                  </button>
                )}
              </div>
            ))}
            {alerts.length === 0 && (
              <div className="cp-card p-6 text-center text-xs" style={{ color: 'var(--cp-muted)' }}>
                No active flash alerts.
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'lostfound' && (
        <div className="space-y-4">
          <form onSubmit={handlePostLostFound} className="cp-card p-4 grid sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Type</label>
              <select value={lfType} onChange={(e) => setLfType(e.target.value as 'lost' | 'found')} className="cp-input w-full px-2.5 py-1.5 text-xs">
                <option value="lost">Lost</option>
                <option value="found">Found</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Item Name</label>
              <input value={lfName} onChange={(e) => setLfName(e.target.value)} placeholder="e.g. Black USB-C Hub" className="cp-input w-full px-2.5 py-1.5 text-xs" />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Location</label>
              <input value={lfLocation} onChange={(e) => setLfLocation(e.target.value)} placeholder="e.g. Canteen Table 6" className="cp-input w-full px-2.5 py-1.5 text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Note</label>
              <input value={lfDesc} onChange={(e) => setLfDesc(e.target.value)} placeholder="Details..." className="cp-input w-full px-2.5 py-1.5 text-xs" />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" className="cp-btn cp-btn-primary w-full py-1.5 text-xs">Post Item</button>
            </div>
          </form>

          <div className="grid sm:grid-cols-2 gap-3">
            {lostFound.map((item) => (
              <div key={item.id} className="cp-card p-4 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <StatusPill tone={item.item_type === 'found' ? 'ok' : 'warn'}>
                      {item.item_type.toUpperCase()}
                    </StatusPill>
                    <StatusPill tone={item.status === 'claimed' ? 'neutral' : 'clay'}>
                      {item.status}
                    </StatusPill>
                  </div>
                  <h3 className="text-sm font-semibold">{item.item_name}</h3>
                  <p className="text-xs" style={{ color: 'var(--cp-muted)' }}>
                    {item.location} · Contact <span className="font-mono-num">{item.contact_roll}</span>
                  </p>
                  {item.description && <p className="text-xs" style={{ color: 'var(--cp-muted)' }}>{item.description}</p>}
                </div>
                {item.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => handleMarkClaimed(item.id)}
                    className="cp-btn cp-btn-secondary px-2.5 py-1 text-[11px] shrink-0"
                  >
                    Mark Claimed
                  </button>
                )}
              </div>
            ))}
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
        title="Event QR Attendance Check-In"
        hint="Scan the venue QR code to mark your attendance."
        presets={events.map((e) => ({ label: e.title.slice(0, 26), value: e.qr_secret }))}
        onScan={handleQrCheckin}
      />
    </div>
  );
}
