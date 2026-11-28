import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { homeFor, useAuth } from '../lib/auth';
import { configured } from '../lib/supabase';
import { fmtWait, lockLeft } from '../lib/security';
import { PasswordInput, useToast } from '../components/ui';
import AuthShell from '../components/AuthShell';

/** Masuk khusus admin dan bendahara (username + password) */
export default function Login() {
  const { signIn, session, profile, loading, role, notice, clearNotice } = useAuth();
  const toast = useToast();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(lockLeft());

  useEffect(() => { document.title = 'Masuk Admin · PRODEMY'; }, []);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setInterval(() => setWait(lockLeft()), 1000);
    return () => clearInterval(t);
  }, [wait > 0]); // eslint-disable-line

  if (!loading && session && profile) return <Navigate to={homeFor(role)} replace />;

  const submit = async (e) => {
    e.preventDefault(); clearNotice(); setBusy(true);
    try { await signIn(u, p, remember, 'admin'); }
    catch (x) { toast.error(x.message); setP(''); }
    finally { setBusy(false); setWait(lockLeft()); }
  };

  return (
    <AuthShell tone="admin">
      <Link to="/masuk" className="au-back"><i className="bi bi-arrow-left" /> Pilih jenis masuk</Link>
      <form onSubmit={submit}>
        <div className="au-head">
          <span className="au-badge"><i className="bi bi-shield-lock-fill" /></span>
          <div><h1>Masuk sebagai Admin</h1><p className="au-s">Khusus admin dan bendahara Brother Academy.</p></div>
        </div>
        {!configured && <div className="alert red">File .env belum diisi (VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY).</div>}
        {notice && <div className="alert amb"><i className="bi bi-clock-history" /> {notice}</div>}
        <div className="au-f">
          <label htmlFor="lu">Username</label>
          <div className="au-ic"><i className="bi bi-person" /><input id="lu" value={u} onChange={(e) => setU(e.target.value)} autoFocus autoCapitalize="none" autoCorrect="off" autoComplete="username" placeholder="Contoh: admin" /></div>
        </div>
        <div className="au-f">
          <label htmlFor="lp">Password</label>
          <PasswordInput id="lp" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" placeholder="Masukkan password" />
        </div>
        <label className="au-check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /><span><b>Ingat saya di perangkat ini</b><small>Jangan dicentang di komputer umum</small></span></label>
        <button className="btn au-go" disabled={busy || !u || !p || wait > 0}>{wait > 0 ? `Coba lagi dalam ${fmtWait(wait)}` : busy ? 'Masuk...' : <>Masuk <i className="bi bi-arrow-right" /></>}</button>
        <div className="au-or"><span>atau</span></div>
        <Link className="au-switch" to="/masuk/ortu"><i className="bi bi-people-fill" /> Masuk sebagai Orang tua</Link>
      </form>
    </AuthShell>
  );
}
