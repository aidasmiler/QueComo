-- QuéComo · Recipe cover shown straight from an external image address (ADR 0014).
--
-- A recipe cover is either a file in the private `recipe-photos` bucket (photo_path) or the HTTPS
-- address of an image on another site (photo_url: the photo of an imported recipe, a social post
-- thumbnail or a link the person pasted). The image is never copied to Storage, so it costs
-- nothing. Never both at once.
--
-- photo_source_url (20261202180000, only ever in the test project) is no longer used: it recorded
-- where an uploaded suggested photo came from, and suggested photos are no longer uploaded. It is
-- kept (non-destructive) but can no longer be written. The address of the original recipe stays in
-- source_url and never changes the cover by itself.
revoke update (photo_source_url) on public.recipes from authenticated;
comment on column public.recipes.photo_source_url is 'Obsoleta (ADR 0014): usar photo_url.';

alter table public.recipes
  add column photo_url text
    check (
      photo_url ~ '^https://[^\s/?#]+[^\s]*$'
      and char_length(photo_url) <= 2000
    ),
  add constraint recipes_one_cover check (photo_path is null or photo_url is null);

-- Set and cleared by the same direct update as photo_path (RLS limits it to the household).
grant update (photo_url) on public.recipes to authenticated;
