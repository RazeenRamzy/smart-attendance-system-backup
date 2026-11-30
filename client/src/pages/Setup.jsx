import { useState } from 'react';
import api from '../api/client';
import useFetch from '../utils/useFetch';
import { useToast } from '../context/ToastContext';
import { Loader, PageHead } from '../components/ui';

// departments, batches and modules on one page - admin sets these up once per intake
export default function Setup() {
  const departments = useFetch('/departments');
  const batches = useFetch('/batches');
  const modules = useFetch('/modules');

  if (departments.loading) return <Loader />;
  const deps = departments.data?.data || [];

  return (
    <>
      <PageHead title="Academic Setup" sub="Set these once per intake. Then create classes and add students." />
      <div className="grid-3">
        <SetupCard
          title="Departments"
          rows={deps}
          columns={[['code', 'Code'], ['name', 'Name'], ['batch_count', 'Batches']]}
          fields={[['code', 'Code', 'COM'], ['name', 'Name', 'School of Computing']]}
          url="/departments"
          onSaved={departments.reload}
        />
        <SetupCard
          title="Batches"
          rows={batches.data?.data || []}
          columns={[['code', 'Code'], ['intake_year', 'Year'], ['student_count', 'Students']]}
          fields={[['code', 'Code', 'HND-COM-26J'], ['name', 'Name', 'HND in Computing - Jan 2026'], ['intakeYear', 'Intake year', '2026']]}
          needsDepartment={deps}
          url="/batches"
          onSaved={batches.reload}
        />
        <SetupCard
          title="Modules"
          rows={modules.data?.data || []}
          columns={[['code', 'Code'], ['name', 'Name']]}
          fields={[['code', 'Code', 'U1-PROG'], ['name', 'Name', 'Unit 1: Programming']]}
          needsDepartment={deps}
          url="/modules"
          onSaved={modules.reload}
        />
      </div>
    </>
  );
}

function SetupCard({ title, rows, columns, fields, needsDepartment, url, onSaved }) {
  const toast = useToast();
  const empty = Object.fromEntries(fields.map(([k]) => [k, '']));
  const [form, setForm] = useState({ ...empty, departmentId: '' });
  const [open, setOpen] = useState(false);

  async function save(e) {
    e.preventDefault();
    try {
      const body = { ...form };
      if (!needsDepartment) delete body.departmentId;
      await api.post(url, body);
      toast(`${title.slice(0, -1)} added`);
      setForm({ ...empty, departmentId: '' });
      setOpen(false);
      onSaved();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <section className="card table-card">
      <div className="card-head">
        <h3>{title}</h3>
        <button className="btn btn-sm" onClick={() => setOpen(!open)}>{open ? 'Close' : '+ Add'}</button>
      </div>

      {open && (
        <form className="form inline-form" onSubmit={save}>
          {needsDepartment && (
            <select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} required>
              <option value="">Department</option>
              {needsDepartment.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
            </select>
          )}
          {fields.map(([key, label, ph]) => (
            <input key={key} placeholder={`${label} (e.g. ${ph})`} value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })} required />
          ))}
          <button className="btn btn-primary btn-sm">Save</button>
        </form>
      )}

      <table className="table compact">
        <thead><tr>{columns.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.id}>{columns.map(([k]) => <td key={k}>{r[k]}</td>)}</tr>)}
        </tbody>
      </table>
    </section>
  );
}
