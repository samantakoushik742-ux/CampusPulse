-- CampusPulse D1 Schema (SQLite)
-- All tables prefixed by domain for clean isolation

-- ==========================================
-- 1. QUEUES (Aadhaar Seva Kendra style tokens)
-- ==========================================
CREATE TABLE IF NOT EXISTS queues_counters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  location TEXT NOT NULL,
  prefix TEXT NOT NULL,
  current_token TEXT NOT NULL DEFAULT '000',
  last_issued INTEGER NOT NULL DEFAULT 0,
  avg_service_mins INTEGER NOT NULL DEFAULT 4,
  status TEXT NOT NULL DEFAULT 'open', -- open | paused | closed
  qr_code TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS queues_tokens (
  id TEXT PRIMARY KEY,
  counter_id TEXT NOT NULL,
  token_number TEXT NOT NULL,
  student_roll TEXT NOT NULL,
  student_name TEXT NOT NULL,
  purpose TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal', -- normal | pwd | urgent
  status TEXT NOT NULL DEFAULT 'waiting', -- waiting | called | checked_in | serving | completed | cancelled | expired
  token_date TEXT NOT NULL,
  booked_at TEXT NOT NULL,
  checked_in_at TEXT,
  served_at TEXT,
  completed_at TEXT,
  FOREIGN KEY (counter_id) REFERENCES queues_counters(id)
);

CREATE INDEX IF NOT EXISTS idx_queues_tokens_counter ON queues_tokens(counter_id, status, token_date);
CREATE INDEX IF NOT EXISTS idx_queues_tokens_roll ON queues_tokens(student_roll, token_date);

-- ==========================================
-- 2. CANTEEN (Live menu, crowd, split tokens)
-- ==========================================
CREATE TABLE IF NOT EXISTS canteen_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL, -- Breakfast | Lunch | Snacks | Beverages
  price_inr INTEGER NOT NULL,
  prep_mins INTEGER NOT NULL,
  is_veg INTEGER NOT NULL DEFAULT 1,
  is_available INTEGER NOT NULL DEFAULT 1,
  is_low_stock INTEGER NOT NULL DEFAULT 0,
  is_sold_out INTEGER NOT NULL DEFAULT 0,
  stock_qty INTEGER NOT NULL DEFAULT 25,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS canteen_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS canteen_orders (
  id TEXT PRIMARY KEY,
  token_code TEXT NOT NULL,
  student_roll TEXT NOT NULL,
  student_name TEXT NOT NULL,
  is_group_order INTEGER NOT NULL DEFAULT 0,
  group_members TEXT NOT NULL DEFAULT '',
  items_json TEXT NOT NULL,
  total_inr INTEGER NOT NULL,
  split_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'preparing', -- preparing | ready | picked_up | cancelled
  created_at TEXT NOT NULL
);

-- ==========================================
-- 3. LIBRARY (Catalog, waitlists, PYQs, loans)
-- ==========================================
CREATE TABLE IF NOT EXISTS library_books (
  id TEXT PRIMARY KEY,
  isbn TEXT NOT NULL,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  subject TEXT NOT NULL,
  rack_code TEXT NOT NULL,
  total_copies INTEGER NOT NULL,
  available_copies INTEGER NOT NULL,
  next_return_date TEXT
);

CREATE TABLE IF NOT EXISTS library_waitlists (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  student_roll TEXT NOT NULL,
  student_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting', -- waiting | notified | fulfilled
  created_at TEXT NOT NULL,
  FOREIGN KEY (book_id) REFERENCES library_books(id)
);

CREATE TABLE IF NOT EXISTS library_loans (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  student_roll TEXT NOT NULL,
  student_name TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  due_date TEXT NOT NULL,
  returned_at TEXT,
  fine_inr INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (book_id) REFERENCES library_books(id)
);

CREATE TABLE IF NOT EXISTS library_resources (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  resource_type TEXT NOT NULL, -- PYQ | Lab Manual | Syllabus
  department TEXT NOT NULL,
  semester INTEGER NOT NULL,
  year INTEGER NOT NULL,
  file_ref TEXT NOT NULL,
  downloads INTEGER NOT NULL DEFAULT 0
);

