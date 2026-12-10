import {
  Archive,
  Check,
  ChevronDown,
  Home,
  ListPlus,
  Plus,
  RefreshCw,
  ShoppingCart,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { parseIngredientLine } from '@/domain/recipes/quantity';
import {
  guessCategory,
  SHOPPING_CATEGORIES,
  type ShoppingCategory,
} from '@/domain/shopping/categories';
import { itemNotice } from '@/domain/shopping/items';
import { weekRange } from '@/features/planner/format';
import { useHouseholdId } from '@/features/planner/hooks';
import { errorMessage } from '@/lib/supabase/errors';
import { cn } from '@/lib/utils/cn';
import type { ShoppingItem, ShoppingList } from './api';
import { formatAmount } from './format';
import {
  useAddItem,
  useCreateList,
  useShoppingItems,
  useShoppingLists,
  useUpdateItem,
  useUpdateList,
} from './hooks';
import { ItemSheet } from './item-sheet';

/** The shared shopping list (§29): quick to use with one hand in the shop. */
export function ShoppingPage() {
  const { t } = useTranslation(['shopping', 'common', 'planner']);
  const [params, setParams] = useSearchParams();
  const lists = useShoppingLists();
  const navigate = useNavigate();
  const createList = useCreateList();
  const toast = useToast();

  const requested = params.get('list');
  const list = lists.data?.find((l) => l.id === requested) ?? lists.data?.[0] ?? null;

  if (lists.isPending) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-14" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (lists.isError) {
    return <Alert tone="error">{errorMessage(lists.error)}</Alert>;
  }

  if (!list) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-3xl sm:text-4xl">{t('title')}</h1>
        <EmptyState
          icon={ShoppingCart}
          title={t('empty.title')}
          body={t('empty.body')}
          action={
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button asChild>
                <Link to="/shopping/generate">
                  <RefreshCw aria-hidden="true" />
                  {t('empty.fromMenu')}
                </Link>
              </Button>
              <Button
                variant="outline"
                loading={createList.isPending}
                onClick={() =>
                  void createList
                    .mutateAsync(t('defaultTitle'))
                    .then((created) => setParams({ list: created.id }, { replace: true }))
                    .catch((error: unknown) => toast.show(errorMessage(error), 'error'))
                }
              >
                <ListPlus aria-hidden="true" />
                {t('empty.blank')}
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  return (
    <ListView
      key={list.id}
      list={list}
      lists={lists.data ?? []}
      onSelect={(id) => setParams({ list: id }, { replace: true })}
      onGenerate={() => void navigate(`/shopping/generate?list=${list.id}`)}
    />
  );
}

function ListView({
  list,
  lists,
  onSelect,
  onGenerate,
}: {
  list: ShoppingList;
  lists: ShoppingList[];
  onSelect: (id: string) => void;
  onGenerate: () => void;
}) {
  const { t, i18n } = useTranslation(['shopping', 'common', 'planner']);
  const householdId = useHouseholdId();
  const items = useShoppingItems(list.id);
  const update = useUpdateItem(list.id);
  const add = useAddItem();
  const toast = useToast();
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [switcher, setSwitcher] = useState(false);

  const { pending, done, byCategory } = useMemo(() => {
    const all = [...(items.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, i18n.language));
    // A bought item that the menu now needs more of goes back among the things to buy (§10.3).
    const needsMore = (item: ShoppingItem) => noticeOf(item)?.kind === 'missing';
    const pendingItems = all.filter((item) => item.status === 'pending' || needsMore(item));
    const grouped = new Map<ShoppingCategory, ShoppingItem[]>();
    for (const item of pendingItems) {
      const category = (SHOPPING_CATEGORIES as readonly string[]).includes(item.category)
        ? (item.category as ShoppingCategory)
        : 'other';
      grouped.set(category, [...(grouped.get(category) ?? []), item]);
    }
    return {
      pending: pendingItems,
      done: all.filter((item) => item.status !== 'pending' && !needsMore(item)),
      byCategory: grouped,
    };
  }, [items.data, i18n.language]);

  function toggle(item: ShoppingItem) {
    const status = item.status === 'pending' ? 'bought' : 'pending';
    update.mutate(
      { id: item.id, patch: { status } },
      { onError: (error) => toast.show(errorMessage(error), 'error') },
    );
  }

  async function addTyped() {
    const value = text.trim();
    if (!value) return;
    const parsed = parseIngredientLine(value);
    const name = (parsed.quantity !== null ? parsed.name : value).slice(0, 200);
    setText('');
    try {
      await add.mutateAsync({
        list_id: list.id,
        household_id: householdId,
        name: name.charAt(0).toLocaleUpperCase() + name.slice(1),
        quantity: parsed.quantity,
        unit: parsed.unit,
        category: guessCategory(name),
      });
    } catch (error) {
      setText(value);
      toast.show(errorMessage(error), 'error');
    }
  }

  const range =
    list.date_from && list.date_to ? weekRange(list.date_from, list.date_to, i18n.language) : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => setSwitcher(true)}
            className="hover:text-primary flex max-w-full items-center gap-1 text-left"
            aria-haspopup="dialog"
          >
            <h1 className="truncate text-3xl sm:text-4xl">{list.title}</h1>
            <ChevronDown aria-hidden="true" className="size-6 shrink-0" />
          </button>
          <p className="text-fg-muted mt-1">
            {items.isSuccess ? t('summary', { count: pending.length }) : t('common:status.loading')}
            {range && ` · ${t('fromMenu', { range })}`}
          </p>
        </div>
        <Button variant="secondary" onClick={onGenerate}>
          <RefreshCw aria-hidden="true" />
          {list.generated_at ? t('update') : t('addFromMenu')}
        </Button>
      </div>

      <form
        className="bg-bg/95 sticky top-14 z-20 -mx-1 flex gap-2 px-1 py-1 backdrop-blur lg:top-0"
        onSubmit={(event) => {
          event.preventDefault();
          void addTyped();
        }}
      >
        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t('addPlaceholder')}
          aria-label={t('addPlaceholder')}
          enterKeyHint="done"
          maxLength={200}
        />
        <Button type="submit" size="icon" aria-label={t('add')} disabled={!text.trim()}>
          <Plus aria-hidden="true" />
        </Button>
      </form>

      {items.isError && <Alert tone="error">{errorMessage(items.error)}</Alert>}

      {items.isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : pending.length === 0 ? (
        <div className="border-border text-fg-muted flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-8 text-center">
          <Check aria-hidden="true" className="text-primary size-8" />
          <p className="text-fg font-semibold">{done.length ? t('allDone') : t('emptyList')}</p>
          {!done.length && <p className="text-sm">{t('emptyListHint')}</p>}
        </div>
      ) : (
        SHOPPING_CATEGORIES.filter((category) => byCategory.has(category)).map((category) => (
          <section key={category} aria-labelledby={`cat-${category}`}>
            <h2
              id={`cat-${category}`}
              className="text-fg-muted mb-1 text-sm font-semibold tracking-wide uppercase"
            >
              {t(`categories.${category}`)}
            </h2>
            <ul className="divide-border/60 bg-surface border-border/70 divide-y rounded-lg border">
              {(byCategory.get(category) ?? []).map((item) => (
                <ItemRow key={item.id} item={item} onToggle={toggle} onOpen={setEditing} />
              ))}
            </ul>
          </section>
        ))
      )}

      {done.length > 0 && (
        <section>
          <button
            type="button"
            className="text-fg-muted flex min-h-11 items-center gap-1 font-semibold"
            aria-expanded={showDone}
            onClick={() => setShowDone((v) => !v)}
          >
            <ChevronDown
              aria-hidden="true"
              className={cn('size-5 transition-transform', showDone && 'rotate-180')}
            />
            {t('done', { count: done.length })}
          </button>
          {showDone && (
            <ul className="divide-border/60 bg-surface border-border/70 divide-y rounded-lg border opacity-80">
              {done.map((item) => (
                <ItemRow key={item.id} item={item} onToggle={toggle} onOpen={setEditing} />
              ))}
            </ul>
          )}
        </section>
      )}

      <ItemSheet
        item={editing ? (items.data?.find((i) => i.id === editing.id) ?? null) : null}
        onClose={() => setEditing(null)}
      />
      <ListSwitcher
        open={switcher}
        onOpenChange={setSwitcher}
        current={list}
        lists={lists}
        onSelect={(id) => {
          onSelect(id);
          setSwitcher(false);
        }}
        pendingCount={pending.length}
      />
    </div>
  );
}

