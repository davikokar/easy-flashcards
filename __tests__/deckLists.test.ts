import { Category, Deck, DeckList, Session } from '../src/types';
import {
  DECK_LIST_NAME_MAX_LENGTH,
  DeckListSelection,
  canonicalizeSelection,
  categoryCheckState,
  countIncludedDecks,
  deckMatchesList,
  filterDecksByList,
  filterSessionsByDecks,
  groupDecksByCategory,
  normalizeDeckList,
  normalizeDeckListsData,
  resolveActiveList,
  resolveDeckListIds,
  sameSelection,
  stripCategoryFromLists,
  stripDeckFromLists,
  toggleCategoryInSelection,
  toggleDeckInSelection,
  validateDeckListName,
  visibleDeckLists,
} from '../src/utils/deckLists';

function deck(id: string, categoryId: string | null = null): Deck {
  return {
    id,
    name: id,
    description: '',
    categoryId,
    sourceFileName: null,
    createdAt: 0,
    lastStudiedAt: null,
    cards: [],
  };
}

function list(id: string, overrides: Partial<DeckList> = {}): DeckList {
  return { id, name: id, deckIds: [], categoryIds: [], visible: true, createdAt: 1, ...overrides };
}

function session(id: string, deckId: string): Session {
  return {
    id,
    deckId,
    deckName: deckId,
    cardIds: [],
    results: [],
    startedAt: 1,
    updatedAt: 1,
    completedAt: null,
    clearedAt: null,
    fixedCardIds: [],
    inverted: false,
  };
}

const custom: Category = { id: 'category_a', name: 'Chess', color: '#123456', icon: 'sport', createdAt: 1 };

describe('deckMatchesList', () => {
  it('matches a deck chosen by id', () => {
    expect(deckMatchesList(deck('d1'), list('l', { deckIds: ['d1'] }), [])).toBe(true);
    expect(deckMatchesList(deck('d2'), list('l', { deckIds: ['d1'] }), [])).toBe(false);
  });

  it('matches a deck whose category is chosen, built-in or custom', () => {
    expect(deckMatchesList(deck('d', 'default_law'), list('l', { categoryIds: ['default_law'] }), [])).toBe(true);
    expect(deckMatchesList(deck('d', 'category_a'), list('l', { categoryIds: ['category_a'] }), [custom])).toBe(true);
  });

  it('matches by the union of ids and categories', () => {
    const l = list('l', { deckIds: ['d1'], categoryIds: ['default_law'] });

    expect(deckMatchesList(deck('d1'), l, [])).toBe(true);
    expect(deckMatchesList(deck('d2', 'default_law'), l, [])).toBe(true);
    expect(deckMatchesList(deck('d3', 'default_music'), l, [])).toBe(false);
  });

  it('gives a deck with no category, or one that no longer resolves, no category match', () => {
    const l = list('l', { categoryIds: ['category_gone'] });

    expect(deckMatchesList(deck('d', null), l, [])).toBe(false);
    expect(deckMatchesList(deck('d', 'category_gone'), l, [])).toBe(false);
  });
});

describe('filterDecksByList', () => {
  const decks = [deck('d1'), deck('d2', 'default_law'), deck('d3')];

  it('returns the same array when there is no list', () => {
    expect(filterDecksByList(decks, null, [])).toBe(decks);
  });

  it('keeps the decks in the list, in their order, each once', () => {
    const l = list('l', { deckIds: ['d2', 'd3'], categoryIds: ['default_law'] });

    expect(filterDecksByList(decks, l, []).map(d => d.id)).toEqual(['d2', 'd3']);
  });

  it('returns [] for a list that matches nothing', () => {
    expect(filterDecksByList(decks, list('l'), [])).toEqual([]);
  });
});

