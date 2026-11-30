import { z } from 'zod';
import { query, transaction } from '../config/db.js';
import ApiError from '../helpers/ApiError.js';
import { logAction } from '../helpers/audit.js';
import { newSecret, currentToken } from '../helpers/qr.js';
import { todayLK } from '../helpers/time.js';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Use HH:MM format');

export const createSessionSchema = z
  .object({
    classId: z.coerce.number().int().positive(),
    sessionDate: z.iso.date(),
    startTime: time,
    endTime: time,
    room: z.string().trim().max(40).optional().nullable(),
    type: z.enum(['lecture', 'lab', 'tutorial', 'exam']).default('lecture'),
    repeatWeeks: z.coerce.number().int().min(0).max(20).default(0), // 0 = only this date
  })
  .refine((d) => d.endTime > d.startTime, { message: 'End time must be after start time' });

export const listSessionSchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  classId: z.coerce.number().int().positive().optional(),
  status: z.enum(['scheduled', 'open', 'closed', 'cancelled']).optional(),
});

function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// load a session and make sure this user can manage it
export async function loadSession(sessionId, user) {
  const [s] = await query(
    `SELECT se.*, c.lecturer_id, c.batch_id, m.code AS module_code, m.name AS module_name, b.code AS batch_code
       FROM sessions se
       JOIN classes c ON c.id = se.class_id
       JOIN modules m ON m.id = c.module_id
       JOIN batches b ON b.id = c.batch_id
      WHERE se.id = ?`,
    [sessionId]
  );
  if (!s) throw ApiError.notFound('Session not found');
  if (user.role === 'lecturer' && s.lecturer_id !== user.id) {
    throw ApiError.forbidden('This session belongs to another lecturer');
  }
  if (user.role === 'student') throw ApiError.forbidden();
  return s;
}

export async function listSessions(req, res) {
  const { from, to, classId, status } = req.valid;
  const where = ['1 = 1'];
  const params = [];

  if (req.user.role === 'lecturer') { where.push('c.lecturer_id = ?'); params.push(req.user.id); }
  if (req.user.role === 'student') { where.push('c.batch_id = ?'); params.push(req.user.batch_id); }
  if (from) { where.push('se.session_date >= ?'); params.push(from); }
  if (to) { where.push('se.session_date <= ?'); params.push(to); }
  if (classId) { where.push('se.class_id = ?'); params.push(classId); }
  if (status) { where.push('se.status = ?'); params.push(status); }

  const rows = await query(
    `SELECT se.id, se.class_id, se.session_date, se.start_time, se.end_time, se.room, se.type, se.status,
            m.code AS module_code, m.name AS module_name, b.code AS batch_code, l.full_name AS lecturer_name,
            SUM(a.status = 'present') AS present_count,
            SUM(a.status = 'late') AS late_count,
            SUM(a.status = 'absent') AS absent_count,
            SUM(a.status = 'excused') AS excused_count
       FROM sessions se
       JOIN classes c ON c.id = se.class_id
       JOIN modules m ON m.id = c.module_id
       JOIN batches b ON b.id = c.batch_id
       JOIN users l ON l.id = c.lecturer_id
       LEFT JOIN attendance a ON a.session_id = se.id
      WHERE ${where.join(' AND ')}
      GROUP BY se.id
      ORDER BY se.session_date DESC, se.start_time DESC
      LIMIT 300`,
    params
  );

  // students should also see their own status on each session
  if (req.user.role === 'student' && rows.length) {
    const mine = await query(
      'SELECT session_id, status FROM attendance WHERE student_id = ? AND session_id IN (?)',
      [req.user.id, rows.map((r) => r.id)]
    );
    const byId = Object.fromEntries(mine.map((m) => [m.session_id, m.status]));
    rows.forEach((r) => { r.my_status = byId[r.id] || null; });
  }

  res.json({ data: rows });
}

