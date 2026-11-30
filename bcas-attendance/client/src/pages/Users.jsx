import { useState } from 'react';
import api from '../api/client';
import useFetch from '../utils/useFetch';
import { useToast } from '../context/ToastContext';
import { parseCsv } from '../utils/format';
import { toCsvDownload } from '../utils/csvDownload';
import { Loader, ErrorBox, Empty, Modal, PageHead } from '../components/ui';

export default function Users() {
  const toast = useToast();
  const [filter, setFilter] = useState({ role: 'student', batchId: '', search: '', page: 1 });
  const [modal, setModal] = useState(null); // 'new' | 'import' | {password}
  const batches = useFetch('/batches');

  const qs = new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString();
  const { data, loading, error, reload } = useFetch(`/users?${qs}`);
  const pages = data ? Math.ceil(data.total / data.limit) : 1;

  async function toggle(u) {
    const verb = u.is_active ? 'Disable' : 'Enable';
    if (!window.confirm(`${verb} ${u.full_name}?`)) return;
    try {
      await api.put(`/users/${u.id}`, { isActive: !u.is_active });
      toast(`${u.full_name} ${u.is_active ? 'disabled' : 'enabled'}`);
      reload();
    } catch (err) { toast(err.message, 'error'); }
  }

  async function reset(u) {
    if (!window.confirm(`Reset password for ${u.full_name}?`)) return;
    try {
      const res = await api.post(`/users/${u.id}/reset-password`);
      setModal({ title: `New password for ${u.full_name}`, password: res.tempPassword });
    } catch (err) { toast(err.message, 'error'); }
  }

  return (
    <>
      <PageHead title="Users" sub="Students, lecturers and admin staff.">
        <button className="btn btn-ghost" onClick={() => setModal('import')}>Import students (CSV)</button>
        <button className="btn btn-primary" onClick={() => setModal('new')}>+ Add user</button>
      </PageHead>

      <div className="tabs">
        {['student', 'lecturer', 'admin'].map((r) => (
          <button key={r} className={filter.role === r ? 'active' : ''} onClick={() => setFilter({ ...filter, role: r, page: 1 })}>
            {r[0].toUpperCase() + r.slice(1)}s
          </button>
        ))}
      </div>

      <div className="filters card">
        <input className="search grow" placeholder="Search name, email or student no..." value={filter.search}
          onChange={(e) => setFilter({ ...filter, search: e.target.value, page: 1 })} />
        {filter.role === 'student' && (
          <select value={filter.batchId} onChange={(e) => setFilter({ ...filter, batchId: e.target.value, page: 1 })}>
            <option value="">All batches</option>
            {batches.data?.data.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
          </select>
        )}
      </div>

      <ErrorBox message={error} />
      {loading && !data ? <Loader /> : data.data.length === 0 ? <Empty title="No users found" /> : (
        <section className="card table-card">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                {filter.role === 'student' && <th>Student No</th>}
                {filter.role === 'student' && <th className="hide-sm">Batch</th>}
                <th className="hide-sm">Email</th>
                <th className="hide-sm">Last login</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.data.map((u) => (
                <tr key={u.id} className={u.is_active ? '' : 'inactive'}>
                  <td><strong>{u.full_name}</strong></td>
                  {filter.role === 'student' && <td className="mono">{u.student_no}</td>}
                  {filter.role === 'student' && <td className="hide-sm">{u.batch_code}</td>}
                  <td className="hide-sm small">{u.email}</td>
                  <td className="hide-sm small muted">{u.last_login_at ? u.last_login_at.slice(0, 16) : 'Never'}</td>
                  <td>{u.is_active ? <span className="badge badge-present">Active</span> : <span className="badge badge-muted">Disabled</span>}</td>
                  <td className="right nowrap">
                    <button className="btn btn-sm btn-ghost" onClick={() => reset(u)}>Reset password</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => toggle(u)}>{u.is_active ? 'Disable' : 'Enable'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pager">
            <span className="small muted">{data.total} total</span>
            <button className="btn btn-sm btn-ghost" disabled={filter.page <= 1} onClick={() => setFilter({ ...filter, page: filter.page - 1 })}>Prev</button>
            <span className="small">Page {filter.page} of {pages || 1}</span>
            <button className="btn btn-sm btn-ghost" disabled={filter.page >= pages} onClick={() => setFilter({ ...filter, page: filter.page + 1 })}>Next</button>
          </div>
        </section>
      )}

      {modal === 'new' && (
        <NewUser role={filter.role} batches={batches.data?.data || []} onClose={() => setModal(null)}
          onSaved={(pw, name) => { reload(); setModal(pw ? { title: `Account created for ${name}`, password: pw } : null); }} />
      )}
      {modal === 'import' && <ImportStudents batches={batches.data?.data || []} onClose={() => { setModal(null); reload(); }} />}
      {modal?.password && (
        <Modal title={modal.title} onClose={() => setModal(null)}>
          <p>Give this temporary password to the user. They should change it after the first login.</p>
          <div className="temp-pass">{modal.password}</div>
          <p className="small muted">This password will not be shown again.</p>
        </Modal>
      )}
    </>
  );
}

function NewUser({ role, batches, onClose, onSaved }) {
  const departments = useFetch('/departments');
  const [form, setForm] = useState({ role, fullName: '', email: '', studentNo: '', phone: '', batchId: '', departmentId: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(form).filter(([, v]) => v !== ''));
    try {
      const res = await api.post('/users', body);
      onSaved(res.tempPassword, form.fullName);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title="Add user" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Role
          <select value={form.role} onChange={set('role')}>
            <option value="student">Student</option>
            <option value="lecturer">Lecturer</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label>Full name<input value={form.fullName} onChange={set('fullName')} required /></label>
        <label>Email<input type="email" value={form.email} onChange={set('email')} required /></label>
        {form.role === 'student' ? (
          <div className="row-2">
            <label>Student number<input value={form.studentNo} onChange={set('studentNo')} placeholder="COM26J031" required /></label>
            <label>Batch
              <select value={form.batchId} onChange={set('batchId')} required>
                <option value="">Select batch</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
              </select>
            </label>
          </div>
        ) : (
          <label>Department
            <select value={form.departmentId} onChange={set('departmentId')}>
              <option value="">-</option>
              {departments.data?.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
        )}
        <label>Phone (optional)<input value={form.phone} onChange={set('phone')} placeholder="07XXXXXXXX" /></label>
        <p className="small muted">A temporary password will be created and shown once.</p>
        {error && <div className="alert alert-danger">{error}</div>}
        <div className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary">Create account</button>
        </div>
      </form>
    </Modal>
  );
}

function ImportStudents({ batches, onClose }) {
  const [batchId, setBatchId] = useState('');
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  function readFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const data = parseCsv(reader.result);
      const header = data[0].map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
      const col = (names) => header.findIndex((h) => names.includes(h));
      const iNo = col(['studentno', 'studentnumber', 'regno', 'id']);
      const iName = col(['fullname', 'name', 'studentname']);
      const iEmail = col(['email', 'emailaddress']);
      const iPhone = col(['phone', 'mobile', 'contact']);
      if (iNo < 0 || iName < 0 || iEmail < 0) {
        setError('CSV needs columns: Student No, Full Name, Email (Phone is optional)');
        setRows([]);
        return;
      }
      setError('');
      setRows(data.slice(1).map((r) => ({
        studentNo: r[iNo], fullName: r[iName], email: r[iEmail], phone: iPhone >= 0 ? r[iPhone] : undefined,
      })).filter((r) => r.studentNo));
    };
    reader.readAsText(file);
  }

  async function upload() {
    setBusy(true);
    try {
      setResult(await api.post('/users/import', { batchId, students: rows }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Import students from CSV" onClose={onClose} width={640}>
      {result ? (
        <>
          <div className="alert alert-info">{result.created.length} created, {result.skipped.length} skipped.</div>
          {result.skipped.length > 0 && (
            <ul className="small">{result.skipped.map((s) => <li key={s.studentNo}>{s.studentNo}: {s.reason}</li>)}</ul>
          )}
          {result.created.length > 0 && (
            <button className="btn btn-primary" onClick={() => toCsvDownload('student_logins.csv', result.created, [
              ['studentNo', 'Student No'], ['fullName', 'Name'], ['email', 'Email'], ['tempPassword', 'Temporary Password'],
            ])}>Download login details</button>
          )}
          <p className="small muted">Download now. Passwords are not shown again.</p>
        </>
      ) : (
        <div className="form">
          <label>Batch
            <select value={batchId} onChange={(e) => setBatchId(e.target.value)} required>
              <option value="">Select batch</option>
              {batches.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
            </select>
          </label>
          <label>CSV file<input type="file" accept=".csv" onChange={readFile} /></label>
          <p className="small muted">Columns: Student No, Full Name, Email, Phone. You can export this from the registration Excel sheet.</p>
          {error && <div className="alert alert-danger">{error}</div>}
          {rows.length > 0 && (
            <div className="preview">
              <strong>{rows.length} students found</strong>
              <table className="table compact">
                <tbody>{rows.slice(0, 5).map((r, i) => <tr key={i}><td>{r.studentNo}</td><td>{r.fullName}</td><td>{r.email}</td></tr>)}</tbody>
              </table>
              {rows.length > 5 && <p className="small muted">...and {rows.length - 5} more</p>}
            </div>
          )}
          <div className="modal-foot">
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={!batchId || !rows.length || busy} onClick={upload}>
              {busy ? 'Importing...' : `Import ${rows.length || ''}`}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
