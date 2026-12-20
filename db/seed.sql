-- CampusPulse Realistic Indian College Seed Data
-- Safe to re-run (INSERT OR REPLACE)

-- ==========================================
-- 1. QUEUES (Aligned strictly with active CampusPulse departments)
-- ==========================================
DELETE FROM queues_tokens WHERE counter_id IN ('qc-admin', 'qc-idcard', 'qc-hostel') OR id IN ('qt-105', 'qt-106');
DELETE FROM queues_counters WHERE id IN ('qc-admin', 'qc-idcard', 'qc-hostel');

INSERT OR REPLACE INTO queues_counters (id, name, department, location, prefix, current_token, last_issued, avg_service_mins, status, qr_code) VALUES
('qc-accounts', 'Accounts & Scholarships', 'Accounts & Aid', 'Admin Wing · Window W-03', 'S', 'S-014', 16, 5, 'open', 'CP-DESK:qc-accounts'),
('qc-exam', 'Exam Cell Verification', 'Accounts & Exams', 'Admin Wing · Window W-02', 'E', 'E-022', 24, 3, 'open', 'CP-DESK:qc-exam'),
('qc-library', 'Library Desk', 'Central Library', 'Library Block · Issue Counter', 'L', 'L-008', 11, 4, 'open', 'CP-DESK:qc-library'),
('qc-canteen', 'Canteen Pickup', 'Campus Canteen', 'Main Canteen · Counter 1', 'C', 'C-041', 42, 2, 'open', 'CP-DESK:qc-canteen');

INSERT OR REPLACE INTO queues_tokens (id, counter_id, token_number, student_roll, student_name, purpose, priority, status, token_date, booked_at, checked_in_at, served_at, completed_at) VALUES
('qt-201', 'qc-accounts', 'S-014', 'ECE-2025-019', 'Riya Nair', 'AICTE Pragati Sanction Letter', 'normal', 'serving', date('now'), datetime('now', '-18 minutes'), datetime('now', '-10 minutes'), datetime('now', '-3 minutes'), NULL),
('qt-202', 'qc-accounts', 'S-015', 'CSE-2026-042', 'Aarav Sharma', 'State Scholarship Grade Card Verification', 'normal', 'checked_in', date('now'), datetime('now', '-14 minutes'), datetime('now', '-4 minutes'), NULL, NULL),
('qt-203', 'qc-accounts', 'S-016', 'ME-2025-088', 'Kabir Verma', 'Semester Fee Receipt Stamp', 'normal', 'waiting', date('now'), datetime('now', '-9 minutes'), NULL, NULL, NULL),
('qt-204', 'qc-exam', 'E-022', 'CSE-2024-103', 'Rohan Kulkarni', 'Transcript Attestation', 'normal', 'serving', date('now'), datetime('now', '-22 minutes'), datetime('now', '-9 minutes'), datetime('now', '-2 minutes'), NULL),
('qt-205', 'qc-exam', 'E-023', 'EEE-2026-054', 'Meera Krishnan', 'Revaluation Form Receipt', 'normal', 'checked_in', date('now'), datetime('now', '-11 minutes'), datetime('now', '-3 minutes'), NULL, NULL),
('qt-206', 'qc-exam', 'E-024', 'IT-2027-011', 'Ananya Iyer', 'Exam Hall Ticket Correction', 'pwd', 'waiting', date('now'), datetime('now', '-7 minutes'), NULL, NULL, NULL),
('qt-207', 'qc-library', 'L-008', 'ME-2025-088', 'Kabir Verma', 'Book Issue', 'normal', 'serving', date('now'), datetime('now', '-12 minutes'), datetime('now', '-6 minutes'), datetime('now', '-2 minutes'), NULL),
('qt-208', 'qc-library', 'L-009', 'CSE-2026-042', 'Aarav Sharma', 'Book Issue', 'normal', 'waiting', date('now'), datetime('now', '-8 minutes'), NULL, NULL, NULL),
('qt-211', 'qc-library', 'L-010', 'ECE-2025-019', 'Riya Nair', 'Book Return', 'normal', 'waiting', date('now'), datetime('now', '-6 minutes'), NULL, NULL, NULL),
('qt-212', 'qc-library', 'L-011', 'IT-2027-011', 'Ananya Iyer', 'Re-issue / Fine', 'normal', 'waiting', date('now'), datetime('now', '-4 minutes'), NULL, NULL, NULL),
('qt-209', 'qc-canteen', 'C-041', 'CSE-2026-042', 'Aarav Sharma', 'Group Order Pickup (2× Dosa, 3× Coffee)', 'normal', 'serving', date('now'), datetime('now', '-8 minutes'), datetime('now', '-4 minutes'), datetime('now', '-1 minutes'), NULL),
('qt-210', 'qc-canteen', 'C-042', 'ECE-2025-019', 'Riya Nair', 'Rajma Chawal + Adrak Chai Pickup', 'normal', 'checked_in', date('now'), datetime('now', '-4 minutes'), datetime('now', '-1 minutes'), NULL, NULL);

