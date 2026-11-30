// Full flow test against a real MySQL test database.
// Uses DB_NAME_TEST (default bcas_attendance_test) so the main data is safe.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'child_process';

process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.DB_NAME_TEST || 'bcas_attendance_test';
execSync('node db/migrate.js --fresh && node db/seed.js', { env: process.env, stdio: 'ignore' });

const { default: request } = await import('supertest');
const { default: app } = await import('../src/app.js');
const { default: pool, query } = await import('../src/config/db.js');
const { currentToken } = await import('../src/helpers/qr.js');
const { todayLK } = await import('../src/helpers/time.js');

const api = request(app);
const tokens = {};
let todaySession;

async function login(username, password) {
  const res = await api.post('/api/auth/login').send({ username, password });
  return res;
}

before(async () => {
  tokens.admin = (await login('admin@bcas.lk', 'Admin@123')).body.token;
  tokens.lecturer = (await login('lecturer@bcas.lk', 'Lecturer@123')).body.token;
  tokens.student = (await login('COM26J001', 'Student@123')).body.token;
  tokens.other = (await login('nadeesha@bcas.lk', 'Lecturer@123')).body.token;

  // fresh session for today on the lecturer's U1-PROG class
  await query("DELETE FROM sessions WHERE session_date = ?", [todayLK()]);
  const res = await api
    .post('/api/sessions')
    .set('Authorization', `Bearer ${tokens.lecturer}`)
    .send({ classId: 1, sessionDate: todayLK(), startTime: '00:00', endTime: '23:59', room: 'Lab 02' });
  todaySession = res.body.ids[0];
});

after(() => pool.end());

const as = (who) => ({ Authorization: `Bearer ${tokens[who]}` });

test('wrong password is rejected', async () => {
  const res = await login('admin@bcas.lk', 'wrong');
  assert.equal(res.status, 401);
});

test('student can login with student number', async () => {
  assert.ok(tokens.student);
});

test('no token means 401', async () => {
  const res = await api.get('/api/dashboard');
  assert.equal(res.status, 401);
});

test('student cannot open admin routes', async () => {
  const res = await api.get('/api/users').set(as('student'));
  assert.equal(res.status, 403);
});

test('lecturer cannot touch another lecturer session', async () => {
  const res = await api.post(`/api/sessions/${todaySession}/open`).set(as('other'));
  assert.equal(res.status, 403);
});

test('overlapping session is blocked', async () => {
  const res = await api.post('/api/sessions').set(as('lecturer'))
    .send({ classId: 1, sessionDate: todayLK(), startTime: '10:00', endTime: '11:00' });
  assert.equal(res.status, 409);
});

test('scan fails before session is opened', async () => {
  const res = await api.post('/api/attendance/scan').set(as('student'))
    .send({ sessionId: todaySession, token: 'aaaaaaaaaaaaaaaa' });
  assert.equal(res.status, 400);
});

test('full QR flow: open, scan, duplicate scan, close', async () => {
  let res = await api.post(`/api/sessions/${todaySession}/open`).set(as('lecturer'));
  assert.equal(res.status, 200);

  res = await api.get(`/api/sessions/${todaySession}/qr`).set(as('lecturer'));
  assert.equal(res.status, 200);
  assert.equal(res.body.token.length, 16);
  const { token } = res.body;

  res = await api.post('/api/attendance/scan').set(as('student')).send({ sessionId: todaySession, token: 'ffffffffffffffff' });
  assert.equal(res.status, 400, 'fake token must fail');

  res = await api.post('/api/attendance/scan').set(as('student')).send({ sessionId: todaySession, token });
  assert.equal(res.status, 201);
  assert.ok(['present', 'late'].includes(res.body.status));

  res = await api.post('/api/attendance/scan').set(as('student')).send({ sessionId: todaySession, token });
  assert.equal(res.status, 200);
  assert.match(res.body.message, /Already marked/);

  // lecturer marks one student as excused by hand
  const [s2] = await query("SELECT id FROM users WHERE student_no = 'COM26J002'");
  res = await api.put(`/api/sessions/${todaySession}/attendance`).set(as('lecturer'))
    .send({ records: [{ studentId: s2.id, status: 'excused', note: 'Medical' }] });
  assert.equal(res.status, 200);

  res = await api.post(`/api/sessions/${todaySession}/close`).set(as('lecturer'));
  assert.equal(res.status, 200);
  assert.equal(res.body.markedAbsent, 28); // 30 students - 1 scanned - 1 excused

  res = await api.get(`/api/sessions/${todaySession}`).set(as('lecturer'));
  assert.equal(res.body.roster.filter((r) => r.status === null).length, 0);
});

test('student from another batch cannot scan', async () => {
  const [sess] = await query("SELECT id, qr_secret FROM sessions WHERE id = ?", [todaySession]);
  await query("UPDATE sessions SET status = 'open', qr_secret = 'abc' WHERE id = ?", [sess.id]);
  const other = (await login('COM25S001', 'Student@123')).body.token;
  const res = await api.post('/api/attendance/scan').set({ Authorization: `Bearer ${other}` })
    .send({ sessionId: sess.id, token: currentToken('abc').token });
  assert.equal(res.status, 403);
  await query("UPDATE sessions SET status = 'closed', qr_secret = NULL WHERE id = ?", [sess.id]);
});

test('cannot mark a student from another batch', async () => {
  const [other] = await query("SELECT id FROM users WHERE student_no = 'COM25S001'");
  const res = await api.put(`/api/sessions/${todaySession}/attendance`).set(as('lecturer'))
    .send({ records: [{ studentId: other.id, status: 'present' }] });
  assert.equal(res.status, 400);
});

test('reports and CSV export work', async () => {
  let res = await api.get('/api/reports/class/1').set(as('lecturer'));
  assert.equal(res.status, 200);
  assert.equal(res.body.students.length, 30);

  res = await api.get('/api/reports/class/1/export').set(as('lecturer'));
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/csv/);
  assert.match(res.text, /Student No,Name/);

  res = await api.get('/api/reports/low-attendance').set(as('admin'));
  assert.equal(res.status, 200);
  assert.ok(res.body.data.every((r) => r.percentage < res.body.limit));

  res = await api.get('/api/reports/me').set(as('student'));
  assert.equal(res.status, 200);
  assert.ok(res.body.modules.length >= 1);
});

test('admin can create a student and import a list', async () => {
  let res = await api.post('/api/users').set(as('admin')).send({
    role: 'student', fullName: 'Test Student', email: 'test.student@student.bcas.lk', studentNo: 'com26j999', batchId: 1,
  });
  assert.equal(res.status, 201);
  assert.ok(res.body.tempPassword);

  res = await api.post('/api/users/import').set(as('admin')).send({
    batchId: 1,
    students: [
      { studentNo: 'COM26J998', fullName: 'Import One', email: 'import1@student.bcas.lk' },
      { studentNo: 'COM26J999', fullName: 'Duplicate', email: 'dup@student.bcas.lk' },
    ],
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.created.length, 1);
  assert.equal(res.body.skipped.length, 1);
});

test('disabled user is kicked out right away', async () => {
  const [s] = await query("SELECT id FROM users WHERE student_no = 'COM26J003'");
  const t = (await login('COM26J003', 'Student@123')).body.token;
  await api.put(`/api/users/${s.id}`).set(as('admin')).send({ isActive: false });
  const res = await api.get('/api/dashboard').set({ Authorization: `Bearer ${t}` });
  assert.equal(res.status, 401);
});
