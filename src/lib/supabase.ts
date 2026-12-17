import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.PUBLIC_SUPABASE_URL,
  import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);

// Alerts on the first error. True when every write went through.
export function saved(...results: { error: { message: string } | null }[]): boolean {
  const error = results.find(r => r.error)?.error;
  if (error) alert('Erreur : ' + error.message);
  return !error;
}