-- ==========================================
-- 2. CANTEEN
-- ==========================================
INSERT OR REPLACE INTO canteen_items (id, name, category, price_inr, prep_mins, is_veg, is_available, is_low_stock, is_sold_out, stock_qty, updated_at) VALUES
('ci-dosa', 'Masala Dosa + Sambar', 'Breakfast', 45, 6, 1, 1, 0, 0, 32, datetime('now')),
('ci-poha', 'Indori Poha + Sev', 'Breakfast', 30, 3, 1, 1, 1, 0, 6, datetime('now')),
('ci-thali', 'Mini North Indian Thali', 'Lunch', 85, 8, 1, 1, 0, 0, 40, datetime('now')),
('ci-rajma', 'Rajma Chawal Bowl', 'Lunch', 70, 5, 1, 1, 0, 0, 28, datetime('now')),
('ci-paneer', 'Paneer Kathi Roll', 'Snacks', 65, 7, 1, 1, 1, 0, 5, datetime('now')),
('ci-samosa', 'Punjabi Samosa (2 pcs)', 'Snacks', 25, 2, 1, 1, 0, 0, 45, datetime('now')),
('ci-maggi', 'Veg Masala Maggi', 'Snacks', 40, 6, 1, 0, 0, 1, 0, datetime('now')),
('ci-chai', 'Adrak Masala Chai', 'Beverages', 15, 2, 1, 1, 0, 0, 80, datetime('now')),
('ci-coffee', 'South Indian Filter Coffee', 'Beverages', 25, 3, 1, 1, 0, 0, 50, datetime('now')),
('ci-lassi', 'Sweet Punjabi Lassi', 'Beverages', 40, 2, 1, 1, 1, 0, 4, datetime('now'));

INSERT OR REPLACE INTO canteen_meta (key, value, updated_at) VALUES
('crowd_level', 'moderate', datetime('now')),
('active_diners', '46', datetime('now')),
('wait_mins', '9', datetime('now'));

INSERT OR REPLACE INTO canteen_orders (id, token_code, student_roll, student_name, is_group_order, group_members, items_json, total_inr, split_count, status, created_at) VALUES
('co-301', 'C-41', 'CSE-2026-042', 'Aarav Sharma', 1, 'CSE-2026-042, CSE-2026-019, CSE-2026-051', '[{"id":"ci-dosa","name":"Masala Dosa + Sambar","qty":2,"price":45},{"id":"ci-coffee","name":"South Indian Filter Coffee","qty":3,"price":25}]', 165, 3, 'ready', datetime('now', '-6 minutes')),
('co-302', 'C-42', 'ECE-2025-019', 'Riya Nair', 0, '', '[{"id":"ci-rajma","name":"Rajma Chawal Bowl","qty":1,"price":70},{"id":"ci-chai","name":"Adrak Masala Chai","qty":1,"price":15}]', 85, 1, 'preparing', datetime('now', '-3 minutes'));

