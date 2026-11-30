import { z } from 'zod';
import { query } from '../config/db.js';
import ApiError from '../helpers/ApiError.js';
import { logAction } from '../helpers/audit.js';

const id = z.coerce.number().int().positive();

export const departmentSchema = z.object({
  code: z.string().trim().toUpperCase().min(2).max(20),
  name: z.string().trim().min(2).max(120),
});

export const batchSchema = z.object({
  departmentId: id,
  code: z.string().trim().toUpperCase().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  intakeYear: z.coerce.number().int().min(2000).max(2100),
});

export const moduleSchema = z.object({
  departmentId: id,
  code: z.string().trim().toUpperCase().min(2).max(30),
  name: z.string().trim().min(2).max(150),
});

export const classSchema = z.object({
  moduleId: id,
  batchId: id,
  lecturerId: id,
});

export const updateClassSchema = z.object({
  lecturerId: id.optional(),
  isActive: z.boolean().optional(),
});

// ---------- departments ----------
export async function listDepartments(req, res) {
  const rows = await query(
    `SELECT d.*,
       (SELECT COUNT(*) FROM batches b WHERE b.department_id = d.id) AS batch_count,
       (SELECT COUNT(*) FROM modules m WHERE m.department_id = d.id) AS module_count
     FROM departments d ORDER BY d.name`
  );
  res.json({ data: rows });
}

export async function createDepartment(req, res) {
  const { code, name } = req.body;
  const r = await query('INSERT INTO departments (code, name) VALUES (?, ?)', [code, name]);
  await logAction(req, 'CREATE', 'department', r.insertId, req.body);
  res.status(201).json({ id: r.insertId });
}

// ---------- batches ----------
export async function listBatches(req, res) {
  const rows = await query(
    `SELECT b.*, d.code AS department_code,
       (SELECT COUNT(*) FROM users u WHERE u.batch_id = b.id AND u.is_active = 1) AS student_count
     FROM batches b JOIN departments d ON d.id = b.department_id
     ORDER BY b.intake_year DESC, b.code`
  );
  res.json({ data: rows });
}

export async function createBatch(req, res) {
  const { departmentId, code, name, intakeYear } = req.body;
  const r = await query(
    'INSERT INTO batches (department_id, code, name, intake_year) VALUES (?, ?, ?, ?)',
    [departmentId, code, name, intakeYear]
  );
  await logAction(req, 'CREATE', 'batch', r.insertId, req.body);
  res.status(201).json({ id: r.insertId });
}

// ---------- modules ----------
export async function listModules(req, res) {
  const rows = await query(
    `SELECT m.*, d.code AS department_code FROM modules m
     JOIN departments d ON d.id = m.department_id ORDER BY m.code`
  );
  res.json({ data: rows });
}

export async function createModule(req, res) {
  const { departmentId, code, name } = req.body;
  const r = await query(
    'INSERT INTO modules (department_id, code, name) VALUES (?, ?, ?)', [departmentId, code, name]
  );
  await logAction(req, 'CREATE', 'module', r.insertId, req.body);
  res.status(201).json({ id: r.insertId });
}

// ---------- classes (module + batch + lecturer) ----------
export async function listClasses(req, res) {
  const params = [];
  let where = 'WHERE 1 = 1';

  // lecturers only see their own classes, students see classes of their batch
  if (req.user.role === 'lecturer') {
    where += ' AND c.lecturer_id = ?';
    params.push(req.user.id);
  } else if (req.user.role === 'student') {
    where += ' AND c.batch_id = ? AND c.is_active = 1';
    params.push(req.user.batch_id);
  }

  const rows = await query(
    `SELECT c.id, c.is_active, c.module_id, m.code AS module_code, m.name AS module_name,
            c.batch_id, b.code AS batch_code, c.lecturer_id, l.full_name AS lecturer_name,
            (SELECT COUNT(*) FROM users s WHERE s.batch_id = c.batch_id AND s.role = 'student' AND s.is_active = 1) AS student_count,
            (SELECT COUNT(*) FROM sessions se WHERE se.class_id = c.id AND se.status = 'closed') AS sessions_held
       FROM classes c
       JOIN modules m ON m.id = c.module_id
       JOIN batches b ON b.id = c.batch_id
       JOIN users l ON l.id = c.lecturer_id
       ${where}
       ORDER BY m.code, b.code`,
    params
  );
  res.json({ data: rows });
}

export async function createClass(req, res) {
  const { moduleId, batchId, lecturerId } = req.body;

  const [lecturer] = await query("SELECT id FROM users WHERE id = ? AND role = 'lecturer'", [lecturerId]);
  if (!lecturer) throw ApiError.badRequest('Selected user is not a lecturer');

  const r = await query(
    'INSERT INTO classes (module_id, batch_id, lecturer_id) VALUES (?, ?, ?)', [moduleId, batchId, lecturerId]
  );
  await logAction(req, 'CREATE', 'class', r.insertId, req.body);
  res.status(201).json({ id: r.insertId });
}

export async function updateClass(req, res) {
  const classId = Number(req.params.id);
  const { lecturerId, isActive } = req.body;

  if (lecturerId) {
    const [lecturer] = await query("SELECT id FROM users WHERE id = ? AND role = 'lecturer'", [lecturerId]);
    if (!lecturer) throw ApiError.badRequest('Selected user is not a lecturer');
    await query('UPDATE classes SET lecturer_id = ? WHERE id = ?', [lecturerId, classId]);
  }
  if (isActive !== undefined) {
    await query('UPDATE classes SET is_active = ? WHERE id = ?', [Number(isActive), classId]);
  }

  await logAction(req, 'UPDATE', 'class', classId, req.body);
  res.json({ message: 'Class updated' });
}
