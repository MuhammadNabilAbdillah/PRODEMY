import { useEffect, useState } from 'react';

/**
 * Sesi orang tua: setelah mencocokkan nama anak + tanggal lahir, server memberi TOKEN acak.
 * Token (bukan nama/tanggal lahir) disimpan di perangkat. "Ingat saya" = localStorage, bila tidak = sessionStorage.
 */
const KEY = 'prodemy-portal-token';
const listeners = new Set();
const safe = (fn, fb = null) => { try { return fn(); } catch { return fb; } };

export const getToken = () => safe(() => sessionStorage.getItem(KEY) || localStorage.getItem(KEY));
export const clearToken = () => { safe(() => { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); }); listeners.forEach((f) => f()); };
export const setToken = (token, remember = false) => {
  safe(() => { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); (remember ? localStorage : sessionStorage).setItem(KEY, token); });
  listeners.forEach((f) => f());
};

/** Token saat ini; komponen otomatis diperbarui saat masuk/keluar */
export function useToken() {
  const [t, setT] = useState(getToken());
  useEffect(() => {
    const f = () => setT(getToken());
    listeners.add(f);
    window.addEventListener('storage', f);
    return () => { listeners.delete(f); window.removeEventListener('storage', f); };
  }, []);
  return t;
}