-- ==========================================
-- 3. LIBRARY
-- ==========================================
INSERT OR REPLACE INTO library_books (id, isbn, title, author, subject, rack_code, total_copies, available_copies, next_return_date) VALUES
('lb-clrs', '978-0262046305', 'Introduction to Algorithms (4th Ed.)', 'Cormen, Leiserson, Rivest, Stein', 'Computer Science', 'R-CS-04', 8, 2, NULL),
('lb-os', '978-1119800361', 'Operating System Concepts (10th Ed.)', 'Silberschatz, Galvin, Gagne', 'Computer Science', 'R-CS-07', 6, 0, date('now', '+2 days')),
('lb-dbms', '978-0078022159', 'Database System Concepts', 'Korth, Sudarshan', 'Computer Science', 'R-CS-09', 5, 1, NULL),
('lb-signals', '978-0138147570', 'Signals and Systems', 'Alan V. Oppenheim', 'Electronics', 'R-EC-02', 4, 0, date('now', '+1 days')),
('lb-thermo', '978-1260565843', 'Thermodynamics: An Engineering Approach', 'Yunus A. Cengel', 'Mechanical', 'R-ME-05', 7, 4, NULL),
('lb-ddia', '978-1449373320', 'Designing Data-Intensive Applications', 'Martin Kleppmann', 'Computer Science', 'R-CS-12', 3, 0, date('now', '+3 days'));

INSERT OR REPLACE INTO library_waitlists (id, book_id, student_roll, student_name, status, created_at) VALUES
('lw-1', 'lb-os', 'CSE-2026-042', 'Aarav Sharma', 'waiting', datetime('now', '-1 days')),
('lw-2', 'lb-ddia', 'IT-2025-033', 'Siddharth Rao', 'waiting', datetime('now', '-5 hours'));

INSERT OR REPLACE INTO library_loans (id, book_id, student_roll, student_name, issued_at, due_date, returned_at, fine_inr) VALUES
('ll-1', 'lb-clrs', 'CSE-2026-042', 'Aarav Sharma', date('now', '-10 days'), date('now', '+4 days'), NULL, 0),
('ll-2', 'lb-dbms', 'CSE-2026-042', 'Aarav Sharma', date('now', '-16 days'), date('now', '-2 days'), NULL, 10),
('ll-3', 'lb-os', 'ECE-2025-019', 'Riya Nair', date('now', '-12 days'), date('now', '+2 days'), NULL, 0);

INSERT OR REPLACE INTO library_resources (id, title, resource_type, department, semester, year, file_ref, downloads) VALUES
('lr-1', 'CS301 Data Structures & Algorithms End-Sem PYQ', 'PYQ', 'CSE', 3, 2025, 'CS301_EndSem_2025.pdf', 142),
('lr-2', 'CS402 Operating Systems Lab Manual (xv6 & Pthreads)', 'Lab Manual', 'CSE', 4, 2026, 'CS402_OS_LabManual.pdf', 98),
('lr-3', 'EC305 Digital Signal Processing Mid-Sem PYQ', 'PYQ', 'ECE', 3, 2025, 'EC305_MidSem_2025.pdf', 67),
('lr-4', 'ME204 Fluid Mechanics Lab Observation Guide', 'Lab Manual', 'ME', 4, 2025, 'ME204_Fluid_Manual.pdf', 54),
('lr-5', 'GATE CS 2021-2025 Topic-Wise Solved Archive', 'PYQ', 'CSE', 6, 2025, 'GATE_CS_Archive.pdf', 215);

-- ==========================================
-- 4. ACCOUNTS & SCHOLARSHIPS
-- ==========================================
INSERT OR REPLACE INTO accounts_counters (id, name, window_no, purpose_type, current_token, last_issued, status, avg_mins, checklist_json) VALUES
('ac-fee', 'Semester Fee & DD Counter', 'W-01', 'Fee Payment', 'F-009', 13, 'open', 5, '["College Roll ID Card","Fee Challan / UPI Receipt","No-Dues Slip (if final year)"]'),
('ac-exam', 'Exam Form & Hall Ticket', 'W-02', 'Exam Form', 'X-018', 22, 'open', 4, '["Printed Exam Form","Attendance >= 75% Printout","Previous Marksheet Copy"]'),
('ac-schol', 'Scholarship & Nodal Desk', 'W-03', 'Scholarship', 'S-005', 8, 'open', 8, '["NSP / State Portal Printout","Bonafide Certificate","Income & Caste Certificate Copy","Previous Year Marksheet"]'),
('ac-adm', 'Admission & Migration', 'W-04', 'Admission', 'M-003', 4, 'lunch', 10, '["Original 10th & 12th Marksheets","Transfer / Migration Certificate","2 Passport Photos"]');

