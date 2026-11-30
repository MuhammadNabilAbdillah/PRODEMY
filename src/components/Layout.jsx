import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { Logo, TitleCtx } from './ui';
import { todayStr } from '../lib/utils';

const fmtClock = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit', hour12: false });
const fmtDate = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Makassar', weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });

const Item = ({ to, icon, end, children }) => (
  <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'on' : '')}><i className={`bi bi-${icon}`} /> {children}</NavLink>
);

export default function Layout() {
  const { profile, isAdmin, signOut } = useAuth();
  const [title, setTitle] = useState('');
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(new Date());
  const [bdays, setBdays] = useState({ students: 0, coaches: 0 });
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const nav = useNavigate();
  const loc = useLocation();
  const [pendingProofs, setPendingProofs] = useState(0);

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);
  // menu samping (HP): tutup saat pindah halaman, kunci gulir latar saat terbuka, tutup dengan tombol Esc
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', onKey); };
  }, [open]);
  // jumlah bukti pembayaran dari orang tua yang menunggu verifikasi (dihitung ulang tiap pindah halaman)
  useEffect(() => {
    supabase.from('payment_submissions').select('id', { count: 'exact', head: true }).eq('status', 'menunggu')
      .then(({ count }) => setPendingProofs(count || 0));
  }, [loc.pathname]);
  // pengingat ulang tahun hari ini: murid dan coach
  useEffect(() => {
    if (!isAdmin) return;
    const md = todayStr().slice(5);
    const today = (rows) => (rows || []).filter((r) => r.birth_date.slice(5) === md).length;
    Promise.all([
      supabase.from('students').select('birth_date').neq('status', 'berhenti'),
      supabase.from('coaches').select('birth_date'),
    ]).then(([s, c]) => setBdays({ students: today(s.data), coaches: today(c.data) }));
  }, [isAdmin]);
  const bellText = [bdays.coaches && `${bdays.coaches} coach`, bdays.students && `${bdays.students} murid`].filter(Boolean).join(' & ');

  return (
    <TitleCtx.Provider value={setTitle}>
      {open && <div className="side-back" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside className={`side${open ? ' open' : ''}`} onClick={() => setOpen(false)}>
        <div className="brand">
          <Logo />
          <div><b>PRODEMY</b><small>Brother Academy</small></div>
        </div>
        <nav>
          {isAdmin ? (
            <>
              <Item to="/dashboard" icon="grid-1x2">Dashboard</Item>
              <div className="grp">Akademi</div>
              <Item to="/students" icon="person-vcard">Data Academy</Item>
              <Item to="/attendance" icon="calendar2-check">Absensi</Item>
              <Item to="/reports" icon="file-earmark-bar-graph">Laporan Bulanan</Item>
              <div className="grp">Keanggotaan</div>
              <Item to="/trials" icon="hourglass-split">Data Trial</Item>
              <Item to="/stopped" icon="person-dash">Riwayat Berhenti</Item>
            </>
          ) : <div className="grp">Keanggotaan</div>}
          <Item to="/members" icon="award">Data Member</Item>
          <Item to="/payments" icon="cash-coin" end>Payment Member</Item>
          <Item to="/payments/proofs" icon="receipt">Bukti Bayar{pendingProofs > 0 && <span className="nbadge">{pendingProofs}</span>}</Item>
          {isAdmin && (
            <>
              <div className="grp">Tim</div>
              <Item to="/coaches" icon="person-badge">Data Coach</Item>
              <Item to="/coach-attendance" icon="clipboard2-check">Absen Coach</Item>
            </>
          )}
          <div className="grp">Sistem</div>
          <Item to="/settings" icon="gear">Pengaturan</Item>
        </nav>
        <div className="me">
          <div className="a">{(profile?.name || 'A').charAt(0).toUpperCase()}</div>
          <div><b>{profile?.name}</b><small>{isAdmin ? 'Admin' : 'Bendahara'}</small></div>
        </div>
        <div className="out"><button onClick={signOut}><i className="bi bi-box-arrow-left" /> Keluar</button></div>
      </aside>

      <main>
        <header className="top">
          <button type="button" className="burger" onClick={() => setOpen((o) => !o)} aria-label="Buka menu" aria-expanded={open}><i className="bi bi-list" /></button>
          <div className="top-t">
            <h1>{title}</h1>
            <p>{fmtDate.format(now)} · {fmtClock.format(now).replace(':', '.')} WITA</p>
          </div>
          {isAdmin && (
            <div className="tools">
              <form className="search" onSubmit={(e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q)}`); }}>
                <i className="bi bi-search" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari murid atau coach" autoComplete="off" />
              </form>
              {bellText && <Link to="/dashboard#ultah" className="bell"><i className="bi bi-cake2" /> Ulang tahun hari ini: {bellText}</Link>}
            </div>
          )}
        </header>
        <Outlet />
      </main>
    </TitleCtx.Provider>
  );
}
