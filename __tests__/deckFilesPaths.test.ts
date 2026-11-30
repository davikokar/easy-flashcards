import {
  childrenToSweep,
  deckFilePath,
  deckFilesRoot,
  deckFolderPath,
  isDeckFolderId,
  pendingFolderName,
} from '../src/utils/deckFilesPaths';

describe('isDeckFolderId', () => {
  it('accepts the ids the app mints', () => {
    expect(isDeckFolderId('deck_lx3k9_a1b2c3d4')).toBe(true);
  });

  it('refuses an id that could climb or nest', () => {
    expect(isDeckFolderId('../x')).toBe(false);
    expect(isDeckFolderId('a/b')).toBe(false);
    expect(isDeckFolderId('a b')).toBe(false);
    expect(isDeckFolderId('')).toBe(false);
  });

  it('refuses an id that looks like a staging folder', () => {
    expect(isDeckFolderId('pending-abc')).toBe(false);
  });
});

describe('deckFolderPath', () => {
  it('puts the deck folder under the deck-files root', () => {
    const root = deckFilesRoot('/data/files');

    expect(root).toBe('/data/files/deck-files');
    expect(deckFolderPath(root, 'deck_1')).toBe('/data/files/deck-files/deck_1');
  });

  it('returns null for an id that cannot name a folder', () => {
    expect(deckFolderPath('/r', '../etc')).toBeNull();
  });
});

describe('pendingFolderName', () => {
  it('prefixes the token', () => {
    expect(pendingFolderName('k3-abc')).toBe('pending-k3-abc');
  });
});

describe('deckFilePath', () => {
  it('joins a safe package path to the folder', () => {
    expect(deckFilePath('/r/deck_1', 'images/flag.svg')).toBe('/r/deck_1/images/flag.svg');
  });

  it('returns null for an unsafe or directory path', () => {
    expect(deckFilePath('/r/deck_1', '../x.svg')).toBeNull();
    expect(deckFilePath('/r/deck_1', '/x.svg')).toBeNull();
    expect(deckFilePath('/r/deck_1', 'images/')).toBeNull();
  });
});

describe('childrenToSweep', () => {
  it('keeps the folder of every loaded deck', () => {
    const children = [
      { name: 'deck_1', isDirectory: true },
      { name: 'deck_2', isDirectory: true },
    ];

    expect(childrenToSweep(children, ['deck_1', 'deck_2'])).toEqual([]);
  });

  it('removes a folder that belongs to no loaded deck', () => {
    const children = [
      { name: 'deck_1', isDirectory: true },
      { name: 'deck_gone', isDirectory: true },
    ];

    expect(childrenToSweep(children, ['deck_1'])).toEqual(['deck_gone']);
  });

  it('removes every staging folder, even one named like a loaded deck', () => {
    const children = [
      { name: 'pending-a', isDirectory: true },
      { name: 'pending-b', isDirectory: true },
    ];

    expect(childrenToSweep(children, ['pending-b'])).toEqual(['pending-a', 'pending-b']);
  });

  it('removes a plain file even when its name is a loaded id', () => {
    expect(childrenToSweep([{ name: 'deck_1', isDirectory: false }], ['deck_1'])).toEqual([
      'deck_1',
    ]);
  });

  it('removes everything when no deck is loaded', () => {
    const children = [
      { name: 'deck_1', isDirectory: true },
      { name: 'x.tmp', isDirectory: false },
    ];

    expect(childrenToSweep(children, [])).toEqual(['deck_1', 'x.tmp']);
  });
});
