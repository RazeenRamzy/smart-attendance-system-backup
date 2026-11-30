import { query } from '../config/db.js';
import env from '../config/env.js';
import ApiError from '../helpers/ApiError.js';
import { sendCsv } from '../helpers/csv.js';
import { todayLK } from '../helpers/time.js';
import { loadSession } from './sessionController.js';

// attendance % = (present + late) / (present + late + absent)
// excused days are not counted against the student
function percent(row) {
  const counted = row.present + row.late + row.absent;
  return counted ? Math.round(((row.present + row.late) / counted) * 1000) / 10 : null;
}

// limit which classes a user can see in reports
function classScope(user, alias = 'c') {
  if (user.role === 'lecturer') return { sql: `${alias}.lecturer_id = ?`, params: [user.id] };
  if (user.role === 'student') return { sql: `${alias}.batch_id = ?`, params: [user.batch_id] };
  return { sql: '1 = 1', params: [] };
}

const counts = `
  COALESCE(SUM(a.status = 'present'), 0) AS present,
  COALESCE(SUM(a.status = 'late'), 0) AS late,
  COALESCE(SUM(a.status = 'absent'), 0) AS absent,
  COALESCE(SUM(a.status = 'excused'), 0) AS excused`;

async function getClass(classId, user) {
  const [cls] = await query(
    `SELECT c.*, m.code AS module_code, m.name AS module_name, b.code AS batch_code, l.full_name AS lecturer_name
       FROM classes c JOIN modules m ON m.id = c.module_id JOIN batches b ON b.id = c.batch_id
       JOIN users l ON l.id = c.lecturer_id WHERE c.id = ?`,
    [classId]
  );
  if (!cls) throw ApiError.notFound('Class not found');
  if (user.role === 'lecturer' && cls.lecturer_id !== user.id) throw ApiError.forbidden();
  if (user.role === 'student') throw ApiError.forbidden();
  return cls;
}

async function classRows(cls) {
  const rows = await query(
    `SELECT u.id AS student_id, u.student_no, u.full_name, u.email, ${counts}
       FROM users u
       LEFT JOIN attendance a ON a.student_id = u.id
        AND a.session_id IN (SELECT id FROM sessions WHERE class_id = ? AND status = 'closed')
      WHERE u.batch_id = ? AND u.role = 'student' AND u.is_active = 1
      GROUP BY u.id
      ORDER BY u.student_no`,
    [cls.id, cls.batch_id]
  );
  return rows.map((r) => ({ ...r, percentage: percent(r), low: percent(r) !== null && percent(r) < env.lowAttendanceLimit }));
}

export async function classReport(req, res) {
  const cls = await getClass(Number(req.params.id), req.user);
  const students = await classRows(cls);
  const [{ held }] = await query(
    "SELECT COUNT(*) AS held FROM sessions WHERE class_id = ? AND status = 'closed'", [cls.id]
  );
  res.json({ class: cls, sessionsHeld: held, limit: env.lowAttendanceLimit, students });
}

export async function classReportCsv(req, res) {
  const cls = await getClass(Number(req.params.id), req.user);
  const students = await classRows(cls);
  sendCsv(res, `${cls.module_code}_${cls.batch_code}_attendance.csv`, students, [
    { key: 'student_no', label: 'Student No' },
    { key: 'full_name', label: 'Name' },
    { key: 'present', label: 'Present' },
    { key: 'late', label: 'Late' },
    { key: 'absent', label: 'Absent' },
    { key: 'excused', label: 'Excused' },
    { key: 'percentage', label: 'Attendance %' },
  ]);
}

export async function sessionSheetCsv(req, res) {
  const s = await loadSession(Number(req.params.id), req.user);
  const rows = await query(
    `SELECT u.student_no, u.full_name, COALESCE(a.status, 'not marked') AS status, a.method, a.marked_at, a.note
       FROM users u LEFT JOIN attendance a ON a.student_id = u.id AND a.session_id = ?
      WHERE u.batch_id = ? AND u.role = 'student' AND u.is_active = 1 ORDER BY u.student_no`,
    [s.id, s.batch_id]
  );
  sendCsv(res, `${s.module_code}_${s.batch_code}_${s.session_date}.csv`, rows, [
    { key: 'student_no', label: 'Student No' },
    { key: 'full_name', label: 'Name' },
    { key: 'status', label: 'Status' },
    { key: 'method', label: 'Method' },
    { key: 'marked_at', label: 'Marked At' },
    { key: 'note', label: 'Note' },
  ]);
}

