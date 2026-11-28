import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { configured } from '../lib/supabase';
import { useToken } from '../lib/portalSession';
import { fmtWait, lockLeft, loginFailed, loginOk } from '../lib/security';
import { Logo, useToast } from '../components/ui';
import * as P from '../lib/portal';
import * as U from '../lib/utils';

/** Masuk orang tua: cukup nama lengkap anak + tanggal lahir anak (tanpa akun dan password) */
export default function ParentLogin() {
  const toast = useToast();
  const nav = useNavigate();
  const token = useToken();
  const [name, setName] = useState('');
  const [birth, setBirth] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(lockLeft());

  useEffect(() => { document.title = 'Masuk Orang tua · PRODEMY'; }, []);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setInterval(() => setWait(lockLeft()), 1000);
    return () => clearInterval(t);
  }, [wait > 0]); // eslint-disable-line

  if (token) return <Navigate to="/anak" replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (lockLeft() > 0) return setWait(lockLeft());
    setBusy(true);
    try { await P.loginPortal(name, birth, remember); loginOk(); nav('/anak', { replace: true }); }
    catch (x) { loginFailed(); toast.error(P.cleanErr(x)); }
    finally { setBusy(false); setWait(lockLeft()); }
  };

  return (
    <div className="auth ortu">
      <div className="auth-card">
        <Link to="/masuk" className="auth-back"><i className="bi bi-arrow-left" /> Pilih jenis masuk</Link>
        <div className="auth-brand">
          <Logo size="lg" />
          <div><b>PRODEMY</b><small>Brother Academy</small></div>
        </div>
        <form onSubmit={submit}>
          <span className="auth-badge"><i className="bi bi-people-fill" /></span>
          <h1>Masuk sebagai Orang tua</h1>
          <p className="s">Cukup tulis nama lengkap dan tanggal lahir anak. Tidak perlu akun atau password.</p>
          {!configured && <div className="alert red">File .env belum diisi (VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY).</div>}
          <div className="auth-f">
            <label htmlFor="pn">Nama lengkap anak</label>
            <div className="ic"><i className="bi bi-person" /><input id="pn" value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="off" placeholder="Contoh: Muhammad Rafi Pratama" /></div>
          </div>
          <div className="auth-f">
            <label htmlFor="pb">Tanggal lahir anak</label>
            <div className="ic"><i className="bi bi-calendar-event" /><input id="pb" type="date" max={U.todayStr()} value={birth} onChange={(e) => setBirth(e.target.value)} /></div>
          </div>
          <label className="auth-check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Ingat saya di perangkat ini <small>(jangan dicentang di perangkat umum)</small></label>
          <button className="btn auth-go" disabled={busy || name.trim().length < 2 || !birth || wait > 0}>{wait > 0 ? `Coba lagi dalam ${fmtWait(wait)}` : busy ? 'Memeriksa...' : 'Masuk'}</button>
          <p className="auth-alt">Anak belum terdaftar? <Link to="/daftar">Daftar di sini</Link></p>
          <p className="auth-alt sm"><Link to="/masuk/admin">Admin atau bendahara? Masuk di sini</Link></p>
        </form>
      </div>
    </div>
  );
}