function noticeOf(item: ShoppingItem) {
  return itemNotice({
    ...item,
    quantity: item.quantity === null ? null : Number(item.quantity),
    generated_quantity: item.generated_quantity === null ? null : Number(item.generated_quantity),
  });
}

function ItemRow({
  item,
  onToggle,
  onOpen,
}: {
  item: ShoppingItem;
  onToggle: (item: ShoppingItem) => void;
  onOpen: (item: ShoppingItem) => void;
}) {
  const { t, i18n } = useTranslation(['shopping', 'common', 'planner']);
  const amount = formatAmount(item.quantity, item.unit, i18n.language);
  const notice = noticeOf(item);
  const done = item.status !== 'pending' && notice?.kind !== 'missing';
  return (
    <li className="flex items-stretch">
      <button
        type="button"
        role="checkbox"
        aria-checked={item.status === 'bought'}
        aria-label={t(done ? 'markPending' : 'markBought', { name: item.name })}
        onClick={() => onToggle(item)}
        className="grid min-h-14 w-14 shrink-0 place-items-center"
      >
        <span
          className={cn(
            'grid size-7 place-items-center rounded-full border-2 transition-colors',
            item.status === 'bought'
              ? 'border-primary bg-primary text-primary-fg'
              : item.status === 'at_home'
                ? 'border-olive-400 bg-olive-100 text-olive-700'
                : 'border-border',
          )}
        >
          {item.status === 'bought' && <Check aria-hidden="true" className="size-4" />}
          {item.status === 'at_home' && <Home aria-hidden="true" className="size-4" />}
        </span>
      </button>
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="hover:bg-surface-muted/60 flex min-h-14 min-w-0 flex-1 flex-col justify-center py-2 pr-4 text-left"
      >
        <span className={cn('font-semibold break-words', done && 'text-fg-muted line-through')}>
          {item.name}
          {amount && <span className="text-fg-muted font-normal"> · {amount}</span>}
        </span>
        {item.status === 'at_home' && <span className="text-fg-muted text-sm">{t('atHome')}</span>}
        {notice?.kind === 'missing' && (
          <span className="text-warning text-sm font-semibold">
            {t('notice.missing', {
              amount: formatAmount(notice.quantity, notice.unit, i18n.language),
            })}
          </span>
        )}
        {notice?.kind === 'menu_differs' && (
          <span className="text-fg-muted text-sm">
            {t('notice.menuDiffers', {
              amount: formatAmount(notice.quantity, notice.unit, i18n.language),
            })}
          </span>
        )}
        {notice?.kind === 'not_in_menu' && (
          <span className="text-fg-muted text-sm">{t('notice.notInMenu')}</span>
        )}
      </button>
    </li>
  );
}

