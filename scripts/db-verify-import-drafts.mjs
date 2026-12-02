#!/usr/bin/env node
/**
 * PGlite checks for recipe import drafts
 * (supabase/migrations/20261202120000_recipe_import_drafts.sql):
 * - members of the household read, write and delete drafts; outsiders see nothing;
 * - household_id / method / created_by cannot be changed or forged;
 * - save_imported_recipe creates exactly one recipe and deletes the draft atomically; a second
 *   confirmation of the same draft creates nothing.
 * Usage: npm run db:verify (runs after the other db-verify scripts).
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
  const { as, h } = c;
  const token = (await as(A, `select token from public.create_household_invitation($1)`, [h]))
    .rows[0].token;
  await as(B, `select public.accept_household_invitation($1)`, [token]);
  const hc = (await as(C, `select public.create_household('Casa C') as id`)).rows[0].id;
  const draft = (
    await as(
      A,
      `insert into public.recipe_import_drafts (household_id, method, status, source_url)
       values ($1, 'url', 'pending', 'https://example.com/receta') returning id`,
      [h],
    )
  ).rows[0].id;
  return { ...c, hc, draft };
}
const mustAffect = (r) => {
  if (!r.affectedRows) throw new Error('0 rows');
};
const count = async (as, uid, sql, params) => Number((await as(uid, sql, params)).rows[0].n);

// --- Denied (fresh DB each: PGlite aborts on plpgsql RAISE) -----------------------------------
const denied = {
  'outsider inserts a draft in another household': (w) =>
    w.as(C, `insert into public.recipe_import_drafts (household_id, method) values ($1,'text')`, [
      w.h,
    ]),
  'outsider updates a draft': async (w) =>
    mustAffect(await w.as(C, `update public.recipe_import_drafts set title = 'x'`)),
  'outsider deletes a draft': async (w) =>
    mustAffect(await w.as(C, `delete from public.recipe_import_drafts`)),
  'member moves a draft to another household': (w) =>
    w.as(A, `update public.recipe_import_drafts set household_id = $1`, [w.hc]),
  'member changes the method': (w) =>
    w.as(A, `update public.recipe_import_drafts set method = 'text'`),
  'member forges created_by': (w) =>
    w.as(
      A,
      `insert into public.recipe_import_drafts (household_id, method, created_by) values ($1,'text',$2)`,
      [w.h, B],
    ),
  'link draft without a link': (w) =>
    w.as(A, `insert into public.recipe_import_drafts (household_id, method) values ($1,'url')`, [
      w.h,
    ]),
  'non-http link': (w) =>
    w.as(
      A,
      `insert into public.recipe_import_drafts (household_id, method, source_url) values ($1,'url','javascript:alert(1)')`,
      [w.h],
    ),
  'unknown status': (w) =>
    w.as(A, `update public.recipe_import_drafts set status = 'done' where id = $1`, [w.draft]),
  'original text too long': (w) =>
    w.as(A, `update public.recipe_import_drafts set original_text = $2 where id = $1`, [
      w.draft,
      'x'.repeat(30001),
    ]),
  'form that is not an object': (w) =>
    w.as(A, `update public.recipe_import_drafts set form = '[1]' where id = $1`, [w.draft]),
  'outsider confirms a draft': (w) =>
    w.as(C, `select public.save_imported_recipe($1, $2)`, [
      w.draft,
      { ...w.recipe, household_id: w.hc },
    ]),
  'confirm a draft into an existing recipe': (w) =>
    w.as(A, `select public.save_imported_recipe($1, $2)`, [w.draft, { ...w.recipe, id: w.id }]),
  'confirm the same draft twice': async (w) => {
    await w.as(A, `select public.save_imported_recipe($1, $2)`, [w.draft, w.recipe]);
    await w.as(B, `select public.save_imported_recipe($1, $2)`, [w.draft, w.recipe]);
  },
  'more than 100 drafts in a household': async (w) => {
    for (let i = 0; i < 100; i++) {
      await w.as(
        A,
        `insert into public.recipe_import_drafts (household_id, method, original_text) values ($1,'text','x')`,
        [w.h],
      );
    }
  },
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

// --- Allowed flows ----------------------------------------------------------------------------
const w = await world();
const { as, h, draft, recipe } = w;
eq(
  'member reads the draft of another member',
  (await as(B, `select method, status, created_by from public.recipe_import_drafts`)).rows,
  [{ method: 'url', status: 'pending', created_by: A }],
);
eq(
  'outsider sees no drafts',
  await count(as, C, `select count(*) n from public.recipe_import_drafts`),
  0,
);
await as(
  B,
  `update public.recipe_import_drafts set status = 'ready', title = 'Arroz', form = $2,
     original_text = 'Arroz con cosas', attempts = attempts + 1 where id = $1`,
  [draft, { values: { title: 'Arroz' } }],
);
eq(
  'member updates the draft',
  (await as(A, `select status, title, attempts from public.recipe_import_drafts`)).rows,
  [{ status: 'ready', title: 'Arroz', attempts: 1 }],
);

const recipesBefore = await count(as, A, `select count(*) n from public.recipes`);
// An invalid recipe keeping the draft is checked by tests/integration (PGlite aborts on RAISE).
const w3 = await world();
const id = (
  await w3.as(B, `select public.save_imported_recipe($1, $2) as id`, [
    w3.draft,
    { ...w3.recipe, title: 'Arroz importado' },
  ])
).rows[0].id;
eq(
  'confirm creates the recipe',
  (await w3.as(A, `select title from public.recipes where id = $1`, [id])).rows,
  [{ title: 'Arroz importado' }],
);
eq(
  'confirm deletes the draft',
  await count(w3.as, A, `select count(*) n from public.recipe_import_drafts`),
  0,
);
eq(
  'only one recipe was created',
  await count(w3.as, A, `select count(*) n from public.recipes`),
  recipesBefore + 1,
);

await as(A, `delete from public.recipe_import_drafts where id = $1`, [draft]);
eq(
  'member discards the draft',
  await count(as, A, `select count(*) n from public.recipe_import_drafts`),
  0,
);

if (failures) {
  console.error(`\n${failures} import draft check(s) failed`);
  process.exit(1);
}
console.log('\nimport drafts: all checks passed');
