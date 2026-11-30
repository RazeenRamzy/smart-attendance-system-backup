import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { query } from '../config/db.js';
import ApiError from '../helpers/ApiError.js';

export async function requireLogin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw ApiError.unauthorized('Login required');

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw ApiError.unauthorized('Session expired, please login again');
  }

  // check the account is still active (admin may disable someone mid-day)
  const [user] = await query(
    'SELECT id, role, full_name, email, student_no, batch_id, department_id, is_active FROM users WHERE id = ?',
    [payload.id]
  );
  if (!user || !user.is_active) throw ApiError.unauthorized('Account is disabled');

  req.user = user;
  next();
}

export function allow(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) throw ApiError.forbidden();
    next();
  };
}
