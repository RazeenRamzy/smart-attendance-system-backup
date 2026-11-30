import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { download } from '../api/client';
import useFetch from '../utils/useFetch';
import { useToast } from '../context/ToastContext';
import { fmtDate, fmtTime, todayStr } from '../utils/format';
import { Loader, ErrorBox, PageHead, SessionBadge, StatusBadge, Stat } from '../components/ui';

const options = [
  ['present', 'P'],
  ['late', 'L'],
  ['absent', 'A'],
  ['excused', 'E'],
];

export default function SessionDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(`/sessions/${id}`);

  const [changes, setChanges] = useState({}); // studentId -> status (not saved yet)
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  const session = data?.session;
  const isOpen = session?.status === 'open';

  // while open, refresh every 5s so QR scans show up live
  useEffect(() => {
    if (!isOpen) return;
    const t = setInterval(reload, 5000);
    return () => clearInterval(t);
  }, [isOpen, reload]);

  const roster = useMemo(() => {
    const list = data?.roster || [];
    const s = search.toLowerCase();
    return list
      .map((r) => ({ ...r, current: changes[r.student_id] || r.status }))
      .filter((r) => !s || r.full_name.toLowerCase().includes(s) || r.student_no.toLowerCase().includes(s));
  }, [data, changes, search]);

  if (loading && !data) return <Loader />;
  if (error) return <ErrorBox message={error} />;

  const count = (st) => (data.roster || []).filter((r) => (changes[r.student_id] || r.status) === st).length;
  const unmarked = data.roster.filter((r) => !(changes[r.student_id] || r.status)).length;
  const changed = Object.keys(changes).length;

  async function action(name, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      const res = name === 'delete' ? await api.del(`/sessions/${id}`) : await api.post(`/sessions/${id}/${name}`);
      toast(res.message + (res.markedAbsent ? ` · ${res.markedAbsent} marked absent` : ''));
      if (name === 'delete') return navigate('/sessions');
      if (name === 'open') return navigate(`/sessions/${id}/qr`);
      reload();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function setStatus(studentId, status) {
    setChanges((c) => ({ ...c, [studentId]: status }));
  }

  function markRestPresent() {
    const next = { ...changes };
    data.roster.forEach((r) => { if (!(changes[r.student_id] || r.status)) next[r.student_id] = 'present'; });
    setChanges(next);
  }

  async function save() {
    if (session.status === 'closed' && !window.confirm('This session is closed. Changes will be recorded in the audit log. Continue?')) return;
    setBusy(true);
    try {
      const records = Object.entries(changes).map(([studentId, status]) => ({ studentId: Number(studentId), status }));
      const res = await api.put(`/sessions/${id}/attendance`, { records });
      toast(res.message);
      setChanges({});
      reload();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const canMark = session.status === 'open' || session.status === 'closed';
  const isToday = session.session_date === todayStr();

  return (
    <>
      <div className="no-print"><Link to="/sessions" className="small">← Back to sessions</Link></div>
      <PageHead
        title={`${session.module_code} · ${session.batch_code}`}
        sub={`${session.module_name} — ${fmtDate(session.session_date)}, ${fmtTime(session.start_time)} - ${fmtTime(session.end_time)}${session.room ? ' · ' + session.room : ''}`}
      >
        <SessionBadge status={session.status} />
      </PageHead>

      <div className="toolbar no-print">
        {session.status === 'scheduled' && (
          <>
            <button className="btn btn-primary" disabled={busy || !isToday} onClick={() => action('open')}
              title={isToday ? '' : 'You can open a session only on its date'}>
              Start session & show QR
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => action('cancel', 'Cancel this session? Students will not be marked.')}>Cancel session</button>
          </>
        )}
        {session.status === 'cancelled' && (
          <button className="btn btn-ghost" disabled={busy} onClick={() => action('delete', 'Delete this session permanently?')}>Delete</button>
        )}
        {isOpen && (
          <>
            <Link className="btn btn-primary" to={`/sessions/${id}/qr`}>Show QR on screen</Link>
            <button className="btn btn-danger" disabled={busy}
              onClick={() => action('close', `Close attendance? ${unmarked} student(s) not marked will be marked absent.`)}>
              Close attendance
            </button>
          </>
        )}
        <button className="btn btn-ghost" onClick={() => window.print()}>Print register</button>
        <button className="btn btn-ghost" onClick={() =>
          download(`/sessions/${id}/export`, `${session.module_code}_${session.batch_code}_${session.session_date}.csv`).catch((e) => toast(e.message, 'error'))
        }>Export CSV</button>
      </div>

      {session.status === 'scheduled' && !isToday && (
        <div className="alert alert-info no-print">This session is on {fmtDate(session.session_date)}. You can start it on that day.</div>
      )}

      <div className="stats stats-sm">
        <Stat label="Students" value={data.roster.length} />
        <Stat label="Present" value={count('present')} tone="good" />
        <Stat label="Late" value={count('late')} tone="warn" />
        <Stat label="Absent" value={count('absent')} tone="danger" />
        <Stat label="Excused" value={count('excused')} />
        <Stat label="Not marked" value={unmarked} />
      </div>

      <section className="card table-card">
        <div className="card-head no-print">
          <input className="search" placeholder="Search name or student no..." value={search} onChange={(e) => setSearch(e.target.value)} />
          {canMark && unmarked > 0 && (
            <button className="btn btn-sm btn-ghost" onClick={markRestPresent}>Mark remaining present</button>
          )}
        </div>

        <table className="table roster">
          <thead>
            <tr>
              <th className="hide-sm">#</th>
              <th className="hide-sm">Student No</th>
              <th>Name</th>
              <th className="no-print">Status</th>
              <th className="no-print hide-sm">How</th>
              <th className="print-only">Signature</th>
            </tr>
          </thead>
          <tbody>
            {roster.map((r, i) => (
              <tr key={r.student_id} className={changes[r.student_id] ? 'changed' : ''}>
                <td className="muted hide-sm">{i + 1}</td>
                <td className="mono hide-sm">{r.student_no}</td>
                <td>{r.full_name}<div className="show-sm mono muted">{r.student_no}</div></td>
                <td className="no-print">
                  {canMark ? (
                    <div className="seg">
                      {options.map(([value, label]) => (
                        <button key={value} type="button" title={value}
                          className={`seg-btn seg-${value} ${r.current === value ? 'active' : ''}`}
                          onClick={() => setStatus(r.student_id, value)}>
                          {label}
                        </button>
                      ))}
                    </div>
                  ) : <StatusBadge status={r.status} />}
                </td>
                <td className="no-print hide-sm small muted">
                  {r.method === 'qr' ? 'QR scan' : r.method === 'auto' ? 'Auto (closed)' : r.method === 'manual' ? 'By lecturer' : '-'}
                  {r.marked_at && r.method === 'qr' && ` · ${fmtTime(r.marked_at.slice(11))}`}
                </td>
                <td className="print-only sign-cell" />
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {changed > 0 && (
        <div className="save-bar no-print">
          <span>{changed} unsaved change(s)</span>
          <button className="btn btn-ghost" onClick={() => setChanges({})}>Discard</button>
          <button className="btn btn-primary" disabled={busy} onClick={save}>Save attendance</button>
        </div>
      )}
    </>
  );
}
