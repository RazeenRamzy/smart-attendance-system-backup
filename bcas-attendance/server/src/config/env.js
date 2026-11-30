import 'dotenv/config';

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bcas_attendance',
  },
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  lateAfterMinutes: Number(process.env.LATE_AFTER_MINUTES) || 15,
  qrRotateSeconds: Number(process.env.QR_ROTATE_SECONDS) || 30,
  lowAttendanceLimit: Number(process.env.LOW_ATTENDANCE_LIMIT) || 80,
};

if (!env.jwtSecret) {
  console.error('JWT_SECRET is missing in .env');
  process.exit(1);
}

export default env;
