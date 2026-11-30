import { clearToken, getToken, setToken } from './portalSession';
import { supabase, upload } from './supabase';
import * as U from './utils';
import { compressImage, makeAvatar } from './photo';

// =====================================================================
//  PENGATURAN PORTAL ORANG TUA  (ubah di sini, tidak perlu menyentuh halaman lain)
// =====================================================================

/** Jam latihan semua kategori (WITA) */
export const TRAIN_TIME = '16.10 - 17.40';
/** Grup WhatsApp orang tua */
export const WA_GROUP = 'https://chat.whatsapp.com/Fcg44qCBuGS7JnAehiBjdF';
/** Nomor WhatsApp admin/contact person untuk konfirmasi pembayaran, format 628xxxxxxxxxx.
 *  Dikosongkan karena nomor di brosur terpotong. Jika kosong, tombol konfirmasi mengarah ke grup WhatsApp. */
export const CONTACT_PHONE = '';
/** Catatan di halaman Pembayaran Member */
export const PAY_NOTE = 'Transfer sesuai total tagihan ke rekening di bawah, lalu unggah bukti pembayaran. Admin akan memverifikasi dan status berubah menjadi Lunas.';
/** Rekening tujuan transfer */
export const BANK = { name: 'Bank Mandiri', number: '1480027999153', holder: 'Checyl Helendsfir' };
export const PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const PROOF_MAX_MB = 5;
/** Teks status setelah mendaftar online (anak masuk sebagai "trial" di data admin) */
export const TRIAL_TEXT = 'Anak yang mendaftar online masuk masa trial 1 bulan. Admin akan menghubungi lewat WhatsApp untuk konfirmasi lanjut menjadi member.';

export const MAX_CHILDREN = 8;

/** Harga per anak per periode (Reguler per bulan, Member per 2 bulan) */
export const PLANS = {
  reguler: { label: 'Reguler', period: 'bulan', months: 1, base: 125000 },
  member: { label: 'Member', period: '2 bulan', months: 2, base: 225000 },
};

/** Hitung total harga untuk n anak pada paket tertentu */
export function quote(plan, n) {
  const p = PLANS[plan] || PLANS.reguler;
  return { per: p.base, total: p.base * n, period: p.period, label: p.label };
}

/** Kategori otomatis dari usia: 0-5 tahun = KU 0-5, 6-9 tahun = KU 6-9, 10-12 tahun = KU 10-12. Di atas 12 tahun = null */
export function categoryFor(birth) {
  if (!birth || birth >= U.todayStr()) return null;
  const a = U.age(birth);
  if (a < 0 || a > 12) return null;
  return a <= 5 ? '0-5' : a <= 9 ? '6-9' : '10-12';
}

/** Latihan berikutnya untuk suatu kategori: { date, inDays } (latihan hari ini dianggap lewat setelah pukul 18.00) */
export function nextTraining(category) {
  const days = U.SCHEDULE[category]?.days || [];
  const t = U.todayStr();
  for (let i = 0; i < 8; i++) {
    const d = U.addDays(t, i);
    if (!days.includes(U.weekday(d))) continue;
    if (i === 0 && U.hourNow() >= 18) continue;
    return { date: d, inDays: i };
  }
  return null;
}
export const whenLabel = (inDays) => (inDays === 0 ? 'Hari ini' : inDays === 1 ? 'Besok' : `${inDays} hari lagi`);

// ---------- panggilan ke Supabase: semuanya wajib login sebagai orang tua ----------
/** Hapus sisa data lama di perangkat (dulu portal menyimpan nama + tanggal lahir anak di browser) */
export function purgeLegacy() {
  try { ['prodemy-portal-login', 'prodemy-portal-name', 'prodemy-theme'].forEach((k) => localStorage.removeItem(k)); } catch { /* abaikan */ }
}

