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