describe('filterSessionsByDecks', () => {
  it('keeps the sessions of the given decks and drops those of other or deleted decks', () => {
    const sessions = [session('s1', 'd1'), session('s2', 'd2'), session('s3', 'gone')];

    expect(filterSessionsByDecks(sessions, [deck('d1')]).map(s => s.id)).toEqual(['s1']);
    expect(filterSessionsByDecks(sessions, [])).toEqual([]);
  });
});

describe('resolveActiveList and visibleDeckLists', () => {
  const lists = [list('a'), list('b', { visible: false })];

  it('returns the list that is selected and visible', () => {
    expect(resolveActiveList(lists, 'a')).toBe(lists[0]);
  });

  it('returns null for no id, an unknown id or a hidden list', () => {
    expect(resolveActiveList(lists, null)).toBeNull();
    expect(resolveActiveList(lists, 'zzz')).toBeNull();
    expect(resolveActiveList(lists, 'b')).toBeNull();
  });

  it('lists only the visible lists, in order', () => {
    expect(visibleDeckLists([list('a'), list('b', { visible: false }), list('c')]).map(l => l.id)).toEqual(['a', 'c']);
  });
});

describe('validateDeckListName', () => {
  const options = { allNames: ['All', 'Tutti'] };

  it('trims and accepts a good name', () => {
    expect(validateDeckListName('  Work  ', [], options)).toEqual({ ok: true, name: 'Work' });
  });

  it('rejects an empty or blank name', () => {
    expect(validateDeckListName('', [], options)).toEqual({ ok: false, reason: 'empty' });
    expect(validateDeckListName('   ', [], options)).toEqual({ ok: false, reason: 'empty' });
  });

  it('rejects a name over the maximum, and accepts one at it', () => {
    expect(DECK_LIST_NAME_MAX_LENGTH).toBe(30);
    expect(validateDeckListName('x'.repeat(31), [], options)).toEqual({ ok: false, reason: 'tooLong' });
    expect(validateDeckListName('x'.repeat(30), [], options).ok).toBe(true);
  });

  it('measures the trimmed name', () => {
    expect(validateDeckListName(` ${'x'.repeat(30)} `, [], options).ok).toBe(true);
  });

  it('rejects a name another list has, ignoring case', () => {
    expect(validateDeckListName('work', [list('a', { name: 'Work' })], options)).toEqual({
      ok: false,
      reason: 'duplicate',
    });
  });

  it('lets the list being edited keep its own name', () => {
    const lists = [list('a', { name: 'Work' }), list('b', { name: 'Home' })];

    expect(validateDeckListName('WORK', lists, { ...options, excludeId: 'a' }).ok).toBe(true);
    expect(validateDeckListName('home', lists, { ...options, excludeId: 'a' }).ok).toBe(false);
  });

  it('rejects the names All has, in either language, ignoring case', () => {
    expect(validateDeckListName('all', [], options)).toEqual({ ok: false, reason: 'duplicate' });
    expect(validateDeckListName(' TUTTI ', [], options)).toEqual({ ok: false, reason: 'duplicate' });
  });
});

describe('stripDeckFromLists and stripCategoryFromLists', () => {
  it('removes a deck id from the lists that hold it and keeps the other lists as they are', () => {
    const lists = [list('a', { deckIds: ['d1', 'd2'] }), list('b', { deckIds: ['d2'] })];

    const next = stripDeckFromLists(lists, 'd1');

    expect(next[0].deckIds).toEqual(['d2']);
    expect(next[1]).toBe(lists[1]);
  });

  it('returns the same array when no list holds the deck or category', () => {
    const lists = [list('a', { deckIds: ['d2'], categoryIds: ['default_law'] })];

    expect(stripDeckFromLists(lists, 'd1')).toBe(lists);
    expect(stripCategoryFromLists(lists, 'category_a')).toBe(lists);
  });

  it('removes a category id from the lists that hold it', () => {
    const lists = [list('a', { categoryIds: ['category_a', 'default_law'] }), list('b')];

    const next = stripCategoryFromLists(lists, 'category_a');

    expect(next[0].categoryIds).toEqual(['default_law']);
    expect(next[1]).toBe(lists[1]);
  });
});