INSERT OR REPLACE INTO accounts_tokens (id, counter_id, token_number, student_roll, student_name, checklist_done, status, token_date, created_at) VALUES
('at-1', 'ac-schol', 'S-005', 'ME-2025-088', 'Kabir Verma', 1, 'called', date('now'), datetime('now', '-15 minutes')),
('at-2', 'ac-schol', 'S-006', 'CSE-2026-042', 'Aarav Sharma', 1, 'waiting', date('now'), datetime('now', '-9 minutes')),
('at-3', 'ac-fee', 'F-010', 'ECE-2025-019', 'Riya Nair', 1, 'waiting', date('now'), datetime('now', '-6 minutes'));

INSERT OR REPLACE INTO accounts_scholarships (id, name, provider, category, amount_inr, deadline, eligibility_summary, docs_required) VALUES
('sc-nsp', 'NSP Central Sector Scheme (CSSS)', 'Ministry of Education, GoI', 'Merit-cum-Means', 12000, date('now', '+18 days'), 'Top 20th percentile in Class XII, family income <= ₹4.5L/yr, regular attendance.', 'NSP Form, Income Certificate, Bonafide, 12th Marksheet'),
('sc-pragati', 'AICTE Pragati Scholarship for Girls', 'AICTE', 'Women in Tech', 50000, date('now', '+25 days'), 'Girl students admitted to 1st/2nd year AICTE degree/diploma, family income <= ₹8L/yr.', 'AICTE Portal Slip, Admission Letter, Income Proof'),
('sc-state', 'State Post-Matric Tuition Waiver', 'Dept. of Higher Education', 'State Merit', 28000, date('now', '+9 days'), 'Domicile students with >= 7.5 CGPA and zero active backlogs.', 'Domicile, Previous Sem Grade Card, Fee Receipt'),
('sc-alumni', 'Campus Alumni Endowment Grant', 'College Alumni Trust', 'Need-Based', 15000, date('now', '+12 days'), 'Open to all UG branches demonstrating financial need and active project/club work.', '1-Page Statement, Faculty Recommendation');

INSERT OR REPLACE INTO accounts_scholarship_apps (id, scholarship_id, student_roll, student_name, status, remarks, updated_at) VALUES
('sa-1', 'sc-nsp', 'CSE-2026-042', 'Aarav Sharma', 'Under Verification', 'Nodal officer verified bonafide; awaiting university batch sign-off.', datetime('now', '-2 days')),
('sa-2', 'sc-state', 'CSE-2026-042', 'Aarav Sharma', 'Action Needed', 'Upload signed previous semester grade card at Window W-03.', datetime('now', '-6 hours')),
('sa-3', 'sc-pragati', 'ECE-2025-019', 'Riya Nair', 'Sanctioned', 'Sanction order #AICTE-2026-8812 issued; disbursement in 7 working days.', datetime('now', '-1 days'));

