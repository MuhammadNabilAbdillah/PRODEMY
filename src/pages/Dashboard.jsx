import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { fetchAll, supabase } from '../lib/supabase';
import { useData } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { Avatar, Chip, Empty, ErrorBox, Loading, WaBtn, useTitle } from '../components/ui';
import * as P from '../lib/portal';
import * as U from '../lib/utils';

const COACH_DAYS_AHEAD = 30;
const STUDENT_DAYS_AHEAD = 7;

function compute({ students, payments, att, coaches }) {
  const t = U.todayStr(), ms = U.monthStart(t), me = U.monthEnd(t);
  const active = students.filter((s) => s.status !== 'berhenti');
  const counts = Object.fromEntries(U.CATS.map((c) => [c, active.filter((s) => s.category === c).length]));
  const trials = active.filter((s) => s.status === 'trial');
  const membersNow = active.filter((s) => s.status === 'member' && s.member_since && s.member_since <= me);
  const paidIds = new Set(payments.filter((p) => p.period === ms).map((p) => p.student_id));
  const monthAtt = att.filter((a) => a.date >= ms);

  const trend = [];
  for (let i = 5; i >= 0; i--) {
    const st = U.addMonths(ms, -i), en = U.monthEnd(st);
    const rows = att.filter((a) => a.date >= st && a.date <= en);
    trend.push({ label: U.shortMonth(st), income: payments.filter((p) => p.period === st).reduce((a, p) => a + p.amount, 0),
      rate: U.pct(rows.filter((a) => a.status === 'hadir').length, rows.length), students: U.activeAt(students, en).length });
  }

  const byStudent = {};
  [...att].sort((a, b) => (a.date < b.date ? 1 : -1)).forEach((a) => { (byStudent[a.student_id] ||= []).push(a); });
  const absentees = active.filter((s) => { const l = byStudent[s.id]; return l && l.length >= 3 && l.slice(0, 3).every((a) => a.status === 'alpa'); })
    .map((s) => ({ ...s, lastAbsent: byStudent[s.id][0].date }));

  const birthdays = active.map((s) => ({ ...s, ...U.nextBirthday(s.birth_date) }))
    .filter((s) => s.daysLeft <= STUDENT_DAYS_AHEAD).sort((a, b) => a.daysLeft - b.daysLeft);
  // coach: pengingat lebih awal (30 hari) karena jumlahnya sedikit dan perlu disiapkan
  const coachBd = coaches.map((c) => ({ ...c, ...U.nextBirthday(c.birth_date) })).sort((a, b) => a.daysLeft - b.daysLeft);

  const h = U.hourNow();
  return {
    t, active, counts, trend, absentees, birthdays,
    coachBd, coachSoon: coachBd.filter((c) => c.daysLeft <= COACH_DAYS_AHEAD), coachToday: coachBd.filter((c) => c.daysLeft === 0),
    trialCount: trials.length,
    trialExpired: trials.filter((s) => U.trialDaysLeft(s) < 0),
    trialSoon: trials.filter((s) => { const d = U.trialDaysLeft(s); return d >= 0 && d <= 7; }),
    memberCount: active.filter((s) => s.status === 'member').length,
    unpaid: membersNow.filter((s) => !paidIds.has(s.id)).length,
    income: payments.filter((p) => p.period === ms).reduce((a, p) => a + p.amount, 0),
    rate: U.pct(monthAtt.filter((a) => a.status === 'hadir').length, monthAtt.length),
    todayCats: U.CATS.filter((c) => U.SCHEDULE[c].days.includes(U.weekday(t))),
    coachCount: coaches.length,
    greeting: h < 4 ? 'Selamat malam' : h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam',
    latest: [...students].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 5),
  };
}

const METRICS = {
  income: { tab: 'Pemasukan', title: 'Pemasukan iuran per bulan', fmt: U.compactRp },
  rate: { tab: 'Kehadiran', title: 'Persentase kehadiran', fmt: (v) => v + '%', max: 100 },
  students: { tab: 'Murid', title: 'Jumlah murid aktif', fmt: (v) => v },
};

