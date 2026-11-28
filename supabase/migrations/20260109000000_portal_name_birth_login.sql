-- PRODEMY: orang tua masuk dengan NAMA LENGKAP ANAK + TANGGAL LAHIR (tanpa akun/password).
-- Jalankan di Supabase Studio > SQL Editor (cukup sekali), setelah 20260107000000_portal_verify_birth.sql.
-- Aman dijalankan walau migrasi "secure_login" versi sebelumnya sempat dijalankan (akun orang tua lama dibersihkan).
--
-- Cara kerja:
--  1. portal_login(nama, tanggal lahir) mencocokkan data anak, lalu memberi TOKEN SESI acak (disimpan sebagai hash).
--  2. Semua fungsi portal memakai token itu, bukan lagi nama + tanggal lahir di setiap panggilan.
--  3. Token kedaluwarsa (12 jam; 30 hari bila "Ingat saya"), dan bisa dicabut saat keluar.
--  4. Percobaan salah dibatasi: 5x per nama per 15 menit, dan batas total untuk seluruh sistem.
--  5. Fungsi lama (yang hanya butuh nama + tanggal lahir di tiap panggilan) dihapus.

-- ======================================================================
-- 0. BERSIHKAN SISA AKUN ORANG TUA (bila migrasi sebelumnya sempat dijalankan)
-- ======================================================================
delete from auth.users where id in (select id from public.profiles where role = 'orangtua');
alter table public.students drop column if exists parent_id;
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.profiles drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'bendahara'));

drop function if exists public.portal_signup(text, text, text);
drop function if exists public.portal_claim_child(text, date);
drop function if exists public.portal_data();
drop function if exists public.portal_data(text, date);
drop function if exists public.portal_update_profile(bigint, text, date, text, text, text, text);
drop function if exists public.portal_update_profile(text, date, bigint, text, date, text, text, text, text);
drop function if exists public.portal_submit_payment(bigint[], date, integer, text, text);
drop function if exists public.portal_submit_payment(text, date, bigint[], date, integer, text, text);
drop policy if exists "ortu unggah bukti" on storage.objects;
drop policy if exists "ortu unggah foto" on storage.objects;

-- ======================================================================
-- 1. TABEL SESI + PEMBATAS PERCOBAAN (tidak bisa dibaca langsung dari aplikasi)
-- ======================================================================
create table if not exists public.auth_throttle (
  id bigint generated always as identity primary key,
  kind text not null,
  who text not null,
  at timestamptz not null default now()
);
create index if not exists auth_throttle_idx on public.auth_throttle (kind, who, at);
alter table public.auth_throttle enable row level security;

