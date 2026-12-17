import { supabase } from './supabase';

export type Role = 'participant' | 'arbitre' | 'admin';
export type Session = { username: string; role: Role };

const SESSION_KEY = 'slick_lough_session';

// One shared Supabase Auth account per role. Only the password is secret,
// the addresses are just identifiers.
const ROLE_EMAILS: Record<Role, string> = {
  admin: 'admin@slicklough.internal',
  arbitre: 'arbitre@slicklough.internal',
  participant: 'participant@slicklough.internal',
};

export function getSession(): Session | null {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) as string); } catch { return null; }
}

function setSession(s: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

// The stored session only drives the UI; writes are checked by RLS against
// the Supabase Auth JWT.
export async function login(role: Role, username: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.auth.signInWithPassword({ email: ROLE_EMAILS[role], password });
  if (error) return { ok: false, error: 'Mot de passe incorrect.' };
  setSession({ username, role });
  return { ok: true };
}

// Drops the stored session when the Supabase one is gone or has another role
export async function syncSession(): Promise<Session | null> {
  const s = getSession();
  if (!s) return null;
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.user_metadata?.role === s.role) return s;
  localStorage.removeItem(SESSION_KEY);
  return null;
}

export async function clearSession(): Promise<void> {
  localStorage.removeItem(SESSION_KEY);
  await supabase.auth.signOut();
}
