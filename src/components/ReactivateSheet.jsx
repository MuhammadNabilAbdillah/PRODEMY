import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Field, useToast } from './ui';
import * as U from '../lib/utils';

/**
 * Jendela "Aktifkan kembali" untuk murid yang berhenti.
 * Pilihan utama: kembali langsung sebagai MEMBER (tidak trial lagi). Bulan saat berhenti tidak ditagih,
 * dan iuran bulan masuk kembali dicatat pada hari masuk.
 */
export default function ReactivateSheet({ student: s, history = [], onClose, onDone }) {
  const toast = useToast();
  const wasMember = history.some((h) => h.kind === 'member') || Boolean(s.member_since);
  const today = U.todayStr();
  const [as, setAs] = useState(wasMember ? 'member' : 'trial');
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState(String(U.FEE));
  const [paid, setPaid] = useState(true);
  const [busy, setBusy] = useState(false);
  const minDate = s.stopped_at || undefined;

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const submit = async (e) => {
    e.preventDefault();
    if (!date || date > today) return toast.error('Tanggal masuk kembali tidak boleh melewati hari ini.');
    if (minDate && date < minDate) return toast.error(`Tanggal masuk kembali tidak boleh sebelum tanggal berhenti (${U.fmtLong(minDate)}).`);
    const amt = Number(String(amount).replace(/\D/g, ''));
    if (as === 'member' && paid && amt < 1000) return toast.error('Jumlah iuran belum benar.');
    setBusy(true);
    const { error } = await supabase.rpc('reactivate_student', { p_id: s.id, p_date: date, p_as: as, p_amount: amt || U.FEE, p_paid: as === 'member' && paid });
    setBusy(false);
    if (error) return toast.error(U.cleanMsg(error));
    toast(as === 'member'
      ? `${s.name} aktif kembali sebagai member${paid ? ` dan iuran ${U.monthLabel(date)} tercatat lunas` : `. Iuran ${U.monthLabel(date)} masih belum dibayar`}.`
      : `${s.name} aktif kembali sebagai trial.`);
    onDone();
  };

  return (
    <div className="sheet-back" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="sheet" role="dialog" aria-modal="true" aria-labelledby="ra-t" onSubmit={submit}>
        <div className="sheet-head">
          <div><h2 id="ra-t">Aktifkan kembali</h2><p className="pb-mut">{s.name} · KU {s.category}</p></div>
          <button type="button" className="sheet-x" onClick={onClose} disabled={busy} aria-label="Tutup"><i className="bi bi-x-lg" /></button>
        </div>
        <div className="sheet-body">
          <div className="ra-info">
            <i className="bi bi-info-circle" />
            <span>Berhenti sejak <b>{s.stopped_at ? U.fmtLong(s.stopped_at) : '-'}</b>. {wasMember ? 'Pernah menjadi member, jadi tidak perlu trial lagi.' : 'Belum pernah menjadi member.'}</span>
          </div>

          <div>
            <label>Kembali sebagai</label>
            <div className="pb-plans" role="radiogroup">
              <label className={`pb-plan${as === 'member' ? ' on' : ''}`}><input type="radio" name="as" checked={as === 'member'} onChange={() => setAs('member')} /><b>Member</b><span>Langsung member, tanpa trial</span></label>
              <label className={`pb-plan${as === 'trial' ? ' on' : ''}`}><input type="radio" name="as" checked={as === 'trial'} onChange={() => setAs('trial')} /><b>Trial</b><span>Masa trial dihitung ulang</span></label>
            </div>
          </div>

          <Field label="Tanggal masuk kembali"><input type="date" value={date} min={minDate} max={today} onChange={(e) => setDate(e.target.value)} /></Field>

          {as === 'member' && (
            <div className="ra-pay">
              <b>Iuran bulan {U.monthLabel(date || today)}</b>
              <p className="pb-mut">Bulan saat berhenti tidak ditagih. Tagihan dihitung mulai bulan masuk kembali, dan dibayar pada hari masuk.</p>
              <label className="ra-check"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> <span>Sudah dibayar pada hari masuk</span></label>
              {paid && <Field label="Jumlah iuran (Rp)"><input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>}
              {!paid && <p className="ra-warn"><i className="bi bi-exclamation-triangle" /> Iuran akan muncul sebagai belum bayar di Payment Member.</p>}
            </div>
          )}
        </div>
        <div className="sheet-foot">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Batal</button>
          <button className="btn" disabled={busy}>{busy ? 'Menyimpan...' : as === 'member' ? 'Aktifkan sebagai member' : 'Aktifkan sebagai trial'}</button>
        </div>
      </form>
    </div>
  );
}
