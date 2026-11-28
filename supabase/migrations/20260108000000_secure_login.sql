-- PRODEMY: login WAJIB untuk admin, bendahara, DAN orang tua.
-- Jalankan SETELAH 20260107000000_portal_verify_birth.sql, di Supabase Studio > SQL Editor (cukup sekali).
--
-- Yang berubah:
--  1. Orang tua punya akun sungguhan (nomor WhatsApp + password) lewat Supabase Auth, bukan lagi "nama + tanggal lahir".
--  2. Data anak terhubung ke akun orang tua (kolom students.parent_id). Orang tua hanya bisa melihat anaknya sendiri.
--  3. Semua fungsi portal tidak lagi bisa dipanggil tanpa login (anon dicabut).
--  4. Unggah foto dan bukti bayar hanya untuk orang tua yang sudah login, dan hanya ke folder miliknya sendiri.
--  5. Password minimal 8 karakter (huruf + angka) untuk semua akun baru dan reset.
--  6. Pendaftaran akun dan percobaan "hubungkan anak" dibatasi supaya tidak bisa ditebak/dibanjiri.
--
-- Anak yang sudah terdaftar sebelumnya TIDAK hilang. Orang tuanya cukup membuat akun, lalu memilih
-- "Hubungkan anak yang sudah terdaftar" dan mengisi nama lengkap + tanggal lahir anak sekali saja.

-- ======================================================================
-- 1. PERAN ORANG TUA + TAUTAN KE ANAK
-- ======================================================================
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
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'bendahara', 'orangtua'));

alter table public.students add column if not exists parent_id uuid references auth.users (id) on delete set null;
create index if not exists students_parent_idx on public.students (parent_id);

-- catatan percobaan (pembatas laju). RLS aktif tanpa kebijakan = tidak ada yang bisa membaca langsung.
create table if not exists public.auth_throttle (
  id bigint generated always as identity primary key,
  kind text not null,
  who text not null,
  at timestamptz not null default now()
);
create index if not exists auth_throttle_idx on public.auth_throttle (kind, who, at);
alter table public.auth_throttle enable row level security;

-- ======================================================================
-- 2. DAFTAR AKUN ORANG TUA (boleh dipanggil tanpa login, tapi dibatasi)
-- ======================================================================
create or replace function public.portal_signup(p_name text, p_phone text, p_password text)
returns void
language plpgsql security definer set search_path = public, auth, extensions as
$$
declare
  digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  nm     text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  em     text;
  uid    uuid := gen_random_uuid();
begin
  if left(digits, 1) = '0' then digits := '62' || substr(digits, 2);
  elsif left(digits, 1) = '8' then digits := '62' || digits;
  end if;
  if digits !~ '^62[0-9]{8,13}$' then raise exception 'Nomor WhatsApp tidak valid. Contoh: 08123456789.'; end if;
  if length(nm) < 2 or length(nm) > 100 then raise exception 'Nama orang tua wajib diisi.'; end if;
  if length(coalesce(p_password, '')) < 8 or p_password !~ '[A-Za-z]' or p_password !~ '[0-9]' then
    raise exception 'Password minimal 8 karakter dan memuat huruf serta angka.';
  end if;

  delete from public.auth_throttle where at < now() - interval '1 day';
  if (select count(*) from public.auth_throttle where kind = 'signup' and at > now() - interval '10 minutes') >= 30 then
    raise exception 'Terlalu banyak pendaftaran akun dalam waktu singkat. Coba lagi beberapa menit lagi.';
  end if;

  em := digits || '@ortu.prodemy.app';
  if exists (select 1 from auth.users where email = em) or exists (select 1 from public.profiles where username = digits) then
    raise exception 'Nomor ini sudah punya akun. Silakan masuk, atau hubungi admin bila lupa password.';
  end if;

  insert into public.auth_throttle (kind, who) values ('signup', 'all');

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

  insert into public.profiles (id, name, username, role) values (uid, nm, digits, 'orangtua');
end
$$;

-- ======================================================================
-- 3. HUBUNGKAN ANAK YANG SUDAH TERDAFTAR KE AKUN ORANG TUA
-- ======================================================================
-- Mengembalikan { ok, message/count } (bukan raise exception) supaya catatan percobaan gagal tetap tersimpan.
create or replace function public.portal_claim_child(p_name text, p_birth date)
returns jsonb
language plpgsql security definer set search_path = public as
$$
declare
  uid uuid := auth.uid();
  s   public.students;
  linked int := 0;
