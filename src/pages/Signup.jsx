import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { homeFor, useAuth } from '../lib/auth';
import { PW_HINT, pwError } from '../lib/security';
import { Field, Logo, PasswordInput, useToast } from '../components/ui';
import * as P from '../lib/portal';

/** Buat akun orang tua. Setelah itu orang tua langsung masuk dan mendaftarkan / menghubungkan anak. */
export default function Signup() {
  const { signIn, session, profile, loading, role } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ name: '', phone: '', password: '', again: '' });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const on = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => { document.title = 'Buat akun · PRODEMY'; }, []);
  if (!loading && session && profile) return <Navigate to={homeFor(role)} replace />;

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (f.name.trim().length < 2) er.name = 'Nama wajib diisi.';
    if (f.phone.replace(/\D/g, '').length < 9) er.phone = 'Nomor WhatsApp tidak valid.';
    const pe = pwError(f.password);
    if (pe) er.password = pe;
    if (f.password !== f.again) er.again = 'Konfirmasi password tidak sama.';
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await P.signup({ name: f.name, phone: f.phone, password: f.password });
      await signIn(f.phone, f.password, false, 'ortu');
    } catch (x) { toast.error(P.cleanErr(x)); setBusy(false); }
  };

  return (
    <div className="auth">
      <div className="auth-card">
        <Link to="/masuk" className="auth-back"><i className="bi bi-arrow-left" /> Pilih jenis masuk</Link>
        <div className="auth-brand">
          <Logo size="lg" />
          <div><b>PRODEMY</b><small>Brother Academy</small></div>
        </div>
        <form onSubmit={submit} noValidate>
          <h1>Buat akun orang tua</h1>
          <p className="s">Nomor WhatsApp dipakai sebagai nama pengguna untuk masuk.</p>
          <div className="auth-fields">
            <Field label="Nama orang tua" error={errs.name}><input value={f.name} onChange={on('name')} autoComplete="name" autoFocus /></Field>
            <Field label="Nomor WhatsApp" error={errs.phone}><input value={f.phone} onChange={on('phone')} inputMode="tel" autoComplete="tel" placeholder="08xxxxxxxxxx" /></Field>
            <Field label="Password" error={errs.password}><PasswordInput value={f.password} onChange={on('password')} /></Field>
            <Field label="Ulangi password" error={errs.again}><PasswordInput value={f.again} onChange={on('again')} /></Field>
          </div>
          <p className="auth-hint"><i className="bi bi-shield-lock" /> {PW_HINT}</p>
          <button className="btn auth-go" disabled={busy}>{busy ? 'Membuat akun...' : 'Buat akun'}</button>
          <p className="auth-alt">Sudah punya akun? <Link to="/masuk/ortu">Masuk</Link></p>
        </form>
      </div>
    </div>
  );
}
