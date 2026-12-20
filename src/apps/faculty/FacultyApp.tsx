import { useCallback, useEffect, useState } from 'react';
import { Clock, MapPin, MessageSquare, Search, Send } from 'lucide-react';
import { apiFetch } from '../../shared/api';
import { StatusPill } from '../../shared/StatusPill';
import { useToast } from '../../shared/ToastChime';
import { type AppRole, type StudentProfile } from '../../shared/types';

interface FacultyMember {
  id: string;
  name: string;
  department: string;
  designation: string;
  problem_domain: string;
  cabin_no: string;
  building: string;
  status: 'available' | 'in_class' | 'busy' | 'away';
  status_note: string;
  status_expires_at: string | null;
  office_hours: string;
}

interface FacultyQuery {
  id: string;
  faculty_id: string;
  faculty_name: string;
  cabin_no: string;
  student_roll: string;
  student_name: string;
  message: string;
  reply: string;
  status: 'open' | 'replied';
  created_at: string;
}

function formatRemaining(expiresAt: string | null, nowMs: number): string | null {
  if (!expiresAt) return null;
  const iso = expiresAt.includes('T') || expiresAt.endsWith('Z') ? expiresAt : `${expiresAt.replace(' ', 'T')}Z`;
  const targetMs = Date.parse(iso);
  if (Number.isNaN(targetMs)) return null;
  const diffMins = Math.ceil((targetMs - nowMs) / 60000);
  if (diffMins <= 0) return 'expiring now';
  if (diffMins >= 60) {
    const hrs = Math.floor(diffMins / 60);
    const rem = diffMins % 60;
    return rem > 0 ? `${hrs}h ${rem}m left` : `${hrs}h left`;
  }
  return `${diffMins}m left`;
}

