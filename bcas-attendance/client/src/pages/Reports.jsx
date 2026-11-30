import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { download } from '../api/client';
import useFetch from '../utils/useFetch';
import { useToast } from '../context/ToastContext';
import { fmtDate, todayStr } from '../utils/format';
import { Loader, ErrorBox, Empty, Modal, PageHead, Pct, Bar, StatusBadge } from '../components/ui';

export default function Reports() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'class';

  return (
    <>
      <PageHead title="Reports" sub="Attendance % = (present + late) ÷ (present + late + absent). Excused is not counted against the student." />
      <div className="tabs">
        <button className={tab === 'class' ? 'active' : ''} onClick={() => setParams({ tab: 'class' })}>By class</button>
        <button className={tab === 'low' ? 'active' : ''} onClick={() => setParams({ tab: 'low' })}>Low attendance</button>
      </div>
      {tab === 'class' ? <ClassReport /> : <LowReport />}
    </>
  );
}

function ClassReport() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const classes = useFetch('/classes');
  const classId = params.get('class') || classes.data?.data[0]?.id;
  const report = useFetch(classId ? `/reports/class/${classId}` : null);
  const [student, setStudent] = useState(null);
  const [sort, setSort] = useState('student_no');

  if (classes.loading) return <Loader />;
  if (!classes.data?.data.length) return <Empty title="No classes yet" />;

  const r = report.data;
  const rows = [...(r?.students || [])].sort((a, b) =>
    sort === 'percentage' ? (a.percentage ?? 101) - (b.percentage ?? 101) : a.student_no.localeCompare(b.student_no)
  );
  const low = rows.filter((s) => s.low).length;

  return (
    <>
      <div className="filters card">
        <label>Class
          <select value={classId} onChange={(e) => setParams({ tab: 'class', class: e.target.value })}>
            {classes.data.data.map((c) => <option key={c.id} value={c.id}>{c.module_code} · {c.batch_code} — {c.lecturer_name}</option>)}
          </select>
        </label>
        <label>Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="student_no">Student number</option>
            <option value="percentage">Lowest attendance first</option>
          </select>
        </label>
        {r && (
          <button className="btn btn-ghost" onClick={() =>
            download(`/reports/class/${classId}/export`, `${r.class.module_code}_${r.class.batch_code}_attendance.csv`).catch((e) => toast(e.message, 'error'))
          }>Export CSV</button>
        )}
      </div>

      <ErrorBox message={report.error} />
      {report.loading || !r ? <Loader /> : (
        <section className="card table-card">
          <div className="card-head">
            <h3>{r.class.module_code} · {r.class.batch_code}</h3>
            <span className="small muted">{r.sessionsHeld} sessions held · {low} below {r.limit}%</span>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>Student No</th><th>Name</th>
                <th className="hide-sm right">P</th><th className="hide-sm right">L</th>
                <th className="hide-sm right">A</th><th className="hide-sm right">E</th>
                <th style={{ width: '22%' }}>Attendance</th><th>Eligibility</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.student_id} className="clickable" onClick={() => setStudent(s.student_id)}>
                  <td className="mono">{s.student_no}</td>
                  <td>{s.full_name}</td>
                  <td className="hide-sm right">{s.present}</td>
                  <td className="hide-sm right">{s.late}</td>
                  <td className="hide-sm right">{s.absent}</td>
                  <td className="hide-sm right">{s.excused}</td>
                  <td><div className="pct-cell"><Pct value={s.percentage} limit={r.limit} /><Bar value={s.percentage} limit={r.limit} /></div></td>
                  <td>{s.percentage === null ? <span className="muted small">No data</span> : s.low
                    ? <span className="badge badge-absent">At risk</span>
                    : <span className="badge badge-present">Eligible</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {student && <StudentModal id={student} onClose={() => setStudent(null)} />}
    </>
  );
}

function LowReport() {
  const toast = useToast();
  const { data, loading, error } = useFetch('/reports/low-attendance');
  const [student, setStudent] = useState(null);

  if (loading) return <Loader />;

  return (
    <>
      <ErrorBox message={error} />
      <div className="filters card">
        <p className="muted small grow">Students below {data?.limit}% in any module (at least 3 sessions held). Use this list to contact students before exam eligibility is decided.</p>
        <button className="btn btn-ghost" onClick={() =>
          download('/reports/low-attendance/export', `low_attendance_${todayStr()}.csv`).catch((e) => toast(e.message, 'error'))
        }>Export CSV</button>
      </div>
      {data.data.length === 0 ? <Empty title="Great, no students below the limit" /> : (
        <section className="card table-card">
          <table className="table">
            <thead><tr><th>Student</th><th>Batch</th><th>Module</th><th>Attendance</th><th className="hide-sm">Contact</th></tr></thead>
            <tbody>
              {data.data.map((s) => (
                <tr key={`${s.student_id}-${s.class_id}`} className="clickable" onClick={() => setStudent(s.student_id)}>
                  <td><strong>{s.full_name}</strong><div className="small muted mono">{s.student_no}</div></td>
                  <td>{s.batch_code}</td>
                  <td>{s.module_code}</td>
                  <td><Pct value={s.percentage} limit={data.limit} /> <span className="small muted">({s.absent} absent)</span></td>
                  <td className="hide-sm small" onClick={(e) => e.stopPropagation()}>
                    {s.phone && <a href={`tel:${s.phone}`}>{s.phone}</a>}<br />
                    <a href={`mailto:${s.email}`}>{s.email}</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {student && <StudentModal id={student} onClose={() => setStudent(null)} />}
    </>
  );
}

export function StudentModal({ id, onClose }) {
  const { data, loading, error } = useFetch(`/reports/student/${id}`);

  return (
    <Modal title={data ? `${data.student.full_name} · ${data.student.student_no}` : 'Student'} onClose={onClose} width={680}>
      {loading ? <Loader /> : error ? <ErrorBox message={error} /> : (
        <StudentDetail data={data} />
      )}
    </Modal>
  );
}

export function StudentDetail({ data }) {
  return (
    <>
      <p>Overall: <Pct value={data.overall} limit={data.limit} /></p>
      <div className="module-bars">
        {data.modules.map((m) => (
          <div key={m.class_id} className="module-bar">
            <div className="module-bar-top">
              <span><strong>{m.module_code}</strong> <span className="muted small">{m.present}P · {m.late}L · {m.absent}A · {m.excused}E</span></span>
              <Pct value={m.percentage} limit={data.limit} />
            </div>
            <Bar value={m.percentage} limit={data.limit} />
          </div>
        ))}
      </div>
      <h4>Recent sessions</h4>
      {data.history.length === 0 ? <p className="muted">No records yet.</p> : (
        <table className="table compact">
          <tbody>
            {data.history.slice(0, 15).map((h) => (
              <tr key={h.session_id}>
                <td>{fmtDate(h.session_date)}</td>
                <td>{h.module_code}</td>
                <td><StatusBadge status={h.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
