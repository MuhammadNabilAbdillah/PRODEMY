import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTitle, useToast } from '../../components/ui';
import { usePortal } from './PortalLayout';
import RegisterForm from './Register';
import * as P from '../../lib/portal';
import * as U from '../../lib/utils';

/** Hubungkan anak yang sudah terdaftar (mis. didaftarkan admin atau lewat portal lama) ke akun yang sedang login */
function ClaimForm({ onLinked }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [birth, setBirth] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2 || !birth) return;
    setBusy(true);
    try {
      const r = await P.claimChild(name, birth);
      toast(r.count > 0 ? `${r.name} berhasil dihubungkan ke akun Anda.` : `${r.name} sudah terhubung ke akun Anda.`);
      setName(''); setBirth('');
      await onLinked();
    } catch (x) { toast.error(P.cleanErr(x)); } finally { setBusy(false); }
  };

  return (
    <form className="card pb-enter" onSubmit={submit}>
      <span className="pb-ok soft"><i className="bi bi-link-45deg" /></span>
      <h2>Hubungkan anak yang sudah terdaftar</h2>
      <p className="pb-mut">Tulis nama lengkap dan tanggal lahir anak persis seperti saat mendaftar. Cukup dilakukan sekali; berikutnya anak langsung muncul di dashboard Anda.</p>
      <label htmlFor="cn">Nama lengkap anak</label>
      <input id="cn" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder="Contoh: Muhammad Rafi Pratama" />
      <label htmlFor="cb">Tanggal lahir anak</label>
      <input id="cb" type="date" max={U.todayStr()} value={birth} onChange={(e) => setBirth(e.target.value)} />
      <button className="btn" disabled={busy || name.trim().length < 2 || !birth}>{busy ? 'Mencocokkan...' : 'Hubungkan anak'}</button>
      <p className="pb-mut pb-fine">Saudara yang didaftarkan bersama ikut terhubung otomatis. Bila gagal terus, hubungi admin.</p>
    </form>
  );
}

export default function AddChild() {
  useTitle('Tambah anak');
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const { children, reload } = usePortal();
  const [tab, setTab] = useState(params.get('tab') === 'hubungkan' ? 'hubungkan' : 'baru');
  const first = children.length === 0;
  const pick = (t) => { setTab(t); setParams(t === 'baru' ? {} : { tab: t }, { replace: true }); };

  const finish = async () => { await reload(); nav('/anak'); };

  return (
    <>
      <div className="pb-head">
        <h1>{first ? 'Selamat datang' : 'Tambah anak'}</h1>
        <p className="pb-mut">{first ? 'Mulai dengan mendaftarkan anak baru, atau hubungkan anak yang sudah terdaftar di Brother Academy.' : 'Daftarkan anak baru atau hubungkan anak lain yang sudah terdaftar.'}</p>
      </div>
      <div className="seg" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'baru'} className={tab === 'baru' ? 'on' : ''} onClick={() => pick('baru')}><i className="bi bi-person-plus" /> Daftarkan anak baru</button>
        <button type="button" role="tab" aria-selected={tab === 'hubungkan'} className={tab === 'hubungkan' ? 'on' : ''} onClick={() => pick('hubungkan')}><i className="bi bi-link-45deg" /> Sudah terdaftar</button>
      </div>
      {tab === 'baru' ? <RegisterForm onDone={finish} /> : <ClaimForm onLinked={finish} />}
    </>
  );
}