export function FacultyApp({ role, profile }: { role: AppRole; profile: StudentProfile }) {
  const { notify } = useToast();
  const isAuthority = role === 'auth_campus';

  const [faculty, setFaculty] = useState<FacultyMember[]>([]);
  const [queries, setQueries] = useState<FacultyQuery[]>([]);
  const [search, setSearch] = useState('');
  const [queryDrafts, setQueryDrafts] = useState<Record<string, string>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [expiryMins, setExpiryMins] = useState<number>(60);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{ faculty: FacultyMember[]; queries: FacultyQuery[] }>('/api/faculty');
      setFaculty(res.faculty);
      setQueries(res.queries);
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }, [notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSendQuery = async (facultyId: string) => {
    const msg = queryDrafts[facultyId]?.trim();
    if (!msg) return;
    try {
      await apiFetch('/api/faculty/query', {
        method: 'POST',
        body: JSON.stringify({
          faculty_id: facultyId,
          student_roll: profile.roll,
          student_name: profile.name,
          message: msg,
        }),
      });
      setQueryDrafts((d) => ({ ...d, [facultyId]: '' }));
      notify('1-line query sent to faculty cabin', 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleStatusChange = async (
    facultyId: string,
    status: 'available' | 'in_class' | 'busy' | 'away',
    status_note: string
  ) => {
    try {
      await apiFetch(`/api/faculty/${facultyId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, status_note, expiry_mins: status === 'away' ? 0 : expiryMins }),
      });
      notify(`Updated cabin status to ${status.replace('_', ' ')}`, 'info');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleReply = async (queryId: string) => {
    const reply = replyDrafts[queryId]?.trim();
    if (!reply) return;
    try {
      await apiFetch(`/api/faculty/query/${queryId}`, {
        method: 'PATCH',
        body: JSON.stringify({ reply }),
      });
      setReplyDrafts((d) => ({ ...d, [queryId]: '' }));
      notify('Reply posted', 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const filtered = faculty.filter((f) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      f.name.toLowerCase().includes(q) ||
      f.problem_domain.toLowerCase().includes(q) ||
      f.department.toLowerCase().includes(q)
    );
  });

  const statusTone = (s: string) => {
    if (s === 'available') return 'ok';
    if (s === 'in_class' || s === 'busy') return 'warn';
    return 'neutral';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Faculty Cabins &amp; Problem Directory</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
            Find who handles what, check live cabin availability with auto-expiry, or drop a 1-line query.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search NOC, placement, hostel, name..."
            className="cp-input w-full pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {isAuthority && (
        <div className="cp-card p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span style={{ color: 'var(--cp-muted)' }}>Auto-Expiry Timer for Status Updates:</span>
          <div className="flex gap-1.5 font-mono-num">
            {[30, 60, 120].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setExpiryMins(m)}
                className="cp-btn px-2.5 py-1 border"
                style={{
                  backgroundColor: expiryMins === m ? 'var(--cp-sage-tint)' : 'transparent',
                  borderColor: expiryMins === m ? 'var(--cp-sage)' : 'var(--cp-border)',
                }}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Faculty Cards */}
      <div className="grid md:grid-cols-2 gap-3">
        {filtered.map((f) => (
          <div key={f.id} className="cp-card p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">{f.name}</h3>
                  <p className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>
                    {f.designation} · {f.department}
                  </p>
                </div>
                <StatusPill tone={statusTone(f.status)}>
                  {f.status.replace('_', ' ')}
                </StatusPill>
              </div>

              <div className="p-2.5 rounded-lg text-xs" style={{ backgroundColor: 'var(--cp-surface-2)' }}>
                <span className="font-medium">Handles: </span>
                <span style={{ color: 'var(--cp-muted)' }}>{f.problem_domain}</span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--cp-muted)' }}>
                <span className="flex items-center gap-1 font-mono-num">
                  <MapPin size={12} /> {f.cabin_no} ({f.building})
                </span>
                <span className="flex items-center gap-1">
                  <Clock size={12} /> {f.office_hours}
                </span>
              </div>

              {f.status_note && (
                <p className="text-xs italic" style={{ color: 'var(--cp-sage)' }}>
                  “{f.status_note}”
                  {formatRemaining(f.status_expires_at, nowMs) && (
                    <span
                      className="not-italic font-mono-num text-[10px] ml-1.5 px-1.5 py-0.5 rounded"
                      style={{ backgroundColor: 'var(--cp-sage-tint)', color: 'var(--cp-sage)' }}
                    >
                      {formatRemaining(f.status_expires_at, nowMs)}
                    </span>
                  )}
                </p>
              )}
            </div>

            {isAuthority ? (
              <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--cp-border)' }}>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={noteDrafts[f.id] ?? f.status_note ?? ''}
                    onChange={(e) => setNoteDrafts((d) => ({ ...d, [f.id]: e.target.value }))}
                    placeholder="Custom cabin status note..."
                    className="cp-input flex-1 px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleStatusChange(f.id, f.status, (noteDrafts[f.id] ?? f.status_note ?? '').trim())}
                    className="cp-btn cp-btn-secondary px-2.5 py-1 text-[11px]"
                  >
                    Save Note
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['available', 'in_class', 'busy', 'away'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        handleStatusChange(
                          f.id,
                          st,
                          (noteDrafts[f.id] ?? '').trim() || (st === 'available' ? 'In cabin now' : f.status_note)
                        )
                      }
                      className="cp-btn py-1 text-[10px] capitalize border"
                      style={{
                        backgroundColor: f.status === st ? 'var(--cp-sage-tint)' : 'transparent',
                        borderColor: f.status === st ? 'var(--cp-sage)' : 'var(--cp-border)',
                      }}
                    >
                      {st.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendQuery(f.id);
                }}
                className="pt-2 border-t flex gap-2"
                style={{ borderColor: 'var(--cp-border)' }}
              >
                <input
                  type="text"
                  maxLength={140}
                  value={queryDrafts[f.id] || ''}
                  onChange={(e) => setQueryDrafts((d) => ({ ...d, [f.id]: e.target.value }))}
                  placeholder="Send a 1-line query..."
                  className="cp-input flex-1 px-2.5 py-1.5 text-xs"
                />
                <button type="submit" className="cp-btn cp-btn-primary px-3 py-1.5 text-xs flex items-center gap-1">
                  <Send size={12} />
                  <span>Ask</span>
                </button>
              </form>
            )}
          </div>
        ))}
      </div>

      {/* 1-Line Queries Feed */}
      <section className="cp-card overflow-hidden">
        <div className="px-4 py-3 border-b flex items-center gap-2" style={{ borderColor: 'var(--cp-border)' }}>
          <MessageSquare size={15} style={{ color: 'var(--cp-sage)' }} />
          <h2 className="text-sm font-semibold">Recent 1-Line Queries &amp; Replies</h2>
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--cp-border)' }}>
          {queries.map((q) => (
            <div key={q.id} className="p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {q.faculty_name} <span className="font-mono-num font-normal" style={{ color: 'var(--cp-muted)' }}>({q.cabin_no})</span>
                </span>
                <StatusPill tone={q.status === 'replied' ? 'ok' : 'warn'}>{q.status}</StatusPill>
              </div>
              <p>
                <span className="font-mono-num font-medium" style={{ color: 'var(--cp-muted)' }}>{q.student_roll}:</span>{' '}
                {q.message}
              </p>
              {q.reply ? (
                <p className="p-2 rounded-lg" style={{ backgroundColor: 'var(--cp-sage-tint)', color: 'var(--cp-sage)' }}>
                  <strong>Reply:</strong> {q.reply}
                </p>
              ) : isAuthority ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyDrafts[q.id] || ''}
                    onChange={(e) => setReplyDrafts((d) => ({ ...d, [q.id]: e.target.value }))}
                    placeholder="Type 1-line reply..."
                    className="cp-input flex-1 px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleReply(q.id)}
                    className="cp-btn cp-btn-primary px-3 py-1 text-xs"
                  >
                    Reply
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
