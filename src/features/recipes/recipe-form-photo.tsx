import { ImagePlus } from 'lucide-react';
import { useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { errorMessage } from '@/lib/supabase/errors';
import type { RecipeDetail } from './api';
import { useRemovePhoto, useUploadPhoto } from './hooks';
import type { PhotoOrigin } from '@/domain/recipes/import/schema-org';
import { preparePhoto } from './image';
import { RecipePhoto } from './recipe-photo';

/** A photo picked for a recipe that does not exist yet: resized now, uploaded after saving. */
export interface PendingPhoto {
  blob: Blob;
  /** Object URL for the preview; the owner revokes it when the photo is replaced or dropped. */
  url: string;
  /** Photo suggested by an imported page: where it came from and whether the person accepted it. */
  suggestion?: { sourceUrl: string; origin: PhotoOrigin; accepted: boolean };
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function usePhotoError() {
  const { t } = useTranslation('recipes');
  return (e: unknown) =>
    e instanceof Error && e.message.startsWith('photo') ? t('form.photoTooBig') : errorMessage(e);
}

function HiddenFileInput({
  inputRef,
  onFile,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  onFile: (file: File | undefined) => void;
}) {
  return (
    <input
      ref={inputRef}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(event) => {
        onFile(event.target.files?.[0]);
        event.target.value = '';
      }}
    />
  );
}

/** New recipes: the photo stays in memory (never in local storage) until the recipe is saved. */
export function PendingPhotoField({
  value,
  onChange,
  notice,
}: {
  value: PendingPhoto | null;
  onChange: (photo: PendingPhoto | null) => void;
  /** E.g. "the suggested photo is no longer available". */
  notice?: string | null;
}) {
  const { t } = useTranslation('recipes');
  const input = useRef<HTMLInputElement>(null);
  const photoError = usePhotoError();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const blob = await preparePhoto(file);
      onChange({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setError(photoError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-semibold">{t('form.photo')}</span>
      {error && <Alert tone="error">{error}</Alert>}
      {notice && !value && <Alert tone="info">{notice}</Alert>}
      <div className="flex flex-wrap items-center gap-4">
        {value && (
          <img
            src={value.url}
            alt={t('form.photoPreview')}
            className="aspect-[4/3] w-40 rounded-md object-cover"
          />
        )}
        <div className="flex flex-col gap-2">
          <HiddenFileInput inputRef={input} onFile={(file) => void onFile(file)} />
          {value?.suggestion && !value.suggestion.accepted && (
            <Button
              type="button"
              onClick={() =>
                onChange({ ...value, suggestion: { ...value.suggestion!, accepted: true } })
              }
            >
              {t('drafts.photo.accept')}
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            loading={busy}
            onClick={() => input.current?.click()}
          >
            <ImagePlus aria-hidden="true" />
            {value ? t('form.changePhoto') : t('form.addPhoto')}
          </Button>
          {value && (
            <Button type="button" variant="dangerGhost" onClick={() => onChange(null)}>
              {t('form.removePhoto')}
            </Button>
          )}
          <p className="text-fg-muted text-xs">
            {value?.suggestion
              ? t(value.suggestion.accepted ? 'drafts.photo.accepted' : 'drafts.photo.suggested', {
                  host: hostOf(value.suggestion.sourceUrl),
                  origin: t(`drafts.photo.origin.${value.suggestion.origin}`),
                })
              : value
                ? t('form.photoPending')
                : t('form.photoHint')}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Existing recipes: the photo is uploaded (or removed) straight away, as before. */
export function PhotoField({ recipe }: { recipe: RecipeDetail }) {
  const { t } = useTranslation('recipes');
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadPhoto();
  const remove = useRemovePhoto();
  const photoError = usePhotoError();
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const blob = await preparePhoto(file);
      await upload.mutateAsync({ recipe, file: blob });
      toast.show(t('form.photoUploaded'));
    } catch (e) {
      setError(photoError(e));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-semibold">{t('form.photo')}</span>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap items-center gap-4">
        <RecipePhoto
          path={recipe.photo_path}
          alt={recipe.title}
          className="aspect-[4/3] w-40 rounded-md"
        />
        <div className="flex flex-col gap-2">
          <HiddenFileInput inputRef={input} onFile={(file) => void onFile(file)} />
          <Button
            type="button"
            variant="secondary"
            onClick={() => input.current?.click()}
            loading={upload.isPending}
          >
            <ImagePlus aria-hidden="true" />
            {recipe.photo_path ? t('form.changePhoto') : t('form.addPhoto')}
          </Button>
          {recipe.photo_path && (
            <Button
              type="button"
              variant="dangerGhost"
              onClick={() => remove.mutate(recipe)}
              loading={remove.isPending}
            >
              {t('form.removePhoto')}
            </Button>
          )}
          <p className="text-fg-muted text-xs">{t('form.photoHint')}</p>
        </div>
      </div>
    </div>
  );
}
