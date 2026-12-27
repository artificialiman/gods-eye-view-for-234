# Accounts: how to switch them on

Nothing here has been run on a real project. `0001_campus.sql` was tested on a
throwaway Postgres database with stand-ins for Supabase's own tables.

1. In the shared project, look at the existing tables and any trigger on
   `auth.users`. A trigger there also runs for campus students.
2. Take a backup. Run `0001_campus.sql` in the SQL editor. It applies whole or not at all.
3. Settings, API: add `campus` to the exposed schemas. Never add `campus_private`.
4. Authentication: turn on Google, and add the site's address to the redirect URLs.
5. `vercel.json`: add `connect-src 'self' https://<project>.supabase.co` to the
   Content-Security-Policy.
6. Vercel, environment variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY`
   (the publishable key, never the secret one). Deploy again.

To undo: remove the two variables and deploy, then run `undo_0001_campus.sql`.
A free project pauses after a week without use; the site keeps working without it.
