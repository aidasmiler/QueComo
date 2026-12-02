-- QuéComo · Where a recipe photo came from (ADR 0012). When the photo was suggested by an
-- imported web page (Schema.org Recipe.image or og:image), its original address is kept so the
-- provenance is visible. Null for photos the person picked from their device.
alter table public.recipes
  add column photo_source_url text
    check (photo_source_url ~* '^https?://' and char_length(photo_source_url) <= 2000);

-- Set together with photo_path when the photo is uploaded (same direct update as photo_path).
grant update (photo_source_url) on public.recipes to authenticated;
