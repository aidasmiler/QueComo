#!/usr/bin/env node
/**
 * PGlite checks for the invite-only sign-up hook
 * (supabase/migrations/20261203090000_invite_only_signup.sql):
 * - a sign-up without invitation or allowlist entry is rejected with QC_SIGNUP_INVITATION_REQUIRED;
 * - exact emails and "@domain" entries of the allowlist are accepted (case-insensitive);
 * - a pending invitation token is accepted; revoked, accepted, expired or forged tokens are not;
 * - app users (anon, authenticated) can neither call the hook nor read the allowlist.
 * Usage: npm run db:verify (runs after the other db-verify scripts).
 */
import { A, B, setup } from './lib/pglite.mjs';

let failures = 0;
const fail = (msg) => {
  console.error('FAIL:', msg);
  failures++;
};
const eq = (label, actual, expected) => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) console.log('ok:', label);
  else fail(`${label}: expected ${e}, got ${a}`);
};

const { db, as, h } = await setup();

const event = (email, token) => ({
  metadata: { name: 'before-user-created' },
  user: { email, user_metadata: token ? { invitation_token: token } : {} },
});
async function decide(email, token) {
  await db.exec('reset role');
  const result = (
    await db.query(`select public.hook_before_user_created($1) as r`, [event(email, token)])
  ).rows[0].r;
  return result.error ? result.error.message : 'allowed';
}
const REJECTED = 'QC_SIGNUP_INVITATION_REQUIRED';

eq('no invitation, empty allowlist → rejected', await decide('ana@gmail.com'), REJECTED);
eq(
  'rejection uses HTTP 403',
  (await db.query(`select public.hook_before_user_created($1) as r`, [event('x@y.es')])).rows[0].r
    .error.http_code,
  403,
);

await db.query(
  `insert into public.signup_allowlist (pattern, note) values ('aida@gmail.com', 'PO'), ('@example.com', 'CI')`,
);
eq('allowlisted email → allowed', await decide('aida@gmail.com'), 'allowed');
eq('allowlisted email, other case → allowed', await decide(' Aida@Gmail.com '), 'allowed');
eq('allowlisted domain → allowed', await decide('qc-e2e-x@example.com'), 'allowed');
eq('look-alike domain → rejected', await decide('x@notexample.com'), REJECTED);
eq('subdomain trick → rejected', await decide('x@example.com.evil.es'), REJECTED);
eq('other gmail address → rejected', await decide('otra@gmail.com'), REJECTED);

const invite = async () =>
  (await as(A, `select invitation_id, token from public.create_household_invitation($1)`, [h]))
    .rows[0];
const pending = await invite();
eq(
  'pending invitation token → allowed',
  await decide('familia@gmail.com', pending.token),
  'allowed',
);
eq('forged token → rejected', await decide('familia@gmail.com', 'x'.repeat(43)), REJECTED);
eq('too short token → rejected', await decide('familia@gmail.com', 'abc'), REJECTED);

const revoked = await invite();
await as(A, `select public.revoke_household_invitation($1)`, [revoked.invitation_id]);
eq('revoked invitation → rejected', await decide('familia@gmail.com', revoked.token), REJECTED);

const used = await invite();
await as(B, `select public.accept_household_invitation($1)`, [used.token]);
eq('accepted invitation → rejected', await decide('familia@gmail.com', used.token), REJECTED);

const expired = await invite();
await db.exec('reset role');
await db.query(
  `update public.household_invitations set created_at = now() - interval '9 days', expires_at = now() - interval '1 day' where id = $1`,
  [expired.invitation_id],
);
eq('expired invitation → rejected', await decide('familia@gmail.com', expired.token), REJECTED);

// Not reachable from the app. Fresh DB per denied case: PGlite aborts the session on errors.
const denied = {
  'authenticated user calls the hook': (c) =>
    c.as(A, `select public.hook_before_user_created('{}'::jsonb)`),
  'authenticated user reads the allowlist': (c) => c.as(A, `select * from public.signup_allowlist`),
  'authenticated user adds to the allowlist': (c) =>
    c.as(A, `insert into public.signup_allowlist (pattern) values ('@gmail.com')`),
  'invalid allowlist pattern': (c) =>
    c.db.query(`insert into public.signup_allowlist (pattern) values ('gmail.com')`),
};
for (const [label, run] of Object.entries(denied)) {
  const c = await setup();
  try {
    await run(c);
    fail(`${label}: should have been denied`);
  } catch {
    console.log('ok (denied):', label);
  }
}

if (failures) {
  console.error(`\n${failures} invite-only check(s) failed`);
  process.exit(1);
}
console.log('\ninvite-only sign-up: all checks passed');
