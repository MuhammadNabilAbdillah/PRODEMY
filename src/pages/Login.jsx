import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { homeFor, useAuth } from '../lib/auth';
import { configured } from '../lib/supabase';
import { fmtWait, lockLeft } from '../lib/security';
import { Logo, PasswordInput, useToast } from '../components/ui';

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
    <div className="auth admin">
      <div className="auth-card">
        <Link to="/masuk" className="auth-back"><i className="bi bi-arrow-left" /> Pilih jenis masuk</Link>
        <div className="auth-brand">
          <Logo size="lg" />
          <div><b>PRODEMY</b><small>Brother Academy</small></div>
        </div>
        <form onSubmit={submit}>
          <span className="auth-badge"><i className="bi bi-shield-lock-fill" /></span>
          <h1>Masuk sebagai Admin</h1>
          <p className="s">Khusus admin dan bendahara Brother Academy.</p>
          {!configured && <div className="alert red">File .env belum diisi (VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY).</div>}
          {notice && <div className="alert amb"><i className="bi bi-clock-history" /> {notice}</div>}
          <div className="auth-f">
            <label htmlFor="lu">Username</label>
            <div className="ic"><i className="bi bi-person" /><input id="lu" value={u} onChange={(e) => setU(e.target.value)} autoFocus autoCapitalize="none" autoCorrect="off" autoComplete="username" placeholder="Contoh: admin" /></div>
          </div>
          <div className="auth-f">
            <label htmlFor="lp">Password</label>
            <PasswordInput id="lp" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" />
          </div>
          <label className="auth-check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Ingat saya di perangkat ini <small>(jangan dicentang di komputer umum)</small></label>
          <button className="btn auth-go" disabled={busy || !u || !p || wait > 0}>{wait > 0 ? `Coba lagi dalam ${fmtWait(wait)}` : busy ? 'Masuk...' : 'Masuk'}</button>
          <p className="auth-alt sm"><Link to="/masuk/ortu">Anda orang tua murid? Masuk di sini</Link></p>
        </form>
      </div>
    </div>
  );
}
