-- Cooperate Campus NG: accounts, circles, friends, shared snapshots.
--
-- Safe beside another app in the same Supabase project. Everything is in two
-- new schemas, campus and campus_private, plus one storage bucket and its three
-- policies. No existing table, function, trigger or policy is changed.
-- It runs in one transaction: it all applies, or none of it does.
-- To remove it: supabase/undo_0001_campus.sql.
--
-- Students read through row-level security and write only through the functions
-- below. Tables hold facts; photos are files in storage (at most 200 KB each).

begin;

create schema campus;
create schema campus_private; -- never add this one to the API's exposed schemas

-- ---- Tables ---------------------------------------------------------------

create table campus.settings (
  only_row boolean primary key default true check (only_row),
  circle_size smallint not null default 6 check (circle_size between 2 and 12),
  circle_weeks smallint not null default 16 check (circle_weeks between 1 and 30),
  -- Proof of being a student is asked for at this many friends, once there is
  -- a way to give it (proof_open). Until then nobody is stopped.
  proof_at_friends smallint not null default 5 check (proof_at_friends > 0),
  proof_open boolean not null default false,
  snapshot_days smallint not null default 30 check (snapshot_days between 1 and 365)
);
insert into campus.settings default values;

-- A login is shared with the other app; a row here is what makes it a campus account.
-- No email, phone, date of birth or location is kept.
create table campus.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  campus_id text not null check (campus_id ~ '^Q[0-9]{1,12}$'),
  course text not null check (char_length(course) between 1 and 90),
  faculty text check (char_length(faculty) between 1 and 120),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table campus.circles (
  id uuid primary key default gen_random_uuid(),
  campus_id text not null,
  starts_on date not null default current_date,
  ends_on date not null,
  check (ends_on > starts_on)
);
create index on campus.circles (campus_id, starts_on);

create table campus.circle_members (
  circle_id uuid not null references campus.circles (id) on delete cascade,
  member uuid not null references campus.profiles (id) on delete cascade,
  unit text not null, -- faculty at the time of joining, or the course if unknown
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (circle_id, member)
);
create index on campus.circle_members (member);

-- Private choices. Nobody can read who chose them.
create table campus_private.keeps (
  circle_id uuid not null references campus.circles (id) on delete cascade,
  chooser uuid not null references campus.profiles (id) on delete cascade,
  chosen uuid not null references campus.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (chooser, chosen),
  check (chooser <> chosen)
);
create index on campus_private.keeps (chosen);
create index on campus_private.keeps (circle_id);

