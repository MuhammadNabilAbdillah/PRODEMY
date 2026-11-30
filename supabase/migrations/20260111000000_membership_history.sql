-- PRODEMY: riwayat murid berhenti + aktifkan kembali sebagai member.
-- Jalankan di Supabase SQL Editor (cukup sekali), setelah 20260110000000_new_categories.sql.
--
-- Aturan yang dibuat:
--  1. Setiap kali murid berubah menjadi "berhenti", tercatat otomatis di tabel membership_history
--     (kapan mulai, kapan berhenti, sebagai member atau trial). Data murid TIDAK dihapus.
--  2. Murid yang sudah berhenti bisa diaktifkan kembali oleh admin lewat fungsi reactivate_student:
--     langsung menjadi MEMBER (tidak trial lagi), bulan-bulan saat berhenti tidak ditagih,
--     dan iuran bulan masuk kembali dicatat pada hari masuk.
--  3. Riwayat murid yang SUDAH berhenti sebelum fitur ini dibuat ikut diisi otomatis.

create table if not exists public.membership_history (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students (id) on delete cascade,
  kind text not null default 'member' check (kind in ('member', 'trial')),
  started_at date not null,
  stopped_at date not null,
  returned_at date,
  created_at timestamptz not null default now()
);
create index if not exists membership_history_student_idx on public.membership_history (student_id);
alter table public.membership_history enable row level security;
drop policy if exists "admin kelola riwayat keanggotaan" on public.membership_history;
create policy "admin kelola riwayat keanggotaan" on public.membership_history for all to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- isi riwayat untuk murid yang sudah berhenti sebelumnya
insert into public.membership_history (student_id, kind, started_at, stopped_at)
select s.id,
       case when s.member_since is not null then 'member' else 'trial' end,
       coalesce(s.member_since, s.joined_at),
       coalesce(s.stopped_at, s.created_at::date)
from public.students s
where s.status = 'berhenti'
  and not exists (select 1 from public.membership_history h where h.student_id = s.id);
update public.students set stopped_at = created_at::date where status = 'berhenti' and stopped_at is null;

-- catat otomatis setiap kali murid menjadi "berhenti"
create or replace function public.students_log_stop() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  if new.status = 'berhenti' and old.status in ('member', 'trial') then
    insert into public.membership_history (student_id, kind, started_at, stopped_at)
    values (new.id, old.status,
            case when old.status = 'member' then coalesce(old.member_since, old.joined_at) else old.joined_at end,
            coalesce(new.stopped_at, (now() at time zone 'Asia/Makassar')::date));
  end if;
  return new;
end
$$;
drop trigger if exists students_log_stop on public.students;
create trigger students_log_stop after update of status on public.students
  for each row when (old.status is distinct from new.status) execute function public.students_log_stop();

-- aktifkan kembali murid yang berhenti
create or replace function public.reactivate_student(
  p_id bigint, p_date date, p_as text default 'member', p_amount integer default 125000, p_paid boolean default true
) returns jsonb
language plpgsql security definer set search_path = public as
$$
declare
  s public.students;
  today date := (now() at time zone 'Asia/Makassar')::date;
  per date;
begin
  if coalesce(public.my_role(), '') <> 'admin' then raise exception 'Hanya admin yang boleh mengaktifkan kembali murid.'; end if;
  select * into s from public.students where id = p_id for update;
  if not found then raise exception 'Murid tidak ditemukan.'; end if;
  if s.status <> 'berhenti' then raise exception 'Murid ini tidak berstatus berhenti.'; end if;
  if p_as not in ('member', 'trial') then raise exception 'Status tujuan tidak valid.'; end if;
  if p_date is null or p_date > today then raise exception 'Tanggal masuk kembali tidak boleh melewati hari ini.'; end if;
  if s.stopped_at is not null and p_date < s.stopped_at then
    raise exception 'Tanggal masuk kembali tidak boleh sebelum tanggal berhenti (%).', to_char(s.stopped_at, 'DD-MM-YYYY');
  end if;
  if p_as = 'member' and coalesce(p_paid, false) and (p_amount is null or p_amount < 1000 or p_amount > 10000000) then
    raise exception 'Jumlah iuran tidak valid.';
  end if;

  update public.membership_history set returned_at = p_date
   where id = (select id from public.membership_history where student_id = p_id and returned_at is null order by id desc limit 1);

  if p_as = 'member' then
    update public.students set status = 'member', member_since = p_date, stopped_at = null where id = p_id;
    per := date_trunc('month', p_date)::date;
    if coalesce(p_paid, false) then
      insert into public.payments (student_id, period, amount, paid_at) values (p_id, per, p_amount, p_date)
      on conflict (student_id, period) do update set amount = excluded.amount, paid_at = excluded.paid_at;
    end if;
  else
    update public.students set status = 'trial', joined_at = p_date, member_since = null, stopped_at = null where id = p_id;
  end if;
  return jsonb_build_object('ok', true, 'status', p_as, 'period', per);
end
$$;

revoke all on function public.reactivate_student(bigint, date, text, integer, boolean) from public, anon;
grant execute on function public.reactivate_student(bigint, date, text, integer, boolean) to authenticated;
