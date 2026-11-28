// Aturan keamanan login yang dipakai bersama (password, pembatas percobaan, sesi tidak aktif)

export const PW_MIN = 8;
export const PW_HINT = 'Minimal 8 karakter, memuat huruf dan angka.';
/** Pesan kesalahan untuk password baru, atau '' bila sudah memenuhi aturan */
export const pwError = (p) => {
  const v = String(p || '');
  if (v.length < PW_MIN) return `Password minimal ${PW_MIN} karakter.`;
  if (!/[A-Za-z]/.test(v) || !/[0-9]/.test(v)) return 'Password harus memuat huruf dan angka.';
  return '';
};

// ---------- pembatas percobaan login (di perangkat ini) ----------
// 5 kali salah -> tunggu 30 detik, lalu bertambah (1, 2, 5, 15 menit). Berhasil login = hitungan dihapus.
const KEY = 'prodemy-login-guard';
const STEPS = [30, 60, 120, 300, 900];
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* abaikan */ } };

/** Sisa detik yang harus ditunggu sebelum boleh mencoba lagi (0 = boleh) */
export const lockLeft = () => Math.max(0, Math.ceil(((read().until || 0) - Date.now()) / 1000));
export function loginFailed() {
  const g = read(), fails = (g.fails || 0) + 1;
  if (fails % 5 === 0) {
    const secs = STEPS[Math.min(Math.floor(fails / 5) - 1, STEPS.length - 1)];
    write({ fails, until: Date.now() + secs * 1000 });
  } else write({ ...g, fails });
}
export const loginOk = () => { try { localStorage.removeItem(KEY); } catch { /* abaikan */ } };
export const fmtWait = (s) => (s >= 60 ? `${Math.ceil(s / 60)} menit` : `${s} detik`);

// ---------- sesi tidak aktif ----------
export const IDLE_MINUTES = 30;
