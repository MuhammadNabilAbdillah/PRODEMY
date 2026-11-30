import { Link } from 'react-router-dom';
import { fetchAll, supabase } from '../lib/supabase';
import { useData } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { Avatar, Chip, Empty, ErrorBox, Loading, useTitle, useToast } from '../components/ui';
import * as U from '../lib/utils';

export default function Members() {
  useTitle('Data Member');
  const { isAdmin } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useData(() => fetchAll('students', '*', (q) => q.eq('status', 'member')), []);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const stop = async (s) => {
    if (!(await toast.confirm(`Tandai ${s.name} berhenti? Datanya tidak dihapus dan masuk ke Riwayat Berhenti. Bila nanti kembali, admin bisa mengaktifkannya lagi langsung sebagai member.`, { title: 'Murid berhenti', okText: 'Ya, berhenti', danger: true }))) return;
    const { error: e } = await supabase.from('students').update({ status: 'berhenti', stopped_at: U.todayStr() }).eq('id', s.id);
    if (e) return toast.error(U.cleanMsg(e));
    toast(`${s.name} dipindahkan ke Riwayat Berhenti.`); reload();
  };
  const list = [...data].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="card tcard">
      <table>
        <thead><tr><th>Member</th><th>Kategori</th><th>Member sejak</th><th>Orang tua</th><th>No. WA</th><th /></tr></thead>
        <tbody>
          {list.map((s) => (
            <tr key={s.id}>
              <td><div className="who"><Avatar photo={s.photo} name={s.name} /><div><b>{s.name}</b><small>{U.age(s.birth_date)} tahun</small></div></div></td>
              <td><Chip>KU {s.category}</Chip></td>
              <td className="nw">{s.member_since && U.fmtShort(s.member_since)}</td>
              <td>{s.parent_name}</td>
              <td className="nw">{s.parent_phone}</td>
              <td className="acts-td"><div className="row-acts">{isAdmin && <Link className="btn ghost sm" to={`/students/${s.id}/edit`}>Edit</Link>}{isAdmin && <button type="button" className="btn red sm" onClick={() => stop(s)}>Berhenti</button>}</div></td>
            </tr>
          ))}
          {!list.length && <tr><td colSpan={6}><Empty>Belum ada member. Murid trial yang lanjut akan pindah ke sini.</Empty></td></tr>}
        </tbody>
      </table>
    </div>
  );
}
