import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BookOpen, Download, FileText, Plus, Search, X } from 'lucide-react';
import { apiFetch } from '../../shared/api';
import { StatusPill } from '../../shared/StatusPill';
import { useToast } from '../../shared/ToastChime';
import { type AppRole, type StudentProfile } from '../../shared/types';
import { LibraryQueuePanel } from './LibraryQueuePanel';

interface Book {
  id: string;
  isbn: string;
  title: string;
  author: string;
  subject: string;
  rack_code: string;
  total_copies: number;
  available_copies: number;
  next_return_date: string | null;
}

interface Loan {
  id: string;
  book_id: string;
  book_title: string;
  rack_code: string;
  student_roll: string;
  student_name: string;
  issued_at: string;
  due_date: string;
  fine_inr: number;
}

interface Waitlist {
  id: string;
  book_id: string;
  book_title: string;
  student_roll: string;
  status: string;
}

interface Resource {
  id: string;
  title: string;
  resource_type: string;
  department: string;
  semester: number;
  year: number;
  file_ref: string;
  downloads: number;
}

export function LibraryApp({ role, profile }: { role: AppRole; profile: StudentProfile }) {
  const { notify } = useToast();
  const isAuthority = role === 'auth_library';

  const [books, setBooks] = useState<Book[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [myLoans, setMyLoans] = useState<Loan[]>([]);
  const [waitlists, setWaitlists] = useState<Waitlist[]>([]);
  const [myWaitlists, setMyWaitlists] = useState<Waitlist[]>([]);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'catalog' | 'pyqs' | 'loans'>('catalog');

  // Authority issue form
  const [issueBookId, setIssueBookId] = useState('');
  const [issueRoll, setIssueRoll] = useState('CSE-2026-042');
  const [issueName, setIssueName] = useState('');

  // Authority Add Book / PYQ modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addMode, setAddMode] = useState<'book' | 'pyq'>('book');
  const addDialogRef = useRef<HTMLDialogElement>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newAuthor, setNewAuthor] = useState('');
  const [newSubject, setNewSubject] = useState('Computer Science');
  const [newRack, setNewRack] = useState('R-CS-15');
  const [newCopies, setNewCopies] = useState(3);

  const [resTitle, setResTitle] = useState('');
  const [resType, setResType] = useState<'PYQ' | 'Lab Manual' | 'Syllabus'>('PYQ');
  const [resDept, setResDept] = useState('CSE');
  const [resSem, setResSem] = useState(5);
  const [resYear, setResYear] = useState(2026);

  useEffect(() => {
    const el = addDialogRef.current;
    if (!el) return;
    if (addModalOpen && !el.open) el.showModal();
    if (!addModalOpen && el.open) el.close();
  }, [addModalOpen]);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{
        books: Book[];
        resources: Resource[];
        loans: Loan[];
        myLoans: Loan[];
        waitlists: Waitlist[];
        myWaitlists: Waitlist[];
      }>(`/api/library?roll=${encodeURIComponent(profile.roll)}`);
      setBooks(res.books);
      setResources(res.resources);
      setLoans(res.loans);
      setMyLoans(res.myLoans);
      setWaitlists(res.waitlists);
      setMyWaitlists(res.myWaitlists);
      if (!issueBookId && res.books.length > 0) setIssueBookId(res.books[0].id);
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  }, [profile.roll, issueBookId, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleWaitlist = async (bookId: string) => {
    try {
      const res = await apiFetch<{ already_joined?: boolean }>('/api/library/waitlist', {
        method: 'POST',
        body: JSON.stringify({ book_id: bookId, student_roll: profile.roll, student_name: profile.name }),
      });
      notify(res.already_joined ? 'Already on waitlist' : 'Added to waitlist — we will alert you on return', 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleDownloadResource = async (r: Resource) => {
    try {
      const resp = await fetch(`/api/library/resources/${r.id}/file`);
      if (!resp.ok) throw new Error('Download failed');
      const blob = await resp.blob();
      const filename = r.file_ref.endsWith('.txt') ? r.file_ref : `${r.file_ref.replace(/\.pdf$/i, '')}.txt`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify(`Downloaded ${filename}`, 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/library/issue', {
        method: 'POST',
        body: JSON.stringify({
          book_id: issueBookId,
          student_roll: issueRoll,
          student_name: issueName.trim() || 'Student',
        }),
      });
      setIssueName('');
      notify(`Issued book to ${issueRoll}`, 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newAuthor.trim() || !newRack.trim()) return;
    try {
      await apiFetch('/api/library/books', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle,
          author: newAuthor,
          subject: newSubject,
          rack_code: newRack,
          total_copies: newCopies,
        }),
      });
      setNewTitle('');
      setNewAuthor('');
      setAddModalOpen(false);
      notify('Book added to catalog', 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resTitle.trim()) return;
    try {
      await apiFetch('/api/library/resources', {
        method: 'POST',
        body: JSON.stringify({
          title: resTitle,
          resource_type: resType,
          department: resDept,
          semester: resSem,
          year: resYear,
        }),
      });
      setResTitle('');
      setAddModalOpen(false);
      notify(`${resType} added to archive`, 'success');
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleReturn = async (loanId: string) => {
    try {
      await apiFetch('/api/library/return', {
        method: 'POST',
        body: JSON.stringify({ loan_id: loanId }),
      });
      notify('Book returned & waitlist notified', 'success', true);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const filteredBooks = books.filter(
    (b) =>
      !query.trim() ||
      b.title.toLowerCase().includes(query.toLowerCase()) ||
      b.author.toLowerCase().includes(query.toLowerCase()) ||
      b.rack_code.toLowerCase().includes(query.toLowerCase())
  );

  const filteredResources = resources.filter(
    (r) =>
      !query.trim() ||
      r.title.toLowerCase().includes(query.toLowerCase()) ||
      r.department.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Central Library &amp; PYQs</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
            Live rack codes, return waitlists, due-date tracker &amp; past-year question papers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search books, rack codes, PYQs..."
              className="cp-input w-full pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          {isAuthority && (
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="cp-btn cp-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus size={14} strokeWidth={1.6} />
              <span>Add Book / PYQ</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Library Desk Queue Token Panel (Student & Authority) */}
      <LibraryQueuePanel isAuthority={isAuthority} profile={profile} />

      {/* Waitlist Notified Banner */}
      {!isAuthority && myWaitlists.some((w) => w.status === 'notified') && (
        <div
          className="cp-card p-3 flex items-center gap-2 text-xs"
          style={{ backgroundColor: 'var(--cp-ok-bg)', borderColor: 'var(--cp-sage)', color: 'var(--cp-ok-text)' }}
        >
          <Bell size={15} />
          <span>
            <strong>Waitlist Alert:</strong>{' '}
            {myWaitlists
              .filter((w) => w.status === 'notified')
              .map((w) => w.book_title)
              .join(', ')}{' '}
            just got returned and is available at the issue desk!
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2">
        {[
          { id: 'catalog', label: `Book Catalog (${books.length})` },
          { id: 'pyqs', label: `PYQs & Lab Manuals (${resources.length})` },
          { id: 'loans', label: isAuthority ? `Active Loans & Returns (${loans.length})` : `My Issued Books (${myLoans.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as 'catalog' | 'pyqs' | 'loans')}
            className="cp-btn px-3 py-1.5 text-xs border"
            style={{
              backgroundColor: tab === t.id ? 'var(--cp-sage-tint)' : 'var(--cp-surface)',
              borderColor: tab === t.id ? 'var(--cp-sage)' : 'var(--cp-border)',
              color: tab === t.id ? 'var(--cp-sage)' : 'var(--cp-text)',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Authority Issue Bar */}
      {isAuthority && (
        <form onSubmit={handleIssue} className="cp-card p-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>
              Issue Book Copy
            </label>
            <select
              value={issueBookId}
              onChange={(e) => setIssueBookId(e.target.value)}
              className="cp-input w-full px-3 py-1.5 text-xs"
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  [{b.rack_code}] {b.title} ({b.available_copies} avail)
                </option>
              ))}
            </select>
          </div>
          <div className="w-36">
            <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>
              Student Roll
            </label>
            <input
              value={issueRoll}
              onChange={(e) => setIssueRoll(e.target.value)}
              className="cp-input w-full px-3 py-1.5 text-xs font-mono-num"
            />
          </div>
          <div className="w-40">
            <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>
              Student Name (opt.)
            </label>
            <input
              value={issueName}
              onChange={(e) => setIssueName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
              className="cp-input w-full px-3 py-1.5 text-xs"
            />
          </div>
          <button type="submit" className="cp-btn cp-btn-primary px-4 py-1.5 text-xs">
            Issue (14 Days)
          </button>
        </form>
      )}

      {tab === 'catalog' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredBooks.map((b) => {
            const avail = b.available_copies > 0;
            const onWaitlist = myWaitlists.some((w) => w.book_id === b.id);
            return (
              <div key={b.id} className="cp-card p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded"
                      style={{ backgroundColor: 'var(--cp-surface-2)', color: 'var(--cp-text)' }}
                    >
                      Rack {b.rack_code}
                    </span>
                    <StatusPill tone={avail ? 'ok' : 'warn'}>
                      {avail ? `${b.available_copies}/${b.total_copies} Avail` : '0 Avail'}
                    </StatusPill>
                  </div>
                  <h3 className="text-sm font-semibold mt-2 leading-snug">{b.title}</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>{b.author}</p>
                </div>

                <div className="pt-2 border-t flex items-center justify-between gap-2 text-xs" style={{ borderColor: 'var(--cp-border)' }}>
                  <span style={{ color: 'var(--cp-muted)' }}>{b.subject}</span>
                  {!avail && !isAuthority && (
                    <button
                      type="button"
                      disabled={onWaitlist}
                      onClick={() => handleWaitlist(b.id)}
                      className="cp-btn cp-btn-secondary px-2.5 py-1 text-[11px] flex items-center gap-1"
                    >
                      <Bell size={12} />
                      <span>{onWaitlist ? 'Waitlisted' : 'Notify Me'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'pyqs' && (
        <div className="grid sm:grid-cols-2 gap-3">
          {filteredResources.map((r) => (
            <div key={r.id} className="cp-card p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <StatusPill tone="neutral">{r.resource_type}</StatusPill>
                  <span className="font-mono-num text-[11px]" style={{ color: 'var(--cp-muted)' }}>
                    {r.department} · Sem {r.semester} · {r.year}
                  </span>
                </div>
                <h3 className="text-sm font-semibold mt-1.5 truncate">{r.title}</h3>
                <p className="font-mono-num text-[11px] mt-0.5" style={{ color: 'var(--cp-muted)' }}>
                  {r.file_ref} · {r.downloads} downloads
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDownloadResource(r)}
                className="cp-btn cp-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 shrink-0"
              >
                <Download size={14} />
                <span>File</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'loans' && (
        <div className="space-y-3">
          <div className="cp-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b" style={{ borderColor: 'var(--cp-border)', color: 'var(--cp-muted)' }}>
                    <th className="py-2.5 px-4 font-medium">Book</th>
                    <th className="py-2.5 px-4 font-medium">Roll</th>
                    <th className="py-2.5 px-4 font-medium">Due Date</th>
                    <th className="py-2.5 px-4 font-medium">Fine</th>
                    {isAuthority && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {(isAuthority ? loans : myLoans).map((l) => (
                    <tr key={l.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--cp-border)' }}>
                      <td className="py-2.5 px-4 font-medium">
                        {l.book_title}{' '}
                        <span className="font-mono-num text-[11px]" style={{ color: 'var(--cp-muted)' }}>
                          ({l.rack_code})
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono-num">{l.student_roll}</td>
                      <td className="py-2.5 px-4 font-mono-num">{l.due_date}</td>
                      <td className="py-2.5 px-4 font-mono-num">
                        <StatusPill tone={l.fine_inr > 0 ? 'err' : 'ok'}>₹{l.fine_inr}</StatusPill>
                      </td>
                      {isAuthority && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleReturn(l.id)}
                            className="cp-btn cp-btn-primary px-2.5 py-1 text-[11px]"
                          >
                            Mark Returned
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {(isAuthority ? loans : myLoans).length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center" style={{ color: 'var(--cp-muted)' }}>
                        No active issued books.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {isAuthority && waitlists.length > 0 && (
            <div className="cp-card p-4 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--cp-muted)' }}>
                <BookOpen size={14} />
                <span>Active Waitlist Queue ({waitlists.length})</span>
              </h3>
              <div className="grid sm:grid-cols-2 gap-2 text-xs">
                {waitlists.map((w) => (
                  <div key={w.id} className="p-2.5 rounded-lg border flex items-center justify-between" style={{ borderColor: 'var(--cp-border)' }}>
                    <div>
                      <div className="font-medium">{w.book_title}</div>
                      <div className="font-mono-num text-[11px]" style={{ color: 'var(--cp-muted)' }}>{w.student_roll}</div>
                    </div>
                    <StatusPill tone={w.status === 'notified' ? 'ok' : 'warn'}>{w.status}</StatusPill>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'pyqs' && filteredResources.length === 0 && (
        <div className="cp-card p-6 text-center text-xs" style={{ color: 'var(--cp-muted)' }}>
          <FileText size={20} className="mx-auto mb-1 opacity-50" />
          No matching PYQs or lab manuals found.
        </div>
      )}

      {/* Authority Add Book / PYQ Modal */}
      <dialog
        ref={addDialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setAddModalOpen(false);
        }}
        onClick={(e) => {
          if (e.target === addDialogRef.current) setAddModalOpen(false);
        }}
        className="cp-card p-0 m-auto max-w-md w-[94vw] text-left"
        style={{ color: 'var(--cp-text)' }}
      >
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">Add Catalog Item</h3>
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="p-1.5 rounded-lg cursor-pointer"
              style={{ backgroundColor: 'var(--cp-surface-2)' }}
              aria-label="Close modal"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(['book', 'pyq'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setAddMode(m)}
                className="cp-btn py-1.5 text-xs border"
                style={{
                  backgroundColor: addMode === m ? 'var(--cp-sage-tint)' : 'var(--cp-bg)',
                  borderColor: addMode === m ? 'var(--cp-sage)' : 'var(--cp-border)',
                  color: addMode === m ? 'var(--cp-sage)' : 'var(--cp-text)',
                }}
              >
                {m === 'book' ? 'New Book' : 'New PYQ / Manual'}
              </button>
            ))}
          </div>

          {addMode === 'book' ? (
            <form onSubmit={handleAddBook} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Book Title</label>
                <input required value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="e.g. Computer Networks" className="cp-input w-full px-3 py-1.5" />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Author(s)</label>
                <input required value={newAuthor} onChange={(e) => setNewAuthor(e.target.value)} placeholder="e.g. Tanenbaum, Wetherall" className="cp-input w-full px-3 py-1.5" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Subject</label>
                  <input value={newSubject} onChange={(e) => setNewSubject(e.target.value)} className="cp-input w-full px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Rack Code</label>
                  <input required value={newRack} onChange={(e) => setNewRack(e.target.value)} className="cp-input w-full px-2.5 py-1.5 font-mono-num" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Copies</label>
                  <input type="number" min={1} max={50} value={newCopies} onChange={(e) => setNewCopies(Number(e.target.value))} className="cp-input w-full px-2.5 py-1.5 font-mono-num" />
                </div>
              </div>
              <button type="submit" className="cp-btn cp-btn-primary w-full py-2 text-xs">
                Save Book to D1
              </button>
            </form>
          ) : (
            <form onSubmit={handleAddResource} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Resource Title</label>
                <input required value={resTitle} onChange={(e) => setResTitle(e.target.value)} placeholder="e.g. CS501 Compilers Mid-Sem PYQ" className="cp-input w-full px-3 py-1.5" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Type</label>
                  <select value={resType} onChange={(e) => setResType(e.target.value as 'PYQ' | 'Lab Manual' | 'Syllabus')} className="cp-input w-full px-2.5 py-1.5">
                    <option value="PYQ">PYQ</option>
                    <option value="Lab Manual">Lab Manual</option>
                    <option value="Syllabus">Syllabus</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Department</label>
                  <input value={resDept} onChange={(e) => setResDept(e.target.value)} className="cp-input w-full px-2.5 py-1.5 font-mono-num" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Semester</label>
                  <input type="number" min={1} max={8} value={resSem} onChange={(e) => setResSem(Number(e.target.value))} className="cp-input w-full px-2.5 py-1.5 font-mono-num" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--cp-muted)' }}>Year</label>
                  <input type="number" min={2018} max={2030} value={resYear} onChange={(e) => setResYear(Number(e.target.value))} className="cp-input w-full px-2.5 py-1.5 font-mono-num" />
                </div>
              </div>
              <button type="submit" className="cp-btn cp-btn-primary w-full py-2 text-xs">
                Publish Resource to D1
              </button>
            </form>
          )}
        </div>
      </dialog>
    </div>
  );
}