/** Grafik area halus untuk tren 6 bulan */
function TrendChart({ trend, metric }) {
  const m = METRICS[metric], W = 640, H = 240, L = 22, R = 22, T = 36, B = 32;
  const vals = trend.map((t) => t[metric]);
  const top = m.max || Math.max(1, ...vals) * 1.18;
  const X = (i) => L + (i * (W - L - R)) / Math.max(1, vals.length - 1);
  const Y = (v) => T + (1 - v / top) * (H - T - B);
  let path = `M${X(0)},${Y(vals[0])}`;
  for (let i = 1; i < vals.length; i++) { const mx = (X(i - 1) + X(i)) / 2; path += ` C${mx},${Y(vals[i - 1])} ${mx},${Y(vals[i])} ${X(i)},${Y(vals[i])}`; }
  const area = `${path} L${X(vals.length - 1)},${H - B} L${X(0)},${H - B} Z`;
  const last = vals.length - 1;
  return (
    <svg className="tc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={m.title}>
      <defs><linearGradient id="tcg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--g)" stopOpacity=".22" /><stop offset="1" stopColor="var(--g)" stopOpacity="0" /></linearGradient></defs>
      {[0, .5, 1].map((f) => <line key={f} className="tc-grid" x1={L} x2={W - R} y1={T + f * (H - T - B)} y2={T + f * (H - T - B)} />)}
      <path d={area} fill="url(#tcg)" />
      <path d={path} className="tc-line" />
      {vals.map((v, i) => (
        <g key={i}>
          <circle className={`tc-dot${i === last ? ' last' : ''}`} cx={X(i)} cy={Y(v)} r={i === last ? 6 : 4} />
          <text className={`tc-val${i === last ? ' last' : ''}`} x={X(i)} y={Y(v) - 13} textAnchor="middle">{m.fmt(v)}</text>
          <text className="tc-m" x={X(i)} y={H - 9} textAnchor="middle">{trend[i].label}</text>
        </g>
      ))}
    </svg>
  );
}