-- ==========================================
-- 4. ACCOUNTS & SCHOLARSHIPS
-- ==========================================
CREATE TABLE IF NOT EXISTS accounts_counters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  window_no TEXT NOT NULL,
  purpose_type TEXT NOT NULL,
  current_token TEXT NOT NULL DEFAULT '000',
  last_issued INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open', -- open | lunch | closed
  avg_mins INTEGER NOT NULL DEFAULT 6,
  checklist_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts_tokens (
  id TEXT PRIMARY KEY,
  counter_id TEXT NOT NULL,
  token_number TEXT NOT NULL,
  student_roll TEXT NOT NULL,
  student_name TEXT NOT NULL,
  checklist_done INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'waiting', -- waiting | called | completed | cancelled | expired
  token_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (counter_id) REFERENCES accounts_counters(id)
);

CREATE TABLE IF NOT EXISTS accounts_scholarships (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  category TEXT NOT NULL,
  amount_inr INTEGER NOT NULL,
  deadline TEXT NOT NULL,
  eligibility_summary TEXT NOT NULL,
  docs_required TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts_scholarship_apps (
  id TEXT PRIMARY KEY,
  scholarship_id TEXT NOT NULL,
  student_roll TEXT NOT NULL,
  student_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Submitted', -- Draft | Submitted | Under Verification | Sanctioned | Disbursed | Action Needed
  remarks TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (scholarship_id) REFERENCES accounts_scholarships(id)
);

-- ==========================================
-- 5. MAINTENANCE (Faults, +1 upvotes, heatmap)
-- ==========================================
CREATE TABLE IF NOT EXISTS maintenance_faults (
  id TEXT PRIMARY KEY,
  asset_code TEXT NOT NULL,
  location TEXT NOT NULL,
  block TEXT NOT NULL,
  category TEXT NOT NULL, -- Electrical | Plumbing | IT/Projector | Furniture | HVAC
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium', -- low | medium | high
  status TEXT NOT NULL DEFAULT 'reported', -- reported | in_progress | fixed
  upvotes INTEGER NOT NULL DEFAULT 1,
  reported_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  fixed_at TEXT,
  fix_notes TEXT
);

CREATE TABLE IF NOT EXISTS maintenance_upvotes (
  fault_id TEXT NOT NULL,
  student_roll TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (fault_id, student_roll),
  FOREIGN KEY (fault_id) REFERENCES maintenance_faults(id)
);

-- ==========================================
-- 6. FACULTY (Cabin status, expiry, 1-line queries)
-- ==========================================
CREATE TABLE IF NOT EXISTS faculty_members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  designation TEXT NOT NULL,
  problem_domain TEXT NOT NULL,
  cabin_no TEXT NOT NULL,
  building TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available', -- available | in_class | busy | away
  status_note TEXT NOT NULL DEFAULT '',
  status_expires_at TEXT,
  office_hours TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS faculty_queries (
  id TEXT PRIMARY KEY,
  faculty_id TEXT NOT NULL,
  student_roll TEXT NOT NULL,
  student_name TEXT NOT NULL,
  message TEXT NOT NULL,
  reply TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open', -- open | replied
  created_at TEXT NOT NULL,
  FOREIGN KEY (faculty_id) REFERENCES faculty_members(id)
);

-- ==========================================
-- 7. EVENTS, FLASH ALERTS & LOST AND FOUND
-- ==========================================
CREATE TABLE IF NOT EXISTS events_list (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  organizer TEXT NOT NULL,
  category TEXT NOT NULL, -- Tech | Cultural | Workshop | Placement | Sports
  venue TEXT NOT NULL,
  event_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  registered_count INTEGER NOT NULL DEFAULT 0,
  qr_secret TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events_registrations (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  student_roll TEXT NOT NULL,
  student_name TEXT NOT NULL,
  checked_in INTEGER NOT NULL DEFAULT 0,
  checked_in_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(event_id, student_roll),
  FOREIGN KEY (event_id) REFERENCES events_list(id)
);

CREATE TABLE IF NOT EXISTS events_alerts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info', -- info | urgent | deadline
  is_archived INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events_lost_found (
  id TEXT PRIMARY KEY,
  item_name TEXT NOT NULL,
  item_type TEXT NOT NULL, -- lost | found
  location TEXT NOT NULL,
  description TEXT NOT NULL,
  contact_roll TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open | claimed
  created_at TEXT NOT NULL
);
