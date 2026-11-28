import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configured = Boolean(url && key);

/**
 * Tempat menyimpan sesi login.
 *  - "Ingat saya" dicentang   -> localStorage  (tetap masuk setelah browser ditutup)
 *  - tidak dicentang (bawaan) -> sessionStorage (otomatis keluar saat tab/browser ditutup)
 */
const FLAG = 'prodemy-remember';
const safe = (fn, fallback = null) => { try { return fn(); } catch { return fallback; } };
const pick = () => (safe(() => localStorage.getItem(FLAG)) === '1' ? localStorage : sessionStorage);
export const setRemember = (on) => safe(() => {
  if (on) localStorage.setItem(FLAG, '1'); else localStorage.removeItem(FLAG);
});
const storage = {
  getItem: (k) => safe(() => pick().getItem(k)),
  setItem: (k, v) => safe(() => {
    const keep = pick(), other = keep === localStorage ? sessionStorage : localStorage;
    keep.setItem(k, v); other.removeItem(k);
  }),
  removeItem: (k) => safe(() => { localStorage.removeItem(k); sessionStorage.removeItem(k); }),
};

export const supabase = createClient(url || 'http://localhost', key || 'missing', {
  auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

/** Ambil semua baris (Supabase membatasi 1000 baris per permintaan) */
export async function fetchAll(table, cols = '*', mod = (q) => q) {
  let out = [], from = 0;
  for (;;) {
    const { data, error } = await mod(supabase.from(table).select(cols)).order('id').range(from, from + 999);
    if (error) throw error;
    out = out.concat(data);
    if (data.length < 1000) return out;
    from += 1000;
  }
}

/** Unggah file ke bucket privat, kembalikan path-nya */
export async function upload(bucket, folder, file) {
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type || undefined });
  if (error) throw error;
  return path;
}
export const removeFile = (bucket, path) => path ? supabase.storage.from(bucket).remove([path]) : null;
