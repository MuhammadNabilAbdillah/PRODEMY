-- PRODEMY: kategori usia baru -> KU 0-5 (usia 0-5 tahun), KU 6-9 (6-9 tahun), KU 10-12 (10-12 tahun).
-- Jalankan di Supabase SQL Editor (cukup sekali), setelah 20260109000000_portal_name_birth_login.sql.
--
-- Yang dilakukan:
--  1. Mengganti aturan kategori di tabel students dari ('3-6','6-9','9-12') menjadi ('0-5','6-9','10-12').
--  2. Menghitung ulang kategori semua murid yang sudah ada dari tanggal lahirnya.
--  3. Memperbarui fungsi pendaftaran dan ubah profil di portal orang tua (usia 0-12 tahun, kategori baru).

do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.students'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%category%'
  loop
    execute format('alter table public.students drop constraint %I', r.conname);
  end loop;
end $$;

update public.students set category = case
  when date_part('year', age((now() at time zone 'Asia/Makassar')::date, birth_date)) <= 5 then '0-5'
  when date_part('year', age((now() at time zone 'Asia/Makassar')::date, birth_date)) <= 9 then '6-9'
  else '10-12' end;

alter table public.students add constraint students_category_check check (category in ('0-5', '6-9', '10-12'));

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
    if yrs > 12 then raise exception 'Usia % harus 0 sampai 12 tahun.', nm; end if;
    if exists (select 1 from public.students where public.norm_name(name) = public.norm_name(nm) and birth_date = bd) then
      raise exception '% (lahir %) sudah terdaftar. Silakan masuk lewat halaman Orang tua.', nm, to_char(bd, 'DD-MM-YYYY');
    end if;
    cat := case when yrs <= 5 then '0-5' when yrs <= 9 then '6-9' else '10-12' end;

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
    if yrs > 12 then raise exception 'Usia anak harus 0 sampai 12 tahun.'; end if;
    cat := case when yrs <= 5 then '0-5' when yrs <= 9 then '6-9' else '10-12' end;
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
