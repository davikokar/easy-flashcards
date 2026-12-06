import { Category, Deck, DeckList, DeckListsData, Session } from '../types';
import { findCategory } from './categories';

export const DECK_LIST_NAME_MAX_LENGTH = 30;

/** Whether the deck's id is chosen, or its category (resolved with findCategory) is. */
export function deckMatchesList(
  deck: Pick<Deck, 'id' | 'categoryId'>,
  list: Pick<DeckList, 'deckIds' | 'categoryIds'>,
  categories: readonly Category[],
): boolean {
  if (list.deckIds.includes(deck.id)) {
    return true;
  }
  const category = findCategory(deck.categoryId, categories);
  return category !== null && list.categoryIds.includes(category.id);
}

/** Returns `decks` itself, not a copy, when there is no list, so memoised lists stay stable. */
export function filterDecksByList(
  decks: Deck[],
  list: DeckList | null,
  categories: readonly Category[],
): Deck[] {
  if (list === null) {
    return decks;
  }
  return decks.filter(deck => deckMatchesList(deck, list, categories));
}

/** The sessions whose deck is among `decks`; a session of a deleted deck is in none. */
export function filterSessionsByDecks(
  sessions: Session[],
  decks: readonly Pick<Deck, 'id'>[],
): Session[] {
  const ids = new Set(decks.map(deck => deck.id));
  return sessions.filter(session => ids.has(session.deckId));
}

/** The active list; null when the id is null, unknown or hidden. */
export function resolveActiveList(
  lists: readonly DeckList[],
  activeId: string | null,
): DeckList | null {
  if (activeId === null) {
    return null;
  }
  const list = lists.find(item => item.id === activeId);
  return list && list.visible ? list : null;
}

export function visibleDeckLists(lists: readonly DeckList[]): DeckList[] {
  return lists.filter(list => list.visible);
}

export type DeckListNameResult =
  | { ok: true; name: string }
  | { ok: false; reason: 'empty' | 'tooLong' | 'duplicate' };

/**
 * `allNames` are the names All has, in the current language and in English, which no list may take.
 * `excludeId` is the list being edited, so it may keep its own name.
 */
export function validateDeckListName(
  input: string,
  existingLists: readonly DeckList[],
  options: { excludeId?: string; allNames: readonly string[] },
): DeckListNameResult {
  const name = input.trim();
  if (name === '') {
    return { ok: false, reason: 'empty' };
  }
  if (name.length > DECK_LIST_NAME_MAX_LENGTH) {
    return { ok: false, reason: 'tooLong' };
  }
  const lower = name.toLowerCase();
  const takenNames = [
    ...options.allNames,
    ...existingLists.filter(list => list.id !== options.excludeId).map(list => list.name),
  ];
  const taken = takenNames.some(candidate => candidate.trim().toLowerCase() === lower);
  return taken ? { ok: false, reason: 'duplicate' } : { ok: true, name };
}

/** Removes a deck's id from every list; returns `lists` itself when no list held it. */
export function stripDeckFromLists(lists: DeckList[], deckId: string): DeckList[] {
  if (!lists.some(list => list.deckIds.includes(deckId))) {
    return lists;
  }
  return lists.map(list =>
    list.deckIds.includes(deckId)
      ? { ...list, deckIds: list.deckIds.filter(id => id !== deckId) }
      : list,
  );
}

/** Removes a category's id from every list; returns `lists` itself when no list held it. */
export function stripCategoryFromLists(lists: DeckList[], categoryId: string): DeckList[] {
  if (!lists.some(list => list.categoryIds.includes(categoryId))) {
    return lists;
  }
  return lists.map(list =>
    list.categoryIds.includes(categoryId)
      ? { ...list, categoryIds: list.categoryIds.filter(id => id !== categoryId) }
      : list,
  );
}

