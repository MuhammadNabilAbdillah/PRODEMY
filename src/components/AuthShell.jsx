import { Logo } from './ui';
import { TRAIN_TIME } from '../lib/portal';

const COPY = {
  ortu: {
    title: 'Pantau perkembangan anak, kapan saja.',
    sub: 'Satu tempat untuk jadwal latihan, kehadiran, dan pembayaran iuran.',
    feats: [['calendar-check', `Latihan ${TRAIN_TIME} WITA`], ['clipboard2-check', 'Pantau kehadiran anak'], ['cash-coin', 'Bayar iuran dan unggah bukti']],
  },
  admin: {
    title: 'Kelola Academy dengan mudah.',
    sub: 'Data murid, absensi, pembayaran, dan laporan dalam satu dashboard.',
    feats: [['people', 'Data murid dan coach'], ['receipt', 'Verifikasi bukti pembayaran'], ['file-earmark-bar-graph', 'Laporan bulanan siap unduh']],
  },
};

/** Kerangka halaman masuk: panel biru (merek + keunggulan) dan kartu formulir. tone = 'ortu' | 'admin' */
export default function AuthShell({ tone = 'ortu', children }) {
  const c = COPY[tone];
  return (
    <div className={`au ${tone}`}>
      <aside className="au-hero">
        <div className="au-blob b1" aria-hidden="true" /><div className="au-blob b2" aria-hidden="true" />
        <div className="au-brand">
          <Logo size="lg" />
          <div><b>PRODEMY</b><small>Brother Academy</small></div>
        </div>
        <div className="au-copy">
          <h2>{c.title}</h2>
          <p>{c.sub}</p>
          <ul className="au-feat">
            {c.feats.map(([ic, t]) => <li key={t}><span><i className={`bi bi-${ic}`} /></span>{t}</li>)}
          </ul>
        </div>
      </aside>
      <div className="au-side"><div className="au-card">{children}</div></div>
    </div>
  );
}
