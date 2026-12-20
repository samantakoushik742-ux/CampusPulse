import { useCallback, useEffect, useState } from 'react';
import { Award, CheckSquare, FileCheck2, Landmark } from 'lucide-react';
import { apiFetch } from '../../shared/api';
import { StatusPill } from '../../shared/StatusPill';
import { useToast } from '../../shared/ToastChime';
import { type AppRole, type StudentProfile } from '../../shared/types';

interface AccountsCounter {
  id: string;
  name: string;
  window_no: string;
  purpose_type: string;
  current_token: string;
  status: 'open' | 'lunch' | 'closed';
  avg_mins: number;
  waiting_count: number;
  checklist_json: string;
}

interface AccountsToken {
  id: string;
  counter_id: string;
  counter_name: string;
  window_no: string;
  token_number: string;
  student_roll: string;
  status: string;
}

interface Scholarship {
  id: string;
  name: string;
  provider: string;
  category: string;
  amount_inr: number;
  deadline: string;
  eligibility_summary: string;
  docs_required: string;
}

interface ScholarshipApp {
  id: string;
  scholarship_id: string;
  scholarship_name: string;
  amount_inr: number;
  provider: string;
  student_roll: string;
  student_name: string;
  status: string;
  remarks: string;
  updated_at: string;
}

const APP_STATUSES = ['Submitted', 'Under Verification', 'Action Needed', 'Sanctioned', 'Disbursed'];

