// Demo data so the system can be shown straight away.
// Run: npm run db:reset
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import env from '../src/config/env.js';
import { todayLK } from '../src/helpers/time.js';

const db = await mysql.createConnection({ ...env.db, dateStrings: true });
const q = async (sql, params) => (await db.query(sql, params))[0];

const firstNames = [
  'Kavindu', 'Nethmi', 'Mohamed', 'Tharushi', 'Sanjay', 'Dilini', 'Ashan', 'Fathima', 'Ravindu', 'Sachini',
  'Hasitha', 'Nuwani', 'Aakil', 'Ishara', 'Pradeep', 'Shalini', 'Yasiru', 'Amaya', 'Rishad', 'Gayani',
  'Thilina', 'Hiruni', 'Kajan', 'Minoli', 'Sahan', 'Rukshana', 'Dinuka', 'Senuri', 'Arun', 'Chamodi',
];
const lastNames = [
  'Perera', 'Fernando', 'Silva', 'Jayasinghe', 'Rajapaksha', 'Fazal', 'Kumar', 'Wickramasinghe', 'Bandara',
  'Dissanayake', 'Herath', 'Nizam', 'Gunawardena', 'Ratnayake', 'Sivakumar',
];

function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// simple repeatable random so demo data is the same every time
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

console.log('Seeding demo data...');

const [admin, lecturer, student] = await Promise.all([
  bcrypt.hash('Admin@123', 10),
  bcrypt.hash('Lecturer@123', 10),
  bcrypt.hash('Student@123', 10),
]);

// departments
await q("INSERT INTO departments (code, name) VALUES ('COM', 'School of Computing'), ('BUS', 'School of Business')");
const [com] = await q("SELECT id FROM departments WHERE code = 'COM'");

// staff
await q(
  `INSERT INTO users (role, full_name, email, password_hash, department_id) VALUES
   ('admin', 'Academic Office', 'admin@bcas.lk', ?, ?),
   ('lecturer', 'Kasun Jayawardena', 'lecturer@bcas.lk', ?, ?),
   ('lecturer', 'Nadeesha Perera', 'nadeesha@bcas.lk', ?, ?),
   ('lecturer', 'Imran Hameed', 'imran@bcas.lk', ?, ?)`,
  [admin, com.id, lecturer, com.id, lecturer, com.id, lecturer, com.id]
);
const lecturers = await q("SELECT id, email FROM users WHERE role = 'lecturer' ORDER BY id");

// batches
await q(
  `INSERT INTO batches (department_id, code, name, intake_year) VALUES
   (?, 'HND-COM-26J', 'HND in Computing - January 2026 Intake', 2026),
   (?, 'HND-COM-25S', 'HND in Computing - September 2025 Intake', 2025)`,
  [com.id, com.id]
);
const batches = await q('SELECT id, code FROM batches ORDER BY id');

// modules
await q(
  `INSERT INTO modules (department_id, code, name) VALUES
   (?, 'U1-PROG', 'Unit 1: Programming'),
   (?, 'U7-SDLC', 'Unit 7: Software Development Lifecycles'),
   (?, 'U19-DSA', 'Unit 19: Data Structures & Algorithms'),
   (?, 'U4-DB', 'Unit 4: Database Design & Development')`,
  [com.id, com.id, com.id, com.id]
);
const modules = await q('SELECT id, code FROM modules ORDER BY id');

// students - 30 in the January batch, 22 in the September batch
const studentRows = [];
batches.forEach((b, bi) => {
  const size = bi === 0 ? 30 : 22;
  for (let i = 1; i <= size; i++) {
    const first = firstNames[(i * 7 + bi * 3) % firstNames.length];
    const last = lastNames[(i * 3 + bi) % lastNames.length];
    const no = `${bi === 0 ? 'COM26J' : 'COM25S'}${String(i).padStart(3, '0')}`;
    studentRows.push(['student', `${first} ${last}`, `${no.toLowerCase()}@student.bcas.lk`, student, no,
      `07${Math.floor(10000000 + rand() * 89999999)}`, com.id, b.id]);
  }
});
await q(
  'INSERT INTO users (role, full_name, email, password_hash, student_no, phone, department_id, batch_id) VALUES ?',
  [studentRows]
);

// classes: who teaches what to which batch
const classPlan = [
  [modules[0].id, batches[0].id, lecturers[0].id, 1, '09:00', '12:00', 'Lab 02'],
  [modules[2].id, batches[1].id, lecturers[0].id, 3, '13:00', '16:00', 'Lab 01'],
  [modules[1].id, batches[0].id, lecturers[1].id, 2, '09:00', '11:00', 'Room 204'],
  [modules[3].id, batches[1].id, lecturers[2].id, 4, '10:00', '13:00', 'Lab 03'],
];

const today = todayLK();

for (const [moduleId, batchId, lecturerId, weekday, start, end, room] of classPlan) {
  const r = await q('INSERT INTO classes (module_id, batch_id, lecturer_id) VALUES (?, ?, ?)', [moduleId, batchId, lecturerId]);
  const classId = r.insertId;
  const students = await q("SELECT id FROM users WHERE batch_id = ? AND role = 'student'", [batchId]);

  // a few students who skip a lot, so the low attendance report has something to show
  const skippers = new Set(students.filter((_, i) => i % 9 === 4).map((s) => s.id));

  // 6 past weeks of closed sessions + today + 2 future weeks scheduled
  for (let week = -6; week <= 2; week++) {
    const date = addDays(today, week * 7 - ((new Date(today).getUTCDay() - weekday + 7) % 7));
    const isPast = date < today;
    const isToday = date === today;
    const status = isPast ? 'closed' : 'scheduled';

    const s = await q(
      `INSERT INTO sessions (class_id, session_date, start_time, end_time, room, type, status, opened_at, closed_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [classId, date, start, end, room, week % 2 ? 'lab' : 'lecture', status,
        isPast ? `${date} ${start}:00` : null, isPast ? `${date} ${end}:00` : null, lecturerId]
    );
    if (!isPast || isToday) continue;

    const marks = students.map((st) => {
      const roll = rand();
      const chance = skippers.has(st.id) ? 0.45 : 0.9;
      let state = roll < chance ? 'present' : 'absent';
      if (state === 'present' && rand() < 0.1) state = 'late';
      if (state === 'absent' && rand() < 0.15) state = 'excused';
      const method = state === 'absent' ? 'auto' : rand() < 0.8 ? 'qr' : 'manual';
      return [s.insertId, st.id, state, method, lecturerId, `${date} ${start}:00`];
    });
    await q('INSERT INTO attendance (session_id, student_id, status, method, marked_by, marked_at) VALUES ?', [marks]);
  }
}

// make sure there is always a session today for the demo
const [hasToday] = await q('SELECT id FROM sessions WHERE session_date = ? LIMIT 1', [today]);
if (!hasToday) {
  const [firstClass] = await q('SELECT id FROM classes ORDER BY id LIMIT 1');
  await q(
    "INSERT INTO sessions (class_id, session_date, start_time, end_time, room, type, created_by) VALUES (?, ?, '09:00', '12:00', 'Lab 02', 'lecture', ?)",
    [firstClass.id, today, lecturers[0].id]
  );
}

console.log(`
Done. Demo logins:
  Admin     admin@bcas.lk      / Admin@123
  Lecturer  lecturer@bcas.lk   / Lecturer@123
  Student   COM26J001          / Student@123
`);
await db.end();
