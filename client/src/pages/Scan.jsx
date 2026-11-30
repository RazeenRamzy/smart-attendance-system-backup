import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function Scan() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const [result, setResult] = useState(null);
  const sent = useRef(false); // stop double submit in dev StrictMode

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;

    const sessionId = params.get('s');
    const token = params.get('t');
    if (!sessionId || !token) {
      setResult({ ok: false, message: 'This link is not a valid attendance QR.' });
      return;
    }

    api.post('/attendance/scan', { sessionId, token })
      .then((d) => setResult({ ok: true, ...d }))
      .catch((err) => setResult({ ok: false, message: err.message }));
  }, [params]);

  return (
    <div className="scan-page">
      <div className="scan-card">
        {!result && <><div className="spinner big" /><p>Marking your attendance...</p></>}

        {result?.ok && (
          <>
            <div className={`scan-icon ${result.status === 'late' ? 'warn' : 'good'}`}>✓</div>
            <h2>{result.message}</h2>
            <p className="muted">{result.moduleCode} · {new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</p>
            <p><strong>{user.fullName}</strong><br /><span className="muted">{user.studentNo}</span></p>
          </>
        )}

        {result && !result.ok && (
          <>
            <div className="scan-icon bad">!</div>
            <h2>Could not mark attendance</h2>
            <p>{result.message}</p>
          </>
        )}

        {result && <Link to="/" className="btn btn-ghost btn-block">Go to my dashboard</Link>}
      </div>
    </div>
  );
}
