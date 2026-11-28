import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo } from '../components/ui';
import { setToken } from '../lib/portalSession';
import RegisterForm from './portal/Register';

/** Halaman publik untuk mendaftarkan anak baru. Setelah berhasil, orang tua langsung masuk ke dashboard. */
export default function RegisterPage() {
  const nav = useNavigate();
  useEffect(() => { document.title = 'Daftar Academy · PRODEMY'; }, []);
  return (
    <div className="pub">
      <header className="pub-top">
        <div className="pub-in">
          <Link to="/masuk" className="brand-m"><Logo size="sm" /><span><b>PRODEMY</b><small>Brother Academy</small></span></Link>
          <div className="sp"><Link className="btn ghost sm" to="/masuk/ortu"><i className="bi bi-box-arrow-in-right" /> <span><span className="lbl-long">Sudah terdaftar? </span>Masuk</span></Link></div>
        </div>
      </header>
      <main className="pub-main">
        <Link to="/masuk" className="back-link"><i className="bi bi-arrow-left" /> Kembali</Link>
        <div className="pb-head">
          <h1>Daftar Brother Academy</h1>
          <p className="pb-mut">Isi data orang tua dan anak. Setelah itu Anda langsung masuk ke dashboard.</p>
        </div>
        <RegisterForm onDone={(token) => { if (token) setToken(token, false); nav('/anak', { replace: true }); }} />
      </main>
    </div>
  );
}
