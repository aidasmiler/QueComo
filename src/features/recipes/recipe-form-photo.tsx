import { ImagePlus, Link2 } from 'lucide-react';
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { normalizePhotoUrl, photoHost } from '@/domain/recipes/photo-link';
import { errorMessage } from '@/lib/supabase/errors';
import { diagnoseImageLink, type ImageLinkProblem, type RecipeDetail } from './api';
import { useRemovePhoto, useSetPhotoUrl, useUploadPhoto } from './hooks';
import { preparePhoto } from './image';
import { RecipePhoto } from './recipe-photo';

/** Where an external photo came from: the imported recipe, its page, a social post or the person. */
export type LinkOrigin = 'recipe' | 'page' | 'post' | 'link';
type SuggestedOrigin = Exclude<LinkOrigin, 'link'>;

/** The photo of a recipe that does not exist yet, kept until the recipe is saved. */
export type PendingPhoto =
  /** A file from the device: resized now, uploaded to Storage after saving. */
  | { kind: 'file'; blob: Blob; url: string }
  /**
   * An external image shown from its own address (never uploaded). Suggested photos of an import
   * start with `accepted: false` and are only kept if the person picks «Usar foto de la web».
   */
  | { kind: 'link'; url: string; origin: LinkOrigin; accepted: boolean };

function usePhotoError() {
  const { t } = useTranslation('recipes');
  return (e: unknown) =>
    e instanceof Error && e.message.startsWith('photo') ? t('form.photoTooBig') : errorMessage(e);
}

/**
 * «Subir foto»: `image/*` without `capture`, so iPhone and Android offer both the camera and the
 * photo library in their own picker.
 */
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
      accept="image/*"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      data-testid="photo-file-input"
      onChange={(event) => {
        onFile(event.target.files?.[0]);
        event.target.value = '';
      }}
    />
  );
}

/** Loads the image the way the recipe will show it (no referrer), with a time limit. */
function loadsInBrowser(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    const timer = window.setTimeout(() => done(false), 12_000);
    function done(ok: boolean) {
      window.clearTimeout(timer);
      image.onload = image.onerror = null;
      resolve(ok);
    }
    image.onload = () => done(image.naturalWidth > 0);
    image.onerror = () => done(false);
    image.src = url;
  });
}

type LinkProblem = ImageLinkProblem | 'invalid';

