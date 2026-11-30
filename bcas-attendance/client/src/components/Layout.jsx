import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const menus = {
  admin: [
    ['/', 'Dashboard'],
    ['/sessions', 'Sessions'],
    ['/classes', 'Classes'],
    ['/reports', 'Reports'],
    ['/users', 'Users'],
    ['/setup', 'Academic Setup'],
    ['/audit', 'Audit Log'],
  ],
  lecturer: [
    ['/', 'Dashboard'],
    ['/sessions', 'My Sessions'],
    ['/classes', 'My Classes'],
    ['/reports', 'Reports'],
  ],
  student: [
    ['/', 'Dashboard'],
    ['/my-attendance', 'My Attendance'],
  ],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">B</div>
          <div>
            <strong>BCAS Campus</strong>
            <span>Attendance System</span>
          </div>
        </div>

        <nav onClick={() => setOpen(false)}>
          {menus[user.role].map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>
          ))}
        </nav>

        <div className="sidebar-foot">
          <NavLink to="/profile" className="me" onClick={() => setOpen(false)}>
            <div className="avatar">{user.fullName.charAt(0)}</div>
            <div>
              <strong>{user.fullName}</strong>
              <span>{user.studentNo || user.role}</span>
            </div>
          </NavLink>
          <button className="btn btn-ghost btn-block" onClick={logout}>Logout</button>
        </div>
      </aside>

      {open && <div className="sidebar-bg" onClick={() => setOpen(false)} />}

      <main className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Menu">☰</button>
          <span className="topbar-title">BCAS Attendance</span>
        </header>
        <div className="content" key={location.pathname}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
