import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { setRemember, supabase } from './supabase';
import { IDLE_MINUTES, fmtWait, lockLeft, loginFailed, loginOk } from './security';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

/**
 * Pengguna masuk dengan "username" (admin/bendahara) atau nomor WhatsApp (orang tua).
 * Keduanya disimpan di Supabase Auth sebagai email palsu, jadi tidak ada email asli yang perlu dikonfirmasi.
 */
export const toEmail = (u, kind = 'auto') => {
  const v = String(u || '').trim().toLowerCase();
  const digits = v.replace(/[\s().+-]/g, '');
  const phoneEmail = () => {
    const n = digits.startsWith('0') ? '62' + digits.slice(1) : digits.startsWith('8') ? '62' + digits : digits;
    return `${n}@ortu.prodemy.app`;
  };
  if (kind === 'admin') return `${v.replace(/@.*$/, '')}@prodemy.app`;
  if (kind === 'ortu') {
    if (!/^\d{8,16}$/.test(digits)) throw new Error('Nomor WhatsApp tidak valid. Contoh: 08123456789.');
    return phoneEmail();
  }
  if (v.includes('@')) return v;
  if (/^\d{8,16}$/.test(digits)) return phoneEmail();
  return `${v}@prodemy.app`;
};

export const homeFor = (role) => (role === 'bendahara' ? '/payments' : '/dashboard');

const ACT_KEY = 'prodemy-last-active';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined); // undefined = belum dicek
  const [profile, setProfile] = useState(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [notice, setNotice] = useState('');
  const sessionRef = useRef(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  sessionRef.current = session;

  useEffect(() => {
    if (session === undefined) return;
    if (!session) { setProfile(null); setProfileLoaded(true); return; }
    setProfileLoaded(false);
    supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
      .then(({ data }) => { setProfile(data); setProfileLoaded(true); });
  }, [session]);

  // keluar otomatis bila tidak ada aktivitas selama IDLE_MINUTES (dibagi antar tab lewat localStorage)
  useEffect(() => {
    if (!session) return undefined;
    const touch = () => { try { localStorage.setItem(ACT_KEY, String(Date.now())); } catch { /* abaikan */ } };
    let last = 0;
    const onAct = () => { const n = Date.now(); if (n - last > 15000) { last = n; touch(); } };
    touch();
    const evs = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, onAct, { passive: true }));
    const timer = setInterval(() => {
      let t = 0;
      try { t = Number(localStorage.getItem(ACT_KEY)) || 0; } catch { /* abaikan */ }
      if (t && Date.now() - t > IDLE_MINUTES * 60 * 1000 && sessionRef.current) {
        setNotice(`Anda keluar otomatis karena tidak ada aktivitas selama ${IDLE_MINUTES} menit.`);
        supabase.auth.signOut();
      }
    }, 20000);
    return () => { evs.forEach((e) => window.removeEventListener(e, onAct)); clearInterval(timer); };
  }, [!!session]); // eslint-disable-line

  const role = profile?.role || null;
  const value = {
    session, profile, role, notice, clearNotice: () => setNotice(''),
    loading: session === undefined || !profileLoaded,
    isAdmin: role === 'admin',
    isStaff: role === 'admin' || role === 'bendahara',
    signIn: async (username, password, remember = false, kind = 'auto') => {
      const email = toEmail(username, kind);
      const wait = lockLeft();
      if (wait > 0) throw new Error(`Terlalu banyak percobaan. Coba lagi dalam ${fmtWait(wait)}.`);
      setRemember(remember);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        loginFailed();
        const left = lockLeft();
        throw new Error(left > 0 ? `Terlalu banyak percobaan. Coba lagi dalam ${fmtWait(left)}.` : kind === 'ortu' ? 'Nomor WhatsApp atau password salah.' : kind === 'admin' ? 'Username atau password salah.' : 'Username/nomor WhatsApp atau password salah.');
      }
      loginOk(); setNotice('');
    },
    signOut: async () => { await supabase.auth.signOut(); },
    verifyPassword: async (password) => {
      const { error } = await supabase.auth.signInWithPassword({ email: session.user.email, password });
      return !error;
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
