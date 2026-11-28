import { useState } from 'react';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { PW_HINT, pwError } from '../../lib/security';
import { PasswordInput, useTitle, useToast } from '../../components/ui';

export default function Account() {
  useTitle('Akun');
  const { profile, verifyPassword, signOut } = useAuth();
  const toast = useToast();
  const [p, setP] = useState({ current: '', next: '', again: '' });
  const [busy, setBusy] = useState(false);
  const phone = /^62\d{8,13}$/.test(profile?.username || '') ? '0' + profile.username.slice(2) : profile?.username;

  const save = async (e) => {
    e.preventDefault();
    const pe = pwError(p.next);
    if (pe) return toast.error(pe);
    if (p.next !== p.again) return toast.error('Konfirmasi password tidak sama.');
    setBusy(true);
    if (!(await verifyPassword(p.current))) { setBusy(false); return toast.error('Password saat ini salah.'); }
    const { error } = await supabase.auth.updateUser({ password: p.next });
    setBusy(false);
    if (error) return toast.error(error.message);
    setP({ current: '', next: '', again: '' }); toast('Password berhasil diganti.');
  };

  return (
    <>
      <div className="pb-head"><h1>Akun saya</h1><p className="pb-mut">Kelola keamanan akun yang dipakai untuk masuk.</p></div>
      <div className="pb-two">
        <section className="card">
          <h3><i className="bi bi-person-circle" /> Data akun</h3>
          <dl className="kv"><dt>Nama</dt><dd>{profile?.name}</dd><dt>Nomor WhatsApp</dt><dd>{phone}</dd></dl>
          <button type="button" className="btn ghost" style={{ marginTop: 18 }} onClick={signOut}><i className="bi bi-box-arrow-left" /> Keluar dari akun</button>
        </section>
        <form className="card" onSubmit={save}>
          <h3><i className="bi bi-shield-lock" /> Ganti password</h3>
          <div className="stack">
            <div><label>Password saat ini</label><PasswordInput autoComplete="current-password" value={p.current} onChange={(e) => setP({ ...p, current: e.target.value })} /></div>
            <div><label>Password baru</label><PasswordInput value={p.next} onChange={(e) => setP({ ...p, next: e.target.value })} /></div>
            <div><label>Ulangi password baru</label><PasswordInput value={p.again} onChange={(e) => setP({ ...p, again: e.target.value })} /></div>
          </div>
          <p className="pb-mut pb-fine" style={{ textAlign: 'left' }}>{PW_HINT} Lupa password? Hubungi admin untuk direset.</p>
          <button className="btn set-submit" disabled={busy || !p.current || !p.next}>{busy ? 'Menyimpan...' : 'Simpan password'}</button>
        </form>
      </div>
    </>
  );
}