-- ==========================================
-- 5. MAINTENANCE
-- ==========================================
INSERT OR REPLACE INTO maintenance_faults (id, asset_code, location, block, category, title, description, severity, status, upvotes, reported_by, created_at, fixed_at, fix_notes) VALUES
('mf-1', 'AST-PRJ-304', 'Lab 304 (Systems Lab)', 'Block C', 'IT/Projector', 'HDMI Projector Flickering & No Signal', 'Epson ceiling projector drops HDMI signal every 3 minutes during lectures.', 'high', 'in_progress', 14, 'CSE-2026-042', datetime('now', '-2 days'), NULL, 'Replacement HDMI wall coupler ordered by IT Maintenance.'),
('mf-2', 'AST-AC-201', 'Lecture Hall 201', 'Block B', 'HVAC', 'Split AC Leaking Water Near Podium', 'Condensate drain pipe is clogged, dripping onto the front row power strip.', 'high', 'reported', 9, 'ECE-2025-019', datetime('now', '-18 hours'), NULL, NULL),
('mf-3', 'AST-WTR-102', 'Ground Floor Water Cooler', 'Block A', 'Plumbing', 'RO Tap #2 Low Pressure', 'Right-side cold water tap trickles slowly during lunch rush.', 'medium', 'reported', 6, 'ME-2025-088', datetime('now', '-1 days'), NULL, NULL),
('mf-4', 'AST-ELC-405', 'Reading Room Quiet Zone', 'Central Library', 'Electrical', '4 Desk Power Sockets Dead', 'Row B study carrels 5-8 have no power supply; MCB might be tripped.', 'medium', 'reported', 11, 'IT-2025-033', datetime('now', '-8 hours'), NULL, NULL),
('mf-5', 'AST-PRJ-102', 'Seminar Hall 102', 'Block A', 'IT/Projector', 'Audio Mic Receiver Battery Door Broken', 'Replaced wireless receiver unit and tested both lapel mics.', 'low', 'fixed', 5, 'CSE-2024-103', datetime('now', '-5 days'), datetime('now', '-1 days'), 'Installed new Shure receiver bracket & fresh NiMH cells.');

INSERT OR REPLACE INTO maintenance_upvotes (fault_id, student_roll, created_at) VALUES
('mf-1', 'CSE-2026-042', datetime('now', '-2 days')),
('mf-4', 'CSE-2026-042', datetime('now', '-7 hours'));

-- ==========================================
-- 6. FACULTY
-- ==========================================
INSERT OR REPLACE INTO faculty_members (id, name, department, designation, problem_domain, cabin_no, building, status, status_note, status_expires_at, office_hours) VALUES
('fm-deshmukh', 'Dr. Kavita Deshmukh', 'CSE', 'Associate Professor', 'Internship NOC, Mini-Project Approvals & OS Doubt Clearing', 'C-204', 'Block C · 2nd Floor', 'available', 'In cabin for project reviews until 4:00 PM', datetime('now', '+2 hours'), 'Mon–Fri · 2:00 PM – 4:30 PM'),
('fm-menon', 'Prof. Arvind Menon', 'ECE', 'Professor & HOD', 'Attendance Condonation, Timetable Clashes & Lab Equipment', 'B-101', 'Block B · 1st Floor', 'in_class', 'Teaching EC305 in LH-201', datetime('now', '+45 minutes'), 'Tue, Thu · 11:00 AM – 1:00 PM'),
('fm-sethi', 'Dr. Neha Sethi', 'Training & Placement', 'Faculty Coordinator', 'Placement Eligibility, Resume Verification & Company Pre-Talks', 'P-02', 'Admin Wing · Placement Cell', 'available', 'Reviewing 6th sem resumes', datetime('now', '+90 minutes'), 'Mon–Fri · 10:30 AM – 1:00 PM'),
('fm-patel', 'Prof. Rajesh Patel', 'Student Welfare', 'Dean Student Affairs', 'Anti-Ragging, Hostel Grievances & Club Budget Sanctions', 'A-108', 'Block A · 1st Floor', 'busy', 'Academic Council meeting', datetime('now', '+1 hours'), 'Mon, Wed, Fri · 3:00 PM – 5:00 PM'),
('fm-das', 'Dr. Subhashis Das', 'Mathematics', 'Assistant Professor', 'Supplementary Exam Syllabus & Remedial Classes', 'B-306', 'Block B · 3rd Floor', 'away', 'Out for university valuation duty today', NULL, 'Mon–Thu · 1:30 PM – 3:00 PM');

INSERT OR REPLACE INTO faculty_queries (id, faculty_id, student_roll, student_name, message, reply, status, created_at) VALUES
('fq-1', 'fm-deshmukh', 'CSE-2026-042', 'Aarav Sharma', 'Ma''am, can I get my summer internship NOC signed today at 3 PM?', 'Yes, bring the offer letter printout to C-204 after 2:30 PM.', 'replied', datetime('now', '-3 hours')),
('fq-2', 'fm-sethi', 'CSE-2026-042', 'Aarav Sharma', 'Is 7.4 CGPA eligible for the upcoming FinTech drive?', '', 'open', datetime('now', '-40 minutes'));

