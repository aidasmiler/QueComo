import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDown, ArrowUp, ClipboardPaste, History, Inbox, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  useController,
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type FieldErrors,
  type Path,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { PageHeader } from '@/components/shared/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { keyRef } from '@/domain/recipes/catalog';
import type { ImportMethod, RecipeImportDraft, ReviewReason } from '@/domain/recipes/import/draft';
import { sectionDomId, sectionForField, type DetailSection } from '@/domain/recipes/form-sections';
import { splitIngredientLines, splitSteps } from '@/domain/recipes/paste';
import { normaliseSourceUrl } from '@/domain/recipes/source-url';
import { formatQuantity, parseIngredientLine, parseNumber } from '@/domain/recipes/quantity';
import { useCurrentUser } from '@/features/auth/auth-context';
import { useActiveHousehold } from '@/features/households/active-household';
import { errorMessage, toAppError } from '@/lib/supabase/errors';
import { draftFromPage } from '@/domain/recipes/import/schema-org';
import { AUTOMATIC_SOCIAL, draftFromOEmbed, socialProvider } from '@/domain/recipes/import/social';
import {
  fetchOEmbed,
  fetchRecipePage,
  WebImportError,
  type ImportDraftRow,
  type RecipeDetail,
  type RecipeInput,
} from './api';
import {
  useCreateImportDraft,
  useImportDraft,
  useRecipe,
  useSaveImportedRecipe,
  useSaveRecipe,
  useSetPhotoUrl,
  useUploadPhoto,
} from './hooks';
import { applyImportDraft, type ImportTarget } from './import/apply-draft';
import { ImportDraftPanel } from './import/import-draft-panel';
import {
  draftStatus,
  readStoredForm,
  webImportError,
  type DraftPhoto,
  type ImportDraftError,
  type LastImport,
  type StoredForm,
} from './import/import-drafts';
import { ImportReview, TextImportEntry } from './import/recipe-text-import';
import { useDraftAutosave } from './import/use-draft-autosave';
import { ClassificationSummary } from './recipe-classification';
import { ClassificationContext, useRecipeClassification } from './recipe-classification-state';
import { clearDraft, readDraft, writeDraft, type RecipeDraft } from './recipe-drafts';
import { RecipeDetails } from './recipe-form-details';
import { PendingPhotoField, PhotoField, type PendingPhoto } from './recipe-form-photo';
import {
  hasDraftContent,
  recipeFormSchema,
  toFormValues,
  type RecipeFormValues,
  type ValidationKey,
} from './recipe-form-schema';

export type { RecipeFormValues } from './recipe-form-schema';

/** Pause after the last change before writing the local draft. */
const DRAFT_SAVE_DELAY_MS = 600;

const minutesOrNull = (v: string) => (v.trim() === '' ? null : Number(v));
const textOrNull = (v: string) => (v.trim() === '' ? null : v.trim());

/** Paths of every field with an error, in the order the resolver reported them. */
function errorPaths(errors: FieldErrors, prefix = ''): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(errors)) {
    if (key === 'ref' || key === 'root' || !value || typeof value !== 'object') continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if ('type' in value) out.push(path);
    else out.push(...errorPaths(value as FieldErrors, path));
  }
  return out;
}

/** A saved external photo of a draft, shown again from its address. */
const linkPhoto = (stored: DraftPhoto): PendingPhoto => ({
  kind: 'link',
  url: stored.url,
  origin: stored.origin,
  accepted: stored.state === 'accepted',
});

export function RecipeFormPage() {
  const { recipeId } = useParams();
  const { active } = useActiveHousehold();
  if (!recipeId) return <NewRecipe key={active?.id ?? 'none'} householdId={active?.id ?? null} />;
  return <EditRecipe recipeId={recipeId} />;
}

/** A saved import draft ("Por revisar"), opened to continue reviewing it. */
export function ImportDraftPage() {
  const { draftId = '' } = useParams();
  const { t } = useTranslation('recipes');
  const draft = useImportDraft(draftId);
  if (draft.isPending) return <Skeleton className="h-96 w-full" />;
  if (draft.isError) return <Alert tone="error">{errorMessage(draft.error)}</Alert>;
  if (!draft.data) {
    return (
      <EmptyState
        icon={Inbox}
        title={t('drafts.goneTitle')}
        body={t('drafts.goneBody')}
        action={
          <Button asChild>
            <Link to="/recipes">{t('drafts.backToRecipes')}</Link>
          </Button>
        }
      />
    );
  }
  return (
    <RecipeForm
      key={draft.data.id}
      saved={{ row: draft.data, stored: readStoredForm(draft.data.form) }}
    />
  );
}

function EditRecipe({ recipeId }: { recipeId: string }) {
  const recipe = useRecipe(recipeId);
  if (recipe.isPending) return <Skeleton className="h-96 w-full" />;
  if (recipe.isError) return <Alert tone="error">{errorMessage(recipe.error)}</Alert>;
  if (!recipe.data) return <Alert tone="error">{errorMessage(null)}</Alert>;
  return <RecipeForm recipe={recipe.data} />;
}

