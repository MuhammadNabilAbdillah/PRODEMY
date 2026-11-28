import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useOutletContext } from 'react-router-dom';
import { useData, useIdle } from '../../lib/hooks';
import { Logo } from '../../components/ui';
import * as P from '../../lib/portal';

/** Dipakai halaman anak untuk mengambil data: { children, child, setChildId, reload } */
export const usePortal = () => useOutletContext();

/** Kerangka halaman orang tua (wajib login): bilah atas putih + menu + isi halaman */
export default function PortalLayout() {
  const nav = useNavigate();
  const [childId, setChildId] = useState(null);
  const { data, loading, error, reload, refresh } = useData(() => P.loadPortal(), []);
  const out = async () => { await P.logoutPortal(); nav('/masuk', { replace: true }); };
  // sesi habis di server, atau tidak ada aktivitas 30 menit -> keluar otomatis
  useEffect(() => { if (error && P.isExpired(error)) { P.logoutPortal(); nav('/masuk/ortu', { replace: true }); } }, [error]); // eslint-disable-line
  useIdle(() => { P.logoutPortal(); nav('/masuk/ortu', { replace: true }); }, 30);

  const bar = (menu) => (
    <header className="pub-top">
      <div className="pub-in">
        <Link to="/anak" className="brand-m"><Logo size="sm" /><span><b>PRODEMY</b><small>Brother Academy</small></span></Link>
        {menu}
        <div className="sp">
          <button type="button" className="btn ghost sm" onClick={out} aria-label="Keluar"><i className="bi bi-box-arrow-left" /> <span className="lbl">Keluar</span></button>
        </div>
      </div>
    </header>
  );

  if (loading || (error && P.isExpired(error))) return <div className="pub">{bar(null)}<div className="pub-main"><div className="empty">Memuat data...</div></div></div>;
  if (error && !P.isExpired(error)) return (
    <div className="pub">{bar(null)}
      <div className="pub-main">
        <div className="alert red">Gagal memuat data: {P.cleanErr(error)}</div>
        <button className="btn" onClick={reload}>Coba lagi</button>
      </div>
    </div>
  );

  const children = data?.children || [];
  const child = children.find((c) => c.id === childId) || children[0];
  const link = (to, icon, text, end) => <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'on' : '')}><i className={`bi bi-${icon}`} /> {text}</NavLink>;
  const menu = (
    <nav className="pub-nav">
      {link('/anak', 'grid-1x2', 'Dashboard', true)}
      {link('/anak/pembayaran', 'cash-coin', 'Pembayaran')}
    </nav>
  );

  return (
    <div className="pub">
      {bar(menu)}
      <main className="pub-main"><Outlet context={{ children, child, setChildId, reload: refresh }} /></main>
    </div>
  );
}