// one student's attendance in every module
async function studentRows(studentId) {
  const [student] = await query(
    "SELECT id, student_no, full_name, email, batch_id FROM users WHERE id = ? AND role = 'student'", [studentId]
  );
  if (!student) throw ApiError.notFound('Student not found');

  const modules = await query(
    `SELECT c.id AS class_id, m.code AS module_code, m.name AS module_name, l.full_name AS lecturer_name, ${counts}
       FROM classes c
       JOIN modules m ON m.id = c.module_id
       JOIN users l ON l.id = c.lecturer_id
       LEFT JOIN sessions se ON se.class_id = c.id AND se.status = 'closed'
       LEFT JOIN attendance a ON a.session_id = se.id AND a.student_id = ?
      WHERE c.batch_id = ?
      GROUP BY c.id
      ORDER BY m.code`,
    [student.id, student.batch_id]
  );

  const history = await query(
    `SELECT se.id AS session_id, se.session_date, se.start_time, m.code AS module_code, a.status, a.method
       FROM attendance a JOIN sessions se ON se.id = a.session_id
       JOIN classes c ON c.id = se.class_id JOIN modules m ON m.id = c.module_id
      WHERE a.student_id = ? ORDER BY se.session_date DESC, se.start_time DESC LIMIT 50`,
    [student.id]
  );

  const total = modules.reduce(
    (t, m) => ({ present: t.present + m.present, late: t.late + m.late, absent: t.absent + m.absent }),
    { present: 0, late: 0, absent: 0 }
  );

  return {
    student,
    overall: percent(total),
    limit: env.lowAttendanceLimit,
    modules: modules.map((m) => ({ ...m, percentage: percent(m) })),
    history,
  };
}

export async function myReport(req, res) {
  res.json(await studentRows(req.user.id));
}

export async function studentReport(req, res) {
  const data = await studentRows(Number(req.params.id));
  // lecturer can only look at students they teach
  if (req.user.role === 'lecturer') {
    const [teaches] = await query(
      'SELECT id FROM classes WHERE lecturer_id = ? AND batch_id = ?', [req.user.id, data.student.batch_id]
    );
    if (!teaches) throw ApiError.forbidden();
  }
  res.json(data);
}

async function lowRows(user) {
  const scope = classScope(user);
  const rows = await query(
    `SELECT u.id AS student_id, u.student_no, u.full_name, u.email, u.phone,
            c.id AS class_id, m.code AS module_code, b.code AS batch_code, ${counts}
       FROM classes c
       JOIN modules m ON m.id = c.module_id
       JOIN batches b ON b.id = c.batch_id
       JOIN users u ON u.batch_id = c.batch_id AND u.role = 'student' AND u.is_active = 1
       JOIN sessions se ON se.class_id = c.id AND se.status = 'closed'
       LEFT JOIN attendance a ON a.session_id = se.id AND a.student_id = u.id
      WHERE c.is_active = 1 AND ${scope.sql}
      GROUP BY c.id, u.id`,
    scope.params
  );
  return rows
    .map((r) => ({ ...r, percentage: percent(r) }))
    // need at least 3 sessions before we call someone "low"
    .filter((r) => r.present + r.late + r.absent >= 3 && r.percentage < env.lowAttendanceLimit)
    .sort((a, b) => a.percentage - b.percentage);
}

export async function lowAttendance(req, res) {
  res.json({ limit: env.lowAttendanceLimit, data: await lowRows(req.user) });
}

export async function lowAttendanceCsv(req, res) {
  const rows = await lowRows(req.user);
  sendCsv(res, `low_attendance_${todayLK()}.csv`, rows, [
    { key: 'student_no', label: 'Student No' },
    { key: 'full_name', label: 'Name' },
    { key: 'batch_code', label: 'Batch' },
    { key: 'module_code', label: 'Module' },
    { key: 'percentage', label: 'Attendance %' },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone' },
  ]);
}