export async function createSession(req, res) {
  const d = req.body;

  const [cls] = await query('SELECT id, lecturer_id, is_active FROM classes WHERE id = ?', [d.classId]);
  if (!cls) throw ApiError.notFound('Class not found');
  if (!cls.is_active) throw ApiError.badRequest('This class is not active');
  if (req.user.role === 'lecturer' && cls.lecturer_id !== req.user.id) throw ApiError.forbidden();

  const ids = await transaction(async (conn) => {
    const created = [];
    for (let week = 0; week <= d.repeatWeeks; week++) {
      const date = addDays(d.sessionDate, week * 7);

      // don't allow two sessions of the same class overlapping on the same day
      const [clash] = await conn.query(
        `SELECT id FROM sessions WHERE class_id = ? AND session_date = ? AND status <> 'cancelled'
           AND start_time < ? AND end_time > ?`,
        [d.classId, date, d.endTime, d.startTime]
      );
      if (clash.length) throw ApiError.conflict(`Another session already exists on ${date} at this time`);

      const [r] = await conn.query(
        `INSERT INTO sessions (class_id, session_date, start_time, end_time, room, type, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [d.classId, date, d.startTime, d.endTime, d.room || null, d.type, req.user.id]
      );
      created.push(r.insertId);
    }
    return created;
  });

  await logAction(req, 'CREATE', 'session', ids[0], { ...d, count: ids.length });
  res.status(201).json({ ids });
}

export async function getSession(req, res) {
  const session = await loadSession(Number(req.params.id), req.user);
  delete session.qr_secret;

  const roster = await query(
    `SELECT u.id AS student_id, u.student_no, u.full_name,
            a.status, a.method, a.note, a.marked_at
       FROM users u
       LEFT JOIN attendance a ON a.student_id = u.id AND a.session_id = ?
      WHERE u.batch_id = ? AND u.role = 'student' AND u.is_active = 1
      ORDER BY u.student_no`,
    [session.id, session.batch_id]
  );

  res.json({ session, roster });
}

export async function openSession(req, res) {
  const s = await loadSession(Number(req.params.id), req.user);
  if (s.status !== 'scheduled') throw ApiError.badRequest(`Session is already ${s.status}`);
  if (s.session_date !== todayLK()) throw ApiError.badRequest('You can only open a session on its own date');

  await query(
    "UPDATE sessions SET status = 'open', qr_secret = ?, opened_at = NOW() WHERE id = ?",
    [newSecret(), s.id]
  );
  await logAction(req, 'OPEN', 'session', s.id);
  res.json({ message: 'Session opened' });
}

export async function closeSession(req, res) {
  const s = await loadSession(Number(req.params.id), req.user);
  if (s.status !== 'open') throw ApiError.badRequest('Only an open session can be closed');

  const absent = await transaction(async (conn) => {
    // whoever didn't mark gets absent
    const [r] = await conn.query(
      `INSERT INTO attendance (session_id, student_id, status, method, marked_by)
       SELECT ?, u.id, 'absent', 'auto', ?
         FROM users u
        WHERE u.batch_id = ? AND u.role = 'student' AND u.is_active = 1
          AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.session_id = ? AND a.student_id = u.id)`,
      [s.id, req.user.id, s.batch_id, s.id]
    );
    await conn.query(
      "UPDATE sessions SET status = 'closed', qr_secret = NULL, closed_at = NOW() WHERE id = ?", [s.id]
    );
    return r.affectedRows;
  });

  await logAction(req, 'CLOSE', 'session', s.id, { autoAbsent: absent });
  res.json({ message: 'Session closed', markedAbsent: absent });
}

export async function cancelSession(req, res) {
  const s = await loadSession(Number(req.params.id), req.user);
  if (s.status !== 'scheduled') throw ApiError.badRequest('Only a scheduled session can be cancelled');

  await query("UPDATE sessions SET status = 'cancelled' WHERE id = ?", [s.id]);
  await logAction(req, 'CANCEL', 'session', s.id);
  res.json({ message: 'Session cancelled' });
}

export async function deleteSession(req, res) {
  const s = await loadSession(Number(req.params.id), req.user);
  if (s.status !== 'scheduled' && s.status !== 'cancelled') {
    throw ApiError.badRequest('Sessions with attendance cannot be deleted');
  }
  await query('DELETE FROM sessions WHERE id = ?', [s.id]);
  await logAction(req, 'DELETE', 'session', s.id);
  res.json({ message: 'Session deleted' });
}

// lecturer screen polls this to draw the QR
export async function getQr(req, res) {
  const s = await loadSession(Number(req.params.id), req.user);
  if (s.status !== 'open') throw ApiError.badRequest('Open the session first');

  const [{ marked }] = await query(
    "SELECT COUNT(*) AS marked FROM attendance WHERE session_id = ? AND status IN ('present', 'late')", [s.id]
  );
  const [{ total }] = await query(
    "SELECT COUNT(*) AS total FROM users WHERE batch_id = ? AND role = 'student' AND is_active = 1", [s.batch_id]
  );

  res.json({ sessionId: s.id, ...currentToken(s.qr_secret), marked, total });
}