describe('resolveDeckListIds', () => {
  it('keeps only the deck ids that name a deck and the category ids findCategory resolves', () => {
    const result = resolveDeckListIds(
      ['d1', 'gone'],
      ['default_law', 'category_a', 'category_gone'],
      [deck('d1')],
      [custom],
    );

    expect(result).toEqual({ deckIds: ['d1'], categoryIds: ['default_law', 'category_a'] });
  });

  it('drops a custom category id that is not in the stored categories, and duplicates', () => {
    const result = resolveDeckListIds(['d1', 'd1'], ['category_a', 'category_a'], [deck('d1')], []);

    expect(result).toEqual({ deckIds: ['d1'], categoryIds: [] });
  });
});

describe('normalizeDeckList', () => {
  const good = {
    id: 'decklist_a',
    name: 'Work',
    deckIds: ['d1'],
    categoryIds: ['default_law'],
    visible: true,
    createdAt: 5,
  };

  it('keeps a well-formed row as stored', () => {
    expect(normalizeDeckList(good)).toEqual(good);
  });

  it('drops a row with no string id or a blank name', () => {
    expect(normalizeDeckList(null)).toBeNull();
    expect(normalizeDeckList('x')).toBeNull();
    expect(normalizeDeckList({ ...good, id: 7 })).toBeNull();
    expect(normalizeDeckList({ ...good, name: '   ' })).toBeNull();
    expect(normalizeDeckList({ ...good, name: 4 })).toBeNull();
  });

  it('keeps non-empty unique strings in the id arrays, and [] for anything else', () => {
    const row = normalizeDeckList({ ...good, deckIds: ['a', '', 3, 'a', 'b'], categoryIds: 'x' });

    expect(row?.deckIds).toEqual(['a', 'b']);
    expect(row?.categoryIds).toEqual([]);
    expect(normalizeDeckList({ ...good, deckIds: undefined })?.deckIds).toEqual([]);
  });

  it('reads visible as false only when exactly false', () => {
    expect(normalizeDeckList({ ...good, visible: false })?.visible).toBe(false);
    expect(normalizeDeckList({ ...good, visible: 0 })?.visible).toBe(true);
    expect(normalizeDeckList({ ...good, visible: undefined })?.visible).toBe(true);
  });

  it('reads a createdAt that is not a finite number as now', () => {
    jest.spyOn(Date, 'now').mockReturnValue(1234);
    try {
      expect(normalizeDeckList({ ...good, createdAt: '5' })?.createdAt).toBe(1234);
      expect(normalizeDeckList({ ...good, createdAt: NaN })?.createdAt).toBe(1234);
      expect(normalizeDeckList({ ...good, createdAt: undefined })?.createdAt).toBe(1234);
    } finally {
      jest.restoreAllMocks();
    }
  });

  it('keeps ids that point at nothing', () => {
    expect(normalizeDeckList({ ...good, deckIds: ['gone'], categoryIds: ['category_gone'] })).toEqual({
      ...good,
      deckIds: ['gone'],
      categoryIds: ['category_gone'],
    });
  });
});

