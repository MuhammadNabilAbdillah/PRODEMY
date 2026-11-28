import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { configured } from '../lib/supabase';
import { useToken } from '../lib/portalSession';
import { fmtWait, lockLeft, loginFailed, loginOk } from '../lib/security';
import { useToast } from '../components/ui';
import AuthShell from '../components/AuthShell';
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
    <AuthShell tone="ortu">
      <Link to="/masuk" className="au-back"><i className="bi bi-arrow-left" /> Pilih jenis masuk</Link>
      <form onSubmit={submit}>
        <span className="au-badge"><i className="bi bi-people-fill" /></span>
        <h1>Masuk sebagai Orang tua</h1>
        <p className="au-s">Cukup tulis nama lengkap dan tanggal lahir anak. Tidak perlu akun atau password.</p>
        {!configured && <div className="alert red">File .env belum diisi (VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY).</div>}
        <div className="au-f">
          <label htmlFor="pn">Nama lengkap anak</label>
          <div className="au-ic"><i className="bi bi-person" /><input id="pn" value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="off" placeholder="Contoh: Muhammad Rafi Pratama" /></div>
        </div>
        <div className="au-f">
          <label htmlFor="pb">Tanggal lahir anak</label>
          <div className="au-ic"><i className="bi bi-calendar-event" /><input id="pb" type="date" max={U.todayStr()} value={birth} onChange={(e) => setBirth(e.target.value)} /></div>
          <small className="au-help">Pilih dari kalender sesuai tanggal lahir anak.</small>
        </div>
        <label className="au-check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /><span><b>Ingat saya di perangkat ini</b><small>Jangan dicentang di perangkat umum</small></span></label>
        <button className="btn au-go" disabled={busy || name.trim().length < 2 || !birth || wait > 0}>{wait > 0 ? `Coba lagi dalam ${fmtWait(wait)}` : busy ? 'Memeriksa...' : <>Masuk <i className="bi bi-arrow-right" /></>}</button>
        <p className="au-alt">Anak belum terdaftar? <Link to="/daftar">Daftar di sini</Link></p>
        <div className="au-or"><span>atau</span></div>
        <Link className="au-switch" to="/masuk/admin"><i className="bi bi-shield-lock-fill" /> Masuk sebagai Admin</Link>
      </form>
    </AuthShell>
  );
}
