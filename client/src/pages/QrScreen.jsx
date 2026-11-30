import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import api from '../api/client';
import { useToast } from '../context/ToastContext';

// This page goes on the projector. The code changes every 30 seconds,
// so a photo sent to a friend outside the class will not work.
export default function QrScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [qr, setQr] = useState(null);
  const [error, setError] = useState('');
  const [left, setLeft] = useState(0);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const data = await api.get(`/sessions/${id}/qr`);
        if (!stop) { setQr(data); setLeft(data.secondsLeft); setError(''); }
      } catch (err) {
        if (!stop) setError(err.message);
      }
    }
    load();
    const poll = setInterval(load, 3000);
    const tick = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => { stop = true; clearInterval(poll); clearInterval(tick); };
  }, [id]);

  async function close() {
    if (!window.confirm('Close attendance now? Students not marked will be absent.')) return;
    try {
      const res = await api.post(`/sessions/${id}/close`);
      toast(`Attendance closed · ${res.markedAbsent} marked absent`);
      navigate(`/sessions/${id}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  if (error) {
    return (
      <div className="qr-page">
        <div className="alert alert-danger">{error}</div>
        <Link to={`/sessions/${id}`} className="btn">Back to session</Link>
      </div>
    );
  }
  if (!qr) return <div className="qr-page">Loading QR...</div>;

  const url = `${window.location.origin}/scan?s=${qr.sessionId}&t=${qr.token}`;
  const pct = qr.total ? Math.round((qr.marked / qr.total) * 100) : 0;

  return (
    <div className="qr-page">
      <div className="qr-top">
        <Link to={`/sessions/${id}`} className="btn btn-ghost">← Class list</Link>
        <button className="btn btn-danger" onClick={close}>Close attendance</button>
      </div>

      <h1>Scan to mark your attendance</h1>
      <p className="muted">Open your phone camera, scan the code, and login with your student number.</p>

      <div className="qr-box">
        <QRCodeSVG value={url} size={360} level="M" marginSize={2} />
        <div className="qr-timer">
          <div className="qr-timer-fill" style={{ width: `${(left / 30) * 100}%` }} />
        </div>
        <span className="small muted">New code in {left}s</span>
      </div>

      <div className="qr-count">
        <strong>{qr.marked}</strong> / {qr.total} students marked
        <div className="bar"><div className="bar-fill bar-good" style={{ width: `${pct}%` }} /></div>
      </div>
    </div>
  );
}
