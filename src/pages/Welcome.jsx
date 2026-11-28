import { useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { homeFor, useAuth } from '../lib/auth';
import { Logo } from '../components/ui';
import { useToken } from '../lib/portalSession';

/** Halaman awal: pilih masuk sebagai Admin atau sebagai Orang tua (dipisah supaya orang tua tidak bingung) */
export default function Welcome() {
  const { session, profile, loading, role } = useAuth();
  const token = useToken();
  useEffect(() => { document.title = 'PRODEMY · Brother Academy'; }, []);
  if (!loading && session && profile) return <Navigate to={homeFor(role)} replace />;
  if (token) return <Navigate to="/anak" replace />;
  return (
    <div className="wel">
      <div className="wel-in">
        <div className="wel-brand">
          <Logo size="lg" />
          <div><b>PRODEMY</b><small>Brother Academy</small></div>
        </div>
        <h1>Selamat datang</h1>
        <p className="wel-s">Pilih cara masuk yang sesuai.</p>
        <div className="wel-cards">
          <Link to="/masuk/ortu" className="wel-card parent">
            <span className="wel-ico"><i className="bi bi-people-fill" /></span>
            <b>Masuk sebagai Orang tua</b>
            <small>Cukup nama dan tanggal lahir anak. Pantau kehadiran, jadwal, dan bayar iuran.</small>
            <span className="wel-go">Masuk <i className="bi bi-arrow-right" /></span>
          </Link>
          <Link to="/masuk/admin" className="wel-card admin">
            <span className="wel-ico"><i className="bi bi-shield-lock-fill" /></span>
            <b>Masuk sebagai Admin</b>
            <small>Untuk admin dan bendahara Brother Academy.</small>
            <span className="wel-go">Masuk <i className="bi bi-arrow-right" /></span>
          </Link>
        </div>
        <p className="wel-foot">Anak belum terdaftar? <Link to="/daftar">Daftar Brother Academy</Link></p>
      </div>
    </div>
  );
}
