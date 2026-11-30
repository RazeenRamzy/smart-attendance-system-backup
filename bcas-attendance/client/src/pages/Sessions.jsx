import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import useFetch from '../utils/useFetch';
import { useToast } from '../context/ToastContext';
import { fmtDate, fmtTime, todayStr, addDays } from '../utils/format';
import { Loader, ErrorBox, Empty, Modal, PageHead, SessionBadge } from '../components/ui';

export default function Sessions() {
  const [filter, setFilter] = useState({ from: addDays(todayStr(), -7), to: addDays(todayStr(), 7), classId: '', status: '' });
  const [showNew, setShowNew] = useState(false);

  const qs = new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString();
  const { data, loading, error, reload } = useFetch(`/sessions?${qs}`);
  const classes = useFetch('/classes');

  // group by date so the list reads like a timetable
  const groups = {};
  (data?.data || []).forEach((s) => { (groups[s.session_date] ||= []).push(s); });
  const dates = Object.keys(groups).sort().reverse();
  const today = todayStr();

  return (
    <>
      <PageHead title="Sessions" sub="Your timetable. Open a session in class to start taking attendance.">
        <button className="btn btn-primary" onClick={() => setShowNew(true)}>+ New session</button>
      </PageHead>

      <div className="filters card">
        <label>From<input type="date" value={filter.from} onChange={(e) => setFilter({ ...filter, from: e.target.value })} /></label>
        <label>To<input type="date" value={filter.to} onChange={(e) => setFilter({ ...filter, to: e.target.value })} /></label>
        <label>Class
          <select value={filter.classId} onChange={(e) => setFilter({ ...filter, classId: e.target.value })}>
            <option value="">All classes</option>
            {classes.data?.data.map((c) => <option key={c.id} value={c.id}>{c.module_code} · {c.batch_code}</option>)}
          </select>
        </label>
        <label>Status
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
            <option value="">Any</option>
            <option value="scheduled">Scheduled</option>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
      </div>

      <ErrorBox message={error} />
      {loading ? <Loader /> : dates.length === 0 ? (
        <Empty title="No sessions in this range">Change the dates or create a new session.</Empty>
      ) : (
        dates.map((d) => (
          <section key={d} className="day-group">
            <h4 className={d === today ? 'today' : ''}>{d === today ? 'Today · ' : ''}{fmtDate(d)}</h4>
            <div className="card table-card">
              <table className="table">
                <tbody>
                  {groups[d].sort((a, b) => a.start_time.localeCompare(b.start_time)).map((s) => {
                    const total = s.present_count + s.late_count + s.absent_count + s.excused_count;
                    return (
                      <tr key={s.id}>
                        <td className="nowrap">{fmtTime(s.start_time)} - {fmtTime(s.end_time)}</td>
                        <td>
                          <strong>{s.module_code}</strong> <span className="muted">· {s.batch_code}</span>
                          <div className="small muted">{s.module_name}</div>
                        </td>
                        <td className="hide-sm">{s.room || '-'} <span className="muted small">({s.type})</span></td>
                        <td className="hide-sm small">
                          {total > 0 ? `${s.present_count + s.late_count} / ${total} attended` : <span className="muted">-</span>}
                        </td>
                        <td><SessionBadge status={s.status} /></td>
                        <td className="right"><Link className="btn btn-sm" to={`/sessions/${s.id}`}>Open</Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}

      {showNew && (
        <NewSession
          classes={classes.data?.data || []}
          onClose={() => setShowNew(false)}
          onSaved={() => { setShowNew(false); reload(); }}
        />
      )}
    </>
  );
}

function NewSession({ classes, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({
    classId: classes[0]?.id || '', sessionDate: todayStr(), startTime: '09:00', endTime: '12:00',
    room: '', type: 'lecture', repeatWeeks: 0,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post('/sessions', form);
      toast(`${res.ids.length} session(s) created`);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="New session" onClose={onClose}>
      <form onSubmit={save} className="form">
        <label>Class
          <select value={form.classId} onChange={set('classId')} required>
            {classes.filter((c) => c.is_active).map((c) => (
              <option key={c.id} value={c.id}>{c.module_code} · {c.batch_code} ({c.lecturer_name})</option>
            ))}
          </select>
        </label>
        <div className="row-3">
          <label>Date<input type="date" value={form.sessionDate} onChange={set('sessionDate')} required /></label>
          <label>Start<input type="time" value={form.startTime} onChange={set('startTime')} required /></label>
          <label>End<input type="time" value={form.endTime} onChange={set('endTime')} required /></label>
        </div>
        <div className="row-3">
          <label>Room<input value={form.room} onChange={set('room')} placeholder="Lab 02" /></label>
          <label>Type
            <select value={form.type} onChange={set('type')}>
              <option value="lecture">Lecture</option>
              <option value="lab">Lab</option>
              <option value="tutorial">Tutorial</option>
              <option value="exam">Exam</option>
            </select>
          </label>
          <label>Repeat weekly
            <select value={form.repeatWeeks} onChange={set('repeatWeeks')}>
              <option value={0}>No</option>
              {[4, 8, 12, 15].map((n) => <option key={n} value={n}>+{n} weeks</option>)}
            </select>
          </label>
        </div>
        <p className="small muted">Tip: use "Repeat weekly" to add the whole semester timetable at once.</p>
        {error && <div className="alert alert-danger">{error}</div>}
        <div className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Create'}</button>
        </div>
      </form>
    </Modal>
  );
}
