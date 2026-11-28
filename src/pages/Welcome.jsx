import { useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { homeFor, useAuth } from '../lib/auth';
import { Logo } from '../components/ui';
import { useToken } from '../lib/portalSession';
import { TRAIN_TIME } from '../lib/portal';

/** Halaman awal: pilih masuk sebagai Orang tua atau Admin (dipisah supaya tidak membingungkan) */
export default function Welcome() {
  const { session, profile, loading, role } = useAuth();
  const token = useToken();
  useEffect(() => { document.title = 'PRODEMY · Brother Academy'; }, []);
  if (!loading && session && profile) return <Navigate to={homeFor(role)} replace />;
  if (token) return <Navigate to="/anak" replace />;
  return (
    <div className="wl">
      <div className="au-blob b1" aria-hidden="true" /><div className="au-blob b2" aria-hidden="true" />
      <div className="wl-in">
        <div className="wl-brand">
          <Logo size="lg" />
          <div><b>PRODEMY</b><small>Brother Academy</small></div>
        </div>
        <h1>Selamat datang</h1>
        <p className="wl-s">Pilih cara masuk yang sesuai dengan Anda.</p>
        <div className="wl-cards">
          <Link to="/masuk/ortu" className="wl-card parent">
            <span className="wl-ico"><i className="bi bi-people-fill" /></span>
            <b>Orang tua</b>
            <small>Cukup nama dan tanggal lahir anak. Pantau kehadiran, jadwal, dan bayar iuran.</small>
            <span className="wl-go">Masuk <i className="bi bi-arrow-right" /></span>
          </Link>
          <Link to="/masuk/admin" className="wl-card admin">
            <span className="wl-ico"><i className="bi bi-shield-lock-fill" /></span>
            <b>Admin</b>
            <small>Untuk admin dan bendahara Brother Academy.</small>
            <span className="wl-go">Masuk <i className="bi bi-arrow-right" /></span>
          </Link>
        </div>
        <div className="wl-chips">
          <span><i className="bi bi-calendar-check" /> Latihan {TRAIN_TIME} WITA</span>
          <span><i className="bi bi-clipboard2-check" /> Absensi</span>
          <span><i className="bi bi-cash-coin" /> Pembayaran</span>
        </div>
        <p className="wl-foot">Anak belum terdaftar? <Link to="/daftar">Daftar Brother Academy</Link></p>
      </div>
    </div>
  );
}
