import { Hono } from 'hono';
import { type Env, uid } from '../types';

const library = new Hono<{ Bindings: Env }>();

// GET /api/library - books, waitlists, loans, PYQ/manuals
library.get('/', async (c) => {
  const roll = c.req.query('roll')?.trim();
  const [booksRes, resourcesRes, waitlistsRes, loansRes] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM library_books ORDER BY title ASC`).all(),
    c.env.DB.prepare(`SELECT * FROM library_resources ORDER BY downloads DESC, year DESC`).all(),
    c.env.DB.prepare(
      `SELECT w.*, b.title AS book_title, b.rack_code
       FROM library_waitlists w JOIN library_books b ON b.id = w.book_id
       ORDER BY w.created_at DESC`
    ).all(),
    c.env.DB.prepare(
      `SELECT l.*, b.title AS book_title, b.rack_code
       FROM library_loans l JOIN library_books b ON b.id = l.book_id
       WHERE l.returned_at IS NULL
       ORDER BY l.due_date ASC`
    ).all(),
  ]);

  const myLoans = roll
    ? (loansRes.results ?? []).filter((l: Record<string, unknown>) => l.student_roll === roll)
    : [];
  const myWaitlists = roll
    ? (waitlistsRes.results ?? []).filter((w: Record<string, unknown>) => w.student_roll === roll)
    : [];

  return c.json({
    books: booksRes.results ?? [],
    resources: resourcesRes.results ?? [],
    waitlists: waitlistsRes.results ?? [],
    loans: loansRes.results ?? [],
    myLoans,
    myWaitlists,
  });
});

// POST /api/library/waitlist - join waitlist for an unavailable book
library.post('/waitlist', async (c) => {
  const body = await c.req.json<{ book_id: string; student_roll: string; student_name: string }>();
  if (!body.book_id || !body.student_roll) {
    return c.json({ error: 'book_id and student_roll required' }, 400);
  }

  const existing = await c.env.DB.prepare(
    `SELECT id FROM library_waitlists WHERE book_id = ? AND student_roll = ? AND status = 'waiting'`
  ).bind(body.book_id, body.student_roll.trim()).first();

  if (existing) return c.json({ ok: true, already_joined: true });

  const id = uid('lw');
  await c.env.DB.prepare(
    `INSERT INTO library_waitlists (id, book_id, student_roll, student_name, status, created_at)
     VALUES (?, ?, ?, ?, 'waiting', datetime('now'))`
  ).bind(id, body.book_id, body.student_roll.trim(), (body.student_name || 'Student').trim()).run();

  return c.json({ ok: true, id }, 201);
});

// POST /api/library/issue - Authority issues a book copy
library.post('/issue', async (c) => {
  const body = await c.req.json<{ book_id: string; student_roll: string; student_name: string }>();
  const book = await c.env.DB.prepare(`SELECT * FROM library_books WHERE id = ?`).bind(body.book_id).first<{ available_copies: number }>();
  if (!book || book.available_copies < 1) {
    return c.json({ error: 'No copies available to issue' }, 400);
  }

  const id = uid('ll');
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE library_books SET available_copies = available_copies - 1 WHERE id = ?`).bind(body.book_id),
    c.env.DB.prepare(
      `INSERT INTO library_loans (id, book_id, student_roll, student_name, issued_at, due_date, fine_inr)
       VALUES (?, ?, ?, ?, date('now'), date('now', '+14 days'), 0)`
    ).bind(id, body.book_id, body.student_roll.trim(), (body.student_name || 'Student').trim()),
  ]);

  return c.json({ ok: true, id }, 201);
});

