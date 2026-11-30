import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') || '/';

  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={next} replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(form.username.trim(), form.password);
      navigate(next, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-side">
        <div className="brand-mark big">B</div>
        <h1>BCAS Campus<br />Attendance System</h1>
        <p>No more paper sheets. Mark attendance with a QR scan, see it live, and get reports in one click.</p>
        <ul>
          <li>QR attendance in under a minute for a full class</li>
          <li>Live records for admin, no sheet handover</li>
          <li>Low attendance alerts before exam eligibility</li>
        </ul>
      </div>

      <form className="login-card" onSubmit={submit}>
        <h2>Sign in</h2>
        <p className="muted">Staff use email. Students can use their student number.</p>
        {next.startsWith('/scan') && (
          <div className="alert alert-info">Login to mark your attendance for this class.</div>
        )}

        <label>Email or student number
          <input
            autoFocus
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            placeholder="e.g. COM26J001"
            autoComplete="username"
            required
          />
        </label>
        <label>Password
          <input
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            autoComplete="current-password"
            required
          />
        </label>

        {error && <div className="alert alert-danger">{error}</div>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Signing in...' : 'Sign in'}
        </button>
        <p className="muted small center">Forgot password? Contact the academic office.</p>
      </form>
    </div>
  );
}
