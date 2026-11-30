import { query } from '../config/db.js';

export async function logAction(req, action, entity, entityId = null, details = null) {
  try {
    await query(
      'INSERT INTO audit_logs (user_id, action, entity, entity_id, details, ip) VALUES (?, ?, ?, ?, ?, ?)',
      [req.user?.id || null, action, entity, entityId, details ? JSON.stringify(details) : null, req.ip]
    );
  } catch (err) {
    // audit must never break the main request
    console.error('Audit log failed:', err.message);
  }
}
