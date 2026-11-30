import { useEffect } from 'react';

export function Loader({ text = 'Loading...' }) {
  return <div className="loader"><span className="spinner" /> {text}</div>;
}

export function ErrorBox({ message }) {
  if (!message) return null;
  return <div className="alert alert-danger">{message}</div>;
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

const statusText = { present: 'Present', late: 'Late', absent: 'Absent', excused: 'Excused' };

export function StatusBadge({ status }) {
  if (!status) return <span className="badge badge-muted">Not marked</span>;
  return <span className={`badge badge-${status}`}>{statusText[status] || status}</span>;
}

export function SessionBadge({ status }) {
  return <span className={`badge badge-s-${status}`}>{status}</span>;
}

export function Pct({ value, limit = 80 }) {
  if (value === null || value === undefined) return <span className="muted">-</span>;
  const cls = value < limit ? 'danger' : value < limit + 8 ? 'warn' : 'good';
  return <span className={`pct pct-${cls}`}>{value}%</span>;
}

export function Bar({ value, limit = 80 }) {
  const v = value ?? 0;
  const cls = v < limit ? 'danger' : v < limit + 8 ? 'warn' : 'good';
  return (
    <div className="bar">
      <div className={`bar-fill bar-${cls}`} style={{ width: `${v}%` }} />
      <div className="bar-limit" style={{ left: `${limit}%` }} title={`${limit}% limit`} />
    </div>
  );
}

export function Stat({ label, value, hint, tone }) {
  return (
    <div className={`stat ${tone ? 'stat-' + tone : ''}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value ?? '-'}</span>
      {hint && <span className="stat-hint">{hint}</span>}
    </div>
  );
}

export function Modal({ title, onClose, children, width = 520 }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal" style={{ maxWidth: width }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function PageHead({ title, sub, children }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
      </div>
      <div className="page-actions">{children}</div>
    </div>
  );
}
