#!/usr/bin/env node
/**
 * PGlite checks for external recipe covers (supabase/migrations/20261202220000_recipe_photo_url.sql):
 * - members set, change and clear photo_url; outsiders cannot;
 * - only https addresses, at most 2000 characters, never together with a Storage photo;
 * - changing the recipe's source_url leaves the cover alone.
 * Usage: npm run db:verify.
 */
import { A, B, C, setup } from './lib/pglite.mjs';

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

async function world() {
  const c = await setup();
  const token = (await c.as(A, `select token from public.create_household_invitation($1)`, [c.h]))
    .rows[0].token;
  await c.as(B, `select public.accept_household_invitation($1)`, [token]);
  await c.as(C, `select public.create_household('Casa C')`);
  return c;
}
const mustAffect = (r) => {
  if (!r.affectedRows) throw new Error('0 rows');
};
const IMG = 'https://img.example.com/fotos/lentejas.jpg?w=800';

const denied = {
  'outsider sets the cover': async (w) =>
    mustAffect(await w.as(C, `update public.recipes set photo_url = $1`, [IMG])),
  'http (not https) address': (w) =>
    w.as(A, `update public.recipes set photo_url = 'http://img.example.com/a.jpg' where id = $1`, [
      w.id,
    ]),
  'javascript address': (w) =>
    w.as(A, `update public.recipes set photo_url = 'javascript:alert(1)' where id = $1`, [w.id]),
  'address with spaces': (w) =>
    w.as(A, `update public.recipes set photo_url = 'https://a.example/x y.jpg' where id = $1`, [
      w.id,
    ]),
  'address over 2000 characters': (w) =>
    w.as(A, `update public.recipes set photo_url = $2 where id = $1`, [
      w.id,
      `https://a.example/${'x'.repeat(2000)}`,
    ]),
  'member writes the obsolete photo_source_url': (w) =>
    w.as(A, `update public.recipes set photo_source_url = $2 where id = $1`, [w.id, IMG]),
  'Storage photo and external cover at once': (w) =>
    w.as(A, `update public.recipes set photo_url = $2, photo_path = 'h/r/x.webp' where id = $1`, [
      w.id,
      IMG,
    ]),
};
for (const [label, fn] of Object.entries(denied)) {
  const w = await world();
  try {
    await fn(w);
    fail(`ALLOWED: ${label}`);
  } catch (e) {
    console.log('denied ok:', label, '→', e.message.slice(0, 70));
  }
}

const w = await world();
const { as, id } = w;
await as(B, `update public.recipes set photo_url = $2 where id = $1`, [id, IMG]);
eq(
  'member sets an external cover',
  (await as(A, `select photo_url, photo_path from public.recipes where id = $1`, [id])).rows,
  [{ photo_url: IMG, photo_path: null }],
);
await as(A, `update public.recipes set source_url = 'https://otra.example/receta' where id = $1`, [
  id,
]);
eq(
  'changing the original link keeps the cover',
  (await as(A, `select photo_url from public.recipes where id = $1`, [id])).rows,
  [{ photo_url: IMG }],
);
await as(A, `update public.recipes set photo_url = null, photo_path = 'h/r/x.webp' where id = $1`, [
  id,
]);
eq(
  'replacing it with an uploaded photo clears the external one',
  (await as(B, `select photo_url, photo_path from public.recipes where id = $1`, [id])).rows,
  [{ photo_url: null, photo_path: 'h/r/x.webp' }],
);
eq(
  'outsider does not see the recipe',
  (await as(C, `select count(*)::int n from public.recipes where id = $1`, [id])).rows,
  [{ n: 0 }],
);

if (failures) {
  console.error(`\n${failures} recipe cover check(s) failed`);
  process.exit(1);
}
console.log('\nrecipe covers: all checks passed');
