# BCAS Smart Attendance Management System

A full-stack web system that replaced the paper attendance process at BCAS Campus, Colombo.

![Admin dashboard](docs/screenshots/admin-dashboard.png)

## The problem

Before this system, attendance at BCAS was done on paper:

- Lecturers called every student's name one by one, which took 10-15 minutes of each class.
- The sheets were handed over to the admin office, and some sheets went missing.
- Session and timetable records were not kept properly, so nobody could prove a class had happened.
- Finding students with low attendance before exam eligibility meant counting sheets by hand.

## How it solves it

| Before (paper) | Now |
| --- | --- |
| Name calling, 10-15 min | Students scan a QR on the projector, full class in about a minute |
| Sheets handed to admin, some lost | Saved to the database the moment a student scans |
| Friends marking for each other | QR changes every 30 seconds, student must log in, and only students of that batch can mark |
| No proof a session happened | Every session has a date, time, room, open/close time, and who did it |
| Counting sheets for eligibility | Live % per student per module, and a low attendance list with phone numbers |
| Silent changes to records | Edits after a session is closed are written to the audit log |

If the Wi-Fi is down, the lecturer can still mark the class by hand from a phone or laptop, or use **Print register** to get a signature sheet and enter it later.

## Features

**Lecturer**
- Timetable of their own classes, create one session or a full semester at once (repeat weekly)
- Start a session and show a rotating QR code on the projector
- Live class register: see scans come in, mark by hand with P / L / A / E buttons, "mark remaining present"
- Close attendance: everyone not marked becomes absent automatically
- Class report with eligibility (80% rule), export to CSV, print register

**Student**
- Login with student number
- Scan the QR with the phone camera to mark attendance (late after 15 minutes)
- Dashboard with overall % and each module, warning when below 80%

**Admin (academic office)**
- Departments, batches, modules, classes (module + batch + lecturer)
- Add users, import a whole batch from a CSV file, reset passwords, disable accounts
- Campus-wide dashboard: today's sessions, 14 day trend, weakest classes
- Low attendance list across all modules, CSV export
- Audit log of logins, changes and edits after closing

## Tech stack

| Part | Tech |
| --- | --- |
| Frontend | React 19, Vite, React Router, Recharts, qrcode.react |
| Backend | Node.js 22, Express 5 |
| Database | MySQL 8 (also works on MariaDB 10.6+) |
| Auth | JWT, bcrypt password hashing, role based access (admin / lecturer / student) |
| Validation | Zod |
| Security | Helmet, CORS, login rate limit, parameterised SQL, rotating HMAC QR tokens |
| Testing | Node test runner + Supertest (against a real MySQL test database) |
| Deploy | Docker Compose (MySQL + API + Nginx) |

## Screenshots

| Lecturer QR screen | Student phone after scan |
| --- | --- |
| ![QR](docs/screenshots/qr-screen.png) | ![Scan](docs/screenshots/student-scan.png) |

| Class register | Class report |
| --- | --- |
| ![Register](docs/screenshots/class-register.png) | ![Report](docs/screenshots/class-report.png) |

## Run it on your machine

You need **Node.js 20+** and **MySQL 8** (or XAMPP's MariaDB).

### 1. Create the database

In MySQL Workbench (or phpMyAdmin), run:

```sql
CREATE DATABASE bcas_attendance;
CREATE USER 'bcas'@'localhost' IDENTIFIED BY 'bcas_pass';
GRANT ALL ON bcas_attendance.* TO 'bcas'@'localhost';
```

### 2. Start the backend

```bash
cd server
npm install
cp .env.example .env        # Windows: copy .env.example .env
# open .env and set JWT_SECRET to any long random text
npm run db:reset            # creates tables + demo data
npm run dev                 # API on http://localhost:5000
```

### 3. Start the frontend (new terminal)

```bash
cd client
npm install
npm run dev                 # open http://localhost:5173
```

### Demo logins

| Role | Username | Password |
| --- | --- | --- |
| Admin | admin@bcas.lk | Admin@123 |
| Lecturer | lecturer@bcas.lk | Lecturer@123 |
| Student | COM26J001 | Student@123 |

### Try the QR from your phone

1. Connect your phone to the same Wi-Fi as your laptop.
2. Find your laptop's IP (`ipconfig` on Windows, e.g. `192.168.1.20`).
3. Open `http://192.168.1.20:5173` on the laptop, log in as the lecturer, start today's session.
4. Scan the QR with your phone camera and log in as `COM26J001`.

## Run with Docker

```bash
docker compose up -d --build
docker compose exec server npm run db:migrate
docker compose exec server npm run create-admin -- admin@bcas.lk "Academic Office" "YourStrongPass1"
```

Open http://localhost:8080. For a demo instead of a clean database, run `docker compose exec server npm run db:reset`.

## Tests

```bash
cd server
npm test
```

13 tests run the real flow against a separate `bcas_attendance_test` database: login, role checks, opening a session, valid / fake / repeated QR scans, wrong batch, closing with auto absent, reports, CSV export, CSV import, disabled accounts.

## Project structure

```
bcas-attendance/
├── server/
│   ├── db/              schema.sql, migrate, seed, create-admin
│   ├── src/
│   │   ├── config/      env + MySQL pool
│   │   ├── controllers/ auth, users, academic, sessions, attendance, reports
│   │   ├── middleware/  auth (JWT + roles), validation, error handler
│   │   ├── helpers/     QR tokens, CSV, audit log, Sri Lanka time
│   │   ├── routes/      all API routes in one file
│   │   ├── app.js
│   │   └── server.js
│   └── tests/
├── client/
│   └── src/
│       ├── api/         fetch wrapper
│       ├── context/     auth + toast
│       ├── components/  layout + small UI pieces
│       ├── pages/       one file per screen
│       └── utils/
└── docker-compose.yml
```

## Main API routes

| Method | Route | Who |
| --- | --- | --- |
| POST | /api/auth/login | everyone |
| GET | /api/dashboard | everyone (data depends on role) |
| GET / POST | /api/sessions | staff |
| POST | /api/sessions/:id/open, /close, /cancel | staff |
| GET | /api/sessions/:id/qr | staff |
| PUT | /api/sessions/:id/attendance | staff |
| POST | /api/attendance/scan | student |
| GET | /api/reports/class/:id (+ /export) | staff |
| GET | /api/reports/low-attendance (+ /export) | staff |
| GET | /api/reports/me | student |
| GET / POST / PUT | /api/users, /api/users/import | admin |
| GET / POST | /api/departments, /batches, /modules, /classes | admin |
| GET | /api/audit-logs | admin |

## How attendance % is worked out

`(present + late) ÷ (present + late + absent) × 100`

Excused (medical, approved leave) is not counted against the student. A student is shown as "At risk" below 80%, which can be changed in `.env` (`LOW_ATTENDANCE_LIMIT`).

---

Built by Razeen Ramzy · [GitHub](https://github.com/razeenramzy)
