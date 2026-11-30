import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import env from '../config/env.js';
import { query } from '../config/db.js';
import ApiError from '../helpers/ApiError.js';
import { logAction } from '../helpers/audit.js';

export const loginSchema = z.object({
  // students can login with email or student number
  username: z.string().trim().min(1, 'Email or student number is required'),
  password: z.string().min(1, 'Password is required'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Use at least 8 characters'),
});

function publicUser(u) {
  return {
    id: u.id,
    role: u.role,
    fullName: u.full_name,
    email: u.email,
    studentNo: u.student_no,
    batchId: u.batch_id,
    departmentId: u.department_id,
  };
}

export async function login(req, res) {
  const { username, password } = req.body;

  const [user] = await query(
    'SELECT * FROM users WHERE email = ? OR student_no = ? LIMIT 1',
    [username.toLowerCase(), username.toUpperCase()]
  );

  // same message for wrong user and wrong password, don't leak which one
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  if (!ok) throw ApiError.unauthorized('Invalid login details');
  if (!user.is_active) throw ApiError.forbidden('Your account is disabled. Contact the admin office.');

  await query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
  req.user = user;
  await logAction(req, 'LOGIN', 'user', user.id);

  const token = jwt.sign({ id: user.id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
  res.json({ token, user: publicUser(user) });
}

export async function me(req, res) {
  res.json({ user: publicUser(req.user) });
}

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  const [user] = await query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);

  if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
    throw ApiError.badRequest('Current password is wrong');
  }

  const hash = await bcrypt.hash(newPassword, 10);
  await query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
  await logAction(req, 'CHANGE_PASSWORD', 'user', req.user.id);
  res.json({ message: 'Password changed' });
}
