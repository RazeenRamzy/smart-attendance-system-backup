import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { query, transaction } from '../config/db.js';
import ApiError from '../helpers/ApiError.js';
import { logAction } from '../helpers/audit.js';

const role = z.enum(['admin', 'lecturer', 'student']);

export const createUserSchema = z
  .object({
    role,
    fullName: z.string().trim().min(2).max(120),
    email: z.email().trim().toLowerCase(),
    password: z.string().min(8).optional(),
    studentNo: z.string().trim().toUpperCase().max(30).optional().nullable(),
    phone: z.string().trim().max(20).optional().nullable(),
    departmentId: z.coerce.number().int().positive().optional().nullable(),
    batchId: z.coerce.number().int().positive().optional().nullable(),
  })
  .refine((d) => d.role !== 'student' || (d.studentNo && d.batchId), {
    message: 'Students need a student number and a batch',
  });

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.email().trim().toLowerCase().optional(),
  studentNo: z.string().trim().toUpperCase().max(30).optional().nullable(),
  phone: z.string().trim().max(20).optional().nullable(),
  departmentId: z.coerce.number().int().positive().optional().nullable(),
  batchId: z.coerce.number().int().positive().optional().nullable(),
  isActive: z.boolean().optional(),
});

export const importStudentsSchema = z.object({
  batchId: z.coerce.number().int().positive(),
  students: z
    .array(
      z.object({
        studentNo: z.string().trim().toUpperCase().min(1),
        fullName: z.string().trim().min(2),
        email: z.email().trim().toLowerCase(),
        phone: z.string().trim().optional().nullable(),
      })
    )
    .min(1)
    .max(1000),
});

// readable temp password like "Bcas-4f9a2c"
function tempPassword() {
  return 'Bcas-' + crypto.randomBytes(3).toString('hex');
}

export async function listUsers(req, res) {
  const { role: r, batchId, search, active } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Number(req.query.limit) || 25);

  const where = [];
  const params = [];
  if (r) { where.push('u.role = ?'); params.push(r); }
  if (batchId) { where.push('u.batch_id = ?'); params.push(batchId); }
  if (active === '1' || active === '0') { where.push('u.is_active = ?'); params.push(Number(active)); }
  if (search) {
    where.push('(u.full_name LIKE ? OR u.email LIKE ? OR u.student_no LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const rows = await query(
    `SELECT u.id, u.role, u.full_name, u.email, u.student_no, u.phone, u.is_active, u.last_login_at,
            u.batch_id, b.code AS batch_code, u.department_id, d.code AS department_code
       FROM users u
       LEFT JOIN batches b ON b.id = u.batch_id
       LEFT JOIN departments d ON d.id = u.department_id
       ${whereSql}
       ORDER BY u.role, COALESCE(u.student_no, u.full_name)
       LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit]
  );
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM users u ${whereSql}`, params);

  res.json({ data: rows, page, limit, total });
}

export async function createUser(req, res) {
  const d = req.body;
  const password = d.password || tempPassword();
  const hash = await bcrypt.hash(password, 10);

  const result = await query(
    `INSERT INTO users (role, full_name, email, password_hash, student_no, phone, department_id, batch_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [d.role, d.fullName, d.email, hash, d.role === 'student' ? d.studentNo : null,
      d.phone || null, d.departmentId || null, d.role === 'student' ? d.batchId : null]
  );

  await logAction(req, 'CREATE', 'user', result.insertId, { role: d.role, email: d.email });
  // send the temp password back once so admin can hand it over
  res.status(201).json({ id: result.insertId, tempPassword: d.password ? undefined : password });
}

export async function updateUser(req, res) {
  const id = Number(req.params.id);
  const map = {
    fullName: 'full_name', email: 'email', studentNo: 'student_no', phone: 'phone',
    departmentId: 'department_id', batchId: 'batch_id', isActive: 'is_active',
  };

  const sets = [];
  const params = [];
  for (const [key, col] of Object.entries(map)) {
    if (req.body[key] !== undefined) {
      sets.push(`${col} = ?`);
      params.push(key === 'isActive' ? Number(req.body[key]) : req.body[key]);
    }
  }
  if (!sets.length) throw ApiError.badRequest('Nothing to update');
  if (id === req.user.id && req.body.isActive === false) {
    throw ApiError.badRequest('You cannot disable your own account');
  }

  const result = await query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  if (!result.affectedRows) throw ApiError.notFound('User not found');

  await logAction(req, 'UPDATE', 'user', id, req.body);
  res.json({ message: 'User updated' });
}

export async function resetPassword(req, res) {
  const id = Number(req.params.id);
  const password = tempPassword();
  const hash = await bcrypt.hash(password, 10);

  const result = await query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id]);
  if (!result.affectedRows) throw ApiError.notFound('User not found');

  await logAction(req, 'RESET_PASSWORD', 'user', id);
  res.json({ tempPassword: password });
}

// bulk add students from the CSV the admin uploads (client parses the file)
export async function importStudents(req, res) {
  const { batchId, students } = req.body;

  const [batch] = await query('SELECT id, department_id FROM batches WHERE id = ?', [batchId]);
  if (!batch) throw ApiError.notFound('Batch not found');

  const created = [];
  const skipped = [];

  await transaction(async (conn) => {
    for (const s of students) {
      const [exists] = await conn.query(
        'SELECT id FROM users WHERE email = ? OR student_no = ?', [s.email, s.studentNo]
      );
      if (exists.length) {
        skipped.push({ studentNo: s.studentNo, reason: 'Email or student number already exists' });
        continue;
      }
      const password = tempPassword();
      const hash = await bcrypt.hash(password, 8);
      await conn.query(
        `INSERT INTO users (role, full_name, email, password_hash, student_no, phone, department_id, batch_id)
         VALUES ('student', ?, ?, ?, ?, ?, ?, ?)`,
        [s.fullName, s.email, hash, s.studentNo, s.phone || null, batch.department_id, batchId]
      );
      created.push({ studentNo: s.studentNo, fullName: s.fullName, email: s.email, tempPassword: password });
    }
  });

  await logAction(req, 'IMPORT_STUDENTS', 'batch', batchId, { created: created.length, skipped: skipped.length });
  res.status(201).json({ created, skipped });
}
