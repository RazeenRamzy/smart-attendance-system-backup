import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import useFetch from '../utils/useFetch';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Loader, ErrorBox, Empty, Modal, PageHead } from '../components/ui';

export default function Classes() {
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';
  const { data, loading, error, reload } = useFetch('/classes');
  const [edit, setEdit] = useState(null); // null | {} (new) | class row

  if (loading) return <Loader />;

  return (
    <>
      <PageHead title={isAdmin ? 'Classes' : 'My Classes'} sub="A class is one module taught to one batch.">
        {isAdmin && <button className="btn btn-primary" onClick={() => setEdit({})}>+ New class</button>}
      </PageHead>
      <ErrorBox message={error} />

      {data?.data.length === 0 ? (
        <Empty title="No classes yet">{isAdmin ? 'Create a class to assign a lecturer to a batch.' : 'Ask the academic office to assign you a class.'}</Empty>
      ) : (
        <div className="cards">
          {data.data.map((c) => (
            <div key={c.id} className={`card class-card ${c.is_active ? '' : 'inactive'}`}>
              <div className="class-code">{c.module_code}</div>
              <h3>{c.module_name}</h3>
              <p className="muted small">{c.batch_code} · {c.lecturer_name}</p>
              <div className="class-meta">
                <span><strong>{c.student_count}</strong> students</span>
                <span><strong>{c.sessions_held}</strong> sessions held</span>
                {!c.is_active && <span className="badge badge-muted">Inactive</span>}
              </div>
              <div className="class-actions">
                <Link className="btn btn-sm" to={`/reports?class=${c.id}`}>Report</Link>
                {isAdmin && <button className="btn btn-sm btn-ghost" onClick={() => setEdit(c)}>Edit</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {edit && <ClassForm row={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </>
  );
}

function ClassForm({ row, onClose, onSaved }) {
  const toast = useToast();
  const isNew = !row.id;
  const modules = useFetch(isNew ? '/modules' : null);
  const batches = useFetch(isNew ? '/batches' : null);
  const lecturers = useFetch('/users?role=lecturer&active=1&limit=100');

  const [form, setForm] = useState({
    moduleId: '', batchId: '', lecturerId: row.lecturer_id || '', isActive: row.is_active !== 0,
  });
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    try {
      if (isNew) await api.post('/classes', { moduleId: form.moduleId, batchId: form.batchId, lecturerId: form.lecturerId });
      else await api.put(`/classes/${row.id}`, { lecturerId: Number(form.lecturerId), isActive: form.isActive });
      toast(isNew ? 'Class created' : 'Class updated');
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title={isNew ? 'New class' : `Edit ${row.module_code} · ${row.batch_code}`} onClose={onClose}>
      <form className="form" onSubmit={save}>
        {isNew && (
          <>
            <label>Module
              <select value={form.moduleId} onChange={set('moduleId')} required>
                <option value="">Select module</option>
                {modules.data?.data.map((m) => <option key={m.id} value={m.id}>{m.code} - {m.name}</option>)}
              </select>
            </label>
            <label>Batch
              <select value={form.batchId} onChange={set('batchId')} required>
                <option value="">Select batch</option>
                {batches.data?.data.map((b) => <option key={b.id} value={b.id}>{b.code} ({b.student_count} students)</option>)}
              </select>
            </label>
          </>
        )}
        <label>Lecturer
          <select value={form.lecturerId} onChange={set('lecturerId')} required>
            <option value="">Select lecturer</option>
            {lecturers.data?.data.map((l) => <option key={l.id} value={l.id}>{l.full_name}</option>)}
          </select>
        </label>
        {!isNew && (
          <label className="check">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            Class is active
          </label>
        )}
        {error && <div className="alert alert-danger">{error}</div>}
        <div className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
