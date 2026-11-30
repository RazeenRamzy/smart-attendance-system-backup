import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import env from '../src/config/env.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const fresh = process.argv.includes('--fresh');

const conn = await mysql.createConnection({ ...env.db, multipleStatements: true });

if (fresh) {
  console.log('Dropping all tables...');
  await conn.query(`
    SET FOREIGN_KEY_CHECKS = 0;
    DROP TABLE IF EXISTS audit_logs, attendance, sessions, classes, modules, users, batches, departments;
    SET FOREIGN_KEY_CHECKS = 1;
  `);
}

const schema = fs.readFileSync(path.join(dir, 'schema.sql'), 'utf8');
await conn.query(schema);
console.log('Database schema is ready.');
await conn.end();
