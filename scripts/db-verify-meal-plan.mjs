#!/usr/bin/env node
/**
 * PGlite checks for the weekly menu and shopping list
 * (supabase/migrations/20261210120000_meal_plan_and_shopping.sql):
 * - members plan recipes and free text; outsiders can neither read nor write;
 * - an entry cannot point at a recipe of another household; recipe entries take the recipe title;
 * - deleting a recipe keeps its menu entries;
 * - sync_shopping_list is idempotent, keeps manual items, edits and purchases, and refuses
 *   outsiders.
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
  const hc = (await c.as(C, `select public.create_household('Casa C') as id`)).rows[0].id;
  const rc = (
    await c.as(C, `select public.save_recipe($1) as id`, [{ ...c.recipe, household_id: hc }])
  ).rows[0].id;
  const list = (
    await c.as(
      A,
      `insert into public.shopping_lists (household_id, title) values ($1, 'Semana') returning id`,
      [c.h],
    )
  ).rows[0].id;
  return { ...c, hc, rc, list };
}
const mustAffect = (r) => {
  if (!r.affectedRows) throw new Error('0 rows');
};
const addRecipe = (w, who, recipeId, household = w.h) =>
  w.as(
    who,
    `insert into public.meal_plan_entries (household_id, plan_date, meal_slot, kind, recipe_id, title, servings)
     values ($1, '2026-12-14', 'lunch', 'recipe', $2, 'x', 2) returning id, title`,
    [household, recipeId],
  );
const item = (key, quantity, extra = {}) => ({
  merge_key: key,
  name: key.split('|')[0],
  quantity,
  unit: 'g',
  category: 'grains_legumes',
  sources: [{ title: 'Arroz', date: '2026-12-14' }],
  ...extra,
});
const sync = (w, who, items, excluded = []) =>
  w.as(who, `select public.sync_shopping_list($1, '2026-12-14', '2026-12-20', $2, $3) as r`, [
    w.list,
    excluded,
    JSON.stringify(items),
  ]);

const denied = {
  'outsider reads the menu': async (w) => {
    await addRecipe(w, A, w.id);
    const r = await w.as(C, `select * from public.meal_plan_entries`);
    if (r.rows.length === 0) throw new Error('hidden');
  },
  'outsider plans in another household': (w) =>
    w.as(
      C,
      `insert into public.meal_plan_entries (household_id, plan_date, meal_slot, kind, title)
       values ($1, '2026-12-14', 'dinner', 'text', 'Pizza')`,
      [w.h],
    ),
  'entry with a recipe of another household': (w) => addRecipe(w, A, w.rc),
  'recipe entry without servings': (w) =>
    w.as(
      A,
      `insert into public.meal_plan_entries (household_id, plan_date, meal_slot, kind, recipe_id, title)
       values ($1, '2026-12-14', 'lunch', 'recipe', $2, 'x')`,
      [w.h, w.id],
    ),
  'unknown meal slot': (w) =>
    w.as(
      A,
      `insert into public.meal_plan_entries (household_id, plan_date, meal_slot, kind, title)
       values ($1, '2026-12-14', 'brunch', 'text', 'Tostadas')`,
      [w.h],
    ),
  'member changes the recipe of an entry': async (w) => {
    const id = (await addRecipe(w, A, w.id)).rows[0].id;
    await w.as(A, `update public.meal_plan_entries set recipe_id = null where id = $1`, [id]);
  },
  'outsider moves an entry': async (w) => {
    const id = (await addRecipe(w, A, w.id)).rows[0].id;
    mustAffect(
      await w.as(C, `update public.meal_plan_entries set meal_slot = 'dinner' where id = $1`, [id]),
    );
  },
  'outsider reads the shopping list': async (w) => {
    const r = await w.as(C, `select * from public.shopping_lists`);
    if (r.rows.length === 0) throw new Error('hidden');
  },
  'outsider adds an item to the list': (w) =>
    w.as(
      C,
      `insert into public.shopping_list_items (list_id, household_id, name) values ($1, $2, 'Leche')`,
      [w.list, w.h],
    ),
  'item pointing at a list of another household': (w) =>
    w.as(
      C,
      `insert into public.shopping_list_items (list_id, household_id, name) values ($1, $2, 'Leche')`,
      [w.list, w.hc],
    ),
  'member inserts a generated item directly': (w) =>
    w.as(
      A,
      `insert into public.shopping_list_items (list_id, household_id, name, origin, merge_key)
       values ($1, $2, 'arroz', 'generated', 'arroz|g')`,
      [w.list, w.h],
    ),
  'member writes generated_quantity': async (w) => {
    await sync(w, A, [item('arroz|g', 200)]);
    await w.as(A, `update public.shopping_list_items set generated_quantity = 1`);
  },
  'outsider syncs the list': (w) => sync(w, C, [item('arroz|g', 200)]),
  'sync with duplicated keys': (w) => sync(w, A, [item('arroz|g', 200), item('arroz|g', 100)]),
  'sync over 62 days': (w) =>
    w.as(A, `select public.sync_shopping_list($1, '2026-01-01', '2026-06-01', '{}', '[]')`, [
      w.list,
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

// --- Menu ------------------------------------------------------------------------------------
{
  const w = await world();
  const entry = (await addRecipe(w, B, w.id)).rows[0];
  eq('recipe entry takes the recipe title', entry.title, 'Arroz');
  await w.as(
    A,
    `insert into public.meal_plan_entries (household_id, plan_date, meal_slot, kind, title)
     values ($1, '2026-12-14', 'lunch', 'text', 'Ensalada'), ($1, '2026-12-14', 'lunch', 'text', 'Yogur')`,
    [w.h],
  );
  eq(
    'several dishes in the same meal, visible to the other member',
    (
      await w.as(
        B,
        `select title from public.meal_plan_entries where plan_date = '2026-12-14' and meal_slot = 'lunch' order by title`,
      )
    ).rows.map((r) => r.title),
    ['Arroz', 'Ensalada', 'Yogur'],
  );
  await w.as(
    B,
    `update public.meal_plan_entries set plan_date = '2026-12-16', meal_slot = 'dinner', servings = 3 where id = $1`,
    [entry.id],
  );
  eq(
    'member moves and resizes an entry',
    (
      await w.as(
        A,
        `select plan_date::text, meal_slot, servings::float from public.meal_plan_entries where id = $1`,
        [entry.id],
      )
    ).rows,
    [{ plan_date: '2026-12-16', meal_slot: 'dinner', servings: 3 }],
  );
  await w.as(A, `delete from public.recipes where id = $1`, [w.id]);
  eq(
    'deleting the recipe keeps the entry and its title',
    (
      await w.as(A, `select recipe_id, title, kind from public.meal_plan_entries where id = $1`, [
        entry.id,
      ])
    ).rows,
    [{ recipe_id: null, title: 'Arroz', kind: 'recipe' }],
  );
}

// --- Shopping list sync ---------------------------------------------------------------------
{
  const w = await world();
  const items = (who = A) =>
    w
      .as(
        who,
        `select name, quantity::float, generated_quantity::float as gen, status, origin, edited,
                jsonb_array_length(sources) as sources
         from public.shopping_list_items where list_id = $1 order by name`,
        [w.list],
      )
      .then((r) => r.rows);
  await w.as(
    B,
    `insert into public.shopping_list_items (list_id, household_id, name, category) values ($1, $2, 'leche', 'dairy_eggs')`,
    [w.list, w.h],
  );
  const first = (
    await sync(w, A, [
      item('arroz|g', 400),
      item('cebolla|u', 3, { unit: null }),
      item('sal|q', null),
    ])
  ).rows[0].r;
  eq('first sync adds three items', first, { kept: 0, added: 3, removed: 0, updated: 0 });
  const second = (
    await sync(w, B, [
      item('arroz|g', 400),
      item('cebolla|u', 3, { unit: null }),
      item('sal|q', null),
    ])
  ).rows[0].r;
  eq('same sync again changes nothing (idempotent)', second, {
    kept: 0,
    added: 0,
    removed: 0,
    updated: 0,
  });
  eq(
    'manual item kept, generated items once each',
    (await items(B)).map((r) => `${r.name}:${r.quantity}:${r.origin}`),
    ['arroz:400:generated', 'cebolla:3:generated', 'leche:null:manual', 'sal:null:generated'],
  );

  await w.as(
    B,
    `update public.shopping_list_items set status = 'bought' where name = 'arroz' and list_id = $1`,
    [w.list],
  );
  await w.as(
    A,
    `update public.shopping_list_items set quantity = 5, edited = true where name = 'cebolla' and list_id = $1`,
    [w.list],
  );
  await w.as(
    A,
    `update public.shopping_list_items set category = 'pantry' where name = 'sal' and list_id = $1`,
    [w.list],
  );
  const third = (
    await sync(w, A, [
      item('arroz|g', 600),
      item('cebolla|u', 4, { unit: null }),
      item('sal|q', null, { category: 'other' }),
    ])
  ).rows[0].r;
  eq('menu grows: arroz and cebolla refreshed', third.updated, 2);
  eq(
    'bought amount kept, menu amount refreshed; edited quantity kept',
    (await items()).map((r) => `${r.name}:${r.quantity}:${r.gen}:${r.status}`),
    [
      'arroz:400:600:bought',
      'cebolla:5:4:pending',
      'leche:null:null:pending',
      'sal:null:null:pending',
    ],
  );
  eq(
    'category corrected by a person is not overwritten',
    (await w.as(A, `select category from public.shopping_list_items where name = 'sal'`)).rows.map(
      (r) => r.category,
    ),
    ['pantry'],
  );

  const fourth = (await sync(w, A, [])).rows[0].r;
  eq('menu emptied: unedited pending removed, bought and edited kept', fourth, {
    kept: 2,
    added: 0,
    removed: 1,
    updated: 0,
  });
  eq(
    'kept items are detached from the menu',
    (await items()).map((r) => `${r.name}:${r.gen}:${r.sources}`),
    ['arroz:null:0', 'cebolla:null:0', 'leche:null:0'],
  );
  eq(
    'list remembers range and exclusions',
    (
      await w.as(
        A,
        `select date_from::text, date_to::text, generated_at is not null as g from public.shopping_lists where id = $1`,
        [w.list],
      )
    ).rows,
    [{ date_from: '2026-12-14', date_to: '2026-12-20', g: true }],
  );
  eq(
    'outsider sees no items',
    (await w.as(C, `select count(*)::int as n from public.shopping_list_items`)).rows[0].n,
    0,
  );
}

if (failures) {
  console.error(`\n${failures} meal plan check(s) failed`);
  process.exit(1);
}
console.log('\nmeal plan and shopping checks passed');