create table campus.friends (
  a uuid not null references campus.profiles (id) on delete cascade,
  b uuid not null references campus.profiles (id) on delete cascade,
  since timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
create index on campus.friends (b);

create table campus.blocks (
  blocker uuid not null references campus.profiles (id) on delete cascade,
  blocked uuid not null references campus.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index on campus.blocks (blocked);

-- Kept if either person leaves, so a report cannot be escaped by leaving.
create table campus_private.reports (
  id bigint generated always as identity primary key,
  reporter uuid references campus.profiles (id) on delete set null,
  reported uuid not null,
  reason text not null check (char_length(reason) between 1 and 1000),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index on campus_private.reports (reporter);

create table campus.snapshots (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references campus.profiles (id) on delete cascade,
  circle_id uuid not null references campus.circles (id) on delete cascade,
  place text not null default '' check (char_length(place) <= 120),
  path text not null unique, -- file in the campus-snapshots bucket
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index on campus.snapshots (circle_id, created_at desc);
create index on campus.snapshots (author, created_at desc);

-- ---- Questions the policies ask ---------------------------------------------

create function campus_private.blocked(one uuid, two uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.blocks
    where (blocker = one and blocked = two) or (blocker = two and blocked = one));
$$;

create function campus_private.in_circle(circle uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.circle_members
    where circle_id = circle and member = (select auth.uid()) and left_at is null);
$$;

-- Circle mates while the circle runs, and friends after it.
create function campus_private.knows(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not campus_private.blocked((select auth.uid()), other) and (
    exists (select 1 from campus.circle_members me
      join campus.circle_members them using (circle_id)
      join campus.circles c on c.id = circle_id
      where me.member = (select auth.uid()) and me.left_at is null
        and them.member = other and them.left_at is null
        and c.ends_on >= current_date)
    or exists (select 1 from campus.friends
      where a = least((select auth.uid()), other) and b = greatest((select auth.uid()), other)));
$$;

create function campus_private.sees_file(file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.snapshots s
    where s.path = file and s.expires_at > now()
      and campus_private.in_circle(s.circle_id)
      and not campus_private.blocked((select auth.uid()), s.author));
$$;

-- Free storage is 1 GB for the whole project: 40 files a student at most.
create function campus_private.has_room() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.profiles where id = (select auth.uid()))
    and (select count(*) < 40 from storage.objects
      where bucket_id = 'campus-snapshots' and name like (select auth.uid())::text || '/%');
$$;

-- ---- Row-level security: reading ------------------------------------------------

alter table campus.settings enable row level security;
alter table campus.profiles enable row level security;
alter table campus.circles enable row level security;
alter table campus.circle_members enable row level security;
alter table campus.friends enable row level security;
alter table campus.blocks enable row level security;
alter table campus.snapshots enable row level security;
alter table campus_private.keeps enable row level security;   -- no policy: closed
alter table campus_private.reports enable row level security; -- no policy: closed

create policy "settings are readable" on campus.settings
  for select to authenticated using (true);
create policy "self, circle mates and friends" on campus.profiles
  for select to authenticated using (id = (select auth.uid()) or campus_private.knows(id));
create policy "own circles" on campus.circles
  for select to authenticated using (campus_private.in_circle(id));
create policy "members of own circles" on campus.circle_members
  for select to authenticated using (member = (select auth.uid())
    or (left_at is null and campus_private.in_circle(circle_id)
      and not campus_private.blocked((select auth.uid()), member)));
create policy "own friendships" on campus.friends
  for select to authenticated using ((select auth.uid()) in (a, b)
    and not campus_private.blocked(a, b));
create policy "people I blocked" on campus.blocks
  for select to authenticated using (blocker = (select auth.uid()));
create policy "own, and those of my circles" on campus.snapshots
  for select to authenticated using (author = (select auth.uid())
    or (expires_at > now() and campus_private.in_circle(circle_id)
      and not campus_private.blocked((select auth.uid()), author)));

-- ---- Functions: the only way to write ---------------------------------------------

create function campus_private.me() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'sign_in_needed'; end if;
  if not exists (select 1 from campus.profiles where id = uid) then raise exception 'profile_needed'; end if;
  return uid;
end $$;

create function campus.save_profile(name text, campus_id text, course text, faculty text default null) returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'sign_in_needed'; end if;
  insert into campus.profiles as p (id, name, campus_id, course, faculty)
  values (uid, btrim(save_profile.name), save_profile.campus_id, btrim(save_profile.course), nullif(btrim(save_profile.faculty), ''))
  on conflict (id) do update set
    name = excluded.name, course = excluded.course, faculty = excluded.faculty,
    -- Proof belongs to one campus.
    verified_at = case when p.campus_id = excluded.campus_id then p.verified_at end,
    campus_id = excluded.campus_id;
end $$;

create function campus.needs_proof() returns boolean
language sql stable security definer set search_path = '' as $$
  select s.proof_open and p.verified_at is null
    and (select count(*) from campus.friends where (select auth.uid()) in (a, b)) >= s.proof_at_friends
  from campus.settings s, campus.profiles p where p.id = (select auth.uid());
$$;

-- Puts the student in a circle on their campus where nobody shares their faculty.
create function campus.join_circle() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.me();
  who campus.profiles;
  rule campus.settings;
  found_id uuid;
  my_unit text;
begin
  select * into who from campus.profiles where id = uid;
  select * into rule from campus.settings;
  -- One at a time per campus, so two students never take the same last place.
  perform pg_advisory_xact_lock(hashtextextended('campus.join_circle:' || who.campus_id, 0));

  select m.circle_id into found_id from campus.circle_members m
    join campus.circles c on c.id = m.circle_id
    where m.member = uid and m.left_at is null and c.ends_on >= current_date limit 1;
  if found_id is not null then return found_id; end if;

  if campus.needs_proof() then raise exception 'proof_needed'; end if;
  if (select count(*) from campus.circle_members where member = uid and joined_at > now() - interval '30 days') >= 3 then
    raise exception 'too_many_circles';
  end if;

  my_unit := lower(coalesce(who.faculty, who.course));
  select c.id into found_id from campus.circles c
    join campus.circle_members m on m.circle_id = c.id and m.left_at is null
    where c.campus_id = who.campus_id
      and c.starts_on > current_date - 21 and c.ends_on >= current_date
      and not exists (select 1 from campus.circle_members x where x.circle_id = c.id and x.member = uid)
    group by c.id
    having count(*) < rule.circle_size
      and not bool_or(m.unit = my_unit)
      and not bool_or(campus_private.blocked(uid, m.member))
    -- Fewest people met before, then the fullest circle.
    order by count(*) filter (where exists (
        select 1 from campus.circle_members mine join campus.circle_members theirs using (circle_id)
        where mine.member = uid and theirs.member = m.member)), count(*) desc, c.id
    limit 1;
  if found_id is null then
    insert into campus.circles (campus_id, ends_on)
      values (who.campus_id, current_date + rule.circle_weeks * 7) returning id into found_id;
  end if;
  insert into campus.circle_members (circle_id, member, unit) values (found_id, uid, my_unit);
  return found_id;
end $$;

create function campus.leave_circle(circle uuid) returns void
language sql security definer set search_path = '' as $$
  update campus.circle_members set left_at = now()
    where circle_id = circle and member = campus_private.me() and left_at is null;
$$;

-- A private choice in a circle's last week or the two after. Friends only if both choose.
create function campus.keep(circle uuid, person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := campus_private.me();
begin
  if uid = person or campus_private.blocked(uid, person) or not exists (
    select 1 from campus.circles c
      join campus.circle_members x on x.circle_id = c.id and x.member = uid and x.left_at is null
      join campus.circle_members y on y.circle_id = c.id and y.member = person and y.left_at is null
      where c.id = circle and current_date between c.ends_on - 7 and c.ends_on + 14)
  then raise exception 'not_allowed'; end if;
  -- Both choosing at the same moment must still make one friendship.
  perform pg_advisory_xact_lock(hashtextextended('campus.keep:' || least(uid, person) || greatest(uid, person), 0));
  insert into campus_private.keeps (circle_id, chooser, chosen) values (circle, uid, person) on conflict do nothing;
  if exists (select 1 from campus_private.keeps where chooser = person and chosen = uid) then
    insert into campus.friends (a, b) values (least(uid, person), greatest(uid, person)) on conflict do nothing;
  end if;
end $$;

create function campus.unfriend(person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := campus_private.me();
begin
  delete from campus.friends where a = least(uid, person) and b = greatest(uid, person);
  delete from campus_private.keeps where chooser = uid and chosen = person;
end $$;

create function campus.block(person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := campus_private.me();
begin
  -- The same answer whether or not the person exists.
  insert into campus.blocks (blocker, blocked)
    select uid, p.id from campus.profiles p where p.id = person and p.id <> uid on conflict do nothing;
  perform campus.unfriend(person);
end $$;

create function campus.unblock(person uuid) returns void
language sql security definer set search_path = '' as $$
  delete from campus.blocks where blocker = campus_private.me() and blocked = person;
$$;

create function campus.report(person uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := campus_private.me();
begin
  if (select count(*) from campus_private.reports r where r.reporter = uid and r.created_at > now() - interval '1 day') >= 10 then
    raise exception 'too_many_reports';
  end if;
  insert into campus_private.reports (reporter, reported, reason) values (uid, person, btrim(report.reason));
end $$;

create function campus.share_snapshot(circle uuid, path text, place text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare uid uuid := campus_private.me(); new_id uuid;
begin
  if not campus_private.in_circle(circle) or not exists (select 1 from campus.circles c where c.id = circle and c.ends_on >= current_date) then
    raise exception 'not_allowed';
  end if;
  if share_snapshot.path !~ ('^' || uid || '/[0-9a-f-]{36}\.jpg$') then raise exception 'bad_path'; end if;
  if (select count(*) from campus.snapshots s where s.author = uid and s.created_at > now() - interval '1 day') >= 10 then
    raise exception 'too_many_snapshots';
  end if;
  insert into campus.snapshots (author, circle_id, path, place, expires_at)
    select uid, circle, share_snapshot.path, btrim(share_snapshot.place), now() + make_interval(days => snapshot_days) from campus.settings
    returning id into new_id;
  return new_id;
end $$;

-- Remove the file first through the storage API; this removes the record.
create function campus.remove_snapshot(snapshot uuid) returns void
language sql security definer set search_path = '' as $$
  delete from campus.snapshots where id = snapshot and author = campus_private.me();
$$;

-- Removes the campus account and all it holds. The shared login stays.
create function campus.leave_campus() returns void
language sql security definer set search_path = '' as $$
  delete from campus.profiles where id = campus_private.me();
$$;

-- ---- Who may call what ------------------------------------------------------------

revoke all on schema campus, campus_private from public;
revoke all on all tables in schema campus, campus_private from public, anon, authenticated;
revoke all on all functions in schema campus, campus_private from public, anon, authenticated;

grant usage on schema campus, campus_private to authenticated;
grant select on all tables in schema campus to authenticated;
grant execute on all functions in schema campus to authenticated;
grant execute on function campus_private.blocked(uuid, uuid), campus_private.in_circle(uuid),
  campus_private.knows(uuid), campus_private.sees_file(text), campus_private.has_room() to authenticated;

grant usage on schema campus, campus_private to service_role;
grant all on all tables in schema campus, campus_private to service_role;
grant execute on all functions in schema campus, campus_private to service_role;

-- ---- Photos: a private bucket ----------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('campus-snapshots', 'campus-snapshots', false, 204800, array['image/jpeg']);

create policy "campus snapshots: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'campus-snapshots'
    and (storage.foldername(name))[1] = (select auth.uid())::text and campus_private.has_room());
create policy "campus snapshots: see own and circle" on storage.objects for select to authenticated
  using (bucket_id = 'campus-snapshots'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or campus_private.sees_file(name)));
create policy "campus snapshots: remove own" on storage.objects for delete to authenticated
  using (bucket_id = 'campus-snapshots' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
