import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, homeFor, useAuth } from './lib/auth';
import { ToastProvider } from './components/ui';
import Layout from './components/Layout';
import Login from './pages/Login';
import Welcome from './pages/Welcome';
import ParentLogin from './pages/ParentLogin';
import RegisterPage from './pages/RegisterPage';
import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import StudentForm from './pages/StudentForm';
import StudentProfile from './pages/StudentProfile';
import StudentImport from './pages/StudentImport';
import Trials from './pages/Trials';
import Stopped from './pages/Stopped';
import Members from './pages/Members';
import Attendance from './pages/Attendance';
import Payments from './pages/Payments';
import Arrears from './pages/Arrears';
import Submissions from './pages/Submissions';
import Reports from './pages/Reports';
import Coaches from './pages/Coaches';
import CoachForm from './pages/CoachForm';
import CoachProfile from './pages/CoachProfile';
import Settings from './pages/Settings';
import Search from './pages/Search';
import PortalLayout from './pages/portal/PortalLayout';
import PortalDashboard from './pages/portal/PortalDashboard';
import PortalPayments from './pages/portal/PortalPayments';
import { useToken } from './lib/portalSession';

const ROLES = ['admin', 'bendahara'];

/**
 * Penjaga halaman: semua halaman (kecuali masuk dan buat akun) WAJIB login.
 * Ini hanya lapisan tampilan; yang benar-benar mengunci data adalah aturan keamanan (RLS) dan fungsi di database.
 * Peran yang tidak cocok dialihkan ke halaman miliknya sendiri.
 */
function Gate({ allow, children, to = '/masuk' }) {
  const { session, profile, role, loading, signOut } = useAuth();
  if (loading) return <div className="splash">Memuat...</div>;
  if (!session) return <Navigate to={to} replace />;
  if (!profile || !ROLES.includes(role)) return (
    <div className="splash" style={{ flexDirection: 'column', gap: 12 }}>
      <div>Akun ini belum punya profil. Hubungi admin.</div>
      <button className="btn" onClick={signOut}>Keluar</button>
    </div>
  );
  if (!allow.includes(role)) return <Navigate to={homeFor(role)} replace />;
  return children;
}
/** Orang tua: wajib masuk dulu (token sesi). Token diperiksa server di setiap permintaan data. */
function ParentGate({ children }) {
  const token = useToken();
  return token ? children : <Navigate to="/masuk/ortu" replace />;
}
function AdminOnly({ children }) {
  const { isAdmin } = useAuth();
  return isAdmin ? children : <Navigate to="/payments" replace />;
}
const A = (el) => <AdminOnly>{el}</AdminOnly>;

/** Alamat utama: belum login ke halaman masuk, sudah login ke halaman sesuai peran */
function Home() {
  const { session, role, loading } = useAuth();
  const token = useToken();
  if (loading) return <div className="splash">Memuat...</div>;
  return <Navigate to={session && role ? homeFor(role) : token ? '/anak' : '/masuk'} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/masuk" element={<Welcome />} />
            <Route path="/masuk/admin" element={<Login />} />
            <Route path="/masuk/ortu" element={<ParentLogin />} />
            <Route path="/login" element={<Navigate to="/masuk" replace />} />
            <Route path="/daftar" element={<RegisterPage />} />

            {/* ===== orang tua: wajib login ===== */}
            <Route element={<ParentGate><PortalLayout /></ParentGate>}>
              <Route path="/anak" element={<PortalDashboard />} />
              <Route path="/anak/pembayaran" element={<PortalPayments />} />
            </Route>

            {/* ===== admin / bendahara: wajib login ===== */}
            <Route element={<Gate allow={['admin', 'bendahara']} to="/masuk/admin"><Layout /></Gate>}>
              <Route path="/dashboard" element={A(<Dashboard />)} />
              <Route path="/students" element={A(<Students />)} />
              <Route path="/students/new" element={A(<StudentForm />)} />
              <Route path="/students/import" element={A(<StudentImport />)} />
              <Route path="/students/:id" element={A(<StudentProfile />)} />
              <Route path="/students/:id/edit" element={A(<StudentForm />)} />
              <Route path="/trials" element={A(<Trials />)} />
              <Route path="/stopped" element={A(<Stopped />)} />
              <Route path="/attendance" element={A(<Attendance mode="students" />)} />
              <Route path="/coach-attendance" element={A(<Attendance mode="coaches" />)} />
              <Route path="/reports" element={A(<Reports />)} />
              <Route path="/coaches" element={A(<Coaches />)} />
              <Route path="/coaches/new" element={A(<CoachForm />)} />
              <Route path="/coaches/:id" element={A(<CoachProfile />)} />
              <Route path="/coaches/:id/edit" element={A(<CoachForm />)} />
              <Route path="/search" element={A(<Search />)} />
              <Route path="/members" element={<Members />} />
              <Route path="/payments" element={<Payments />} />
              <Route path="/payments/arrears" element={<Arrears />} />
              <Route path="/payments/proofs" element={<Submissions />} />
              <Route path="/settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