function ListSwitcher({
  open,
  onOpenChange,
  current,
  lists,
  onSelect,
  pendingCount,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: ShoppingList;
  lists: ShoppingList[];
  onSelect: (id: string) => void;
  pendingCount: number;
}) {
  const { t } = useTranslation(['shopping', 'common', 'planner']);
  const createList = useCreateList();
  const updateList = useUpdateList();
  const toast = useToast();
  const [title, setTitle] = useState(current.title);
  const [confirmArchive, setConfirmArchive] = useState(false);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange} title={t('lists.title')}>
        <div className="flex flex-col gap-5">
          <ul className="flex flex-col gap-1">
            {lists.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  onClick={() => onSelect(l.id)}
                  aria-current={l.id === current.id}
                  className={cn(
                    'flex min-h-12 w-full items-center justify-between gap-2 rounded-md px-3 text-left font-semibold',
                    l.id === current.id
                      ? 'bg-primary-soft text-olive-800'
                      : 'hover:bg-surface-muted',
                  )}
                >
                  <span className="truncate">{l.title}</span>
                  {l.id === current.id && <Check aria-hidden="true" className="size-5" />}
                </button>
              </li>
            ))}
          </ul>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const value = title.trim();
              if (!value || value === current.title) return;
              updateList.mutate(
                { id: current.id, patch: { title: value.slice(0, 80) } },
                { onError: (error) => toast.show(errorMessage(error), 'error') },
              );
            }}
          >
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label={t('lists.rename')}
              maxLength={80}
            />
            <Button
              type="submit"
              variant="outline"
              disabled={!title.trim() || title === current.title}
            >
              {t('lists.renameAction')}
            </Button>
          </form>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              loading={createList.isPending}
              onClick={() =>
                void createList
                  .mutateAsync(t('defaultTitle'))
                  .then((created) => onSelect(created.id))
                  .catch((error: unknown) => toast.show(errorMessage(error), 'error'))
              }
            >
              <ListPlus aria-hidden="true" />
              {t('lists.new')}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmArchive(true)}>
              <Archive aria-hidden="true" />
              {t('lists.archive')}
            </Button>
          </div>
        </div>
      </Dialog>
      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title={t('lists.archiveTitle')}
        description={
          pendingCount
            ? t('lists.archiveBodyPending', { count: pendingCount })
            : t('lists.archiveBody')
        }
        confirmLabel={t('lists.archive')}
        tone="primary"
        onConfirm={async () => {
          await updateList.mutateAsync({
            id: current.id,
            patch: { archived_at: new Date().toISOString() },
          });
          onOpenChange(false);
          toast.show(t('lists.archived'));
        }}
      />
    </>
  );
}