/** Keeps, once and in order, only the deck ids that name a deck and the category ids findCategory resolves. */
export function resolveDeckListIds(
  deckIds: readonly string[],
  categoryIds: readonly string[],
  decks: readonly Pick<Deck, 'id'>[],
  categories: readonly Category[],
): { deckIds: string[]; categoryIds: string[] } {
  const existingDeckIds = new Set(decks.map(deck => deck.id));
  return {
    deckIds: [...new Set(deckIds)].filter(id => existingDeckIds.has(id)),
    categoryIds: [...new Set(categoryIds)].filter(id => findCategory(id, categories) !== null),
  };
}

export type DeckListSelection = { deckIds: string[]; categoryIds: string[] };

export type CategoryCheckState = 'checked' | 'mixed' | 'unchecked';

type DeckRef = Pick<Deck, 'id' | 'categoryId'>;

// The id of the deck's category as findCategory resolves it; null for none or a dangling id.
function resolvedCategoryId(deck: Pick<Deck, 'categoryId'>, categories: readonly Category[]): string | null {
  return findCategory(deck.categoryId, categories)?.id ?? null;
}

/**
 * The editing draft's canonical form (ADR-0026 Amendment 1, rule 1): ids resolved, and no deck in
 * `deckIds` while its category is in `categoryIds`.
 */
export function canonicalizeSelection(
  selection: DeckListSelection,
  decks: readonly DeckRef[],
  categories: readonly Category[],
): DeckListSelection {
  const resolved = resolveDeckListIds(selection.deckIds, selection.categoryIds, decks, categories);
  const chosenCategories = new Set(resolved.categoryIds);
  const categoryOfDeck = new Map(decks.map(deck => [deck.id, resolvedCategoryId(deck, categories)]));
  return {
    categoryIds: resolved.categoryIds,
    deckIds: resolved.deckIds.filter(id => {
      const categoryId = categoryOfDeck.get(id) ?? null;
      return categoryId === null || !chosenCategories.has(categoryId);
    }),
  };
}

/** Whether two selections hold the same ids, ignoring order; both are expected to be resolved. */
export function sameSelection(a: DeckListSelection, b: DeckListSelection): boolean {
  const same = (x: readonly string[], y: readonly string[]) => {
    const set = new Set(x);
    return x.length === y.length && y.every(id => set.has(id));
  };
  return same(a.deckIds, b.deckIds) && same(a.categoryIds, b.categoryIds);
}

/** Pressing a Category check row: a checked category is removed, any other is chosen with its decks absorbed. */
export function toggleCategoryInSelection(
  selection: DeckListSelection,
  categoryId: string,
  decks: readonly DeckRef[],
  categories: readonly Category[],
): DeckListSelection {
  const base = canonicalizeSelection(selection, decks, categories);
  if (findCategory(categoryId, categories) === null) {
    return base;
  }
  if (base.categoryIds.includes(categoryId)) {
    return { ...base, categoryIds: base.categoryIds.filter(id => id !== categoryId) };
  }
  return canonicalizeSelection(
    { deckIds: base.deckIds, categoryIds: [...base.categoryIds, categoryId] },
    decks,
    categories,
  );
}

/**
 * Pressing a Deck check row. A deck included through its category removes the category and keeps
 * the category's other decks as individual picks (rule 2).
 */
export function toggleDeckInSelection(
  selection: DeckListSelection,
  deckId: string,
  decks: readonly DeckRef[],
  categories: readonly Category[],
): DeckListSelection {
  const base = canonicalizeSelection(selection, decks, categories);
  const target = decks.find(deck => deck.id === deckId);
  if (!target) {
    return base;
  }
  const categoryId = resolvedCategoryId(target, categories);
  if (categoryId !== null && base.categoryIds.includes(categoryId)) {
    const siblings = decks
      .filter(deck => deck.id !== deckId && resolvedCategoryId(deck, categories) === categoryId)
      .map(deck => deck.id);
    return {
      categoryIds: base.categoryIds.filter(id => id !== categoryId),
      deckIds: [...base.deckIds, ...siblings],
    };
  }
  return {
    ...base,
    deckIds: base.deckIds.includes(deckId)
      ? base.deckIds.filter(id => id !== deckId)
      : [...base.deckIds, deckId],
  };
}

