// Create the first admin account on a fresh database (no demo data).
// Usage: npm run create-admin -- admin@bcas.lk "Academic Office" "StrongPass@2026"
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import env from '../src/config/env.js';

const [email, name, password] = process.argv.slice(2);
if (!email || !name || !password || password.length < 8) {
  console.log('Usage: npm run create-admin -- <email> "<full name>" <password (min 8 chars)>');
  process.exit(1);
}

const db = await mysql.createConnection(env.db);
const hash = await bcrypt.hash(password, 10);
await db.query(
  "INSERT INTO users (role, full_name, email, password_hash) VALUES ('admin', ?, ?, ?)",
  [name, email.toLowerCase(), hash]
);
console.log(`Admin created: ${email}`);
await db.end();
