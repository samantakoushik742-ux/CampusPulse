import { useCallback, useEffect, useState } from 'react';
import { ArrowUp, CheckCircle2, Flame, ScanLine, Wrench } from 'lucide-react';
import { apiFetch } from '../../shared/api';
import { QrScannerModal } from '../../shared/QrModal';
import { StatusPill } from '../../shared/StatusPill';
import { useToast } from '../../shared/ToastChime';
import { type AppRole, type StudentProfile } from '../../shared/types';

interface Fault {
  id: string;
  asset_code: string;
  location: string;
  block: string;
  category: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
  status: 'reported' | 'in_progress' | 'fixed';
  upvotes: number;
  reported_by: string;
  created_at: string;
  fixed_at: string | null;
  fix_notes: string | null;
}

interface HeatmapRow {
  block: string;
  total_faults: number;
  open_faults: number;
  total_upvotes: number;
}

export function MaintenanceApp({ role, profile }: { role: AppRole; profile: StudentProfile }) {
  const { notify } = useToast();
  const isAuthority = role === 'auth_campus';

  const [faults, setFaults] = useState<Fault[]>([]);
  const [myUpvotedIds, setMyUpvotedIds] = useState<string[]>([]);
  const [heatmap, setHeatmap] = useState<HeatmapRow[]>([]);
  const [tab, setTab] = useState<'open' | 'fixed' | 'heatmap'>('open');

  // 3-Step Fault Report state
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [assetCode, setAssetCode] = useState('AST-PRJ-304');
  const [block, setBlock] = useState('Block C');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState('IT/Projector');
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high'>('medium');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [fixNotesDraft, setFixNotesDraft] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{
        faults: Fault[];
        myUpvotedIds: string[];
        heatmap: HeatmapRow[];
      }>(`/api/maintenance?roll=${encodeURIComponent(profile.roll)}`);
      setFaults(res.faults);
      setMyUpvotedIds(res.myUpvotedIds);
      setHeatmap(res.heatmap);
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }, [profile.roll, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAssetScan = (decoded: string) => {
    // Supports "AST-PRJ-304|Block C|Lab 304" or plain asset code
    const parts = decoded.split('|');
    setAssetCode(parts[0]);
    if (parts[1]) setBlock(parts[1]);
    if (parts[2]) setLocation(parts[2]);
    notify(`Scanned asset ${parts[0]}`, 'info');
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !location.trim()) {
      notify('Location and fault title are required', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/maintenance/report', {
        method: 'POST',
        body: JSON.stringify({
          asset_code: assetCode,
          block,
          location,
          category,
          title,
          severity,
          description,
          reported_by: profile.roll,
        }),
      });
      setTitle('');
      setDescription('');
      setLocation('');
      setStep(1);
      notify('Fault reported to Campus Maintenance', 'success', true);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpvote = async (faultId: string) => {
    try {
      const res = await apiFetch<{ already_upvoted?: boolean }>('/api/maintenance/upvote', {
        method: 'POST',
        body: JSON.stringify({ fault_id: faultId, student_roll: profile.roll }),
      });
      if (res.already_upvoted) {
        notify('Already upvoted by your roll', 'info');
      } else {
        notify('+1 Upvote recorded', 'success');
      }
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleStatusUpdate = async (id: string, status: 'reported' | 'in_progress' | 'fixed') => {
    try {
      await apiFetch(`/api/maintenance/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, fix_notes: fixNotesDraft[id] }),
      });
      notify(`Fault marked ${status.replace('_', ' ')}`, 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const openFaults = faults.filter((f) => f.status !== 'fixed');
  const fixedFaults = faults.filter((f) => f.status === 'fixed');
  const maxHeat = Math.max(1, ...heatmap.map((h) => h.total_upvotes));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Equipment Faults &amp; Heatmap</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
            3-step asset QR fault reporting, +1 priority upvoting &amp; block-level repeat heatmap.
          </p>
        </div>
        {!isAuthority && (
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
          >
            <ScanLine size={14} />
            <span>Scan Asset QR</span>
          </button>
        )}
      </div>

      {/* 3-Step Fault Report Card */}
      {!isAuthority && (
        <form onSubmit={handleReportSubmit} className="cp-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Wrench size={15} style={{ color: 'var(--cp-sage)' }} />
              <span>3-Step Fault Report</span>
            </h2>
            <div className="flex gap-1 font-mono-num text-[11px]">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setStep(n as 1 | 2 | 3)}
                  className="px-2 py-0.5 rounded border cursor-pointer"
                  style={{
                    backgroundColor: step === n ? 'var(--cp-sage-tint)' : 'transparent',
                    borderColor: step === n ? 'var(--cp-sage)' : 'var(--cp-border)',
                    color: step === n ? 'var(--cp-sage)' : 'var(--cp-muted)',
                  }}
                >
                  Step {n}
                </button>
              ))}
            </div>
          </div>

          {step === 1 && (
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Asset Code</label>
                <input value={assetCode} onChange={(e) => setAssetCode(e.target.value)} className="cp-input w-full px-3 py-1.5 text-xs font-mono-num" />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Block</label>
                <select value={block} onChange={(e) => setBlock(e.target.value)} className="cp-input w-full px-3 py-1.5 text-xs">
                  <option>Block A</option>
                  <option>Block B</option>
                  <option>Block C</option>
                  <option>Central Library</option>
                  <option>Hostel Block</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Room / Location</label>
                <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Lab 304" className="cp-input w-full px-3 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-3 flex justify-end">
                <button type="button" onClick={() => setStep(2)} className="cp-btn cp-btn-primary px-4 py-1.5 text-xs">
                  Next: Fault Details →
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="cp-input w-full px-3 py-1.5 text-xs">
                  <option>IT/Projector</option>
                  <option>Electrical</option>
                  <option>Plumbing</option>
                  <option>HVAC</option>
                  <option>Furniture</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Short Title</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Projector HDMI port loose" className="cp-input w-full px-3 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-3 flex justify-between">
                <button type="button" onClick={() => setStep(1)} className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs">← Back</button>
                <button type="button" onClick={() => setStep(3)} className="cp-btn cp-btn-primary px-4 py-1.5 text-xs">Next: Severity →</button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Severity</label>
                <select value={severity} onChange={(e) => setSeverity(e.target.value as 'low' | 'medium' | 'high')} className="cp-input w-full px-3 py-1.5 text-xs">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High (Disrupts Class)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Description</label>
                <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Brief symptom or safety note" className="cp-input w-full px-3 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-3 flex justify-between">
                <button type="button" onClick={() => setStep(2)} className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs">← Back</button>
                <button type="submit" disabled={submitting} className="cp-btn cp-btn-primary px-4 py-1.5 text-xs">
                  {submitting ? 'Submitting...' : 'Submit Fault Report'}
                </button>
              </div>
            </div>
          )}
        </form>
      )}

      {/* Tabs */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('open')}
          className="cp-btn px-3 py-1.5 text-xs border"
          style={{
            backgroundColor: tab === 'open' ? 'var(--cp-sage-tint)' : 'var(--cp-surface)',
            borderColor: tab === 'open' ? 'var(--cp-sage)' : 'var(--cp-border)',
            color: tab === 'open' ? 'var(--cp-sage)' : 'var(--cp-text)',
          }}
        >
          Open Faults ({openFaults.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('heatmap')}
          className="cp-btn px-3 py-1.5 text-xs border flex items-center gap-1.5"
          style={{
            backgroundColor: tab === 'heatmap' ? 'var(--cp-sage-tint)' : 'var(--cp-surface)',
            borderColor: tab === 'heatmap' ? 'var(--cp-sage)' : 'var(--cp-border)',
            color: tab === 'heatmap' ? 'var(--cp-sage)' : 'var(--cp-text)',
          }}
        >
          <Flame size={13} />
          <span>Repeat Heatmap</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('fixed')}
          className="cp-btn px-3 py-1.5 text-xs border flex items-center gap-1.5"
          style={{
            backgroundColor: tab === 'fixed' ? 'var(--cp-sage-tint)' : 'var(--cp-surface)',
            borderColor: tab === 'fixed' ? 'var(--cp-sage)' : 'var(--cp-border)',
            color: tab === 'fixed' ? 'var(--cp-sage)' : 'var(--cp-text)',
          }}
        >
          <CheckCircle2 size={13} />
          <span>Fixed Log ({fixedFaults.length})</span>
        </button>
      </div>

      {tab === 'heatmap' ? (
        <div className="cp-card p-4 space-y-3">
          <h3 className="text-sm font-semibold">Block-Level Repeat Fault Heatmap</h3>
          <div className="space-y-3">
            {heatmap.map((h) => {
              const pct = Math.round((h.total_upvotes / maxHeat) * 100);
              return (
                <div key={h.block} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">{h.block}</span>
                    <span className="font-mono-num" style={{ color: 'var(--cp-muted)' }}>
                      {h.open_faults} open · {h.total_faults} total · {h.total_upvotes} upvotes
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--cp-surface-2)' }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: h.open_faults >= 2 ? 'var(--cp-clay)' : 'var(--cp-sage)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {(tab === 'open' ? openFaults : fixedFaults).map((f) => {
            const upvoted = myUpvotedIds.includes(f.id);
            return (
              <div key={f.id} className="cp-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-[11px] px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--cp-surface-2)' }}>
                      {f.asset_code}
                    </span>
                    <StatusPill tone={f.status === 'fixed' ? 'ok' : f.status === 'in_progress' ? 'warn' : 'err'}>
                      {f.status.replace('_', ' ')}
                    </StatusPill>
                    <StatusPill tone={f.severity === 'high' ? 'err' : f.severity === 'medium' ? 'warn' : 'neutral'}>
                      {f.severity}
                    </StatusPill>
                    <span className="text-[11px]" style={{ color: 'var(--cp-muted)' }}>
                      {f.block} · {f.location}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold">{f.title}</h3>
                  {f.description && <p className="text-xs" style={{ color: 'var(--cp-muted)' }}>{f.description}</p>}
                  {f.fix_notes && (
                    <p className="text-xs pt-1" style={{ color: 'var(--cp-sage)' }}>
                      <strong>Resolution Note:</strong> {f.fix_notes}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isAuthority && f.status !== 'fixed' && (
                    <button
                      type="button"
                      onClick={() => handleUpvote(f.id)}
                      className="cp-btn px-3 py-1.5 text-xs border flex items-center gap-1.5 font-mono-num"
                      style={{
                        backgroundColor: upvoted ? 'var(--cp-sage-tint)' : 'var(--cp-bg)',
                        borderColor: upvoted ? 'var(--cp-sage)' : 'var(--cp-border)',
                        color: upvoted ? 'var(--cp-sage)' : 'var(--cp-text)',
                      }}
                    >
                      <ArrowUp size={13} />
                      <span>+1 ({f.upvotes})</span>
                    </button>
                  )}

                  {isAuthority && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        value={fixNotesDraft[f.id] ?? f.fix_notes ?? ''}
                        onChange={(e) => setFixNotesDraft((d) => ({ ...d, [f.id]: e.target.value }))}
                        placeholder="Fix note..."
                        className="cp-input px-2.5 py-1 text-xs w-44"
                      />
                      <select
                        value={f.status}
                        onChange={(e) => handleStatusUpdate(f.id, e.target.value as 'reported' | 'in_progress' | 'fixed')}
                        className="cp-input px-2.5 py-1 text-xs"
                      >
                        <option value="reported">Reported</option>
                        <option value="in_progress">In Progress</option>
                        <option value="fixed">Fixed</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Scan Equipment Asset QR"
        hint="Scan the asset sticker on projectors, ACs, or lab PCs."
        presets={[
          { label: 'AST-PRJ-304 (Lab 304)', value: 'AST-PRJ-304|Block C|Lab 304' },
          { label: 'AST-AC-201 (LH 201)', value: 'AST-AC-201|Block B|Lecture Hall 201' },
          { label: 'AST-ELC-405 (Library)', value: 'AST-ELC-405|Central Library|Reading Room' },
        ]}
        onScan={handleAssetScan}
      />
    </div>
  );
}