/** The Category check row's state for a canonical selection: 'mixed' is not chosen but has a deck chosen. */
export function categoryCheckState(
  selection: DeckListSelection,
  categoryId: string,
  decks: readonly DeckRef[],
  categories: readonly Category[],
): CategoryCheckState {
  if (selection.categoryIds.includes(categoryId)) {
    return 'checked';
  }
  const chosen = new Set(selection.deckIds);
  const hasChosenDeck = decks.some(
    deck => chosen.has(deck.id) && resolvedCategoryId(deck, categories) === categoryId,
  );
  return hasChosenDeck ? 'mixed' : 'unchecked';
}

/** How many decks the selection includes, by id or through a chosen category. */
export function countIncludedDecks(
  selection: DeckListSelection,
  decks: readonly DeckRef[],
  categories: readonly Category[],
): number {
  return decks.filter(deck => deckMatchesList(deck, selection, categories)).length;
}

export type SelectionGroups<D extends Pick<Deck, 'name' | 'categoryId'>> = {
  /** Categories with at least one deck, in the order of `allCategories`, each with its decks by name. */
  categoryGroups: { category: Category; decks: D[] }[];
  /** Decks with no category or a dangling category id, by name. */
  uncategorized: D[];
  /** Categories with no deck, in the order of `allCategories`. */
  emptyCategories: Category[];
};

/** The combined list's groups. They depend on which decks exist only, never on the selection. */
export function groupDecksByCategory<D extends Pick<Deck, 'name' | 'categoryId'>>(
  decks: readonly D[],
  allCategories: readonly Category[],
): SelectionGroups<D> {
  const byName = (a: D, b: D) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  const known = new Set(allCategories.map(category => category.id));
  const decksOf = new Map<string, D[]>();
  const uncategorized: D[] = [];
  for (const deck of decks) {
    if (deck.categoryId !== null && known.has(deck.categoryId)) {
      decksOf.set(deck.categoryId, [...(decksOf.get(deck.categoryId) ?? []), deck]);
    } else {
      uncategorized.push(deck);
    }
  }
  return {
    categoryGroups: allCategories
      .filter(category => decksOf.has(category.id))
      .map(category => ({ category, decks: [...(decksOf.get(category.id) ?? [])].sort(byName) })),
    uncategorized: uncategorized.sort(byName),
    emptyCategories: allCategories.filter(category => !decksOf.has(category.id)),
  };
}

// Non-empty strings, once each, in stored order; [] for anything that is not an array.
function normalizeIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && id !== ''))];
}

/** Drops a row with no string id or a blank name; repairs the rest. Ids are not checked against decks or categories. */
export function normalizeDeckList(value: unknown): DeckList | null {
  const row = value as Record<string, unknown> | null;
  if (
    !row ||
    typeof row.id !== 'string' ||
    typeof row.name !== 'string' ||
    row.name.trim() === ''
  ) {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    deckIds: normalizeIds(row.deckIds),
    categoryIds: normalizeIds(row.categoryIds),
    visible: row.visible !== false,
    createdAt:
      typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
        ? row.createdAt
        : Date.now(),
  };
}

/** The stored deck-lists value; the defaults for a missing, corrupt or non-object value. Never throws. */
export function normalizeDeckListsData(raw: string | null): DeckListsData {
  const defaults: DeckListsData = { allVisible: true, lists: [] };
  if (!raw) {
    return defaults;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return defaults;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return defaults;
  }
  const data = parsed as Record<string, unknown>;
  const seen = new Set<string>();
  const lists: DeckList[] = [];
  for (const row of Array.isArray(data.lists) ? data.lists : []) {
    const list = normalizeDeckList(row);
    // The first row with an id wins.
    if (list && !seen.has(list.id)) {
      seen.add(list.id);
      lists.push(list);
    }
  }
  return { allVisible: data.allVisible !== false, lists };
}
