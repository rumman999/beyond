import type { User } from 'npm:@supabase/supabase-js@2';

export function displayName(user: User): string {
  const m = user.user_metadata ?? {};
  return (m.full_name || m.name || user.email?.split('@')[0] || 'Me') as string;
}