create table if not exists public.portal_sessions (
  token_hash text primary key,
  student_id bigint not null references public.students (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table public.portal_sessions enable row level security;

-- daftar anak (satu keluarga) milik sebuah token; kosong bila token tidak valid / kedaluwarsa. Hanya dipakai internal.
create or replace function public.portal_ids(p_token text) returns bigint[]
language sql stable security definer set search_path = public, extensions as
$$
  select coalesce(array_agg(f.id), '{}')
  from public.portal_sessions s
  join public.students a on a.id = s.student_id
  join public.students f on f.id = a.id or (a.family_id is not null and f.family_id = a.family_id)
  where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') and s.expires_at > now()
$$;

-- ======================================================================
-- 2. MASUK / KELUAR
-- ======================================================================
create or replace function public.portal_login(p_name text, p_birth date, p_remember boolean default false)
returns jsonb
language plpgsql security definer set search_path = public, extensions as
$$
declare
  k   text := public.norm_name(coalesce(p_name, ''));
  s   public.students;
  tok text;
begin
  if k = '' or p_birth is null then
    return jsonb_build_object('ok', false, 'message', 'Nama lengkap dan tanggal lahir anak wajib diisi.');
  end if;

  delete from public.auth_throttle where at < now() - interval '1 day';
  delete from public.portal_sessions where expires_at < now();

  if (select count(*) from public.auth_throttle where kind = 'plogin' and who = k and at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'message', 'Terlalu banyak percobaan untuk nama ini. Coba lagi 15 menit lagi, atau hubungi admin.');
  end if;
  if (select count(*) from public.auth_throttle where kind = 'plogin' and who = '*' and at > now() - interval '10 minutes') >= 80 then
    return jsonb_build_object('ok', false, 'message', 'Sistem sedang ramai percobaan masuk. Coba lagi beberapa menit lagi.');
  end if;

  select * into s from public.students
   where public.norm_name(name) = k and birth_date = p_birth
   order by (status <> 'berhenti') desc, id limit 1;
  if not found then
    insert into public.auth_throttle (kind, who) values ('plogin', k), ('plogin', '*');
    return jsonb_build_object('ok', false, 'message', 'Nama atau tanggal lahir tidak cocok. Tulis nama lengkap anak persis seperti saat mendaftar.');
  end if;

  tok := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.portal_sessions (token_hash, student_id, expires_at)
  values (encode(extensions.digest(tok, 'sha256'), 'hex'), s.id,
          now() + case when coalesce(p_remember, false) then interval '30 days' else interval '12 hours' end);
  return jsonb_build_object('ok', true, 'token', tok);
end
$$;

create or replace function public.portal_logout(p_token text) returns void
language sql security definer set search_path = public, extensions as
$$ delete from public.portal_sessions where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') $$;

-- ======================================================================
-- 3. PENDAFTARAN ANAK BARU (halaman publik; langsung dapat sesi masuk)
-- ======================================================================
create or replace function public.portal_register(
  p_parent_name text, p_parent_job text, p_parent_phone text, p_plan text, p_children jsonb
) returns jsonb
language plpgsql security definer set search_path = public, storage, extensions as
$$
declare
  fam   uuid := gen_random_uuid();
  today date := (now() at time zone 'Asia/Makassar')::date;
  phone text := regexp_replace(coalesce(p_parent_phone, ''), '[^0-9+]', '', 'g');
  c jsonb; n int; nm text; ph text; av text; bd date; yrs int; cat text; sid bigint; first_id bigint;
  result jsonb := '[]'::jsonb; tok text;
begin
  if length(btrim(coalesce(p_parent_name, ''))) < 2 or length(btrim(coalesce(p_parent_job, ''))) < 2 then
    raise exception 'Nama dan pekerjaan orang tua wajib diisi.';
  end if;
  if length(regexp_replace(phone, '\D', '', 'g')) not between 9 and 15 then
    raise exception 'Nomor WhatsApp orang tua tidak valid.';
  end if;
  if p_plan is null or p_plan not in ('reguler', 'member') then raise exception 'Paket tidak valid.'; end if;
  if p_children is null or jsonb_typeof(p_children) <> 'array' then raise exception 'Data anak tidak valid.'; end if;
  n := jsonb_array_length(p_children);
  if n < 1 or n > 8 then raise exception 'Jumlah anak dalam satu pendaftaran harus 1 sampai 8.'; end if;

  delete from public.auth_throttle where at < now() - interval '1 day';
  if (select count(*) from public.auth_throttle where kind = 'register' and who = '*' and at > now() - interval '10 minutes') >= 20 then
    raise exception 'Terlalu banyak pendaftaran dalam waktu singkat. Coba lagi beberapa menit lagi.';
  end if;

  for c in select value from jsonb_array_elements(p_children) loop
    nm := btrim(regexp_replace(coalesce(c ->> 'name', ''), '\s+', ' ', 'g'));
    ph := coalesce(c ->> 'photo', '');
    av := nullif(c ->> 'avatar', '');
    if length(nm) < 2 or length(nm) > 100 then raise exception 'Nama lengkap anak wajib diisi.'; end if;
    if ph !~ '^registrations/[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+$'
       or not exists (select 1 from storage.objects where bucket_id = 'photos' and name = ph) then
      raise exception 'Foto % wajib diunggah.', nm;
    end if;
    if exists (select 1 from public.students where photo = ph) then
      raise exception 'Foto % sudah dipakai. Unggah ulang foto.', nm;
    end if;
    if av is not null and (av not like 'data:image/jpeg;base64,%' or length(av) > 200000) then av := null; end if;
    begin
      bd := (c ->> 'birth_date')::date;
    exception when others then
      raise exception 'Tanggal lahir % tidak valid.', nm;
    end;
    if bd is null or bd >= today then raise exception 'Tanggal lahir % tidak valid.', nm; end if;
    yrs := date_part('year', age(today, bd))::int;
    if yrs < 3 or yrs > 12 then raise exception 'Usia % harus 3 sampai 12 tahun.', nm; end if;
    if exists (select 1 from public.students where public.norm_name(name) = public.norm_name(nm) and birth_date = bd) then
      raise exception '% (lahir %) sudah terdaftar. Silakan masuk lewat halaman Orang tua.', nm, to_char(bd, 'DD-MM-YYYY');
    end if;
    cat := case when yrs < 6 then '3-6' when yrs < 9 then '6-9' else '9-12' end;

    insert into public.students
      (name, parent_name, parent_job, birth_date, parent_phone, category, status, joined_at, plan, family_id, source, photo, avatar)
    values
      (nm, btrim(p_parent_name), btrim(p_parent_job), bd, phone, cat, 'trial', today, p_plan, fam, 'online', ph, av)
    returning id into sid;
    first_id := coalesce(first_id, sid);
    result := result || jsonb_build_object('name', nm, 'category', cat);
  end loop;

  insert into public.auth_throttle (kind, who) values ('register', '*');
  -- langsung masuk: beri token sesi (12 jam)
  tok := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.portal_sessions (token_hash, student_id, expires_at)
  values (encode(extensions.digest(tok, 'sha256'), 'hex'), first_id, now() + interval '12 hours');

  return jsonb_build_object('family_id', fam, 'count', n, 'children', result, 'token', tok);
end
$$;

-- ======================================================================
-- 4. DATA DASHBOARD
-- ======================================================================
create or replace function public.portal_data(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as
$$
declare ids bigint[] := public.portal_ids(p_token);
begin
  if coalesce(array_length(ids, 1), 0) = 0 then raise exception 'Sesi berakhir. Silakan masuk lagi.'; end if;
  return (
    select jsonb_build_object('children', coalesce(jsonb_agg(
      jsonb_build_object(
        'id', f.id, 'name', f.name, 'category', f.category, 'status', f.status, 'plan', f.plan,
        'joined_at', f.joined_at, 'member_since', f.member_since,
        'birth_date', f.birth_date, 'parent_name', f.parent_name, 'avatar', f.avatar,
        'attendance', coalesce((select jsonb_agg(jsonb_build_object('date', a.date, 'status', a.status) order by a.date desc)
                                from public.attendances a where a.student_id = f.id), '[]'::jsonb),
        'payments', coalesce((select jsonb_agg(jsonb_build_object('period', p.period, 'amount', p.amount, 'paid_at', p.paid_at) order by p.period desc)
                              from public.payments p where p.student_id = f.id), '[]'::jsonb),
        'submissions', coalesce((select jsonb_agg(jsonb_build_object(
                                   'id', ps.id, 'period', ps.period, 'amount', ps.amount, 'status', ps.status,
                                   'created_at', ps.created_at, 'reject_reason', ps.reject_reason) order by ps.created_at desc)
                                 from public.payment_submissions ps where f.id = any(ps.student_ids)), '[]'::jsonb)
      ) order by f.joined_at, f.name
    ), '[]'::jsonb))
    from public.students f where f.id = any(ids)
  );
end
$$;

-- ======================================================================
-- 5. UBAH PROFIL ANAK
-- ======================================================================
create or replace function public.portal_update_profile(
  p_token text, p_id bigint, p_parent_name text, p_birth_date date,
  p_parent_phone text, p_parent_job text, p_photo text, p_avatar text
) returns jsonb
language plpgsql security definer set search_path = public, storage, extensions as
$$
declare
  ids   bigint[] := public.portal_ids(p_token);
  today date := (now() at time zone 'Asia/Makassar')::date;
  s public.students;
  phone text := nullif(regexp_replace(coalesce(p_parent_phone, ''), '[^0-9+]', '', 'g'), '');
  pname text := nullif(btrim(coalesce(p_parent_name, '')), '');
  pjob  text := nullif(btrim(coalesce(p_parent_job, '')), '');
  yrs int; cat text;
begin
  if coalesce(array_length(ids, 1), 0) = 0 then raise exception 'Sesi berakhir. Silakan masuk lagi.'; end if;
  select * into s from public.students where id = p_id and id = any(ids);
  if not found then raise exception 'Data anak tidak ditemukan.'; end if;

  if pname is not null and length(pname) < 2 then raise exception 'Nama orang tua terlalu pendek.'; end if;
  if phone is not null and length(regexp_replace(phone, '\D', '', 'g')) not between 9 and 15 then
    raise exception 'Nomor WhatsApp tidak valid.';
  end if;

  cat := s.category;
  if p_birth_date is not null and p_birth_date <> s.birth_date then
    if p_birth_date >= today then raise exception 'Tanggal lahir tidak valid.'; end if;
    yrs := date_part('year', age(today, p_birth_date))::int;
    if yrs < 3 or yrs > 12 then raise exception 'Usia anak harus 3 sampai 12 tahun.'; end if;
    cat := case when yrs < 6 then '3-6' when yrs < 9 then '6-9' else '9-12' end;
  else
    p_birth_date := s.birth_date;
  end if;

  if p_photo is not null and p_photo <> '' then
    if p_photo !~ '^registrations/[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+$'
       or not exists (select 1 from storage.objects where bucket_id = 'photos' and name = p_photo)
       or exists (select 1 from public.students where photo = p_photo) then
      raise exception 'Foto tidak valid. Unggah ulang.';
    end if;
    if p_avatar is null or p_avatar not like 'data:image/jpeg;base64,%' or length(p_avatar) > 200000 then
      raise exception 'Foto tidak valid. Unggah ulang.';
    end if;
  end if;

  update public.students set
    parent_name  = coalesce(pname, parent_name),
    parent_phone = coalesce(phone, parent_phone),
    parent_job   = coalesce(pjob, parent_job),
    birth_date   = p_birth_date,
    category     = cat,
    photo        = case when coalesce(p_photo, '') <> '' then p_photo else photo end,
    avatar       = case when coalesce(p_photo, '') <> '' then p_avatar else avatar end
  where id = p_id;

  return jsonb_build_object('ok', true, 'category', cat);
end
$$;

-- ======================================================================
-- 6. KIRIM BUKTI PEMBAYARAN
-- ======================================================================
create or replace function public.portal_submit_payment(
  p_token text, p_student_ids bigint[], p_period date, p_amount integer, p_proof text, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public, storage, extensions as
$$
declare
  own  bigint[] := public.portal_ids(p_token);
  ids  bigint[];
  this_month date := date_trunc('month', (now() at time zone 'Asia/Makassar')::date)::date;
  per  date;
  ok   int;
  new_id bigint;
begin
  if coalesce(array_length(own, 1), 0) = 0 then raise exception 'Sesi berakhir. Silakan masuk lagi.'; end if;
  select coalesce(array_agg(distinct x), '{}') into ids from unnest(coalesce(p_student_ids, '{}')) as x;
  if coalesce(array_length(ids, 1), 0) < 1 or array_length(ids, 1) > 12 then raise exception 'Pilih minimal 1 anak.'; end if;
  if p_amount is null or p_amount < 1000 or p_amount > 10000000 then raise exception 'Jumlah pembayaran tidak valid.'; end if;

  per := date_trunc('month', p_period)::date;
  if per is null or per < (this_month - interval '1 month')::date or per > (this_month + interval '1 month')::date then
    raise exception 'Periode pembayaran tidak valid.';
  end if;

  if p_proof is null or p_proof !~ '^submissions/[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+$'
     or not exists (select 1 from storage.objects where bucket_id = 'proofs' and name = p_proof)
     or exists (select 1 from public.payment_submissions where proof = p_proof) then
    raise exception 'File bukti pembayaran tidak ditemukan. Unggah ulang.';
  end if;

  select count(*) into ok from public.students s
   where s.id = any(ids) and s.id = any(own) and s.status = 'member';
  if ok <> array_length(ids, 1) then raise exception 'Data anak tidak cocok, atau anak belum berstatus member.'; end if;

  if exists (select 1 from public.payments where student_id = any(ids) and period = per) then
    raise exception 'Pembayaran bulan ini untuk salah satu anak sudah tercatat lunas.';
  end if;
  if exists (select 1 from public.payment_submissions where status = 'menunggu' and period = per and student_ids && ids) then
    raise exception 'Bukti pembayaran periode ini sudah dikirim dan sedang menunggu verifikasi admin.';
  end if;

  insert into public.payment_submissions (student_ids, period, amount, proof, note)
  values (ids, per, p_amount, p_proof, nullif(btrim(left(coalesce(p_note, ''), 300)), ''))
  returning id into new_id;

  return jsonb_build_object('id', new_id);
end
$$;

-- ======================================================================
-- 7. UNGGAHAN FILE (halaman daftar & bukti bayar) - hanya ke folder yang sah
-- ======================================================================
drop policy if exists "publik unggah bukti" on storage.objects;
drop policy if exists "publik unggah foto daftar" on storage.objects;
create policy "publik unggah bukti" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'proofs' and name ~ '^submissions/[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+$');
create policy "publik unggah foto daftar" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'photos' and name ~ '^registrations/[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+$');

-- ======================================================================
-- 8. PASSWORD ADMIN / BENDAHARA LEBIH KUAT (min. 8, huruf + angka)
-- ======================================================================
create or replace function public.admin_create_user(p_name text, p_username text, p_password text, p_role text)
returns void
language plpgsql security definer set search_path = public, auth, extensions as
$$
declare
  uid   uuid := gen_random_uuid();
  uname text := lower(btrim(coalesce(p_username, '')));
  em    text;
begin
  if coalesce(public.my_role(), '') <> 'admin' then raise exception 'Hanya admin yang boleh mengelola akun.'; end if;
  if uname !~ '^[a-z0-9_.-]{3,50}$' then raise exception 'Username 3-50 karakter (huruf kecil, angka, titik, strip).'; end if;
  if length(coalesce(p_password, '')) < 8 or p_password !~ '[A-Za-z]' or p_password !~ '[0-9]' then
    raise exception 'Password minimal 8 karakter dan memuat huruf serta angka.';
  end if;
  if p_role not in ('admin', 'bendahara') then raise exception 'Peran tidak valid.'; end if;
  em := uname || '@prodemy.app';
  if exists (select 1 from auth.users where email = em) or exists (select 1 from public.profiles where username = uname) then
    raise exception 'Username "%" sudah dipakai.', uname;
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
    '', '', '', '', '', '', '', ''
  );
  insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', uid::text, now(), now(), now());
  insert into public.profiles (id, name, username, role)
  values (uid, coalesce(nullif(btrim(p_name), ''), uname), uname, p_role);
end
$$;

create or replace function public.admin_reset_password(p_id uuid, p_password text)
returns void
language plpgsql security definer set search_path = public, auth, extensions as
$$
begin
  if coalesce(public.my_role(), '') <> 'admin' then raise exception 'Hanya admin yang boleh mengelola akun.'; end if;
  if length(coalesce(p_password, '')) < 8 or p_password !~ '[A-Za-z]' or p_password !~ '[0-9]' then
    raise exception 'Password minimal 8 karakter dan memuat huruf serta angka.';
  end if;
  if not exists (select 1 from public.profiles where id = p_id) then raise exception 'Akun tidak ditemukan.'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_id;
end
$$;

-- ======================================================================
-- 9. HAK AKSES FUNGSI
-- ======================================================================
revoke all on function public.portal_ids(text) from public, anon, authenticated;
revoke all on function public.portal_login(text, date, boolean) from public;
revoke all on function public.portal_logout(text) from public;
revoke all on function public.portal_register(text, text, text, text, jsonb) from public;
revoke all on function public.portal_data(text) from public;
revoke all on function public.portal_update_profile(text, bigint, text, date, text, text, text, text) from public;
revoke all on function public.portal_submit_payment(text, bigint[], date, integer, text, text) from public;
grant execute on function public.portal_login(text, date, boolean) to anon, authenticated;
grant execute on function public.portal_logout(text) to anon, authenticated;
grant execute on function public.portal_register(text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.portal_data(text) to anon, authenticated;
grant execute on function public.portal_update_profile(text, bigint, text, date, text, text, text, text) to anon, authenticated;
grant execute on function public.portal_submit_payment(text, bigint[], date, integer, text, text) to anon, authenticated;

revoke all on function public.admin_create_user(text, text, text, text) from public, anon;
revoke all on function public.admin_reset_password(uuid, text) from public, anon;
grant execute on function public.admin_create_user(text, text, text, text) to authenticated;
grant execute on function public.admin_reset_password(uuid, text) to authenticated;
