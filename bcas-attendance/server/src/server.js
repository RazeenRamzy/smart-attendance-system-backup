import app from './app.js';
import env from './config/env.js';
import pool from './config/db.js';

try {
  await pool.query('SELECT 1');
  console.log('MySQL connected');
} catch (err) {
  console.error('Cannot connect to MySQL:', err.message);
  process.exit(1);
}

app.listen(env.port, () => {
  console.log(`BCAS Attendance API running on http://localhost:${env.port}`);
});