interface DraftSettings {
  userId: string;
  householdId: string;
  /** Draft the person chose to recover: loaded into the form once, when it mounts. */
  initial: RecipeDraft | null;
  /** True while an older draft is offered: do not overwrite it until the person decides. */
  paused: boolean;
}

/** New recipe: offers the local draft of this account and household, if there is one. */
function NewRecipe({ householdId }: { householdId: string | null }) {
  const user = useCurrentUser();
  const toast = useToast();
  const { t } = useTranslation('recipes');
  const [offer, setOffer] = useState(() => (householdId ? readDraft(user.id, householdId) : null));
  const [restored, setRestored] = useState<{ draft: RecipeDraft; version: number } | null>(null);

  const draft: DraftSettings | undefined = householdId
    ? { userId: user.id, householdId, initial: restored?.draft ?? null, paused: offer !== null }
    : undefined;

  return (
    <RecipeForm
      key={restored?.version ?? 0}
      draft={draft}
      banner={
        offer && householdId ? (
          <DraftOffer
            draft={offer}
            onRestore={() => {
              setRestored((r) => ({ draft: offer, version: (r?.version ?? 0) + 1 }));
              setOffer(null);
              toast.show(t('form.draft.restored'));
            }}
            onDiscard={() => {
              clearDraft(user.id, householdId);
              setOffer(null);
            }}
          />
        ) : null
      }
    />
  );
}

function DraftOffer({
  draft,
  onRestore,
  onDiscard,
}: {
  draft: RecipeDraft;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  const { t, i18n } = useTranslation('recipes');
  const date = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(draft.savedAt));
  const title = draft.values.title.trim();
  return (
    <Card
      role="region"
      aria-labelledby="recipe-draft-title"
      className="border-primary/40 bg-primary-soft/30 flex flex-col gap-3"
    >
      <div className="flex items-start gap-3">
        <History aria-hidden="true" className="text-primary mt-0.5 size-5 shrink-0" />
        <div className="min-w-0">
          <h2 id="recipe-draft-title" className="font-sans text-base font-semibold">
            {t('form.draft.title')}
          </h2>
          <p className="text-fg-muted text-sm">
            {title ? t('form.draft.body', { title, date }) : t('form.draft.bodyUntitled', { date })}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={onRestore}>
          {t('form.draft.restore')}
        </Button>
        <Button type="button" variant="ghost" onClick={onDiscard}>
          {t('form.draft.discard')}
        </Button>
      </div>
      <p className="text-fg-muted text-xs">{t('form.draft.note')}</p>
    </Card>
  );
}

interface SavedDraft {
  row: ImportDraftRow;
  /** The form as it was left; null for a link saved without content (or an unreadable form). */
  stored: StoredForm | null;
}

/** Form values a saved draft opens with. */
function savedValues(saved: SavedDraft): RecipeFormValues {
  if (saved.stored) return saved.stored.values;
  return { ...toFormValues(), sourceUrl: saved.row.source_url ?? '' };
}

