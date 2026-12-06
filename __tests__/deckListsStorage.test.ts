import { loadDeckLists, saveDeckLists } from '../src/storage/deckListsStorage';

const mockGetItem = jest.fn();
const mockSetItem = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockGetItem(key),
    setItem: (key: string, value: string) => mockSetItem(key, value),
  },
}));

const good = {
  id: 'decklist_a',
  name: 'Work',
  deckIds: ['d1'],
  categoryIds: ['default_law'],
  visible: true,
  createdAt: 5,
};

function stored(value: unknown): void {
  mockGetItem.mockResolvedValue(JSON.stringify(value));
}

describe('loadDeckLists', () => {
  beforeEach(() => {
    mockGetItem.mockReset();
    mockSetItem.mockReset();
  });

  it('reads the deck-lists key', async () => {
    stored({ allVisible: true, lists: [] });

    await loadDeckLists();

    expect(mockGetItem).toHaveBeenCalledWith('@easy-flashcards/deck-lists/v1');
  });

  it('reads a missing or corrupt value as All shown and no lists', async () => {
    mockGetItem.mockResolvedValue(null);
    expect(await loadDeckLists()).toEqual({ allVisible: true, lists: [] });

    mockGetItem.mockResolvedValue('{"allVisible":');
    expect(await loadDeckLists()).toEqual({ allVisible: true, lists: [] });

    mockGetItem.mockResolvedValue('[]');
    expect(await loadDeckLists()).toEqual({ allVisible: true, lists: [] });
  });

  it('keeps a well-formed value as stored', async () => {
    stored({ allVisible: false, lists: [good] });

    expect(await loadDeckLists()).toEqual({ allVisible: false, lists: [good] });
  });

  it('drops bad rows, keeps the first of a duplicated id and repairs fields', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(99);
    try {
      stored({
        allVisible: true,
        lists: [
          { ...good, id: undefined },
          { ...good, id: 'decklist_b', name: '  ' },
          good,
          { ...good, name: 'Second' },
          { id: 'decklist_c', name: 'Bare', deckIds: 'x', categoryIds: [1, 'k', 'k', ''], visible: false },
        ],
      });

      const data = await loadDeckLists();

      expect(data.lists).toEqual([
        good,
        { id: 'decklist_c', name: 'Bare', deckIds: [], categoryIds: ['k'], visible: false, createdAt: 99 },
      ]);
    } finally {
      jest.restoreAllMocks();
    }
  });

  it('keeps ids that name no deck or category', async () => {
    stored({ allVisible: true, lists: [{ ...good, deckIds: ['gone'], categoryIds: ['category_gone'] }] });

    const data = await loadDeckLists();

    expect(data.lists[0].deckIds).toEqual(['gone']);
    expect(data.lists[0].categoryIds).toEqual(['category_gone']);
  });

  it('rejects when AsyncStorage rejects', async () => {
    mockGetItem.mockRejectedValue(new Error('disk'));

    await expect(loadDeckLists()).rejects.toThrow('disk');
  });
});

describe('saveDeckLists', () => {
  beforeEach(() => {
    mockSetItem.mockReset();
    mockSetItem.mockResolvedValue(undefined);
  });

  it('writes the whole object under the deck-lists key', async () => {
    const data = { allVisible: false, lists: [good] };

    await saveDeckLists(data);

    expect(mockSetItem).toHaveBeenCalledWith('@easy-flashcards/deck-lists/v1', JSON.stringify(data));
  });
});