/** Grafik mini di kartu angka */
function Spark({ values }) {
  const W = 120, H = 38, max = Math.max(1, ...values), min = Math.min(...values), span = Math.max(1, max - min);
  const X = (i) => (i * W) / Math.max(1, values.length - 1), Y = (v) => H - 4 - ((v - min) / span) * (H - 10);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${line} L${W},${H} L0,${H} Z`} className="spark-a" />
      <path d={line} className="spark-l" />
    </svg>
  );
}

/** Cincin persentase kehadiran di banner */
function Ring({ value }) {
  const R = 34, C = 2 * Math.PI * R;
  return (
    <svg className="ring" viewBox="0 0 88 88" aria-hidden="true">
      <circle cx="44" cy="44" r={R} className="ring-bg" />
      <circle cx="44" cy="44" r={R} className="ring-fg" strokeDasharray={`${(value / 100) * C} ${C}`} transform="rotate(-90 44 44)" />
    </svg>
  );
}

const when = (n) => (n === 0 ? 'Hari ini' : n === 1 ? 'Besok' : `${n} hari lagi`);

export default function Dashboard() {
  useTitle('Dashboard');
  const { profile } = useAuth();
  const loc = useLocation();
  const [metric, setMetric] = useState('income');
  const { data, loading, error } = useData(async () => {
    const since = U.addMonths(U.monthStart(U.todayStr()), -6);
    const [students, payments, att, coaches, pend] = await Promise.all([
      fetchAll('students'), fetchAll('payments', 'student_id,period,amount'),
      fetchAll('attendances', 'student_id,date,status', (q) => q.gte('date', since)),
      fetchAll('coaches', 'id,name,role,photo,phone,birth_date'),
      supabase.from('payment_submissions').select('id', { count: 'exact', head: true }).eq('status', 'menunggu'),
    ]);
    return { students, payments, att, coaches, pending: pend.count || 0 };
  }, []);

  // alamat /dashboard#ultah (dari lonceng di atas) menggulir ke kartu ulang tahun
  useEffect(() => {
    if (loading || !loc.hash) return;
    document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [loading, loc.hash]);

  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const d = compute(data);
  const names = (l) => l.map((s) => s.name).slice(0, 3).join(', ') + (l.length > 3 ? ', dll.' : '');
  const month = U.MONTHS[+d.t.slice(5, 7) - 1];
  const prev = d.trend[d.trend.length - 2]?.income || 0, cur = d.trend[d.trend.length - 1].income;
  const delta = prev ? Math.round(((cur - prev) / prev) * 100) : null;
  const nextCoach = d.coachBd.find((c) => c.daysLeft > COACH_DAYS_AHEAD);

  const attention = [
    d.trialExpired.length > 0 && { tone: 'red', text: `${d.trialExpired.length} murid masa trialnya sudah habis`, sub: names(d.trialExpired), to: '/trials', cta: 'Putuskan' },
    d.trialSoon.length > 0 && { tone: 'amb', text: `${d.trialSoon.length} trial habis dalam 7 hari`, sub: names(d.trialSoon), to: '/trials', cta: 'Lihat' },
    d.unpaid > 0 && { tone: 'amb', text: `${d.unpaid} member belum bayar iuran ${month}`, sub: 'Kirim pengingat lewat WhatsApp', to: '/payments', cta: 'Kelola' },
    d.absentees.length > 0 && { tone: 'red', text: `${d.absentees.length} murid 3 kali berturut-turut tidak hadir`, sub: names(d.absentees), href: '#absen', cta: 'Lihat' },
  ].filter(Boolean);

  return (
    <div className="dash">
      <section className="dh">
        <div className="dh-t">
          <span className="dh-hi"><i className="bi bi-stars" /> {d.greeting} · {U.fmtDayLong(d.t)}</span>
          <h2>{profile.name}</h2>
          <p className="dh-sub">Ringkasan Brother Academy hari ini. Latihan pukul <b>{P.TRAIN_TIME} WITA</b>.</p>
          <div className="dh-acts">
            <Link className="btn light" to="/students/new"><i className="bi bi-plus-lg" /> Tambah murid</Link>
            <Link className="btn glass" to="/attendance"><i className="bi bi-calendar2-check" /> Isi absensi</Link>
          </div>
        </div>
        <div className="dh-r">
          <div className="dh-ring">
            <div className="ring-w"><Ring value={d.rate} /><b>{d.rate}%</b></div>
            <div><small>Kehadiran {month}</small><strong>{d.rate >= 80 ? 'Sangat baik' : d.rate >= 60 ? 'Cukup baik' : 'Perlu ditingkatkan'}</strong></div>
          </div>
          <div className="dh-sched">
            {U.CATS.map((c) => {
              const on = d.todayCats.includes(c);
              return <span key={c} className={`fx${on ? ' on' : ''}`}><i className="bi bi-dribbble" /><b>KU {c}</b><small>{on ? 'Latihan hari ini' : U.SCHEDULE[c].label}</small></span>;
            })}
          </div>
        </div>
      </section>

      {d.coachToday.map((c) => (
        <div className="alert blue bday-today" key={c.id}>
          <i className="bi bi-cake2" />
          <span><b>Hari ini {c.name} berulang tahun</b> ({c.role}, menjadi {c.turning} tahun). Jangan lupa ucapkan selamat.</span>
          <WaBtn href={U.waLink(c.phone, U.waCoachBirthday(c))}>Ucapkan</WaBtn>
        </div>
      ))}

      <section className="kpis">
        <div className="kpi k1">
          <div className="kpi-top"><span className="kpi-ico"><i className="bi bi-people-fill" /></span><Spark values={d.trend.map((t) => t.students)} /></div>
          <span className="kl">Murid aktif</span><div className="kn">{d.active.length}</div><span className="kd">Bersama {d.coachCount} coach</span>
        </div>
        <div className="kpi k2">
          <div className="kpi-top"><span className="kpi-ico"><i className="bi bi-award-fill" /></span><span className="kpi-pct">{U.pct(d.memberCount, d.active.length)}%</span></div>
          <span className="kl">Member aktif</span><div className="kn">{d.memberCount}</div>
          <div className="track mini-track"><div className="track-fill" style={{ width: `${U.pct(d.memberCount, d.active.length)}%` }} /></div>
          <span className="kd">{d.trialCount} murid masih trial</span>
        </div>
        <div className="kpi k3">
          <div className="kpi-top"><span className="kpi-ico"><i className="bi bi-cash-coin" /></span><Spark values={d.trend.map((t) => t.income)} /></div>
          <span className="kl">Pemasukan {month}</span><div className="kn money">{U.rupiah(d.income)}</div>
          <span className={`kd${delta !== null && delta < 0 ? ' down' : ''}`}>{delta === null ? 'Belum ada pembanding' : `${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}% dari bulan lalu`}</span>
        </div>
        <div className={`kpi k4${d.unpaid ? ' warn' : ''}`}>
          <div className="kpi-top"><span className="kpi-ico"><i className="bi bi-hourglass-split" /></span>{d.unpaid > 0 && <span className="kpi-pct">perlu ditagih</span>}</div>
          <span className="kl">Belum bayar {month}</span><div className="kn">{d.unpaid}</div>
          {d.unpaid ? <Link className="kgo" to="/payments">Buka pembayaran →</Link> : <span className="kd">Semua member sudah lunas</span>}
        </div>
      </section>

      <section className="qa" aria-label="Aksi cepat">
        {[
          ['/students/new', 'person-plus-fill', 'Tambah murid', 'Data baru', 0],
          ['/attendance', 'calendar2-check-fill', 'Absensi murid', 'Isi hari ini', 0],
          ['/payments', 'cash-coin', 'Pembayaran', 'Catat iuran', 0],
          ['/payments/proofs', 'receipt', 'Bukti bayar', 'Verifikasi', data.pending],
          ['/coach-attendance', 'clipboard2-check-fill', 'Absen coach', 'Isi kehadiran', 0],
          ['/reports', 'file-earmark-bar-graph-fill', 'Laporan', 'Bulanan', 0],
        ].map(([to, ic, t, sub, n]) => (
          <Link key={to} to={to} className="qa-i">
            <span className="qa-ico"><i className={`bi bi-${ic}`} /></span>
            <span className="qa-t"><b>{t}</b><small>{sub}</small></span>
            {n > 0 && <span className="nbadge">{n}</span>}
          </Link>
        ))}
      </section>

      <div className="grid dash2">
        <div className="card">
          <div className="chart-head">
            <div><h3>{METRICS[metric].title}</h3><small>6 bulan terakhir</small></div>
            <div className="mtabs" role="tablist">
              {Object.entries(METRICS).map(([k, v]) => <button key={k} role="tab" aria-selected={metric === k} className={metric === k ? 'on' : ''} onClick={() => setMetric(k)}>{v.tab}</button>)}
            </div>
          </div>
          <TrendChart trend={d.trend} metric={metric} />
          <p className="chart-note">Kehadiran bulan ini: <b>{d.rate}%</b> dari seluruh sesi latihan tercatat.</p>
        </div>
        <div className="card">
          <h3>Perlu perhatian</h3>
          {attention.length ? attention.map((a, i) => (
            <div className="att" key={i}>
              <span className={`dot ${a.tone}`} />
              <div><b>{a.text}</b><small>{a.sub}</small></div>
              {a.to ? <Link to={a.to}>{a.cta}</Link> : <a href={a.href}>{a.cta}</a>}
            </div>
          )) : <div className="att-ok"><i className="bi bi-check2-circle" /><b>Semuanya aman</b><small>Tidak ada trial habis, tunggakan, atau murid yang sering absen.</small></div>}
        </div>
      </div>

      {d.absentees.length > 0 && (
        <div className="card warn-card" id="absen">
          <h3>Perlu dihubungi: 3 kali berturut-turut tidak hadir</h3>
          {d.absentees.map((s) => (
            <div className="bd wrap" key={s.id}>
              <div className="who">
                <Avatar photo={s.photo} name={s.name} />
                <div><Link to={`/students/${s.id}`}><b>{s.name}</b></Link><small>KU {s.category} · terakhir tidak hadir {U.fmtLong(s.lastAbsent)}</small></div>
              </div>
              <span className="tag acts">
                <Link className="btn ghost sm" to={`/students/${s.id}`}>Profil</Link>
                <WaBtn href={U.waLink(s.parent_phone, U.waAbsen(s))}>Tanya kabar</WaBtn>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="grid g2e" id="ultah">
        <div className="card">
          <h3><i className="bi bi-person-badge" /> Ulang tahun coach</h3>
          <p className="card-sub">{COACH_DAYS_AHEAD} hari ke depan</p>
          {d.coachSoon.length ? d.coachSoon.map((c) => (
            <div className="bd" key={c.id}>
              <div className="who">
                <Avatar photo={c.photo} name={c.name} />
                <div><Link to={`/coaches/${c.id}`}><b>{c.name}</b></Link><small>{U.fmtLong(c.next, { day: '2-digit', month: 'long' })} · menjadi {c.turning} tahun · {c.role}</small></div>
              </div>
              <span className="tag acts">
                <Chip tone={c.daysLeft <= 1 ? 'today' : ''}>{when(c.daysLeft)}</Chip>
                <WaBtn href={U.waLink(c.phone, U.waCoachBirthday(c))}>Ucapkan</WaBtn>
              </span>
            </div>
          )) : (
            <Empty>
              Tidak ada coach yang berulang tahun dalam {COACH_DAYS_AHEAD} hari ke depan.
              {nextCoach && <><br />Berikutnya: <b>{nextCoach.name}</b>, {U.fmtLong(nextCoach.next, { day: '2-digit', month: 'long' })} ({nextCoach.daysLeft} hari lagi).</>}
            </Empty>
          )}
        </div>
        <div className="card">
          <h3><i className="bi bi-cake2" /> Ulang tahun murid</h3>
          <p className="card-sub">{STUDENT_DAYS_AHEAD} hari ke depan</p>
          {d.birthdays.length ? d.birthdays.map((s) => (
            <div className="bd" key={s.id}>
              <div><b>{s.name}</b><small className="sub">{U.fmtLong(s.next, { day: '2-digit', month: 'long' })} · menjadi {s.turning} tahun · KU {s.category}</small></div>
              <span className="tag acts">
                <Chip tone={s.daysLeft === 0 ? 'today' : ''}>{when(s.daysLeft)}</Chip>
                <WaBtn href={U.waLink(s.parent_phone, U.waBirthday(s))}>Ucapkan</WaBtn>
              </span>
            </div>
          )) : <Empty>Tidak ada murid yang berulang tahun minggu ini.</Empty>}
        </div>
      </div>

      <div className="grid g2e">
        <div className="card">
          <h3>Murid terbaru</h3>
          {d.latest.length ? d.latest.map((s) => (
            <div className="bd" key={s.id}>
              <div className="who"><Avatar photo={s.photo} name={s.name} /><div><b>{s.name}</b><small>{U.age(s.birth_date)} tahun</small></div></div>
              <span className="tag acts"><Chip>KU {s.category}</Chip><Chip tone={U.STATUS_CHIP[s.status]}>{s.status[0].toUpperCase() + s.status.slice(1)}</Chip></span>
            </div>
          )) : <Empty>Belum ada murid. <Link to="/students/new" className="lnk">Tambah murid pertama</Link></Empty>}
        </div>
        <div className="card">
          <h3>Murid per kategori</h3>
          {U.CATS.map((c) => (
            <div className="catrow" key={c}>
              <div className="catrow-h"><b>KU {c}</b><span>{d.counts[c]} murid · {U.pct(d.counts[c], d.active.length)}%</span></div>
              <div className="track"><div className="track-fill" style={{ width: `${U.pct(d.counts[c], d.active.length)}%` }} /></div>
              <small>{U.SCHEDULE[c].label}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