function RecipeForm({
  recipe,
  draft,
  saved,
  banner,
}: {
  recipe?: RecipeDetail;
  /** Local draft of a new recipe (this device only). */
  draft?: DraftSettings;
  /** Import draft saved in Supabase to review later. */
  saved?: SavedDraft;
  banner?: React.ReactNode;
}) {
  const { t } = useTranslation(['recipes', 'common']);
  const navigate = useNavigate();
  const toast = useToast();
  const { active } = useActiveHousehold();
  const save = useSaveRecipe();
  const upload = useUploadPhoto();
  const setPhotoUrl = useSetPhotoUrl();
  const [listError, setListError] = useState<ValidationKey | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [photo, setPhoto] = useState<PendingPhoto | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [openSections, setOpenSections] = useState<ReadonlySet<DetailSection>>(new Set());
  const [imported, setImported] = useState<ImportedState | null>(
    () => saved?.stored?.lastImport ?? null,
  );
  // The «Formulario rellenado…» notice belongs to the moment of importing: a reopened draft
  // starts without it (its doubtful lines keep their marks).
  const [showReview, setShowReview] = useState(false);
  const [originalText, setOriginalText] = useState(saved?.row.original_text ?? null);
  const [importError, setImportError] = useState<ImportDraftError | null>(
    () => (saved?.row.error as ImportDraftError | null) ?? null,
  );
  const [photoSuggestion, setPhotoSuggestion] = useState<DraftPhoto | null>(
    () => saved?.stored?.photo ?? null,
  );
  const [importing, setImporting] = useState(false);
  const [attempts, setAttempts] = useState(saved?.row.attempts ?? 0);
  const [searchParams, setSearchParams] = useSearchParams();
  const createDraft = useCreateImportDraft();
  const saveImported = useSaveImportedRecipe();
  const backTo = recipe ? `/recipes/${recipe.id}` : '/recipes';

  const form = useForm<RecipeFormValues>({
    resolver: zodResolver(recipeFormSchema),
    defaultValues: saved ? savedValues(saved) : toFormValues(recipe),
    // Fields can sit in closed sections: `reveal` opens them before focusing.
    shouldFocusError: false,
  });
  const { errors, isDirty } = form.formState;
  const ingredients = useFieldArray({ control: form.control, name: 'ingredients' });
  const steps = useFieldArray({ control: form.control, name: 'steps' });
  const classification = useRecipeClassification(form, {
    isNew: !recipe,
    dismissed:
      recipe?.dismissed_suggestions ?? draft?.initial?.dismissed ?? saved?.stored?.dismissed ?? [],
  });

  // --- Saved import draft (Supabase): every change is kept while reviewing ------------------
  const savedMethod = (saved?.row.method ?? 'text') as ImportMethod;
  const autosave = useDraftAutosave(form, saved?.row ?? null, () => {
    const values = form.getValues();
    const stored: StoredForm = {
      v: 1,
      values,
      dismissed: classification.dismissed(),
      lastImport: imported,
      photo: photoSuggestion,
    };
    return {
      form: stored,
      title: values.title.trim().slice(0, 120) || null,
      status: draftStatus(savedMethod, values, importError),
      original_text: originalText,
      error: importError,
      attempts,
    };
  });

  // --- Local draft (new recipes only) -------------------------------------------------------
  const initialDraft = draft?.initial ?? null;
  useEffect(() => {
    // keepDefaultValues: the recovered content counts as unsaved changes (leave confirmation).
    if (initialDraft) form.reset(initialDraft.values, { keepDefaultValues: true });
  }, [initialDraft, form]);

  const finished = useRef(false);
  const latest = useRef({ paused: draft?.paused ?? false, dismissed: classification.dismissed });
  useEffect(() => {
    latest.current = { paused: draft?.paused ?? false, dismissed: classification.dismissed };
  });
  const draftUser = draft?.userId;
  const draftHousehold = draft?.householdId;
  useEffect(() => {
    if (!draftUser || !draftHousehold) return;
    let timer: number | undefined;
    const flush = () => {
      timer = undefined;
      if (finished.current || latest.current.paused) return;
      const values = form.getValues();
      if (!hasDraftContent(values)) clearDraft(draftUser, draftHousehold);
      else if (form.formState.isDirty) {
        writeDraft(draftUser, draftHousehold, values, latest.current.dismissed());
      }
    };
    const flushPending = () => {
      if (timer === undefined) return;
      window.clearTimeout(timer);
      flush();
    };
    // Leaving or hiding the page (reload, closed tab, app sent to the background) must not lose
    // the last keystrokes still waiting for the debounce.
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };
    const unsubscribe = form.subscribe({
      formState: { values: true },
      callback: () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(flush, DRAFT_SAVE_DELAY_MS);
      },
    });
    window.addEventListener('pagehide', flushPending);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      unsubscribe();
      window.removeEventListener('pagehide', flushPending);
      document.removeEventListener('visibilitychange', onHidden);
      flushPending();
    };
  }, [draftUser, draftHousehold, form]);

  // --- Photo picked before the recipe exists ------------------------------------------------
  const photoUrl = useRef<string | null>(null);
  const showPhoto = (next: PendingPhoto | null) => {
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    photoUrl.current = next?.kind === 'file' ? next.url : null;
    setPhoto(next);
  };
  /**
   * The person accepted, removed or replaced the photo. External photos (suggested or pasted) are
   * kept in the saved draft with the decision; a file from the device stays in memory only.
   */
  const changePhoto = (next: PendingPhoto | null) => {
    showPhoto(next);
    if (next?.kind === 'link') {
      setPhotoSuggestion({
        url: next.url,
        origin: next.origin,
        state: next.accepted ? 'accepted' : 'suggested',
      });
    } else if (photoSuggestion) {
      // Remember the removal so a retry does not suggest the same photo again.
      setPhotoSuggestion({ ...photoSuggestion, state: 'removed' });
    }
    autosave.schedule();
  };
  const initialPhoto = useRef(saved?.stored?.photo ?? null);
  useEffect(() => {
    // Only once, when the saved draft opens: the photo is shown again from its address.
    const stored = initialPhoto.current;
    initialPhoto.current = null;
    if (stored && stored.state !== 'removed') setPhoto(linkPhoto(stored));
  }, []);
  useEffect(
    () => () => {
      if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    },
    [],
  );

  // --- Full text or dictation (§107): fills the form, never saves ----------------------------
  /** Fills the form with an import; a former import of the same draft is the retry baseline. */
  const importInto = (current: RecipeFormValues, next: RecipeImportDraft): ImportedState => {
    const result = applyImportDraft(current, next, toFormValues(), imported?.after ?? null);
    return {
      draft: next,
      before: current,
      after: result.values,
      filled: result.filled,
      kept: result.kept,
    };
  };
  const applyImport = (next: RecipeImportDraft) => {
    const state = importInto(form.getValues(), next);
    // keepDefaultValues: the imported content counts as unsaved changes (draft, leave confirmation).
    form.reset(state.after, { keepDefaultValues: true });
    setListError(null);
    setImported(state);
    setShowReview(true);
    if (next.source.originalText) setOriginalText(next.source.originalText);
    setImportError(null);
    if (state.after.steps.some((s) => s.timer !== '')) toggleSection('timers', true);
    autosave.schedule();
  };
  const undoImport = () => {
    if (!imported) return;
    form.reset(imported.before, { keepDefaultValues: true });
    setImported(null);
    setShowReview(false);
    autosave.schedule();
  };

  // --- "Guardar para revisar después" from a new recipe -------------------------------------
  const saveForLater = async (
    values: RecipeFormValues,
    lastImport: LastImport | null,
    method: ImportMethod,
    text: string | null,
    importNow = false,
  ) => {
    if (!active) return;
    const sourceUrl = values.sourceUrl.trim() ? normaliseSourceUrl(values.sourceUrl) : null;
    try {
      const id = await createDraft.mutateAsync({
        household_id: active.id,
        method,
        status: draftStatus(method, values, null),
        source_url: sourceUrl,
        original_text: text,
        title: values.title.trim().slice(0, 120) || null,
        form: { v: 1, values, dismissed: classification.dismissed(), lastImport },
      });
      finished.current = true;
      if (draft) clearDraft(draft.userId, draft.householdId);
      if (importNow) {
        void navigate(`/recipes/drafts/${id}?import=1`, { replace: true });
        return;
      }
      toast.show(t('drafts.savedForLater'), 'success', {
        action: { label: t('drafts.open'), onClick: () => void navigate(`/recipes/drafts/${id}`) },
      });
      void navigate('/recipes', { replace: true });
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    }
  };
  const saveTextForLater = (next: RecipeImportDraft) => {
    const state = importInto(form.getValues(), next);
    void saveForLater(state.after, state, next.source.method, next.source.originalText);
  };
  const saveLinkForLater = (url: string, caption: RecipeImportDraft | null, importNow: boolean) => {
    const current = form.getValues();
    const base = current.sourceUrl.trim() ? current : { ...current, sourceUrl: url };
    if (!caption) {
      void saveForLater(base, null, 'url', null, importNow);
      return;
    }
    const state = importInto(base, caption);
    void saveForLater(state.after, state, 'url', caption.source.originalText, importNow);
  };
  const saveReviewedForLater = () => {
    if (!imported) return;
    void saveForLater(
      form.getValues(),
      imported,
      imported.draft.source.method,
      imported.draft.source.originalText,
    );
  };
  const ingredientMarks = reviewMarks(imported, 'ingredients');
  const stepMarks = reviewMarks(imported, 'steps');

  // --- Progressive disclosure ---------------------------------------------------------------
  const toggleSection = (section: DetailSection, open: boolean) =>
    setOpenSections((current) => {
      const next = new Set(current);
      if (open) next.add(section);
      else next.delete(section);
      return next;
    });

  const openSection = (section: DetailSection) => {
    flushSync(() => {
      setMoreOpen(true);
      toggleSection(section, true);
    });
    document.getElementById(sectionDomId(section))?.scrollIntoView({ block: 'start' });
  };

  /** Opens whatever section holds `path` and moves the focus there. */
  const reveal = (path: string) => {
    const section = sectionForField(path);
    if (section) openSection(section);
    form.setFocus(path as Path<RecipeFormValues>);
  };

  const errorSections = new Set<DetailSection>(
    errorPaths(errors)
      .map(sectionForField)
      .filter((s): s is DetailSection => s !== null),
  );
  if (listError === 'equipmentRequired') errorSections.add('equipment');

  // --- "Importar" / "Reintentar" a saved link (P1: Schema.org/Recipe) ---------------------------
  const runWebImport = async () => {
    const url = saved?.row.source_url;
    // Instagram: no stable official way to read the caption without a Meta app (paste it).
    if (!url || importing || socialProvider(url) === 'instagram') return;
    setImporting(true);
    setAttempts((n) => n + 1);
    try {
      const provider = socialProvider(url);
      const social = provider !== null && AUTOMATIC_SOCIAL.includes(provider);
      const result = social
        ? draftFromOEmbed(await fetchOEmbed(url), url)
        : draftFromPage(await fetchRecipePage(url), url);
      if (!result.found) {
        // An empty caption means the network gave us no text at all (TikTok often refuses servers),
        // not that the post has no recipe: say so, so the person pastes the description.
        setImportError(
          social
            ? result.draft.source.originalText
              ? 'socialNoRecipe'
              : 'socialNoText'
            : 'notRecipe',
        );
        if (social && result.draft.source.originalText && !originalText) {
          setOriginalText(result.draft.source.originalText);
        }
      } else {
        applyImport(result.draft);
        setImportError(result.partial ? 'partial' : null);
      }
      if (result.photo && (result.found || social)) {
        // The person's own photo (file or pasted link) is never replaced by a suggestion, and a
        // suggestion they removed is not offered again.
        const own = photo && (photo.kind === 'file' || photo.origin === 'link');
        const rejected =
          photoSuggestion?.state === 'removed' && photoSuggestion.url === result.photo?.url;
        if (result.photo && !own && !rejected) {
          const accepted =
            photoSuggestion?.url === result.photo.url && photoSuggestion.state === 'accepted';
          const next: DraftPhoto = { ...result.photo, state: accepted ? 'accepted' : 'suggested' };
          setPhotoSuggestion(next);
          showPhoto(linkPhoto(next));
        }
      }
    } catch (e) {
      setImportError(e instanceof WebImportError ? webImportError(e.message) : 'unreachable');
    } finally {
      setImporting(false);
      autosave.schedule();
    }
  };
  const runWebImportRef = useRef(runWebImport);
  useEffect(() => {
    runWebImportRef.current = runWebImport;
  });
  const autoImport = saved && searchParams.get('import') === '1';
  const autoImported = useRef(false);
  useEffect(() => {
    if (!autoImport || autoImported.current) return;
    // "Guardar e importar": the link is already saved; read the page now, once.
    autoImported.current = true;
    setSearchParams({}, { replace: true });
    void runWebImportRef.current();
  }, [autoImport, setSearchParams]);

  const v = (key?: string) => (key ? t(`form.validation.${key as ValidationKey}`) : undefined);

  const onInvalid = (invalid: FieldErrors<RecipeFormValues>) => {
    const paths = errorPaths(invalid);
    // Basic fields first: they are on screen and usually what the person was just typing.
    const first = paths.find((p) => sectionForField(p) === null) ?? paths[0];
    if (first) reveal(first);
  };

  const submit = async (values: RecipeFormValues) => {
    // Text still in the paste boxes counts too, so "Guardar" works without pressing "Separar".
    const ingredientRows = [
      ...values.ingredients,
      ...splitIngredientLines(values.ingredientsPaste).map((text) => ({ text, optional: false })),
    ].filter((row) => row.text.trim() !== '');
    const stepRows = [
      ...values.steps,
      ...splitSteps(values.stepsPaste).map((body) => ({ body, timer: '' })),
    ].filter((row) => row.body.trim() !== '');
    if (!ingredientRows.length) {
      setListError('ingredientsRequired');
      document.getElementById('recipe-ingredients')?.scrollIntoView({ block: 'start' });
      return;
    }
    if (!stepRows.length) {
      setListError('stepsRequired');
      document.getElementById('recipe-steps')?.scrollIntoView({ block: 'start' });
      return;
    }
    const methods = values.methods.filter((m) => m.utensils.length > 0);
    if (values.equipmentStatus === 'defined' && !methods.length) {
      setListError('equipmentRequired');
      openSection('equipment');
      return;
    }
    setListError(null);
    if (!active) return;

    const input: RecipeInput = {
      id: recipe?.id,
      household_id: recipe?.household_id ?? active.id,
      title: values.title.trim(),
      description: textOrNull(values.description),
      base_servings: parseNumber(values.baseServings) ?? 1,
      difficulty: values.difficulty === '' ? null : values.difficulty,
      active_minutes: minutesOrNull(values.activeMinutes),
      passive_minutes: minutesOrNull(values.passiveMinutes),
      total_minutes: minutesOrNull(values.totalMinutes),
      source_url: values.sourceUrl.trim() ? normaliseSourceUrl(values.sourceUrl) : null,
      source_author: textOrNull(values.sourceAuthor),
      notes: textOrNull(values.notes),
      storage_notes: textOrNull(values.storageNotes),
      freezing_notes: textOrNull(values.freezingNotes),
      reheating_notes: textOrNull(values.reheatingNotes),
      categories: values.categories.map(keyRef),
      tag_links: values.tagKeys.map(keyRef),
      equipment_status: values.equipmentStatus,
      methods:
        values.equipmentStatus === 'defined'
          ? methods.map((m) => ({ label: textOrNull(m.label), utensils: m.utensils.map(keyRef) }))
          : [],
      optional_utensils: values.optionalUtensils.map(keyRef),
      dismissed_suggestions: classification.dismissed(),
      ingredients: ingredientRows.map((row) => {
        const parsed = parseIngredientLine(row.text);
        return {
          original_text: parsed.originalText,
          quantity: parsed.quantity,
          unit: parsed.unit,
          name: parsed.name,
          scalable: parsed.scalable,
          optional: row.optional,
        };
      }),
      steps: stepRows.map((row) => ({
        body: row.body.trim(),
        timer_minutes: minutesOrNull(row.timer),
      })),
    };
    let id: string;
    if (saved) {
      // Nothing else may be written to the draft: it is deleted when the recipe is created.
      await autosave.flush();
      autosave.stop();
      try {
        id = await saveImported.mutateAsync({ draftId: saved.row.id, input });
      } catch (e) {
        if (toAppError(e).code !== 'QC_IMPORT_DRAFT_GONE') autosave.resume();
        return;
      }
    } else {
      id = await save.mutateAsync(input);
    }
    finished.current = true;
    if (draft) clearDraft(draft.userId, draft.householdId);
    // The recipe exists now. A file gets its final private path; an external photo (only if the
    // person accepted it) becomes the cover by its address, with nothing uploaded. If this fails
    // the recipe stays saved without a photo and the person can add it later.
    if (!recipe && photo && (photo.kind === 'file' || photo.accepted)) {
      try {
        if (photo.kind === 'file') {
          await upload.mutateAsync({
            recipe: { id, household_id: input.household_id, photo_path: null },
            file: photo.blob,
          });
        } else {
          await setPhotoUrl.mutateAsync({ recipe: { id, photo_path: null }, url: photo.url });
        }
      } catch (e) {
        toast.show(t('form.photoUploadFailed', { error: errorMessage(e) }), 'error');
      }
    }
    toast.show(t('form.saved'));
    void navigate(`/recipes/${id}`, { replace: true });
  };

  return (
    <ClassificationContext.Provider value={classification}>
      <PageHeader
        title={recipe ? t('form.editTitle') : saved ? t('drafts.pageTitle') : t('form.newTitle')}
      />
      <form
        onSubmit={(event) => void form.handleSubmit(submit, onInvalid)(event)}
        noValidate
        className="flex flex-col gap-6 pb-24"
      >
        {banner}
        {saved && (
          <ImportDraftPanel
            row={saved.row}
            control={form.control}
            method={savedMethod}
            error={importError}
            originalText={showReview ? null : originalText}
            autosave={autosave}
            importing={importing}
            attempts={attempts}
            // Offered until the page is read once; afterwards only to retry a failed reading.
            onImport={
              saved.row.source_url &&
              socialProvider(saved.row.source_url) !== 'instagram' &&
              (attempts === 0 || importError)
                ? () => void runWebImport()
                : undefined
            }
            manualOnly={
              saved.row.source_url ? socialProvider(saved.row.source_url) === 'instagram' : false
            }
            onDiscarded={() => {
              autosave.stop();
              finished.current = true;
              toast.show(t('drafts.discarded'));
              void navigate('/recipes', { replace: true });
            }}
          />
        )}
        {!recipe &&
          (imported && showReview ? (
            <ImportReview
              draft={imported.draft}
              filled={imported.filled}
              kept={imported.kept}
              onUndo={saved ? undefined : undoImport}
              onClose={() => (saved ? setShowReview(false) : setImported(null))}
              onSaveForLater={saved ? undefined : saveReviewedForLater}
              saving={createDraft.isPending}
              hint={saved ? t('drafts.reviewHintSaved') : undefined}
            />
          ) : (
            <TextImportEntry
              onDraft={applyImport}
              onSaveForLater={saved ? undefined : saveTextForLater}
              onSaveLink={saved ? undefined : saveLinkForLater}
              saving={createDraft.isPending}
              title={saved ? t('drafts.pasteTitle') : undefined}
              body={saved ? t('drafts.pasteBody') : undefined}
            />
          ))}
        {save.isError && <Alert tone="error">{errorMessage(save.error)}</Alert>}
        {saveImported.isError && <Alert tone="error">{errorMessage(saveImported.error)}</Alert>}

        <Card className="flex flex-col gap-5">
          <h2 className="text-xl">{t('form.basics')}</h2>
          <Field label={t('form.title')} error={v(errors.title?.message)}>
            <Input
              placeholder={t('form.titlePlaceholder')}
              maxLength={120}
              autoComplete="off"
              enterKeyHint="next"
              {...form.register('title')}
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field
              label={t('form.baseServingsShort')}
              hint={t('form.baseServingsHintShort')}
              error={v(errors.baseServings?.message)}
            >
              <Input inputMode="decimal" {...form.register('baseServings')} />
            </Field>
            <Field
              label={t('form.totalMinutesBasic')}
              hint={t('form.optionalHint')}
              error={v(errors.totalMinutes?.message)}
            >
              <Input inputMode="numeric" {...form.register('totalMinutes')} />
            </Field>
          </div>
          {recipe ? (
            <PhotoField recipe={recipe} />
          ) : (
            <PendingPhotoField value={photo} onChange={changePhoto} />
          )}
        </Card>

        <Card className="flex scroll-mt-24 flex-col gap-4" id="recipe-ingredients">
          <div>
            <h2 className="text-xl">{t('form.ingredients')}</h2>
            <p className="text-fg-muted mt-1 text-sm">{t('form.ingredientsHint')}</p>
          </div>
          {listError === 'ingredientsRequired' && <Alert tone="error">{v(listError)}</Alert>}
          {ingredients.fields.length > 0 && (
            <ol className="flex flex-col gap-3">
              {ingredients.fields.map((field, index) => (
                <li key={field.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label={t('form.ingredientLine', { number: index + 1 })}
                      maxLength={300}
                      autoComplete="off"
                      {...form.register(`ingredients.${index}.text`)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          if (index === ingredients.fields.length - 1) {
                            ingredients.append({ text: '', optional: false });
                          } else {
                            form.setFocus(`ingredients.${index + 1}.text`);
                          }
                        }
                      }}
                    />
                    <RowActions
                      index={index}
                      count={ingredients.fields.length}
                      onMove={(to) => ingredients.move(index, to)}
                      onRemove={() => ingredients.remove(index)}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-1">
                    <ParsedPreview control={form.control} index={index} />
                    <ReviewMark
                      control={form.control}
                      name={`ingredients.${index}.text`}
                      marks={ingredientMarks}
                    />
                    <label className="text-fg-muted inline-flex min-h-9 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="accent-primary size-4"
                        {...form.register(`ingredients.${index}.optional`)}
                      />
                      {t('form.optional')}
                    </label>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {ingredients.fields.length === 0 ? (
            <BulkEntry
              name="ingredientsPaste"
              control={form.control}
              label={t('form.pasteIngredients')}
              hint={t('form.pasteHint')}
              placeholder={t('form.pasteIngredientsPlaceholder')}
              split={splitIngredientLines}
              onSplit={(lines) => {
                ingredients.replace(lines.map((text) => ({ text, optional: false })));
                form.setValue('ingredientsPaste', '');
              }}
              manualLabel={t('form.addOneByOne')}
              onManual={() => ingredients.append({ text: '', optional: false })}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => ingredients.append({ text: '', optional: false })}
              >
                <Plus aria-hidden="true" />
                {t('form.addIngredient')}
              </Button>
              <PasteList
                label={t('form.pasteMore')}
                hint={t('form.pasteHint')}
                split={splitIngredientLines}
                onAdd={(lines) => {
                  const current = form.getValues('ingredients').filter((r) => r.text.trim() !== '');
                  ingredients.replace([
                    ...current,
                    ...lines.map((text) => ({ text, optional: false })),
                  ]);
                }}
              />
            </div>
          )}
        </Card>

        <Card className="flex scroll-mt-24 flex-col gap-4" id="recipe-steps">
          <h2 className="text-xl">{t('form.steps')}</h2>
          {listError === 'stepsRequired' && <Alert tone="error">{v(listError)}</Alert>}
          {steps.fields.length > 0 && (
            <ol className="flex flex-col gap-4">
              {steps.fields.map((field, index) => (
                <li key={field.id} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="bg-primary text-primary-fg font-display mt-2 grid size-8 shrink-0 place-items-center rounded-full"
                  >
                    {index + 1}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Textarea
                      aria-label={t('form.stepLine', { number: index + 1 })}
                      placeholder={t('form.stepPlaceholder')}
                      rows={3}
                      maxLength={4000}
                      {...form.register(`steps.${index}.body`)}
                    />
                    <div className="flex items-center justify-end gap-2">
                      <ReviewMark
                        control={form.control}
                        name={`steps.${index}.body`}
                        marks={stepMarks}
                        className="mr-auto"
                      />
                      <RowActions
                        index={index}
                        count={steps.fields.length}
                        onMove={(to) => steps.move(index, to)}
                        onRemove={() => steps.remove(index)}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {steps.fields.length === 0 ? (
            <BulkEntry
              name="stepsPaste"
              control={form.control}
              label={t('form.pasteSteps')}
              hint={t('form.pasteStepsHint')}
              placeholder={t('form.pasteStepsPlaceholder')}
              split={splitSteps}
              onSplit={(bodies) => {
                steps.replace(bodies.map((body) => ({ body, timer: '' })));
                form.setValue('stepsPaste', '');
              }}
              manualLabel={t('form.addOneByOne')}
              onManual={() => steps.append({ body: '', timer: '' })}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => steps.append({ body: '', timer: '' })}
              >
                <Plus aria-hidden="true" />
                {t('form.addStep')}
              </Button>
              <PasteList
                label={t('form.pasteMore')}
                hint={t('form.pasteStepsHint')}
                split={splitSteps}
                onAdd={(bodies) => {
                  const current = form.getValues('steps').filter((r) => r.body.trim() !== '');
                  steps.replace([...current, ...bodies.map((body) => ({ body, timer: '' }))]);
                }}
              />
            </div>
          )}
        </Card>

        <ClassificationSummary
          control={form.control}
          api={classification}
          onReview={() => openSection('organisation')}
        />

        <RecipeDetails
          control={form.control}
          open={moreOpen}
          onOpenChange={setMoreOpen}
          openSections={openSections}
          onToggleSection={toggleSection}
          classification={classification}
          equipmentError={listError === 'equipmentRequired' ? v(listError) : undefined}
          errorSections={errorSections}
        />

        <div className="bg-bg/95 border-border/70 pb-safe fixed inset-x-0 bottom-16 z-20 border-t px-4 py-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
          <div className="mx-auto flex max-w-5xl justify-end gap-2">
            {saved ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  void autosave.flush().then(() => {
                    toast.show(t('drafts.keptForLater'));
                    void navigate('/recipes');
                  });
                }}
              >
                {t('drafts.later')}
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                onClick={() => (isDirty ? setConfirmLeave(true) : void navigate(backTo))}
              >
                {t('common:actions.cancel')}
              </Button>
            )}
            <Button
              type="submit"
              loading={save.isPending || saveImported.isPending || upload.isPending}
            >
              {t('form.save')}
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={confirmLeave}
        onOpenChange={setConfirmLeave}
        title={t('form.discardTitle')}
        description={draft ? t('form.discardBodyDraft') : t('form.discardBody')}
        confirmLabel={t('form.discard')}
        onConfirm={() => {
          finished.current = true;
          if (draft) clearDraft(draft.userId, draft.householdId);
          void navigate(backTo);
        }}
      />
    </ClassificationContext.Provider>
  );
}

interface ImportedState {
  draft: RecipeImportDraft;
  /** Form values before filling, for "Deshacer". */
  before: RecipeFormValues;
  /** Form values right after filling: the baseline of a later retry. */
  after: RecipeFormValues;
  filled: ImportTarget[];
  kept: ImportTarget[];
}

/** Lines of the imported draft to check, by their text: editing a line clears its mark. */
function reviewMarks(
  imported: ImportedState | null,
  field: 'ingredients' | 'steps',
): ReadonlyMap<string, ReviewReason> {
  const marks = new Map<string, ReviewReason>();
  if (!imported || !imported.filled.includes(field)) return marks;
  for (const item of imported.draft.review) {
    if (item.field !== field || item.index === undefined) continue;
    const line =
      field === 'ingredients'
        ? imported.draft.ingredients[item.index]?.text
        : imported.draft.steps[item.index]?.body;
    if (line) marks.set(line, item.reason);
  }
  return marks;
}

function ReviewMark({
  control,
  name,
  marks,
  className,
}: {
  control: Control<RecipeFormValues>;
  name: `ingredients.${number}.text` | `steps.${number}.body`;
  marks: ReadonlyMap<string, ReviewReason>;
  className?: string;
}) {
  const { t } = useTranslation('recipes');
  const value = useWatch({ control, name });
  const reason = marks.get(value);
  if (!reason || reason === 'missing' || reason === 'guessed') return null;
  return (
    <span className={`text-warning text-xs font-semibold ${className ?? ''}`}>
      {t(`import.mark.${reason}`)}
    </span>
  );
}

function ParsedPreview({ control, index }: { control: Control<RecipeFormValues>; index: number }) {
  const { t, i18n } = useTranslation('recipes');
  const text = useWatch({ control, name: `ingredients.${index}.text` });
  if (!text?.trim()) return null;
  const parsed = parseIngredientLine(text);
  return (
    <span className="text-fg-muted text-xs">
      {parsed.quantity !== null
        ? t('form.parsed', {
            quantity: formatQuantity(parsed.quantity, parsed.unit, i18n.language),
            unit: parsed.unit ?? '',
            name: parsed.name,
          })
        : t('form.parsedNoQuantity')}
    </span>
  );
}

function RowActions({
  index,
  count,
  onMove,
  onRemove,
}: {
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation('recipes');
  return (
    <div className="flex shrink-0 items-center">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('form.moveUp')}
        disabled={index === 0}
        onClick={() => onMove(index - 1)}
      >
        <ArrowUp aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('form.moveDown')}
        disabled={index === count - 1}
        onClick={() => onMove(index + 1)}
      >
        <ArrowDown aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="dangerGhost"
        size="icon"
        aria-label={t('form.remove')}
        disabled={count === 1}
        onClick={onRemove}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Inline paste box shown while a list is empty: paste everything, then split into rows. */
function BulkEntry({
  name,
  control,
  label,
  hint,
  placeholder,
  split,
  onSplit,
  manualLabel,
  onManual,
}: {
  name: 'ingredientsPaste' | 'stepsPaste';
  control: Control<RecipeFormValues>;
  label: string;
  hint: string;
  placeholder: string;
  split: (text: string) => string[];
  onSplit: (items: string[]) => void;
  manualLabel: string;
  onManual: () => void;
}) {
  const { t } = useTranslation('recipes');
  const { field } = useController({ control, name });
  const items = split(field.value);
  const id = `${name}-hint`;
  return (
    <div className="flex flex-col gap-3">
      <Textarea
        aria-label={label}
        aria-describedby={id}
        placeholder={placeholder}
        rows={8}
        {...field}
      />
      <p id={id} className="text-fg-muted text-sm">
        {hint}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={items.length === 0} onClick={() => onSplit(items)}>
          <ClipboardPaste aria-hidden="true" />
          {items.length ? t('form.splitCount', { count: items.length }) : t('form.split')}
        </Button>
        <Button type="button" variant="ghost" onClick={onManual}>
          <Plus aria-hidden="true" />
          {manualLabel}
        </Button>
      </div>
    </div>
  );
}

function PasteList({
  label,
  hint,
  split,
  onAdd,
}: {
  label: string;
  hint: string;
  split: (text: string) => string[];
  onAdd: (items: string[]) => void;
}) {
  const { t } = useTranslation('recipes');
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const items = split(text);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <ClipboardPaste aria-hidden="true" />
        {label}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={label}
        description={hint}
        footer={
          <Button
            type="button"
            disabled={items.length === 0}
            onClick={() => {
              onAdd(items);
              setText('');
              setOpen(false);
            }}
          >
            {items.length ? t('form.pasteAddCount', { count: items.length }) : t('form.pasteAdd')}
          </Button>
        }
      >
        <Textarea
          aria-label={label}
          rows={8}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </Dialog>
    </>
  );
}