describe('normalizeDeckListsData', () => {
  const defaults = { allVisible: true, lists: [] };
  const row = { id: 'decklist_a', name: 'Work', deckIds: [], categoryIds: [], visible: true, createdAt: 5 };

  it('reads a missing, corrupt or non-object value as the defaults', () => {
    expect(normalizeDeckListsData(null)).toEqual(defaults);
    expect(normalizeDeckListsData('')).toEqual(defaults);
    expect(normalizeDeckListsData('{')).toEqual(defaults);
    expect(normalizeDeckListsData('[]')).toEqual(defaults);
    expect(normalizeDeckListsData('7')).toEqual(defaults);
    expect(normalizeDeckListsData('null')).toEqual(defaults);
  });

  it('reads a non-array lists as []', () => {
    expect(normalizeDeckListsData('{"allVisible":false,"lists":"x"}')).toEqual({ allVisible: false, lists: [] });
    expect(normalizeDeckListsData('{}')).toEqual(defaults);
  });

  it('keeps well-formed lists and allVisible', () => {
    const data = normalizeDeckListsData(JSON.stringify({ allVisible: false, lists: [row] }));

    expect(data).toEqual({ allVisible: false, lists: [row] });
  });

  it('reads allVisible as false only when exactly false', () => {
    expect(normalizeDeckListsData('{"allVisible":0,"lists":[]}').allVisible).toBe(true);
    expect(normalizeDeckListsData('{"allVisible":"false","lists":[]}').allVisible).toBe(true);
  });

  it('drops bad rows and keeps the first of two with the same id', () => {
    const data = normalizeDeckListsData(
      JSON.stringify({
        allVisible: true,
        lists: [null, { ...row, id: 3 }, { ...row, id: 'b', name: ' ' }, row, { ...row, name: 'Second' }],
      }),
    );

    expect(data.lists).toEqual([row]);
  });
});

