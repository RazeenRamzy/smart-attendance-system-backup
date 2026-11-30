import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import useFetch from '../utils/useFetch';
import { fmtTime } from '../utils/format';
import { Loader, ErrorBox, Stat, Pct, Bar, SessionBadge, StatusBadge, Empty, PageHead } from '../components/ui';

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: 'numeric' }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data, loading, error } = useFetch('/dashboard');

  if (loading) return <Loader />;
  if (error) return <ErrorBox message={error} />;

  return (
    <>
      <PageHead title={`${greeting()}, ${user.fullName.split(' ')[0]}`} sub={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} />
      {data.role === 'student' ? <StudentView data={data} /> : <StaffView data={data} isAdmin={user.role === 'admin'} />}
    </>
  );
}

function StaffView({ data, isAdmin }) {
  const c = data.counters;
  const trend = data.trend.map((t) => ({ ...t, label: t.day.slice(5) }));

  return (
    <>
      <div className="stats">
        <Stat label="Overall attendance" value={data.overall !== null ? `${data.overall}%` : '-'} tone={data.overall < data.limit ? 'danger' : 'good'} hint="All closed sessions" />
        {isAdmin && <Stat label="Active students" value={c.students} />}
        {isAdmin && <Stat label="Lecturers" value={c.lecturers} />}
        <Stat label={isAdmin ? 'Active classes' : 'My classes'} value={c.classes} />
        <Stat label="Sessions held" value={c.sessions_held} />
        <Stat label={`Below ${data.limit}%`} value={c.lowAttendance} tone={c.lowAttendance ? 'warn' : ''} hint={<Link to="/reports?tab=low">View list</Link>} />
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h3>Today's sessions</h3><Link to="/sessions" className="small">All sessions</Link></div>
          {data.today.length === 0 ? (
            <Empty title="No sessions today" />
          ) : (
            <ul className="list">
              {data.today.map((s) => (
                <li key={s.id}>
                  <Link to={`/sessions/${s.id}`} className="list-row">
                    <div>
                      <strong>{s.module_code}</strong> <span className="muted">· {s.batch_code}</span>
                      <div className="small muted">
                        {fmtTime(s.start_time)} - {fmtTime(s.end_time)} {s.room && `· ${s.room}`} {isAdmin && `· ${s.lecturer_name}`}
                      </div>
                    </div>
                    <SessionBadge status={s.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h3>Last 14 days</h3><span className="small muted">Daily attendance %</span></div>
          {trend.length === 0 ? <Empty title="No data yet" /> : (
            <div style={{ height: 230 }}>
              <ResponsiveContainer>
                <LineChart data={trend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid stroke="#eef1f6" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6b7385' }} tickLine={false} axisLine={false} />
                  <YAxis domain={[50, 100]} tick={{ fontSize: 12, fill: '#6b7385' }} tickLine={false} axisLine={false} />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <ReferenceLine y={data.limit} stroke="#d64545" strokeDasharray="4 4" />
                  <Line connectNulls animationDuration={600} type="monotone" dataKey="percentage" stroke="#0b3d91" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h3>Attendance by class</h3><span className="small muted">Lowest first</span></div>
        {data.byModule.length === 0 ? <Empty title="No closed sessions yet" /> : (
          <div className="module-bars">
            {data.byModule.map((m) => (
              <Link key={m.class_id} to={`/reports?class=${m.class_id}`} className="module-bar">
                <div className="module-bar-top">
                  <span><strong>{m.module_code}</strong> <span className="muted">{m.batch_code}</span></span>
                  <Pct value={m.percentage} limit={data.limit} />
                </div>
                <Bar value={m.percentage} limit={data.limit} />
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function StudentView({ data }) {
  const low = data.overall !== null && data.overall < data.limit;

  return (
    <>
      {low && (
        <div className="alert alert-danger">
          Your attendance is {data.overall}%. You need at least {data.limit}% to be eligible for assessments. Please speak to your lecturer.
        </div>
      )}

      <div className="grid-2">
        <section className="card ring-card">
          <Ring value={data.overall} limit={data.limit} />
          <div>
            <h3>Overall attendance</h3>
            <p className="muted">Across all your modules. Minimum required is {data.limit}%.</p>
            <Link to="/my-attendance" className="btn btn-ghost">See full history</Link>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h3>Today's classes</h3></div>
          {data.today.length === 0 ? <Empty title="No classes today" /> : (
            <ul className="list">
              {data.today.map((s) => (
                <li key={s.id} className="list-row">
                  <div>
                    <strong>{s.module_code}</strong>
                    <div className="small muted">{fmtTime(s.start_time)} - {fmtTime(s.end_time)} {s.room && `· ${s.room}`}</div>
                  </div>
                  {s.my_status ? <StatusBadge status={s.my_status} /> : <SessionBadge status={s.status} />}
                </li>
              ))}
            </ul>
          )}
          <p className="small muted">To mark attendance, scan the QR code your lecturer shows in class.</p>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h3>By module</h3></div>
        <div className="module-bars">
          {data.modules.map((m) => (
            <div key={m.class_id} className="module-bar">
              <div className="module-bar-top">
                <span><strong>{m.module_code}</strong> <span className="muted">{m.module_name}</span></span>
                <Pct value={m.percentage} limit={data.limit} />
              </div>
              <Bar value={m.percentage} limit={data.limit} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function Ring({ value, limit }) {
  const v = value ?? 0;
  const r = 52;
  const len = 2 * Math.PI * r;
  const color = value === null ? '#c5cad6' : v < limit ? '#d64545' : v < limit + 8 ? '#d98b19' : '#1f9d63';
  return (
    <svg width="140" height="140" viewBox="0 0 140 140" className="ring">
      <circle cx="70" cy="70" r={r} stroke="#eef1f6" strokeWidth="14" fill="none" />
      <circle cx="70" cy="70" r={r} stroke={color} strokeWidth="14" fill="none" strokeLinecap="round"
        strokeDasharray={`${(v / 100) * len} ${len}`} transform="rotate(-90 70 70)" />
      <text x="70" y="78" textAnchor="middle" fontSize="26" fontWeight="700" fill="#1b2233">
        {value === null ? '-' : `${value}%`}
      </text>
    </svg>
  );
}
