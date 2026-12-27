/**
 * Google sign-in through Supabase. Off until both values are set when building:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_KEY (the publishable key)
 * Signed out, offline or failing, the campus still works from this device.
 */
const URL_ = import.meta.env.VITE_SUPABASE_URL, KEY = import.meta.env.VITE_SUPABASE_KEY;
const STORE = 'cooperate-campus-ng:auth'; // its own name, so the other app's session is not touched
const on = Boolean(URL_ && KEY);

let opening;
/** The library is fetched only when someone signs in or already has. */
const client = () => (opening ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(URL_, KEY, {
  db: { schema: 'campus' },
  auth: { flowType: 'pkce', storageKey: STORE, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})).catch((error) => { opening = null; throw error; }));
const kept = () => { try { return Boolean(localStorage.getItem(STORE)); } catch { return false; } };

export const account = {
  on,
  get known() { return on && kept(); },
  /** Leaves for Google and comes back to this page. */
  async signIn() {
    const { error } = await (await client()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, scopes: 'openid email profile' } });
    if (error) throw error;
  },
  /** After coming back, or on a later visit: sends the campus and course. */
  async save({ campus, course, faculty }) {
    if (!on || (!kept() && !new URLSearchParams(location.search).has('code'))) return false;
    const api = await client();
    const { data: { session } } = await api.auth.getSession();
    if (!session) return false;
    const about = session.user.user_metadata ?? {};
    const { error } = await api.rpc('save_profile', { name: (about.full_name ?? about.name ?? 'Student').slice(0, 60), campus_id: campus, course, faculty: faculty ?? null });
    if (error) throw error;
    return true;
  },
};