/** Masuk dengan nama lengkap anak + tanggal lahir. Server mengembalikan token sesi. */
export async function loginPortal(name, birth, remember = false) {
  const { data, error } = await supabase.rpc('portal_login', { p_name: name.trim(), p_birth: birth, p_remember: remember });
  if (error) throw error;
  if (!data?.ok) throw new Error(data?.message || 'Nama atau tanggal lahir tidak cocok.');
  setToken(data.token, remember);
}

export async function logoutPortal() {
  const t = getToken();
  clearToken();
  if (t) { try { await supabase.rpc('portal_logout', { p_token: t }); } catch { /* abaikan */ } }
}

/** Pendaftaran anak baru (halaman publik). Hasilnya berisi token, jadi orang tua langsung masuk. */
export async function registerFamily({ parent, plan, kids, onPhoto }) {
  const folder = `registrations/${crypto.randomUUID()}`;
  const photos = [], avatars = [];
  for (const k of kids) {
    let path = k.photo_path;
    if (!path) {
      path = await upload('photos', folder, await compressImage(k.photo));
      if (onPhoto) onPhoto(k.key, path);
    }
    photos.push(path);
    avatars.push(await makeAvatar(k.photo).catch(() => null)); // versi kecil untuk dashboard orang tua
  }
  const { data, error } = await supabase.rpc('portal_register', {
    p_parent_name: parent.name.trim(),
    p_parent_job: parent.job.trim(),
    p_parent_phone: parent.phone.trim(),
    p_plan: plan,
    p_children: kids.map((k, i) => ({ name: k.name.trim(), birth_date: k.birth_date, photo: photos[i], avatar: avatars[i] })),
  });
  if (error) throw error;
  return data;
}

/**
 * Orang tua mengubah profil anaknya sendiri.
 * Nomor HP dan pekerjaan "hanya tulis": kosong = tidak diubah, dan tidak pernah dikirim balik ke portal.
 */
export async function updateProfile({ id, parentName, birthDate, phone, job, photo }) {
  let path = null, avatar = null;
  if (photo) {
    avatar = await makeAvatar(photo);
    path = await upload('photos', `registrations/${crypto.randomUUID()}`, await compressImage(photo));
  }
  const { error } = await supabase.rpc('portal_update_profile', {
    p_token: getToken(),
    p_id: id,
    p_parent_name: parentName?.trim() || null,
    p_birth_date: birthDate || null,
    p_parent_phone: phone?.trim() || null,
    p_parent_job: job?.trim() || null,
    p_photo: path, p_avatar: avatar,
  });
  if (error) throw error;
}

/** Unggah bukti transfer lalu kirim ke admin (status awal: menunggu verifikasi) */
export async function submitPayment({ studentIds, period, amount, file, note }) {
  if (!PROOF_TYPES.includes(file.type)) throw new Error('Bukti harus berupa foto (JPG, PNG, WEBP) atau PDF.');
  if (file.size > PROOF_MAX_MB * 1024 * 1024) throw new Error(`Ukuran file maksimal ${PROOF_MAX_MB} MB.`);
  const proof = await upload('proofs', `submissions/${crypto.randomUUID()}`, file);
  const { data, error } = await supabase.rpc('portal_submit_payment', {
    p_token: getToken(), p_student_ids: studentIds, p_period: period, p_amount: amount, p_proof: proof, p_note: note || null,
  });
  if (error) throw error;
  return data;
}

export async function loadPortal() {
  const { data, error } = await supabase.rpc('portal_data', { p_token: getToken() });
  if (error) throw error;
  return data || { children: [] };
}

export const isExpired = (e) => /sesi berakhir/i.test(e?.message || '');

export const cleanErr = (e) => {
  const m = e?.message || String(e || '');
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Tidak bisa terhubung ke server. Periksa koneksi internet lalu coba lagi.';
  if (/could not find the function|schema cache/i.test(m)) return 'Fitur ini belum aktif di database. Jalankan file migrasi terbaru di folder supabase/migrations (sampai 20260109) di Supabase.';
  if (/row-level security|mime type|exceeded the maximum/i.test(m)) return 'File tidak bisa diunggah. Pastikan berupa foto atau PDF maksimal 5 MB.';
  return m;
};
