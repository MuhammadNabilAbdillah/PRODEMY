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
        <div className="reg-hero">
          <div className="au-blob b1" aria-hidden="true" />
          <Link to="/masuk" className="back-link glass"><i className="bi bi-arrow-left" /> Kembali</Link>
          <h1>Daftar Brother Academy</h1>
          <p>Isi data orang tua dan anak. Setelah itu Anda langsung masuk ke dashboard.</p>
          <ol className="reg-steps">
            <li><b>1</b> Data orang tua</li><li><b>2</b> Pilih paket</li><li><b>3</b> Data anak</li>
          </ol>
        </div>
        <RegisterForm onDone={(token) => { if (token) setToken(token, false); nav('/anak', { replace: true }); }} />
      </main>
    </div>
  );
}