begin
  if uid is null or coalesce(public.my_role(), '') <> 'orangtua' then raise exception 'Masuk sebagai orang tua terlebih dahulu.'; end if;
  if btrim(coalesce(p_name, '')) = '' or p_birth is null then raise exception 'Nama dan tanggal lahir anak wajib diisi.'; end if;

  if (select count(*) from public.auth_throttle where kind = 'claim' and who = uid::text and at > now() - interval '1 hour') >= 8 then
    return jsonb_build_object('ok', false, 'message', 'Terlalu banyak percobaan. Coba lagi satu jam lagi, atau hubungi admin.');
  end if;

  select * into s from public.students
   where public.norm_name(name) = public.norm_name(p_name) and birth_date = p_birth
   order by (parent_id = uid) desc nulls last, id limit 1;

  if not found then
    insert into public.auth_throttle (kind, who) values ('claim', uid::text);
    return jsonb_build_object('ok', false, 'message', 'Nama dan tanggal lahir tidak cocok dengan data pendaftaran. Tulis nama lengkap persis seperti saat mendaftar.');
  end if;
  if s.parent_id is not null and s.parent_id <> uid then
    insert into public.auth_throttle (kind, who) values ('claim', uid::text);
    return jsonb_build_object('ok', false, 'message', 'Data anak ini sudah terhubung ke akun orang tua lain. Hubungi admin bila ini keliru.');
  end if;

  update public.students set parent_id = uid
   where parent_id is null and (id = s.id or (family_id is not null and family_id = s.family_id));
  get diagnostics linked = row_count;
  return jsonb_build_object('ok', true, 'count', linked, 'name', s.name);
end
$$;

-- ======================================================================
-- 4. PENDAFTARAN ANAK (wajib login sebagai orang tua)
-- ======================================================================
create or replace function public.portal_register(
  p_parent_name text, p_parent_job text, p_parent_phone text, p_plan text, p_children jsonb
) returns jsonb
language plpgsql security definer set search_path = public, storage as
$$
declare
  uid   uuid := auth.uid();
  fam   uuid := gen_random_uuid();
  today date := (now() at time zone 'Asia/Makassar')::date;
  phone text := regexp_replace(coalesce(p_parent_phone, ''), '[^0-9+]', '', 'g');
  c jsonb; n int; nm text; ph text; av text; bd date; yrs int; cat text;
  result jsonb := '[]'::jsonb;
begin
  if uid is null or coalesce(public.my_role(), '') <> 'orangtua' then raise exception 'Masuk sebagai orang tua terlebih dahulu.'; end if;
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
  if (select count(*) from public.students where parent_id = uid) + n > 12 then
    raise exception 'Jumlah anak dalam satu akun dibatasi 12. Hubungi admin.';
  end if;

  for c in select value from jsonb_array_elements(p_children) loop
    nm := btrim(regexp_replace(coalesce(c ->> 'name', ''), '\s+', ' ', 'g'));
    ph := coalesce(c ->> 'photo', '');
    av := nullif(c ->> 'avatar', '');
    if length(nm) < 2 or length(nm) > 100 then raise exception 'Nama lengkap anak wajib diisi.'; end if;
    -- foto harus hasil unggahan akun ini sendiri
    if ph !~ ('^registrations/' || uid::text || '/[A-Za-z0-9_.-]+$')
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
      raise exception '% (lahir %) sudah terdaftar. Pilih "Hubungkan anak yang sudah terdaftar" untuk menghubungkannya ke akun ini.', nm, to_char(bd, 'DD-MM-YYYY');
    end if;
    cat := case when yrs < 6 then '3-6' when yrs < 9 then '6-9' else '9-12' end;

    insert into public.students
      (name, parent_name, parent_job, birth_date, parent_phone, category, status, joined_at, plan, family_id, source, photo, avatar, parent_id)
    values
      (nm, btrim(p_parent_name), btrim(p_parent_job), bd, phone, cat, 'trial', today, p_plan, fam, 'online', ph, av, uid);

    result := result || jsonb_build_object('name', nm, 'category', cat);
  end loop;

  return jsonb_build_object('family_id', fam, 'count', n, 'children', result);
end
$$;

-- ======================================================================
-- 5. DATA DASHBOARD ORANG TUA (hanya anak milik akun yang login)
-- ======================================================================
drop function if exists public.portal_data(text, date);
drop function if exists public.portal_data(text);

create or replace function public.portal_data() returns jsonb
language sql stable security definer set search_path = public as
$$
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
  from public.students f
  where f.parent_id = auth.uid() and public.my_role() = 'orangtua'
$$;

-- ======================================================================
-- 6. UBAH PROFIL ANAK
-- ======================================================================
drop function if exists public.portal_update_profile(text, date, bigint, text, date, text, text, text, text);

