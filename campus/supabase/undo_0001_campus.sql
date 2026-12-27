-- Removes everything 0001_campus.sql added, and all campus accounts with it.
-- Empty the campus-snapshots bucket in the dashboard first: Supabase does not
-- let SQL delete stored files, and a bucket with files in it stays.
begin;
drop policy if exists "campus snapshots: add own" on storage.objects;
drop policy if exists "campus snapshots: see own and circle" on storage.objects;
drop policy if exists "campus snapshots: remove own" on storage.objects;
drop schema if exists campus cascade;
drop schema if exists campus_private cascade;
commit;