// POST /api/library/return - Authority marks a loan returned & notifies waitlist
library.post('/return', async (c) => {
  const { loan_id } = await c.req.json<{ loan_id: string }>();
  const loan = await c.env.DB.prepare(`SELECT * FROM library_loans WHERE id = ? AND returned_at IS NULL`).bind(loan_id).first<{ book_id: string }>();
  if (!loan) return c.json({ error: 'Active loan not found' }, 404);

  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE library_loans SET returned_at = date('now') WHERE id = ?`).bind(loan_id),
    c.env.DB.prepare(`UPDATE library_books SET available_copies = available_copies + 1 WHERE id = ?`).bind(loan.book_id),
    c.env.DB.prepare(`UPDATE library_waitlists SET status = 'notified' WHERE book_id = ? AND status = 'waiting'`).bind(loan.book_id),
  ]);

  return c.json({ ok: true });
});

// POST /api/library/books - Authority adds a new book to catalog
library.post('/books', async (c) => {
  const body = await c.req.json<{
    isbn?: string;
    title: string;
    author: string;
    subject: string;
    rack_code: string;
    total_copies: number;
  }>();
  if (!body.title?.trim() || !body.author?.trim() || !body.rack_code?.trim()) {
    return c.json({ error: 'title, author, and rack_code are required' }, 400);
  }
  const copies = Math.max(1, Math.floor(Number(body.total_copies) || 1));
  const id = uid('lb');
  await c.env.DB.prepare(
    `INSERT INTO library_books (id, isbn, title, author, subject, rack_code, total_copies, available_copies, next_return_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`
  ).bind(
    id,
    (body.isbn || `978-${Math.floor(1000000000 + Math.random() * 8999999999)}`).trim(),
    body.title.trim(),
    body.author.trim(),
    (body.subject || 'General').trim(),
    body.rack_code.trim().toUpperCase(),
    copies,
    copies
  ).run();
  const book = await c.env.DB.prepare(`SELECT * FROM library_books WHERE id = ?`).bind(id).first();
  return c.json({ ok: true, book }, 201);
});

// POST /api/library/resources - Authority adds a new PYQ / Lab Manual / Syllabus
library.post('/resources', async (c) => {
  const body = await c.req.json<{
    title: string;
    resource_type: 'PYQ' | 'Lab Manual' | 'Syllabus';
    department: string;
    semester: number;
    year: number;
    file_ref?: string;
  }>();
  if (!body.title?.trim() || !body.department?.trim()) {
    return c.json({ error: 'title and department are required' }, 400);
  }
  const id = uid('lr');
  const safeName = body.title.trim().replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 32);
  const fileRef = (body.file_ref || `${safeName}_${body.year || 2026}.txt`).trim();
  await c.env.DB.prepare(
    `INSERT INTO library_resources (id, title, resource_type, department, semester, year, file_ref, downloads)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
  ).bind(
    id,
    body.title.trim(),
    body.resource_type || 'PYQ',
    body.department.trim().toUpperCase(),
    Math.max(1, Math.min(8, Number(body.semester) || 4)),
    Number(body.year) || 2026,
    fileRef
  ).run();
  const resource = await c.env.DB.prepare(`SELECT * FROM library_resources WHERE id = ?`).bind(id).first();
  return c.json({ ok: true, resource }, 201);
});

// POST /api/library/resources/:id/download - increment download count
library.post('/resources/:id/download', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare(`UPDATE library_resources SET downloads = downloads + 1 WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

// GET /api/library/resources/:id/file - serve generated downloadable summary stub & increment counter
library.get('/resources/:id/file', async (c) => {
  const id = c.req.param('id');
  const res = await c.env.DB.prepare(`SELECT * FROM library_resources WHERE id = ?`).bind(id).first<{
    id: string;
    title: string;
    resource_type: string;
    department: string;
    semester: number;
    year: number;
    file_ref: string;
    downloads: number;
  }>();
  if (!res) return c.json({ error: 'Resource not found' }, 404);

  await c.env.DB.prepare(`UPDATE library_resources SET downloads = downloads + 1 WHERE id = ?`).bind(id).run();

  const filename = res.file_ref.endsWith('.txt') ? res.file_ref : `${res.file_ref.replace(/\.pdf$/i, '')}.txt`;
  const content = [
    '========================================',
    '  CampusPulse Central Library Archive',
    '========================================',
    `Title:       ${res.title}`,
    `Type:        ${res.resource_type}`,
    `Department:  ${res.department}`,
    `Semester:    ${res.semester}`,
    `Year:        ${res.year}`,
    `Reference:   ${res.file_ref}`,
    `Downloads:   ${res.downloads + 1}`,
    '',
    'Note: This is a downloadable archive stub generated from',
    'Cloudflare D1 for local/demo verification. Replace with',
    'R2-hosted PDF bytes in production.',
    '',
    '--- Sample Outline / Topics Covered ---',
    '1. Core concepts, definitions & previous exam weightage',
    '2. Short-answer review checklist (Part A)',
    '3. Long-answer & numerical problems (Part B)',
    '4. Recommended textbook rack reference',
  ].join('\n');

  return new Response(content, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
});

export default library;