describe('the combined Category and deck list selection', () => {
  const decks = [
    deck('law1', 'default_law'),
    deck('law2', 'default_law'),
    deck('law3', 'default_law'),
    deck('chess1', 'category_a'),
    deck('loose'),
    deck('ghost', 'category_gone'),
  ];
  const categories = [custom];
  const none: DeckListSelection = { deckIds: [], categoryIds: [] };
  const sel = (deckIds: string[], categoryIds: string[]) => ({ deckIds, categoryIds });
  const canonical = (s: { deckIds: string[]; categoryIds: string[] }) =>
    canonicalizeSelection(s, decks, categories);
  const toggleCategory = (s: { deckIds: string[]; categoryIds: string[] }, id: string) =>
    toggleCategoryInSelection(s, id, decks, categories);
  const toggleDeck = (s: { deckIds: string[]; categoryIds: string[] }, id: string) =>
    toggleDeckInSelection(s, id, decks, categories);
  const stateOf = (s: { deckIds: string[]; categoryIds: string[] }, id: string) =>
    categoryCheckState(s, id, decks, categories);
  const sorted = (ids: string[]) => [...ids].sort();

  describe('canonicalizeSelection', () => {
    it('drops a deck whose category is chosen and keeps the others', () => {
      expect(canonical(sel(['law1', 'chess1', 'loose'], ['default_law']))).toEqual(
        sel(['chess1', 'loose'], ['default_law']),
      );
    });

    it('canonicalises a non-canonical stored list on open, as resolved ids', () => {
      const stored = resolveDeckListIds(
        ['law1', 'law2', 'gone', 'law1'],
        ['default_law', 'category_gone'],
        decks,
        categories,
      );

      expect(canonical(stored)).toEqual(sel([], ['default_law']));
    });

    it('is idempotent and keeps the order of what it keeps', () => {
      const once = canonical(sel(['loose', 'law1', 'chess1'], ['category_a']));

      expect(once).toEqual(sel(['loose', 'law1'], ['category_a']));
      expect(canonical(once)).toEqual(once);
    });

    it('keeps a deck with no category or a dangling category even when a category is chosen', () => {
      expect(canonical(sel(['loose', 'ghost'], ['default_law']))).toEqual(
        sel(['loose', 'ghost'], ['default_law']),
      );
    });

    it('drops a dangling category id and ids that name nothing', () => {
      expect(canonical(sel(['gone'], ['category_gone']))).toEqual(none);
    });
  });

  describe('toggleCategoryInSelection', () => {
    it('unchecked -> checked: adds the category and removes none when no deck was chosen', () => {
      expect(toggleCategory(none, 'default_law')).toEqual(sel([], ['default_law']));
    });

    it('mixed -> checked: adds the category and absorbs its chosen decks, keeping other picks', () => {
      const result = toggleCategory(sel(['law1', 'chess1'], []), 'default_law');

      expect(result).toEqual(sel(['chess1'], ['default_law']));
    });

    it('checked -> unchecked: removes the category and leaves none of its decks chosen', () => {
      const result = toggleCategory(sel(['loose'], ['default_law']), 'default_law');

      expect(result).toEqual(sel(['loose'], []));
      expect(stateOf(result, 'default_law')).toBe('unchecked');
    });

    it('works for a custom category and one with no decks', () => {
      expect(toggleCategory(none, 'category_a')).toEqual(sel([], ['category_a']));
      expect(toggleCategory(none, 'default_music')).toEqual(sel([], ['default_music']));
    });

    it('ignores a category id that does not resolve', () => {
      expect(toggleCategory(sel(['loose'], []), 'category_gone')).toEqual(sel(['loose'], []));
    });

    it('canonicalises a non-canonical input before toggling', () => {
      const result = toggleCategory(sel(['law1'], ['default_law']), 'category_a');

      expect(result).toEqual(sel([], ['default_law', 'category_a']));
    });
  });

  describe('toggleDeckInSelection', () => {
    it('deck of a chosen category: removes the category and keeps the other decks as picks', () => {
      const result = toggleDeck(sel([], ['default_law']), 'law2');

      expect(result.categoryIds).toEqual([]);
      expect(sorted(result.deckIds)).toEqual(['law1', 'law3']);
      expect(stateOf(result, 'default_law')).toBe('mixed');
    });

    it('keeps the explicit picks of other categories when the category is dropped', () => {
      const result = toggleDeck(sel(['loose'], ['default_law', 'category_a']), 'law1');

      expect(result.categoryIds).toEqual(['category_a']);
      expect(sorted(result.deckIds)).toEqual(['law2', 'law3', 'loose']);
    });

    it('unchecked deck of an unchosen category: adds it, leaving the category mixed', () => {
      const result = toggleDeck(none, 'law1');

      expect(result).toEqual(sel(['law1'], []));
      expect(stateOf(result, 'default_law')).toBe('mixed');
    });

    it('checked deck of an unchosen category: removes it', () => {
      const result = toggleDeck(sel(['law1', 'law2'], []), 'law1');

      expect(result).toEqual(sel(['law2'], []));
      expect(stateOf(result, 'default_law')).toBe('mixed');
    });

    it('choosing every deck of a category one by one leaves the category mixed, never checked', () => {
      let result = none;
      for (const id of ['law1', 'law2', 'law3']) {
        result = toggleDeck(result, id);
      }

      expect(result.categoryIds).toEqual([]);
      expect(sorted(result.deckIds)).toEqual(['law1', 'law2', 'law3']);
      expect(stateOf(result, 'default_law')).toBe('mixed');
      expect(countIncludedDecks(result, decks, categories)).toBe(3);
    });

    it('a category with a single deck: unchecking that deck leaves the category unchecked', () => {
      const result = toggleDeck(sel([], ['category_a']), 'chess1');

      expect(result).toEqual(none);
      expect(stateOf(result, 'category_a')).toBe('unchecked');
    });

    it('a deck with no category, or a dangling one, is toggled individually', () => {
      const on = toggleDeck(sel([], ['default_law']), 'loose');
      const ghostOn = toggleDeck(none, 'ghost');

      expect(on).toEqual(sel(['loose'], ['default_law']));
      expect(ghostOn).toEqual(sel(['ghost'], []));
      expect(toggleDeck(ghostOn, 'ghost')).toEqual(none);
    });

    it('ignores a deck id that names nothing', () => {
      expect(toggleDeck(sel(['loose'], []), 'gone')).toEqual(sel(['loose'], []));
    });

    it('every transition is canonical', () => {
      const steps = [
        toggleCategory(none, 'default_law'),
        toggleDeck(sel([], ['default_law']), 'law1'),
        toggleCategory(sel(['law2', 'chess1'], []), 'default_law'),
        toggleDeck(sel(['loose'], ['category_a']), 'chess1'),
      ];

      for (const step of steps) {
        expect(canonical(step)).toEqual(step);
      }
    });
  });

  describe('categoryCheckState', () => {
    it('is checked when the category is chosen, mixed when only some of its decks are, else unchecked', () => {
      expect(stateOf(sel([], ['default_law']), 'default_law')).toBe('checked');
      expect(stateOf(sel(['law1'], []), 'default_law')).toBe('mixed');
      expect(stateOf(sel(['chess1'], []), 'default_law')).toBe('unchecked');
      expect(stateOf(none, 'default_music')).toBe('unchecked');
    });

    it('does not count a deck with no category or a dangling one as mixing any category', () => {
      expect(stateOf(sel(['loose', 'ghost'], []), 'default_law')).toBe('unchecked');
      expect(stateOf(sel(['ghost'], []), 'category_gone')).toBe('unchecked');
    });
  });

  describe('countIncludedDecks', () => {
    it('counts decks included by id or through a chosen category, once each', () => {
      expect(countIncludedDecks(sel(['loose', 'chess1'], ['default_law']), decks, categories)).toBe(5);
      expect(countIncludedDecks(sel([], ['default_music']), decks, categories)).toBe(0);
      expect(countIncludedDecks(none, decks, categories)).toBe(0);
    });
  });

  describe('sameSelection', () => {
    it('compares ids ignoring order', () => {
      expect(sameSelection(sel(['a', 'b'], ['x', 'y']), sel(['b', 'a'], ['y', 'x']))).toBe(true);
      expect(sameSelection(sel(['a'], []), sel(['a', 'b'], []))).toBe(false);
      expect(sameSelection(sel(['a'], ['x']), sel(['a'], []))).toBe(false);
    });

    it('does not count opening a non-canonical stored list as a change', () => {
      const stored = resolveDeckListIds(['law1', 'loose'], ['default_law'], decks, categories);

      expect(sameSelection(canonical(stored), canonical(stored))).toBe(true);
      expect(sameSelection(canonical(sel(['loose', 'law1'], ['default_law'])), canonical(stored))).toBe(true);
    });
  });

  describe('groupDecksByCategory', () => {
    const allCategories: Category[] = [
      { id: 'default_law', name: 'Law', color: '#000000', icon: 'law', createdAt: 0 },
      custom,
      { id: 'default_music', name: 'Music', color: '#000000', icon: 'music', createdAt: 0 },
    ];

    it('groups by resolved category in category order, sorts decks by name, and lists the rest', () => {
      const withNames = [
        { ...deck('d1', 'default_law'), name: 'b law' },
        { ...deck('d2', 'default_law'), name: 'A law' },
        { ...deck('d3', 'category_a'), name: 'chess' },
        { ...deck('d4'), name: 'zed' },
        { ...deck('d5', 'category_gone'), name: 'Alpha' },
      ];

      const groups = groupDecksByCategory(withNames, allCategories);

      expect(groups.categoryGroups.map(group => group.category.id)).toEqual(['default_law', 'category_a']);
      expect(groups.categoryGroups[0].decks.map(item => item.id)).toEqual(['d2', 'd1']);
      expect(groups.uncategorized.map(item => item.id)).toEqual(['d5', 'd4']);
      expect(groups.emptyCategories.map(category => category.id)).toEqual(['default_music']);
    });

    it('with no decks every category is empty and nothing else is listed', () => {
      const groups = groupDecksByCategory([], allCategories);

      expect(groups.categoryGroups).toEqual([]);
      expect(groups.uncategorized).toEqual([]);
      expect(groups.emptyCategories).toHaveLength(3);
    });

    it('does not depend on the order the decks arrive in', () => {
      const a = [deck('x', 'default_law'), deck('y', 'default_law')];

      expect(groupDecksByCategory([...a].reverse(), allCategories)).toEqual(
        groupDecksByCategory(a, allCategories),
      );
    });
  });
});