-- ==========================================
-- 7. EVENTS, ALERTS & LOST AND FOUND
-- ==========================================
INSERT OR REPLACE INTO events_list (id, title, organizer, category, venue, event_date, start_time, end_time, capacity, registered_count, qr_secret, description) VALUES
('ev-hack', 'CampusPulse 24h Civic Hackathon', 'ACM & IEEE Student Chapter', 'Tech', 'Main Auditorium · Block A', date('now', '+2 days'), '09:30', '18:00', 150, 118, 'CP-EVT:ev-hack:2026', 'Build real campus utilities using Edge APIs and PWAs. Free lunch & mentorship.'),
('ev-place', 'Pre-Placement Talk: Systems & Cloud Roles', 'Training & Placement Cell', 'Placement', 'Seminar Hall 102', date('now', '+1 days'), '14:30', '16:00', 120, 94, 'CP-EVT:ev-place:2026', 'Mandatory orientation for 2026 graduating batch on OA pattern and resume shortlisting.'),
('ev-linux', 'Hands-on Linux Kernel & eBPF Workshop', 'FOSS Club', 'Workshop', 'Lab 304 · Block C', date('now', '+4 days'), '15:00', '17:30', 60, 42, 'CP-EVT:ev-linux:2026', 'Bring your laptop with Ubuntu/WSL2. Learn strace, perf, and basic eBPF probes.'),
('ev-cult', 'Acoustic Evening & Open Mic', 'Cultural Committee', 'Cultural', 'Open Air Amphitheatre', date('now', '+5 days'), '17:30', '20:00', 250, 160, 'CP-EVT:ev-cult:2026', 'Unplugged performances, poetry, and chai stall by the amphitheatre steps.');

INSERT OR REPLACE INTO events_registrations (id, event_id, student_roll, student_name, checked_in, checked_in_at, created_at) VALUES
('er-1', 'ev-hack', 'CSE-2026-042', 'Aarav Sharma', 0, NULL, datetime('now', '-2 days')),
('er-2', 'ev-place', 'CSE-2026-042', 'Aarav Sharma', 1, datetime('now', '-1 hours'), datetime('now', '-3 days')),
('er-3', 'ev-place', 'ECE-2025-019', 'Riya Nair', 1, datetime('now', '-50 minutes'), datetime('now', '-2 days')),
('er-4', 'ev-hack', 'ME-2025-088', 'Kabir Verma', 0, NULL, datetime('now', '-1 days'));

INSERT OR REPLACE INTO events_alerts (id, title, message, severity, is_archived, expires_at, created_at) VALUES
('ea-1', 'State Scholarship Docs Deadline', 'Submit signed previous-semester grade cards at Window W-03 before 4:30 PM.', 'deadline', 0, datetime('now', '+3 days'), datetime('now', '-4 hours')),
('ea-2', 'Central Library Extended Hours', 'Reading Room & Stack Hall open until 11:00 PM this week for mid-sem prep.', 'info', 0, datetime('now', '+5 days'), datetime('now', '-1 days')),
('ea-3', 'Block C Water Supply Maintenance', 'Restroom water line in Block C Wing 2 will be shut 2:00–3:00 PM today.', 'urgent', 0, datetime('now', '+12 hours'), datetime('now', '-2 hours'));

INSERT OR REPLACE INTO events_lost_found (id, item_name, item_type, location, description, contact_roll, status, created_at) VALUES
('lf-1', 'Casio fx-991EX Scientific Calculator', 'found', 'Lecture Hall 201 · Desk 4', 'Black cover with initials "R.K." scratched on the back. Deposited at Block A Security.', 'ECE-2025-019', 'open', datetime('now', '-5 hours')),
('lf-2', 'Navy Blue Steel Water Bottle (Milton)', 'lost', 'Central Library Reading Room', 'Left near Row B study carrels around 1:30 PM.', 'CSE-2026-042', 'open', datetime('now', '-3 hours'));