export function AccountsApp({ role, profile }: { role: AppRole; profile: StudentProfile }) {
  const { notify } = useToast();
  const isAuthority = role === 'auth_accounts';

  const [counters, setCounters] = useState<AccountsCounter[]>([]);
  const [tokens, setTokens] = useState<AccountsToken[]>([]);
  const [myTokens, setMyTokens] = useState<AccountsToken[]>([]);
  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [apps, setApps] = useState<ScholarshipApp[]>([]);
  const [myApps, setMyApps] = useState<ScholarshipApp[]>([]);

  const [tab, setTab] = useState<'counters' | 'scholarships'>('counters');
  const [selectedCounterId, setSelectedCounterId] = useState('ac-fee');
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});
  const [remarksDraft, setRemarksDraft] = useState<Record<string, string>>({});
  const [windowFilter, setWindowFilter] = useState<string>('all');

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{
        counters: AccountsCounter[];
        tokens: AccountsToken[];
        myTokens: AccountsToken[];
        scholarships: Scholarship[];
        applications: ScholarshipApp[];
        myApps: ScholarshipApp[];
      }>(`/api/accounts?roll=${encodeURIComponent(profile.roll)}`);
      setCounters(res.counters);
      setTokens(res.tokens);
      setMyTokens(res.myTokens);
      setScholarships(res.scholarships);
      setApps(res.applications);
      setMyApps(res.myApps);
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }, [profile.roll, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeCounter = counters.find((c) => c.id === selectedCounterId) || counters[0];
  const checklist: string[] = activeCounter ? JSON.parse(activeCounter.checklist_json || '[]') : [];
  const allChecked = checklist.length > 0 && checklist.every((_, idx) => checkedItems[idx]);

  const handleBookToken = async () => {
    if (!activeCounter) return;
    try {
      const res = await apiFetch<{ token: AccountsToken }>('/api/accounts/book', {
        method: 'POST',
        body: JSON.stringify({
          counter_id: activeCounter.id,
          student_roll: profile.roll,
          student_name: profile.name,
          checklist_done: allChecked,
        }),
      });
      setCheckedItems({});
      notify(`Accounts Token ${res.token.token_number} issued for ${activeCounter.window_no}`, 'success', true);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleCallNext = async (counterId: string) => {
    try {
      const res = await apiFetch<{ called: AccountsToken | null }>('/api/accounts/call-next', {
        method: 'POST',
        body: JSON.stringify({ counter_id: counterId }),
      });
      notify(res.called ? `Called ${res.called.token_number}` : 'No waiting tokens', 'success', Boolean(res.called));
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleWindowStatus = async (counterId: string, status: 'open' | 'lunch' | 'closed') => {
    try {
      await apiFetch(`/api/accounts/counter/${counterId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify(`Window marked ${status}`, 'info');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleTrackScholarship = async (scholarshipId: string) => {
    try {
      await apiFetch('/api/accounts/scholarships/apply', {
        method: 'POST',
        body: JSON.stringify({
          scholarship_id: scholarshipId,
          student_roll: profile.roll,
          student_name: profile.name,
        }),
      });
      notify('Scholarship added to your live tracker', 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleUpdateAppStatus = async (appId: string, status: string, remarks?: string) => {
    try {
      await apiFetch(`/api/accounts/scholarships/app/${appId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, remarks: remarks !== undefined ? remarks : remarksDraft[appId] }),
      });
      notify(`Application updated to ${status}`, 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const statusTone = (s: string) => {
    if (s === 'Sanctioned' || s === 'Disbursed') return 'ok';
    if (s === 'Action Needed') return 'err';
    return 'warn';
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Accounts, Fees &amp; Scholarships</h1>
        <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
          Window tokens with pre-visit document checklists &amp; live scholarship verification tracker.
        </p>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('counters')}
          className="cp-btn px-3 py-1.5 text-xs border flex items-center gap-1.5"
          style={{
            backgroundColor: tab === 'counters' ? 'var(--cp-sage-tint)' : 'var(--cp-surface)',
            borderColor: tab === 'counters' ? 'var(--cp-sage)' : 'var(--cp-border)',
            color: tab === 'counters' ? 'var(--cp-sage)' : 'var(--cp-text)',
          }}
        >
          <Landmark size={14} />
          <span>Fee &amp; Exam Windows</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('scholarships')}
          className="cp-btn px-3 py-1.5 text-xs border flex items-center gap-1.5"
          style={{
            backgroundColor: tab === 'scholarships' ? 'var(--cp-sage-tint)' : 'var(--cp-surface)',
            borderColor: tab === 'scholarships' ? 'var(--cp-sage)' : 'var(--cp-border)',
            color: tab === 'scholarships' ? 'var(--cp-sage)' : 'var(--cp-text)',
          }}
        >
          <Award size={14} />
          <span>Scholarships ({isAuthority ? apps.length : myApps.length} Tracked)</span>
        </button>
      </div>

      {tab === 'counters' && (
        <div className="space-y-5">
          {!isAuthority && myTokens.length > 0 && (
            <div className="grid sm:grid-cols-2 gap-3">
              {myTokens.map((t) => (
                <div key={t.id} className="cp-card p-3.5 flex items-center justify-between" style={{ borderColor: 'var(--cp-sage)' }}>
                  <div>
                    <div className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>{t.window_no} · {t.counter_name}</div>
                    <div className="font-mono-num text-xl font-bold mt-0.5" style={{ color: 'var(--cp-clay)' }}>
                      {t.token_number}
                    </div>
                  </div>
                  <StatusPill tone={t.status === 'called' ? 'ok' : 'warn'}>{t.status.toUpperCase()}</StatusPill>
                </div>
              ))}
            </div>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {counters.map((c) => (
              <div key={c.id} className="cp-card p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num text-xs font-semibold" style={{ color: 'var(--cp-sage)' }}>
                      {c.window_no}
                    </span>
                    <StatusPill tone={c.status === 'open' ? 'ok' : c.status === 'lunch' ? 'warn' : 'err'}>
                      {c.status}
                    </StatusPill>
                  </div>
                  <h3 className="text-sm font-semibold mt-1">{c.name}</h3>
                  <p className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>{c.purpose_type}</p>
                </div>

                <div className="pt-2 border-t flex items-end justify-between" style={{ borderColor: 'var(--cp-border)' }}>
                  <div>
                    <div className="text-[10px] uppercase" style={{ color: 'var(--cp-muted)' }}>Serving</div>
                    <div className="font-mono-num text-xl font-bold">{c.current_token}</div>
                  </div>
                  <div className="font-mono-num text-xs text-right" style={{ color: 'var(--cp-muted)' }}>
                    <div>{c.waiting_count} waiting</div>
                    <div>~{Math.max(1, c.waiting_count) * c.avg_mins}m</div>
                  </div>
                </div>

                {isAuthority ? (
                  <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--cp-border)' }}>
                    <button
                      type="button"
                      onClick={() => handleCallNext(c.id)}
                      className="cp-btn cp-btn-primary w-full py-1.5 text-xs"
                    >
                      Call Next
                    </button>
                    <div className="grid grid-cols-3 gap-1">
                      {(['open', 'lunch', 'closed'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleWindowStatus(c.id, st)}
                          className="cp-btn py-1 text-[10px] capitalize border"
                          style={{
                            backgroundColor: c.status === st ? 'var(--cp-sage-tint)' : 'transparent',
                            borderColor: 'var(--cp-border)',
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
                    onClick={() => {
                      setSelectedCounterId(c.id);
                      setCheckedItems({});
                    }}
                    className="cp-btn py-1.5 text-xs border"
                    style={{
                      backgroundColor: selectedCounterId === c.id ? 'var(--cp-sage-tint)' : 'var(--cp-bg)',
                      borderColor: selectedCounterId === c.id ? 'var(--cp-sage)' : 'var(--cp-border)',
                    }}
                  >
                    {selectedCounterId === c.id ? 'Checklist Open Below' : 'Book Window Token'}
                  </button>
                )}
              </div>
            ))}
          </div>

          {isAuthority && (
            <section className="cp-card overflow-hidden">
              <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--cp-border)' }}>
                <h2 className="text-sm font-semibold">Live Per-Window Waiting Token List</h2>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWindowFilter('all')}
                    className="cp-btn px-2.5 py-1 text-[11px] border"
                    style={{
                      backgroundColor: windowFilter === 'all' ? 'var(--cp-sage-tint)' : 'transparent',
                      borderColor: windowFilter === 'all' ? 'var(--cp-sage)' : 'var(--cp-border)',
                    }}
                  >
                    All ({tokens.length})
                  </button>
                  {counters.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setWindowFilter(c.id)}
                      className="cp-btn px-2.5 py-1 text-[11px] border font-mono-num"
                      style={{
                        backgroundColor: windowFilter === c.id ? 'var(--cp-sage-tint)' : 'transparent',
                        borderColor: windowFilter === c.id ? 'var(--cp-sage)' : 'var(--cp-border)',
                      }}
                    >
                      {c.window_no} ({tokens.filter((t) => t.counter_id === c.id).length})
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b" style={{ borderColor: 'var(--cp-border)', color: 'var(--cp-muted)' }}>
                      <th className="py-2.5 px-4 font-medium">Window</th>
                      <th className="py-2.5 px-4 font-medium">Token</th>
                      <th className="py-2.5 px-4 font-medium">Student Roll</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tokens
                      .filter((t) => windowFilter === 'all' || t.counter_id === windowFilter)
                      .map((t) => (
                        <tr key={t.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--cp-border)' }}>
                          <td className="py-2.5 px-4 font-mono-num font-medium">{t.window_no} · {t.counter_name}</td>
                          <td className="py-2.5 px-4 font-mono-num font-bold" style={{ color: 'var(--cp-clay)' }}>
                            {t.token_number}
                          </td>
                          <td className="py-2.5 px-4 font-mono-num">{t.student_roll}</td>
                          <td className="py-2.5 px-4">
                            <StatusPill tone={t.status === 'called' ? 'ok' : 'warn'}>{t.status}</StatusPill>
                          </td>
                        </tr>
                      ))}
                    {tokens.filter((t) => windowFilter === 'all' || t.counter_id === windowFilter).length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-5 text-center" style={{ color: 'var(--cp-muted)' }}>
                          No waiting tokens for this window.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {!isAuthority && activeCounter && (
            <div className="cp-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold flex items-center gap-1.5">
                  <CheckSquare size={15} style={{ color: 'var(--cp-sage)' }} />
                  <span>Pre-Visit Document Checklist · {activeCounter.window_no} ({activeCounter.name})</span>
                </h2>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                {checklist.map((doc, idx) => (
                  <label
                    key={idx}
                    className="p-2.5 rounded-lg border flex items-center gap-2 text-xs cursor-pointer"
                    style={{ borderColor: 'var(--cp-border)' }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(checkedItems[idx])}
                      onChange={(e) => setCheckedItems((prev) => ({ ...prev, [idx]: e.target.checked }))}
                    />
                    <span>{doc}</span>
                  </label>
                ))}
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>
                  Confirm documents before booking to avoid counter rejection.
                </span>
                <button
                  type="button"
                  disabled={!allChecked || activeCounter.status === 'closed'}
                  onClick={handleBookToken}
                  className="cp-btn cp-btn-primary px-4 py-2 text-xs"
                >
                  Book {activeCounter.window_no} Token
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'scholarships' && (
        <div className="space-y-5">
          {/* Tracked Applications */}
          <section className="cp-card overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center gap-2" style={{ borderColor: 'var(--cp-border)' }}>
              <FileCheck2 size={15} style={{ color: 'var(--cp-sage)' }} />
              <h2 className="text-sm font-semibold">
                {isAuthority ? 'All Student Scholarship Applications' : `My Scholarship Tracker (${profile.roll})`}
              </h2>
            </div>
            <div className="divide-y" style={{ borderColor: 'var(--cp-border)' }}>
              {(isAuthority ? apps : myApps).map((a) => (
                <div key={a.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 max-w-xl">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{a.scholarship_name}</span>
                        <span className="font-mono-num text-xs font-semibold" style={{ color: 'var(--cp-sage)' }}>
                          ₹{a.amount_inr.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <p className="text-xs" style={{ color: 'var(--cp-muted)' }}>
                        <span className="font-mono-num">{a.student_roll}</span> · {a.remarks || 'No remarks yet'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill tone={statusTone(a.status)}>{a.status}</StatusPill>
                      {isAuthority && (
                        <select
                          value={a.status}
                          onChange={(e) => handleUpdateAppStatus(a.id, e.target.value)}
                          className="cp-input px-2.5 py-1 text-xs"
                        >
                          {APP_STATUSES.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                  {isAuthority && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={remarksDraft[a.id] ?? a.remarks ?? ''}
                        onChange={(e) => setRemarksDraft((d) => ({ ...d, [a.id]: e.target.value }))}
                        placeholder="Add verification remarks or missing doc note..."
                        className="cp-input flex-1 min-w-[200px] px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateAppStatus(a.id, a.status, remarksDraft[a.id] ?? a.remarks ?? '')}
                        className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs"
                      >
                        Save Remarks
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateAppStatus(
                            a.id,
                            'Action Needed',
                            remarksDraft[a.id]?.trim() || 'Missing required signed document. Please bring copy to Window W-03.'
                          )
                        }
                        className="cp-btn px-3 py-1.5 text-xs border"
                        style={{
                          backgroundColor: 'var(--cp-err-bg)',
                          color: 'var(--cp-err-text)',
                          borderColor: 'var(--cp-border)',
                        }}
                      >
                        Flag Missing Doc
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {(isAuthority ? apps : myApps).length === 0 && (
                <div className="p-6 text-center text-xs" style={{ color: 'var(--cp-muted)' }}>
                  No tracked scholarship applications yet.
                </div>
              )}
            </div>
          </section>

          {/* Available Scholarships */}
          <section className="grid sm:grid-cols-2 gap-3">
            {scholarships.map((s) => {
              const already = myApps.some((a) => a.scholarship_id === s.id);
              return (
                <div key={s.id} className="cp-card p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <StatusPill tone="neutral">{s.category}</StatusPill>
                      <span className="font-mono-num text-xs font-semibold" style={{ color: 'var(--cp-clay)' }}>
                        Due {s.deadline}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold mt-2">{s.name}</h3>
                    <p className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>{s.provider}</p>
                    <p className="text-xs mt-2 leading-relaxed">{s.eligibility_summary}</p>
                    <p className="text-[11px] mt-1.5" style={{ color: 'var(--cp-muted)' }}>
                      <strong>Docs:</strong> {s.docs_required}
                    </p>
                  </div>
                  <div className="pt-2 border-t flex items-center justify-between" style={{ borderColor: 'var(--cp-border)' }}>
                    <span className="font-mono-num text-sm font-bold" style={{ color: 'var(--cp-sage)' }}>
                      ₹{s.amount_inr.toLocaleString('en-IN')}
                    </span>
                    {!isAuthority && (
                      <button
                        type="button"
                        disabled={already}
                        onClick={() => handleTrackScholarship(s.id)}
                        className="cp-btn cp-btn-primary px-3 py-1.5 text-xs"
                      >
                        {already ? 'Tracked' : 'Track Application'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      )}
    </div>
  );
}