export async function dashboard(req, res) {
  if (req.user.role === 'student') {
    const mine = await studentRows(req.user.id);
    const today = await query(
      `SELECT se.id, se.start_time, se.end_time, se.room, se.status, m.code AS module_code, m.name AS module_name,
              a.status AS my_status
         FROM sessions se JOIN classes c ON c.id = se.class_id JOIN modules m ON m.id = c.module_id
         LEFT JOIN attendance a ON a.session_id = se.id AND a.student_id = ?
        WHERE c.batch_id = ? AND se.session_date = ? AND se.status <> 'cancelled'
        ORDER BY se.start_time`,
      [req.user.id, req.user.batch_id, todayLK()]
    );
    return res.json({ role: 'student', overall: mine.overall, limit: mine.limit, modules: mine.modules, today });
  }

  const scope = classScope(req.user);

  const today = await query(
    `SELECT se.id, se.start_time, se.end_time, se.room, se.status, m.code AS module_code, b.code AS batch_code,
            l.full_name AS lecturer_name
       FROM sessions se JOIN classes c ON c.id = se.class_id JOIN modules m ON m.id = c.module_id
       JOIN batches b ON b.id = c.batch_id JOIN users l ON l.id = c.lecturer_id
      WHERE se.session_date = ? AND se.status <> 'cancelled' AND ${scope.sql}
      ORDER BY se.start_time`,
    [todayLK(), ...scope.params]
  );

  // daily attendance rate for the last 14 days
  const trend = await query(
    `SELECT se.session_date AS day, ${counts}
       FROM sessions se JOIN classes c ON c.id = se.class_id
       JOIN attendance a ON a.session_id = se.id
      WHERE se.status = 'closed' AND se.session_date >= DATE_SUB(?, INTERVAL 13 DAY) AND ${scope.sql}
      GROUP BY se.session_date ORDER BY se.session_date`,
    [todayLK(), ...scope.params]
  );

  const byModule = await query(
    `SELECT m.code AS module_code, b.code AS batch_code, c.id AS class_id, ${counts}
       FROM classes c JOIN modules m ON m.id = c.module_id JOIN batches b ON b.id = c.batch_id
       JOIN sessions se ON se.class_id = c.id AND se.status = 'closed'
       JOIN attendance a ON a.session_id = se.id
      WHERE ${scope.sql}
      GROUP BY c.id`,
    scope.params
  );

  const totals = byModule.reduce(
    (t, m) => ({ present: t.present + m.present, late: t.late + m.late, absent: t.absent + m.absent }),
    { present: 0, late: 0, absent: 0 }
  );

  let counters;
  if (req.user.role === 'admin') {
    const [c] = await query(
      `SELECT
         (SELECT COUNT(*) FROM users WHERE role = 'student' AND is_active = 1) AS students,
         (SELECT COUNT(*) FROM users WHERE role = 'lecturer' AND is_active = 1) AS lecturers,
         (SELECT COUNT(*) FROM classes WHERE is_active = 1) AS classes,
         (SELECT COUNT(*) FROM sessions WHERE status = 'closed') AS sessions_held`
    );
    counters = c;
  } else {
    const [c] = await query(
      `SELECT COUNT(*) AS classes,
              (SELECT COUNT(*) FROM sessions se JOIN classes c2 ON c2.id = se.class_id
                WHERE c2.lecturer_id = ? AND se.status = 'closed') AS sessions_held
         FROM classes WHERE lecturer_id = ? AND is_active = 1`,
      [req.user.id, req.user.id]
    );
    counters = c;
  }

  const low = await lowRows(req.user);

  res.json({
    role: req.user.role,
    counters: { ...counters, lowAttendance: new Set(low.map((l) => l.student_id)).size },
    overall: percent(totals),
    limit: env.lowAttendanceLimit,
    today,
    trend: trend.map((t) => ({ day: t.day, percentage: percent(t) })),
    byModule: byModule.map((m) => ({ ...m, percentage: percent(m) })).sort((a, b) => a.percentage - b.percentage),
  });
}

export async function auditLog(req, res) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const rows = await query(
    `SELECT l.id, l.action, l.entity, l.entity_id, l.details, l.ip, l.created_at, u.full_name AS user_name, u.role
       FROM audit_logs l LEFT JOIN users u ON u.id = l.user_id
      ORDER BY l.id DESC LIMIT 50 OFFSET ?`,
    [(page - 1) * 50]
  );
  res.json({ data: rows, page });
}
