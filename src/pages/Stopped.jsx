import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchAll } from '../lib/supabase';
import { useData } from '../lib/hooks';
import { Avatar, Chip, Empty, ErrorBox, Loading, WaBtn, useTitle } from '../components/ui';
import ReactivateSheet from '../components/ReactivateSheet';
import * as U from '../lib/utils';

const ago = (d) => { const n = Math.max(0, U.diffDays(d, U.todayStr())); return n < 1 ? 'hari ini' : n < 30 ? `${n} hari lalu` : `${Math.round(n / 30.4)} bulan lalu`; };

/** Riwayat murid yang berhenti: datanya tetap tersimpan, admin bisa mengaktifkan kembali sebagai member */
export default function Stopped() {
  useTitle('Riwayat Berhenti');
  const [sp, setSp] = useSearchParams();
  const [tab, setTab] = useState('semua');
  const [q, setQ] = useState('');
  const { data, loading, error, reload } = useData(async () => {
    const [students, hist] = await Promise.all([
      fetchAll('students', '*', (x) => x.eq('status', 'berhenti')),
      fetchAll('membership_history'),
    ]);
    return { students, hist };
  }, []);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  const histOf = (id) => data.hist.filter((h) => h.student_id === id).sort((a, b) => (a.id < b.id ? 1 : -1));
  const rows = data.students.map((s) => {
    const h = histOf(s.id), last = h[0];
    const everMember = h.some((x) => x.kind === 'member') || Boolean(s.member_since);
    return { s, h, last, everMember, stoppedAt: U.stoppedAt(s) };
  }).sort((a, b) => (a.stoppedAt < b.stoppedAt ? 1 : -1));
  const members = rows.filter((r) => r.everMember), trials = rows.filter((r) => !r.everMember);
  const shown = (tab === 'member' ? members : tab === 'trial' ? trials : rows).filter((r) => !q.trim() || r.s.name.toLowerCase().includes(q.trim().toLowerCase()));

  const openId = Number(sp.get('aktifkan')) || null;
  const target = openId ? rows.find((r) => r.s.id === openId) : null;
  const close = () => { const n = new URLSearchParams(sp); n.delete('aktifkan'); setSp(n, { replace: true }); };

  return (
    <div className="pg">
      <section className="kpis c3">
        <div className="kpi k1"><div className="kpi-top"><span className="kpi-ico"><i className="bi bi-person-dash-fill" /></span></div><span className="kl">Total berhenti</span><div className="kn">{rows.length}</div><span className="kd">data tetap tersimpan</span></div>
        <div className="kpi k2"><div className="kpi-top"><span className="kpi-ico"><i className="bi bi-award-fill" /></span></div><span className="kl">Pernah member</span><div className="kn">{members.length}</div><span className="kd">bisa kembali langsung jadi member</span></div>
        <div className="kpi k4 warn"><div className="kpi-top"><span className="kpi-ico"><i className="bi bi-hourglass-split" /></span></div><span className="kl">Hanya sempat trial</span><div className="kn">{trials.length}</div><span className="kd">belum pernah jadi member</span></div>
      </section>

      <div className="pg-bar">
        <div className="seg" role="tablist">
          {[['semua', 'Semua', rows.length], ['member', 'Pernah member', members.length], ['trial', 'Hanya trial', trials.length]].map(([k, l, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l} <span className="seg-n">{n}</span></button>
          ))}
        </div>
        <div className="search stp-search"><i className="bi bi-search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama murid" autoComplete="off" /></div>
      </div>

      {shown.length ? (
        <div className="sublist">
          {shown.map(({ s, h, last, everMember, stoppedAt }) => (
            <article className="sub stp" key={s.id}>
              <div className="sub-main">
                <div className="who">
                  <Avatar photo={s.photo} name={s.name} />
                  <div>
                    <Link to={`/students/${s.id}`}><b>{s.name}</b></Link>
                    <div className="stp-chips"><Chip>KU {s.category}</Chip><Chip tone={everMember ? 'blue' : 'amb'}>{everMember ? 'Pernah member' : 'Hanya trial'}</Chip>{h.length > 1 && <Chip tone="red">Berhenti {h.length}×</Chip>}</div>
                  </div>
                </div>
                <small>Orang tua: {s.parent_name} · {s.parent_phone}</small>
              </div>
              <div className="sub-side">
                <div className="row-acts">
                  <Link className="btn ghost sm" to={`/students/${s.id}`}>Profil</Link>
                  <Link className="btn ghost sm" to={`/students/${s.id}/edit`}>Edit</Link>
                  <WaBtn href={U.waLink(s.parent_phone, U.waComeback(s))} />
                  <button type="button" className="btn sm" onClick={() => setSp({ aktifkan: s.id })}><i className="bi bi-arrow-repeat" /> Aktifkan kembali</button>
                </div>
              </div>
              <div className="sub-meta">
                <div><small>{last?.kind === 'trial' || !everMember ? 'Masa trial' : 'Masa member terakhir'}</small><b>{last ? `${U.fmtShort(last.started_at)} - ${U.fmtShort(last.stopped_at)}` : '-'}</b>{last && <small className="stp-dur">{U.monthsBetween(last.started_at, last.stopped_at)} bulan</small>}</div>
                <div><small>Berhenti sejak</small><b>{U.fmtShort(stoppedAt)}</b><small className="stp-dur">{ago(stoppedAt)}</small></div>
                <div><small>Terdaftar</small><b>{U.fmtShort(U.joinedAt(s))}</b></div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="card"><Empty>{rows.length ? 'Tidak ada data yang cocok.' : 'Belum ada murid yang berhenti. Murid yang berhenti akan muncul di sini dan datanya tidak terhapus.'}</Empty></div>
      )}

      {target && <ReactivateSheet student={target.s} history={target.h} onClose={close} onDone={() => { close(); reload(); }} />}
    </div>
  );
}
