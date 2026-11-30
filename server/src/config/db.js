import mysql from 'mysql2/promise';
import env from './env.js';

const pool = mysql.createPool({
  ...env.db,
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true,
  dateStrings: true, // keep DATE / TIME as plain strings, no timezone shifting
});

// keep NOW() and timestamps in Sri Lanka time no matter where the server runs
pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+05:30'");
});

export async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

// run a few queries as one unit, rollback if anything fails
export async function transaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export default pool;
