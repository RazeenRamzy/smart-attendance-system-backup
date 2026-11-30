import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireLogin, allow } from '../middleware/auth.js';
import validate from '../middleware/validate.js';

import * as auth from '../controllers/authController.js';
import * as users from '../controllers/userController.js';
import * as academic from '../controllers/academicController.js';
import * as sessions from '../controllers/sessionController.js';
import * as attendance from '../controllers/attendanceController.js';
import * as reports from '../controllers/reportController.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { message: 'Too many login attempts. Try again in 15 minutes.' },
  skip: () => process.env.NODE_ENV === 'test',
});

const staff = allow('admin', 'lecturer');
const admin = allow('admin');

// auth
router.post('/auth/login', loginLimiter, validate(auth.loginSchema), auth.login);
router.get('/auth/me', requireLogin, auth.me);
router.put('/auth/password', requireLogin, validate(auth.changePasswordSchema), auth.changePassword);

// everything below needs login
router.use(requireLogin);

// users (admin)
router.get('/users', staff, users.listUsers);
router.post('/users', admin, validate(users.createUserSchema), users.createUser);
router.post('/users/import', admin, validate(users.importStudentsSchema), users.importStudents);
router.put('/users/:id', admin, validate(users.updateUserSchema), users.updateUser);
router.post('/users/:id/reset-password', admin, users.resetPassword);

// academic setup
router.get('/departments', academic.listDepartments);
router.post('/departments', admin, validate(academic.departmentSchema), academic.createDepartment);
router.get('/batches', academic.listBatches);
router.post('/batches', admin, validate(academic.batchSchema), academic.createBatch);
router.get('/modules', academic.listModules);
router.post('/modules', admin, validate(academic.moduleSchema), academic.createModule);
router.get('/classes', academic.listClasses);
router.post('/classes', admin, validate(academic.classSchema), academic.createClass);
router.put('/classes/:id', admin, validate(academic.updateClassSchema), academic.updateClass);

// sessions
router.get('/sessions', validate(sessions.listSessionSchema, 'query'), sessions.listSessions);
router.post('/sessions', staff, validate(sessions.createSessionSchema), sessions.createSession);
router.get('/sessions/:id', staff, sessions.getSession);
router.post('/sessions/:id/open', staff, sessions.openSession);
router.post('/sessions/:id/close', staff, sessions.closeSession);
router.post('/sessions/:id/cancel', staff, sessions.cancelSession);
router.delete('/sessions/:id', staff, sessions.deleteSession);
router.get('/sessions/:id/qr', staff, sessions.getQr);
router.put('/sessions/:id/attendance', staff, validate(attendance.markSchema), attendance.markAttendance);
router.get('/sessions/:id/export', staff, reports.sessionSheetCsv);

// student QR scan
router.post('/attendance/scan', allow('student'), validate(attendance.scanSchema), attendance.scanQr);

// reports
router.get('/dashboard', reports.dashboard);
router.get('/reports/me', allow('student'), reports.myReport);
router.get('/reports/class/:id', staff, reports.classReport);
router.get('/reports/class/:id/export', staff, reports.classReportCsv);
router.get('/reports/student/:id', staff, reports.studentReport);
router.get('/reports/low-attendance', staff, reports.lowAttendance);
router.get('/reports/low-attendance/export', staff, reports.lowAttendanceCsv);
router.get('/audit-logs', admin, reports.auditLog);

export default router;