create or replace function public.portal_update_profile(
  p_id bigint, p_parent_name text, p_birth_date date,
  p_parent_phone text, p_parent_job text, p_photo text, p_avatar text
) returns jsonb
language plpgsql security definer set search_path = public, storage as
$$
declare
  uid   uuid := auth.uid();
  today date := (now() at time zone 'Asia/Makassar')::date;
  s public.students;
  phone text := nullif(regexp_replace(coalesce(p_parent_phone, ''), '[^0-9+]', '', 'g'), '');
  pname text := nullif(btrim(coalesce(p_parent_name, '')), '');
  pjob  text := nullif(btrim(coalesce(p_parent_job, '')), '');
  yrs int; cat text;
begin
  if uid is null or coalesce(public.my_role(), '') <> 'orangtua' then raise exception 'Masuk sebagai orang tua terlebih dahulu.'; end if;
  select * into s from public.students where id = p_id and parent_id = uid;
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
    if p_photo !~ ('^registrations/' || uid::text || '/[A-Za-z0-9_.-]+$')
       or not exists (select 1 from storage.objects where bucket_id = 'photos' and name = p_photo) then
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
-- 7. KIRIM BUKTI PEMBAYARAN
-- ======================================================================
drop function if exists public.portal_submit_payment(text, date, bigint[], date, integer, text, text);

create or replace function public.portal_submit_payment(
  p_student_ids bigint[], p_period date, p_amount integer, p_proof text, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public, storage as
$$
declare
  uid  uuid := auth.uid();
  ids  bigint[];
  this_month date := date_trunc('month', (now() at time zone 'Asia/Makassar')::date)::date;
  per  date;
  ok   int;
  new_id bigint;
begin
  if uid is null or coalesce(public.my_role(), '') <> 'orangtua' then raise exception 'Masuk sebagai orang tua terlebih dahulu.'; end if;
  select coalesce(array_agg(distinct x), '{}') into ids from unnest(coalesce(p_student_ids, '{}')) as x;
  if coalesce(array_length(ids, 1), 0) < 1 or array_length(ids, 1) > 12 then raise exception 'Pilih minimal 1 anak.'; end if;
  if p_amount is null or p_amount < 1000 or p_amount > 10000000 then raise exception 'Jumlah pembayaran tidak valid.'; end if;

  per := date_trunc('month', p_period)::date;
  if per is null or per < (this_month - interval '1 month')::date or per > (this_month + interval '1 month')::date then
    raise exception 'Periode pembayaran tidak valid.';
  end if;

  if p_proof is null or p_proof !~ ('^submissions/' || uid::text || '/[A-Za-z0-9_.-]+$')
     or not exists (select 1 from storage.objects where bucket_id = 'proofs' and name = p_proof) then
    raise exception 'File bukti pembayaran tidak ditemukan. Unggah ulang.';
  end if;

  select count(*) into ok from public.students s
   where s.id = any(ids) and s.status = 'member' and s.parent_id = uid;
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
-- 8. UNGGAHAN FILE: hanya orang tua yang login, hanya ke folder miliknya
-- ======================================================================
drop policy if exists "publik unggah bukti" on storage.objects;
drop policy if exists "publik unggah foto daftar" on storage.objects;
drop policy if exists "ortu unggah bukti" on storage.objects;
drop policy if exists "ortu unggah foto" on storage.objects;

create policy "ortu unggah bukti" on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and public.my_role() = 'orangtua' and name like 'submissions/' || auth.uid()::text || '/%');
create policy "ortu unggah foto" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.my_role() = 'orangtua' and name like 'registrations/' || auth.uid()::text || '/%');

-- ======================================================================
-- 9. PASSWORD LEBIH KUAT UNTUK AKUN YANG DIBUAT / DIRESET ADMIN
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
-- 10. HAK AKSES FUNGSI: cabut akses tanpa login
-- ======================================================================
revoke all on function public.portal_signup(text, text, text) from public;
grant execute on function public.portal_signup(text, text, text) to anon, authenticated;

revoke all on function public.portal_claim_child(text, date) from public, anon;
revoke all on function public.portal_register(text, text, text, text, jsonb) from public, anon;
revoke all on function public.portal_data() from public, anon;
revoke all on function public.portal_update_profile(bigint, text, date, text, text, text, text) from public, anon;
revoke all on function public.portal_submit_payment(bigint[], date, integer, text, text) from public, anon;
revoke all on function public.admin_create_user(text, text, text, text) from public, anon;
revoke all on function public.admin_reset_password(uuid, text) from public, anon;
grant execute on function public.portal_claim_child(text, date) to authenticated;
grant execute on function public.portal_register(text, text, text, text, jsonb) to authenticated;
grant execute on function public.portal_data() to authenticated;
grant execute on function public.portal_update_profile(bigint, text, date, text, text, text, text) to authenticated;
grant execute on function public.portal_submit_payment(bigint[], date, integer, text, text) to authenticated;
grant execute on function public.admin_create_user(text, text, text, text) to authenticated;
grant execute on function public.admin_reset_password(uuid, text) to authenticated;
