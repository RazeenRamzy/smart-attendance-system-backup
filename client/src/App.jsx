import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import { Loader } from './components/ui';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Sessions from './pages/Sessions';
import SessionDetail from './pages/SessionDetail';
import QrScreen from './pages/QrScreen';
import Scan from './pages/Scan';
import Classes from './pages/Classes';
import Reports from './pages/Reports';
import Users from './pages/Users';
import Setup from './pages/Setup';
import MyAttendance from './pages/MyAttendance';
import AuditLog from './pages/AuditLog';
import Profile from './pages/Profile';

function Protected({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Loader />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const staff = ['admin', 'lecturer'];

  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      {/* full screen pages, no sidebar */}
      <Route path="/sessions/:id/qr" element={<Protected roles={staff}><QrScreen /></Protected>} />
      <Route path="/scan" element={<Protected roles={['student']}><Scan /></Protected>} />

      <Route element={<Protected><Layout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="sessions" element={<Protected roles={staff}><Sessions /></Protected>} />
        <Route path="sessions/:id" element={<Protected roles={staff}><SessionDetail /></Protected>} />
        <Route path="classes" element={<Protected roles={staff}><Classes /></Protected>} />
        <Route path="reports" element={<Protected roles={staff}><Reports /></Protected>} />
        <Route path="users" element={<Protected roles={['admin']}><Users /></Protected>} />
        <Route path="setup" element={<Protected roles={['admin']}><Setup /></Protected>} />
        <Route path="audit" element={<Protected roles={['admin']}><AuditLog /></Protected>} />
        <Route path="my-attendance" element={<Protected roles={['student']}><MyAttendance /></Protected>} />
        <Route path="profile" element={<Profile />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