/** «Usar enlace de imagen»: an HTTPS address to an image, checked before it is used. */
function ImageLinkForm({
  onUse,
  onCancel,
}: {
  onUse: (url: string) => Promise<void> | void;
  onCancel: () => void;
}) {
  const { t } = useTranslation('recipes');
  const id = useId();
  const [value, setValue] = useState('');
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<LinkProblem | null>(null);

  async function check() {
    const url = normalizePhotoUrl(value);
    if (!url) {
      setProblem('invalid');
      return;
    }
    setChecking(true);
    setProblem(null);
    try {
      if (await loadsInBrowser(url)) await onUse(url);
      else setProblem(await diagnoseImageLink(url));
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="bg-surface-muted flex flex-col gap-2 rounded-md p-3">
      <label htmlFor={id} className="text-sm font-semibold">
        {t('form.photoLink.label')}
      </label>
      <Input
        id={id}
        type="url"
        inputMode="url"
        autoComplete="off"
        placeholder="https://"
        value={value}
        aria-invalid={problem ? true : undefined}
        aria-describedby={`${id}-help`}
        onChange={(event) => {
          setValue(event.target.value);
          setProblem(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            void check();
          }
        }}
      />
      {problem ? (
        <Alert tone="error">
          <span id={`${id}-help`}>{t(`form.photoLink.problem.${problem}`)}</span>
        </Alert>
      ) : (
        <p id={`${id}-help`} className="text-fg-muted text-xs">
          {t('form.photoLink.help')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" loading={checking} onClick={() => void check()}>
          {t('form.photoLink.use')}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {t('form.photoLink.cancel')}
        </Button>
      </div>
    </div>
  );
}

/** Preview, notices and the three actions shared by new and existing recipes. */
function PhotoPicker({
  preview,
  hasPhoto,
  hint,
  error,
  notice,
  uploading,
  removing,
  accept,
  onFile,
  onLink,
  onRemove,
}: {
  preview: ReactNode;
  hasPhoto: boolean;
  hint: string;
  error: string | null;
  notice: string | null;
  uploading: boolean;
  removing?: boolean;
  /** «Usar foto de la web»: shown while an imported photo is only suggested. */
  accept?: { label: string; onClick: () => void } | null;
  onFile: (file: File) => Promise<void>;
  onLink: (url: string) => Promise<void> | void;
  onRemove: () => void;
}) {
  const { t } = useTranslation('recipes');
  const input = useRef<HTMLInputElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-semibold">{t('form.photo')}</span>
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="info">{notice}</Alert>}
      <div className="flex flex-wrap items-start gap-4">
        {preview}
        <div className="flex flex-col gap-2">
          <HiddenFileInput
            inputRef={input}
            onFile={(file) => {
              if (file) void onFile(file);
            }}
          />
          {accept && (
            <Button type="button" onClick={accept.onClick}>
              {accept.label}
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            loading={uploading}
            onClick={() => input.current?.click()}
          >
            <ImagePlus aria-hidden="true" />
            {hasPhoto ? t('form.changePhoto') : t('form.addPhoto')}
          </Button>
          {!linkOpen && (
            <Button type="button" variant="secondary" onClick={() => setLinkOpen(true)}>
              <Link2 aria-hidden="true" />
              {t('form.photoLink.open')}
            </Button>
          )}
          {hasPhoto && (
            <Button type="button" variant="dangerGhost" loading={removing} onClick={onRemove}>
              {t('form.removePhoto')}
            </Button>
          )}
          <p className="text-fg-muted max-w-64 text-xs">{hint}</p>
        </div>
      </div>
      {linkOpen && (
        <ImageLinkForm
          onCancel={() => setLinkOpen(false)}
          onUse={async (url) => {
            await onLink(url);
            setLinkOpen(false);
          }}
        />
      )}
    </div>
  );
}

const PREVIEW = 'aspect-[4/3] w-40 rounded-md';

/** New recipes and import drafts: nothing is uploaded or linked until the recipe is saved. */
export function PendingPhotoField({
  value,
  onChange,
}: {
  value: PendingPhoto | null;
  onChange: (photo: PendingPhoto | null) => void;
}) {
  const { t } = useTranslation('recipes');
  const photoError = usePhotoError();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [broken, setBroken] = useState<string | null>(null);
  const link = value?.kind === 'link' ? value : null;
  const isBroken = Boolean(link && broken === link.url);

  async function onFile(file: File) {
    setError(null);
    setBusy(true);
    try {
      const blob = await preparePhoto(file);
      onChange({ kind: 'file', blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setError(photoError(e));
    } finally {
      setBusy(false);
    }
  }

  const imported =
    link && link.origin !== 'link' ? { ...link, origin: link.origin as SuggestedOrigin } : null;
  const hint = !value
    ? t('form.photoHint')
    : value.kind === 'file'
      ? t('form.photoPending')
      : imported
        ? t(imported.accepted ? 'drafts.photo.accepted' : 'drafts.photo.suggested', {
            host: photoHost(imported.url),
            origin: t(`drafts.photo.origin.${imported.origin}`),
          })
        : t('form.photoLink.linked', { host: photoHost(value.url) });

  return (
    <PhotoPicker
      preview={
        value ? (
          value.kind === 'file' ? (
            <img
              src={value.url}
              alt={t('form.photoPreview')}
              className={`${PREVIEW} object-cover`}
            />
          ) : (
            <RecipePhoto
              key={value.url}
              path={null}
              url={value.url}
              alt={t('form.photoPreview')}
              className={PREVIEW}
              onBroken={() => setBroken(value.url)}
            />
          )
        ) : null
      }
      hasPhoto={Boolean(value)}
      hint={hint}
      error={error}
      notice={isBroken ? t(imported ? 'drafts.photo.gone' : 'form.photoLink.broken') : null}
      uploading={busy}
      accept={
        imported && !imported.accepted && !isBroken
          ? {
              label: t(
                imported.origin === 'post' ? 'drafts.photo.acceptPost' : 'drafts.photo.accept',
              ),
              onClick: () => onChange({ ...imported, accepted: true }),
            }
          : null
      }
      onFile={onFile}
      onLink={(url) => {
        setError(null);
        onChange({ kind: 'link', url, origin: 'link', accepted: true });
      }}
      onRemove={() => onChange(null)}
    />
  );
}

/** Existing recipes: the change is saved straight away, as before. */
export function PhotoField({ recipe }: { recipe: RecipeDetail }) {
  const { t } = useTranslation('recipes');
  const toast = useToast();
  const upload = useUploadPhoto();
  const setUrl = useSetPhotoUrl();
  const remove = useRemovePhoto();
  const photoError = usePhotoError();
  const [error, setError] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const isBroken = Boolean(recipe.photo_url && broken === recipe.photo_url);

  async function onFile(file: File) {
    setError(null);
    try {
      const blob = await preparePhoto(file);
      await upload.mutateAsync({ recipe, file: blob });
      toast.show(t('form.photoUploaded'));
    } catch (e) {
      setError(photoError(e));
    }
  }

  async function onLink(url: string) {
    setError(null);
    try {
      await setUrl.mutateAsync({ recipe, url });
      toast.show(t('form.photoUploaded'));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const hasPhoto = Boolean(recipe.photo_path || recipe.photo_url);
  return (
    <PhotoPicker
      preview={
        <RecipePhoto
          key={recipe.photo_url ?? recipe.photo_path ?? 'none'}
          path={recipe.photo_path}
          url={recipe.photo_url}
          alt={recipe.title}
          className={PREVIEW}
          onBroken={() => setBroken(recipe.photo_url)}
        />
      }
      hasPhoto={hasPhoto}
      hint={
        recipe.photo_url
          ? t('form.photoLink.linked', { host: photoHost(recipe.photo_url) })
          : t('form.photoHint')
      }
      error={error}
      notice={isBroken ? t('form.photoLink.broken') : null}
      uploading={upload.isPending || setUrl.isPending}
      removing={remove.isPending}
      onFile={onFile}
      onLink={onLink}
      onRemove={() => remove.mutate(recipe)}
    />
  );
}
