// People (owner only): who can use Beyond, invite links, and removing someone.
// Removing someone only takes away access; their own data stays private to them.
import { admin, HttpError, requireOwner } from '../_shared/admin.ts';
import { handle } from '../_shared/handler.ts';
import { hashCode, newCode } from '../_shared/invites.ts';

const INVITE_HOURS = 48;

Deno.serve(handle(async (req) => {
  const owner = await requireOwner(req);
  const body = await req.json().catch(() => ({}));

  if (body.op === 'list') {
    const [{ data: people }, { data: invites }] = await Promise.all([
      admin.from('allowed_users').select('email, role, added_at').order('added_at'),
      admin.from('invites').select('id, created_at, expires_at').is('used_at', null).gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }),
    ]);
    return { people: people ?? [], invites: invites ?? [] };
  }

  if (body.op === 'invite') {
    const { count } = await admin.from('invites').select('id', { count: 'exact', head: true })
      .is('used_at', null).gt('expires_at', new Date().toISOString());
    if ((count ?? 0) >= 5) throw new HttpError(429, 'You already have 5 open invite links. Cancel one first.');
    const code = newCode();
    const expires = new Date(Date.now() + INVITE_HOURS * 3_600_000).toISOString();
    const { error } = await admin.from('invites').insert({ code_hash: await hashCode(code), created_by: owner.id, expires_at: expires });
    if (error) throw new HttpError(500, `Could not create the invite: ${error.message}`);
    return { code, expires_at: expires };
  }

  if (body.op === 'cancel_invite' && typeof body.id === 'string') {
    await admin.from('invites').delete().eq('id', body.id).is('used_at', null);
    return { ok: true };
  }

  if (body.op === 'remove' && typeof body.email === 'string') {
    const email = body.email.toLowerCase();
    if (email === (owner.email ?? '').toLowerCase()) throw new HttpError(400, 'You can’t remove yourself');
    await admin.from('allowed_users').delete().eq('email', email).eq('role', 'member');
    return { ok: true };
  }

  throw new HttpError(400, 'op must be list, invite, cancel_invite or remove');
}));
