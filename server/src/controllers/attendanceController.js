import { z } from 'zod';
import { query } from '../config/db.js';
import env from '../config/env.js';
import ApiError from '../helpers/ApiError.js';
import { logAction } from '../helpers/audit.js';
import { isValidToken } from '../helpers/qr.js';
import { nowTimeLK, todayLK, minutesBetween } from '../helpers/time.js';
import { loadSession } from './sessionController.js';

export const markSchema = z.object({
  records: z
    .array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        status: z.enum(['present', 'late', 'absent', 'excused']),
        note: z.string().trim().max(255).optional().nullable(),
      })
    )
    .min(1),
});

export const scanSchema = z.object({
  sessionId: z.coerce.number().int().positive(),
  token: z.string().length(16),
});

// lecturer / admin marks or corrects attendance from the class list
export async function markAttendance(req, res) {
  const session = await loadSession(Number(req.params.id), req.user);
  if (session.status === 'scheduled') throw ApiError.badRequest('Open the session before marking');
  if (session.status === 'cancelled') throw ApiError.badRequest('This session was cancelled');

  const { records } = req.body;

  // only students of this batch can be marked here
  const valid = await query(
    "SELECT id FROM users WHERE batch_id = ? AND role = 'student' AND id IN (?)",
    [session.batch_id, records.map((r) => r.studentId)]
  );
  const validIds = new Set(valid.map((v) => v.id));
  const wrong = records.filter((r) => !validIds.has(r.studentId));
  if (wrong.length) throw ApiError.badRequest('Some students are not in this batch');

  const values = records.map((r) => [session.id, r.studentId, r.status, 'manual', r.note || null, req.user.id]);
  await query(
    `INSERT INTO attendance (session_id, student_id, status, method, note, marked_by)
     VALUES ?
     ON DUPLICATE KEY UPDATE status = VALUES(status), method = 'manual', note = VALUES(note),
                             marked_by = VALUES(marked_by), marked_at = NOW()`,
    [values]
  );

  // edits after closing are logged with more detail for the exam board
  await logAction(req, session.status === 'closed' ? 'EDIT_AFTER_CLOSE' : 'MARK', 'session', session.id,
    session.status === 'closed' ? { records } : { count: records.length });

  res.json({ message: `Saved ${records.length} record(s)` });
}

// student scans the QR shown in class
export async function scanQr(req, res) {
  const { sessionId, token } = req.body;

  const [s] = await query(
    `SELECT se.id, se.status, se.qr_secret, se.session_date, se.start_time, c.batch_id, m.code AS module_code
       FROM sessions se JOIN classes c ON c.id = se.class_id JOIN modules m ON m.id = c.module_id
      WHERE se.id = ?`,
    [sessionId]
  );
  if (!s) throw ApiError.notFound('Session not found');
  if (s.batch_id !== req.user.batch_id) throw ApiError.forbidden('This session is not for your batch');
  if (s.status !== 'open') throw ApiError.badRequest('Attendance is not open for this session');
  if (!isValidToken(s.qr_secret, token)) {
    throw ApiError.badRequest('QR code expired. Scan the code on the screen again.');
  }

  const [already] = await query(
    'SELECT status FROM attendance WHERE session_id = ? AND student_id = ?', [s.id, req.user.id]
  );
  if (already) {
    return res.json({ message: `Already marked as ${already.status}`, status: already.status, moduleCode: s.module_code });
  }

  const lateBy = s.session_date === todayLK() ? minutesBetween(s.start_time, nowTimeLK()) : 0;
  const status = lateBy > env.lateAfterMinutes ? 'late' : 'present';

  await query(
    "INSERT INTO attendance (session_id, student_id, status, method, marked_by) VALUES (?, ?, ?, 'qr', ?)",
    [s.id, req.user.id, status, req.user.id]
  );

  res.status(201).json({
    message: status === 'late' ? 'Marked as late' : 'You are marked present',
    status,
    moduleCode: s.module_code,
  });
}
