import { useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHead } from '../components/ui';

export default function Profile() {
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [error, setError] = useState('');

  async function save(e) {
    e.preventDefault();
    if (form.newPassword !== form.confirm) return setError('New passwords do not match');
    try {
      await api.put('/auth/password', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast('Password changed');
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <PageHead title="My Profile" />
      <div className="grid-2">
        <section className="card">
          <h3>{user.fullName}</h3>
          <p className="muted">{user.email}</p>
          {user.studentNo && <p>Student No: <span className="mono">{user.studentNo}</span></p>}
          <p>Role: {user.role}</p>
        </section>
        <section className="card">
          <h3>Change password</h3>
          <form className="form" onSubmit={save}>
            <label>Current password<input type="password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} required /></label>
            <label>New password<input type="password" minLength={8} value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} required /></label>
            <label>Confirm new password<input type="password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} required /></label>
            {error && <div className="alert alert-danger">{error}</div>}
            <button className="btn btn-primary">Update password</button>
          </form>
        </section>
      </div>
    </>
  );
}
