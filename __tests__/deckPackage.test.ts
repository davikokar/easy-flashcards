import {
  DECK_FILE_EXTENSIONS,
  DECK_PACKAGE_JSON_NAME,
  DECK_PACKAGE_LIMITS,
  MAX_DECK_JSON_BYTES,
  MAX_EXTRACTED_ENTRY_BYTES,
  MAX_EXTRACTED_TOTAL_BYTES,
  MAX_SVG_BYTES,
  MAX_ZIP_BYTES,
  MAX_ZIP_ENTRIES,
  buildDeckPackage,
  extractCssReferences,
  extractDeckPackage,
  extractHtmlReferences,
  findMissingFiles,
  folderOf,
  isUnsafeEntryName,
  readDeckPackage,
  resolveFileReference,
} from '../src/utils/deckPackage';
import type { DeckFile } from '../src/utils/deckPackage';
import {
  PACKAGE_FILE_EXTENSIONS,
  SHARED_PACKAGE_LIMITS,
  inspectPackageArchive,
  isSafeEntryName,
} from '../src/utils/communityPackage';
import { DeckImportError } from '../src/utils/deckImport';
import { DEFAULT_CATEGORIES } from '../src/utils/categories';
import { writeZip } from '../src/utils/zipArchive';
import type { ZipFile } from '../src/utils/zipArchive';
import { Deck } from '../src/types';

function bytesOf(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

function textOf(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('utf8');
}

function file(path: string, text: string): ZipFile {
  return { path, bytes: bytesOf(text) };
}

function deckJson(cards: Array<[string, string]> = [['Q', 'A']], overrides = {}): string {
  return JSON.stringify({
    format: 'easy-flashcards-deck',
    version: 2,
    title: 'Flags',
    description: 'd',
    category: null,
    cards: cards.map(([question, answer]) => ({ question, answer })),
    ...overrides,
  });
}

function deckFile(path = 'deck.json', cards?: Array<[string, string]>): ZipFile {
  return file(path, deckJson(cards));
}

function view(zip: Uint8Array): DataView {
  return new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
}

// writeZip never writes an archive comment, so the end record is the last 22 bytes.
function centralHeaderOf(zip: Uint8Array, index: number): number {
  const data = view(zip);
  let at = data.getUint32(zip.length - 22 + 16, true);
  for (let i = 0; i < index; i++) {
    at +=
      46 + data.getUint16(at + 28, true) + data.getUint16(at + 30, true) + data.getUint16(at + 32, true);
  }
  return at;
}

function withCentralU16(zip: Uint8Array, index: number, offset: number, value: number): Uint8Array {
  const patched = zip.slice();
  view(patched).setUint16(centralHeaderOf(zip, index) + offset, value, true);
  return patched;
}

function withDeclaredSize(zip: Uint8Array, index: number, size: number): Uint8Array {
  const patched = zip.slice();
  view(patched).setUint32(centralHeaderOf(zip, index) + 24, size, true);
  return patched;
}

// Overwrites the name of entry `index` in the central directory with a name of the same length.
function withEntryName(zip: Uint8Array, index: number, name: string): Uint8Array {
  const patched = zip.slice();
  patched.set(bytesOf(name), centralHeaderOf(zip, index) + 46);
  return patched;
}

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof DeckImportError ? error.code : `not a DeckImportError: ${String(error)}`;
  }
  return undefined;
}

function pathsOf(files: DeckFile[]): string[] {
  return files.map(entry => entry.path);
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 255, 128, 7]);

describe('limits', () => {
  it('names each ADR-0023 limit', () => {
    expect(MAX_ZIP_BYTES).toBe(25 * 1048576);
    expect(MAX_ZIP_ENTRIES).toBe(2000);
    expect(MAX_EXTRACTED_TOTAL_BYTES).toBe(50 * 1048576);
    expect(MAX_EXTRACTED_ENTRY_BYTES).toBe(10 * 1048576);
    expect(MAX_DECK_JSON_BYTES).toBe(5 * 1048576);
    expect(MAX_SVG_BYTES).toBe(1048576);
    expect(DECK_PACKAGE_LIMITS).toEqual({
      maxZipBytes: MAX_ZIP_BYTES,
      maxEntries: MAX_ZIP_ENTRIES,
      maxTotalBytes: MAX_EXTRACTED_TOTAL_BYTES,
      maxEntryBytes: MAX_EXTRACTED_ENTRY_BYTES,
      maxJsonBytes: MAX_DECK_JSON_BYTES,
      maxSvgBytes: MAX_SVG_BYTES,
    });
  });
});

describe('extractDeckPackage', () => {
  it('returns the deck file text and the other files in archive order', () => {
    const zip = writeZip([
      file('images/b.svg', '<svg/>'),
      deckFile('deck.json'),
      { path: 'images/a.png', bytes: PNG },
      file('site.css', 'p{}'),
    ]);

    const result = extractDeckPackage(zip);

    expect(result.deckJson).toBe(deckJson());
    expect(pathsOf(result.files)).toEqual(['images/b.svg', 'images/a.png', 'site.css']);
    expect(Array.from(result.files[1].bytes)).toEqual(Array.from(PNG));
  });

  it('accepts any name for the deck file', () => {
    const zip = writeZip([deckFile('my flags.JSON')]);

    expect(extractDeckPackage(zip).deckJson).toBe(deckJson());
  });

  it('accepts a package with only the deck file', () => {
    expect(extractDeckPackage(writeZip([deckFile()])).files).toEqual([]);
  });

  it('decodes the deck file as UTF-8', () => {
    const zip = writeZip([file('deck.json', deckJson([['Zażółć 😀', '日本語']]))]);

    expect(extractDeckPackage(zip).deckJson).toContain('Zażółć 😀');
  });

  describe('the top-level folder', () => {
    it('is stripped when every entry sits under it', () => {
      const zip = writeZip([
        file('flags/', ''),
        deckFile('flags/deck.json'),
        file('flags/images/a.svg', '<svg/>'),
      ]);

      const result = extractDeckPackage(zip);

      expect(result.deckJson).toBe(deckJson());
      expect(pathsOf(result.files)).toEqual(['images/a.svg']);
    });

    it('is stripped when macOS junk sits beside it', () => {
      const zip = writeZip([
        file('flags/', ''),
        deckFile('flags/deck.json'),
        file('flags/.DS_Store', 'x'),
        file('__MACOSX/flags/._deck.json', 'x'),
        file('.DS_Store', 'x'),
      ]);

      expect(pathsOf(extractDeckPackage(zip).files)).toEqual([]);
    });

    it('is kept when an entry sits at the root, so the deck file is then not at the root', () => {
      const zip = writeZip([deckFile('flags/deck.json'), file('site.css', 'p{}')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipNoDeckFile');
    });

    it('is kept when the entries sit under different folders', () => {
      const zip = writeZip([deckFile('a/deck.json'), file('b/x.svg', '<svg/>')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipNoDeckFile');
    });

    it('is stripped once, never twice', () => {
      const zip = writeZip([deckFile('a/b/deck.json')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipNoDeckFile');
    });
  });

  describe('ignored entries', () => {
    it('are skipped: directories, dot-files, __MACOSX and Thumbs.db', () => {
      const zip = writeZip([
        deckFile(),
        file('images/', ''),
        file('images/a.svg', '<svg/>'),
        file('.DS_Store', 'x'),
        file('images/.hidden.png', 'x'),
        file('.git/config.json', '{}'),
        file('__MACOSX/._deck.json', 'x'),
        file('__MACOSX/images/._a.svg', 'x'),
        file('Thumbs.db', 'x'),
        file('images/THUMBS.DB', 'x'),
      ]);

      expect(pathsOf(extractDeckPackage(zip).files)).toEqual(['images/a.svg']);
    });

    it('are not inflated, so a damaged one does no harm', () => {
      const zip = writeZip([deckFile(), file('.DS_Store', 'flashcards '.repeat(50))]);
      const damaged = withDeclaredSize(zip, 1, 7);

      expect(extractDeckPackage(damaged).deckJson).toBe(deckJson());
    });

    it('do not count against the size limits', () => {
      const zip = writeZip([deckFile(), file('__MACOSX/big', 'x'.repeat(5000))]);

      const result = extractDeckPackage(zip, {
        ...DECK_PACKAGE_LIMITS,
        maxEntryBytes: 1000,
        maxTotalBytes: 1000,
      });

      expect(result.files).toEqual([]);
    });
  });

  describe('file types', () => {
    it('keeps json, css, svg, png, jpg and jpeg in any letter case', () => {
      const zip = writeZip([
        deckFile(),
        file('a.css', 'p{}'),
        file('b.SVG', '<svg/>'),
        { path: 'c.Png', bytes: PNG },
        { path: 'd.jpg', bytes: PNG },
        { path: 'e.JPEG', bytes: PNG },
      ]);

      expect(pathsOf(extractDeckPackage(zip).files)).toEqual([
        'a.css',
        'b.SVG',
        'c.Png',
        'd.jpg',
        'e.JPEG',
      ]);
    });

    it('skips every other type without failing', () => {
      const zip = writeZip([
        deckFile(),
        file('README.txt', 'hi'),
        file('font.woff2', 'x'),
        file('anim.gif', 'x'),
        file('photo.webp', 'x'),
        file('noextension', 'x'),
        file('page.html', '<p/>'),
        file('images/a.svg', '<svg/>'),
      ]);

      expect(pathsOf(extractDeckPackage(zip).files)).toEqual(['images/a.svg']);
    });

    it('does not inflate a skipped entry or count it against the size limits', () => {
      const zip = writeZip([deckFile(), file('big.gif', 'x'.repeat(5000))]);

      const result = extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxEntryBytes: 1000 });

      expect(result.files).toEqual([]);
    });
  });

  describe('the deck file', () => {
    it('is required: no JSON at all is zipNoDeckFile', () => {
      const zip = writeZip([file('a.svg', '<svg/>')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipNoDeckFile');
    });

    it('is required: an empty archive is zipNoDeckFile', () => {
      expect(codeOf(() => extractDeckPackage(writeZip([])))).toBe('zipNoDeckFile');
    });

    it('must be at the root', () => {
      const zip = writeZip([deckFile('data/deck.json'), file('a.svg', '<svg/>')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipNoDeckFile');
    });

    it('may be only one: two at the root is zipSeveralDeckFiles', () => {
      const zip = writeZip([deckFile('a.json'), deckFile('b.json')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipSeveralDeckFiles');
    });

    it('may be only one: one at the root and one deeper is zipSeveralDeckFiles', () => {
      const zip = writeZip([deckFile('deck.json'), file('data/other.json', '{}')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipSeveralDeckFiles');
    });

    it('may be only one: two deeper is zipSeveralDeckFiles, not zipNoDeckFile', () => {
      const zip = writeZip([file('a/x.json', '{}'), file('b/y.json', '{}')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipSeveralDeckFiles');
    });

    it('is not counted twice when it is in an ignored place', () => {
      const zip = writeZip([deckFile(), file('__MACOSX/._deck.json', 'x'), file('.meta.json', '{}')]);

      expect(extractDeckPackage(zip).deckJson).toBe(deckJson());
    });
  });

  describe('unsafe paths', () => {
    it.each([
      ['a parent segment', '../x.svg'],
      ['a parent segment in the middle', 'a/../b.svg'],
      ['an absolute path', '/abs/x.svg'],
      ['a drive letter', 'C:/x.svg'],
      ['a drive letter without a slash', 'c:x.svg'],
      ['a backslash', 'a\\b.svg'],
      ['a NUL', 'a\u0000b.svg'],
      ['a control character', 'a\u0007b.svg'],
      ['a current-folder segment', './a.svg'],
      ['a current-folder segment in the middle', 'a/./b.svg'],
      ['an empty segment', 'a//b.svg'],
      ['a directory with an empty segment', 'a//'],
      ['a lone slash', '/'],
    ])('reject the file for %s', (_label, path) => {
      const zip = writeZip([deckFile(), file(path, 'x')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipUnsafePath');
    });

    it('reject the file even when the entry would be ignored', () => {
      const zip = writeZip([deckFile(), file('__MACOSX/../x', 'x')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipUnsafePath');
    });

    it('reject the file even when the entry is of a skipped type', () => {
      const zip = writeZip([deckFile(), file('../notes.txt', 'x')]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipUnsafePath');
    });

    it('reject two entries with the same path', () => {
      const zip = withEntryName(writeZip([deckFile(), file('a.svg', 'x'), file('b.svg', 'y')]), 2, 'a.svg');

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipUnsafePath');
    });

    it('allow a directory entry and a name with spaces and unicode', () => {
      const zip = writeZip([deckFile(), file('my images/', ''), file('my images/é 日本.svg', '<svg/>')]);

      expect(pathsOf(extractDeckPackage(zip).files)).toEqual(['my images/é 日本.svg']);
    });

    it('are judged before encryption', () => {
      const zip = withCentralU16(writeZip([deckFile(), file('../x.svg', 'x')]), 0, 8, 1);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipUnsafePath');
    });
  });

  describe('isUnsafeEntryName', () => {
    it('accepts ordinary names and a directory with a trailing slash', () => {
      expect(isUnsafeEntryName('deck.json')).toBe(false);
      expect(isUnsafeEntryName('images/a.svg')).toBe(false);
      expect(isUnsafeEntryName('images/')).toBe(false);
      expect(isUnsafeEntryName('..a/b..')).toBe(false);
      expect(isUnsafeEntryName('ab:c')).toBe(false);
    });

    it('rejects the empty name', () => {
      expect(isUnsafeEntryName('')).toBe(true);
    });
  });

  describe('failures of the archive', () => {
    it('are zipCorrupt for bytes that are not a zip', () => {
      expect(codeOf(() => extractDeckPackage(new Uint8Array(100).fill(7)))).toBe('zipCorrupt');
      expect(codeOf(() => extractDeckPackage(new Uint8Array(0)))).toBe('zipCorrupt');
    });

    it('are zipCorrupt for a truncated zip', () => {
      const zip = writeZip([deckFile(), file('a.svg', '<svg/>')]);

      expect(codeOf(() => extractDeckPackage(zip.slice(0, zip.length - 5)))).toBe('zipCorrupt');
    });

    it('are zipCorrupt for a compression method other than stored or deflate', () => {
      const zip = withCentralU16(writeZip([deckFile(), file('a.svg', 'x')]), 1, 10, 14);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipCorrupt');
    });

    it('are zipCorrupt for a method nobody reads, even on an ignored entry', () => {
      const zip = withCentralU16(writeZip([deckFile(), file('.DS_Store', 'x')]), 1, 10, 14);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipCorrupt');
    });

    it('are zipCorrupt for an entry that does not inflate to its declared size', () => {
      const zip = writeZip([deckFile(), file('a.svg', 'flashcards '.repeat(20))]);

      expect(codeOf(() => extractDeckPackage(withDeclaredSize(zip, 1, 10)))).toBe('zipCorrupt');
      expect(codeOf(() => extractDeckPackage(withDeclaredSize(zip, 1, 900)))).toBe('zipCorrupt');
    });

    it('are zipEncrypted for an encrypted entry', () => {
      const zip = withCentralU16(writeZip([deckFile(), file('a.svg', 'x')]), 1, 8, 1);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipEncrypted');
    });

    it('are zipEncrypted for an encrypted entry that would be ignored', () => {
      const zip = withCentralU16(writeZip([deckFile(), file('.DS_Store', 'x')]), 1, 8, 1);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipEncrypted');
    });

    it('carry an English message for diagnostics', () => {
      const zip = writeZip([deckFile(), file('../x.svg', 'x')]);

      expect(() => extractDeckPackage(zip)).toThrow(/\.\.\/x\.svg/);
    });
  });

  describe('size limits', () => {
    it('refuse a zip over the zip limit and accept one exactly at it', () => {
      const zip = writeZip([deckFile()]);

      expect(codeOf(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxZipBytes: zip.length - 1 }))).toBe(
        'zipTooLarge',
      );
      expect(codeOf(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxZipBytes: zip.length }))).toBe(
        undefined,
      );
    });

    it('refuse too many entries, ignored and directory entries included', () => {
      const zip = writeZip([deckFile(), file('images/', ''), file('.DS_Store', 'x'), file('a.svg', 'x')]);

      expect(codeOf(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxEntries: 3 }))).toBe('zipTooLarge');
      expect(codeOf(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxEntries: 4 }))).toBe(undefined);
    });

    it('refuse a total over the limit, the deck file counted, and accept one exactly at it', () => {
      const json = deckJson();
      const zip = writeZip([file('deck.json', json), file('a.svg', 'x'.repeat(10)), file('b.svg', 'y'.repeat(10))]);
      const total = bytesOf(json).length + 20;

      expect(codeOf(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxTotalBytes: total - 1 }))).toBe(
        'zipTooLarge',
      );
      expect(codeOf(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxTotalBytes: total }))).toBe(
        undefined,
      );
    });

    it('refuse one entry over the entry limit and accept one exactly at it', () => {
      const zip = writeZip([deckFile(), { path: 'a.png', bytes: new Uint8Array(500) }]);

      expect(codeOf(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxEntryBytes: 499 }))).toBe(
        'zipTooLarge',
      );
      expect(codeOf(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxEntryBytes: 500 }))).toBe(
        undefined,
      );
    });

    it('refuse a deck file over the JSON limit and accept one exactly at it', () => {
      const json = deckJson();
      const zip = writeZip([file('deck.json', json)]);
      const size = bytesOf(json).length;

      expect(codeOf(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxJsonBytes: size - 1 }))).toBe(
        'zipTooLarge',
      );
      expect(codeOf(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxJsonBytes: size }))).toBe(
        undefined,
      );
    });

    it('refuse an SVG over the SVG limit, but not a PNG of the same size', () => {
      const svg = writeZip([deckFile(), file('a.svg', 'x'.repeat(100))]);
      const png = writeZip([deckFile(), { path: 'a.png', bytes: new Uint8Array(100) }]);
      const limits = { ...DECK_PACKAGE_LIMITS, maxSvgBytes: 99 };

      expect(codeOf(() => extractDeckPackage(svg, limits))).toBe('zipTooLarge');
      expect(codeOf(() => extractDeckPackage(png, limits))).toBe(undefined);
      expect(codeOf(() => extractDeckPackage(svg, { ...limits, maxSvgBytes: 100 }))).toBe(undefined);
    });

    it('refuse a declared size over the limit before inflating, even when it lies', () => {
      const zip = writeZip([deckFile(), { path: 'a.png', bytes: new Uint8Array(10) }]);

      expect(codeOf(() => extractDeckPackage(withDeclaredSize(zip, 1, 0x7fffffff)))).toBe('zipTooLarge');
    });

    it('apply the default limits when none are given', () => {
      const zip = writeZip([deckFile(), file('a.svg', 'x'.repeat(MAX_SVG_BYTES + 1))]);

      expect(codeOf(() => extractDeckPackage(zip))).toBe('zipTooLarge');
    });

    it('name the limit in the English message', () => {
      const zip = writeZip([deckFile()]);

      expect(() => extractDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxZipBytes: 10 })).toThrow(/10 bytes/);
    });
  });
});

describe('readDeckPackage', () => {
  it('returns the parsed deck, the kept files and no missing files', () => {
    const zip = writeZip([
      file('deck.json', deckJson([["Flag of <b>Italy</b>", "<img src='images/it.svg' width='90%' />"]], { category: 'default_history' })),
      file('images/it.svg', '<svg/>'),
    ]);

    const result = readDeckPackage(zip);

    expect(result.deck).toEqual({
      title: 'Flags',
      description: 'd',
      categoryRef: 'default_history',
      cards: [{ question: 'Flag of <b>Italy</b>', answer: "<img src='images/it.svg' width='90%' />" }],
      skippedCards: 0,
    });
    expect(pathsOf(result.files)).toEqual(['images/it.svg']);
    expect(result.missingFileCount).toBe(0);
  });

  it('counts the distinct referenced files that are missing', () => {
    const cards: Array<[string, string]> = [
      ['<img src="images/a.svg">', '<img src="images/b.svg">'],
      ['<img src="images/a.svg">', '<img src="images/present.svg">'],
      ['<img src="images/skipped.gif">', '<img src="https://example.com/x.png">'],
    ];
    const zip = writeZip([
      file('deck.json', deckJson(cards)),
      file('images/present.svg', '<svg/>'),
      file('images/skipped.gif', 'GIF'),
    ]);

    const result = readDeckPackage(zip);

    expect(result.missingFileCount).toBe(3);
  });

  it('uses the strict reader: a deck file without format is notADeck', () => {
    const json = JSON.stringify({ version: 2, title: 'x', cards: [{ question: 'Q', answer: 'A' }] });

    expect(codeOf(() => readDeckPackage(writeZip([file('deck.json', json)])))).toBe('notADeck');
  });

  it('uses the strict reader: a deck file without version is notADeck', () => {
    const json = JSON.stringify({
      format: 'easy-flashcards-deck',
      title: 'x',
      cards: [{ question: 'Q', answer: 'A' }],
    });

    expect(codeOf(() => readDeckPackage(writeZip([file('deck.json', json)])))).toBe('notADeck');
  });

  it('refuses the deck file of a newer version', () => {
    const zip = writeZip([file('deck.json', deckJson([['Q', 'A']], { version: 99 }))]);

    expect(codeOf(() => readDeckPackage(zip))).toBe('newerVersion');
  });

  it('keeps the other codes of parseDeckJson: a deck file with no cards, an empty one, one that is not JSON', () => {
    expect(codeOf(() => readDeckPackage(writeZip([file('deck.json', deckJson([]))])))).toBe('noCards');
    expect(codeOf(() => readDeckPackage(writeZip([file('deck.json', '  ')])))).toBe('emptyFile');
    expect(codeOf(() => readDeckPackage(writeZip([file('deck.json', '{oops')])))).toBe('notADeck');
  });

  it('reads a deck file with a byte order mark', () => {
    const zip = writeZip([file('deck.json', `\ufeff${deckJson()}`)]);

    expect(readDeckPackage(zip).deck.title).toBe('Flags');
  });

  it('ignores deck_id and author_hash', () => {
    const zip = writeZip([file('deck.json', deckJson([['Q', 'A']], { deck_id: 'x', author_hash: 'y' }))]);

    expect(readDeckPackage(zip).deck.cards).toHaveLength(1);
  });

  it('passes the limits through, for a source with a stricter cap', () => {
    const zip = writeZip([deckFile()]);

    expect(codeOf(() => readDeckPackage(zip, { ...DECK_PACKAGE_LIMITS, maxZipBytes: 10 }))).toBe('zipTooLarge');
  });

  it('throws DeckImportError, with its name', () => {
    expect.assertions(2);
    try {
      readDeckPackage(new Uint8Array(30));
    } catch (error) {
      expect(error).toBeInstanceOf(DeckImportError);
      expect((error as Error).name).toBe('DeckImportError');
    }
  });
});

describe('resolveFileReference', () => {
  it.each([
    ['images/a.svg', 'images/a.svg'],
    ['a.svg', 'a.svg'],
    ['./images/a.svg', 'images/a.svg'],
    ['images/a%20b.svg', 'images/a b.svg'],
    ['%E6%97%A5.png', '日.png'],
    ['images/a.svg?x=1', 'images/a.svg'],
    ['images/a.svg#frag', 'images/a.svg'],
    ['images/a.svg?x=1#frag', 'images/a.svg'],
    ['a/../b.svg', 'b.svg'],
    ['a/./b.svg', 'a/b.svg'],
    ['images//a.svg', 'images/a.svg'],
    ['  images/a.svg  ', 'images/a.svg'],
    ['100%.png', '100%.png'],
    ['a%3Fb.png', 'a?b.png'],
    ['Images/A.svg', 'Images/A.svg'],
  ])('resolves %p to %p', (reference, expected) => {
    expect(resolveFileReference(reference)).toBe(expected);
  });

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['absolute', '/images/a.svg'],
    ['protocol-relative', '//example.com/a.svg'],
    ['fragment-only', '#id'],
    ['http', 'http://example.com/a.png'],
    ['https in capitals', 'HTTPS://example.com/a.png'],
    ['file', 'file:///sdcard/a.png'],
    ['content', 'content://x/a.png'],
    ['data', 'data:image/png;base64,AAAA'],
    // eslint-disable-next-line no-script-url
    ['javascript', 'javascript:alert(1)'],
    ['a drive path', 'C:\\x.png'],
    ['a backslash root', '\\x.png'],
    ['climbing above the root', '../a.svg'],
    ['climbing above the root later', 'a/../../b.svg'],
    ['an encoded climb', '%2e%2e/a.svg'],
    ['an encoded climb through an encoded slash', 'images%2F..%2F..%2Fx.png'],
    ['an encoded absolute path', '%2Fx.png'],
    ['a folder', 'images/'],
    ['only a query', '?q=1'],
    ['the current folder', '.'],
  ])('is not a deck file when it is %s', (_label, reference) => {
    expect(resolveFileReference(reference)).toBeNull();
  });

  it('resolves against the folder of the file that holds the reference', () => {
    expect(resolveFileReference('a.png', 'css')).toBe('css/a.png');
    expect(resolveFileReference('../images/a.png', 'css')).toBe('images/a.png');
    expect(resolveFileReference('../../a.png', 'css')).toBeNull();
    expect(resolveFileReference('img/a.png', 'css/theme')).toBe('css/theme/img/a.png');
    expect(resolveFileReference('/a.png', 'css')).toBeNull();
  });
});

describe('folderOf', () => {
  it('is the part before the last slash, or the root', () => {
    expect(folderOf('css/site.css')).toBe('css');
    expect(folderOf('a/b/c.css')).toBe('a/b');
    expect(folderOf('site.css')).toBe('');
  });
});

describe('extractHtmlReferences', () => {
  it('reads a single-quoted src', () => {
    expect(extractHtmlReferences("<img src='images/a.svg' width='90%' />")).toEqual(['images/a.svg']);
  });

  it('reads a double-quoted and an unquoted src', () => {
    expect(extractHtmlReferences('<img src="a.png"><img src=b.png>')).toEqual(['a.png', 'b.png']);
  });

  it('ignores the case of the tag and attribute names', () => {
    expect(extractHtmlReferences('<IMG SRC="a.png"><Img Src=\'b.png\'>')).toEqual(['a.png', 'b.png']);
  });

  it('tolerates spaces around the equals sign and line breaks between attributes', () => {
    expect(extractHtmlReferences('<img\n  alt="x"\n  src = "a.png"\n/>')).toEqual(['a.png']);
  });

  it('keeps the value as written, spaces and percent-escapes included', () => {
    expect(extractHtmlReferences('<img src="my images/a%20b.png">')).toEqual(['my images/a%20b.png']);
  });

  it('decodes entities in the value', () => {
    expect(extractHtmlReferences('<img src="a&amp;b.png"><img src=\'c&#39;d.png\'>')).toEqual([
      'a&b.png',
      "c'd.png",
    ]);
  });

  it('is not misled by a > inside a quoted attribute', () => {
    expect(extractHtmlReferences('<img alt="a > b" src="a.png">')).toEqual(['a.png']);
  });

  it('is not misled by a src-like text in another attribute name or value', () => {
    expect(extractHtmlReferences('<img data-src="no.png" alt="src=no.png" srcset="no.png 2x">')).toEqual([]);
  });

  it('reads the src of other elements', () => {
    expect(extractHtmlReferences('<source src="a.png"><video src=b.png></video>')).toEqual(['a.png', 'b.png']);
  });

  it('reads href only on link and image', () => {
    expect(
      extractHtmlReferences(
        '<a href="no.png">x</a><link rel="stylesheet" href="site.css"><image xlink:href="a.png" href="b.png"/>',
      ),
    ).toEqual(['site.css', 'a.png', 'b.png']);
  });

  it('reads url() from a style attribute and from a style element', () => {
    expect(
      extractHtmlReferences(
        '<div style="background: url(\'bg.png\')">x</div><STYLE>p { background: url(p.png) }</STYLE><b>x</b>',
      ),
    ).toEqual(['bg.png', 'p.png']);
  });

  it('skips comments', () => {
    expect(extractHtmlReferences('<!-- <img src="no.png"> --><img src="a.png">')).toEqual(['a.png']);
  });

  it('skips text that only looks like a tag', () => {
    expect(extractHtmlReferences('1 < 2 and 3 <4 <img src="a.png"> x < y')).toEqual(['a.png']);
  });

  it('finds an element after a style element', () => {
    expect(extractHtmlReferences('<style>p{}</style><img src="a.png">')).toEqual(['a.png']);
  });

  it('skips the elements it is told to ignore, with their attributes and style body', () => {
    const html =
      '<style>p { background: url(s.png) }</style><VIDEO src="v.png" style="background:url(w.png)"></VIDEO>' +
      '<link href="l.png"><img src="a.png"><div style="background:url(b.png)">x</div>';

    expect(extractHtmlReferences(html, ['style', 'video', 'link'])).toEqual(['a.png', 'b.png']);
    expect(extractHtmlReferences(html)).toEqual(['s.png', 'v.png', 'w.png', 'l.png', 'a.png', 'b.png']);
  });

  it('returns nothing for plain text, an img with no src, and an unfinished tag', () => {
    expect(extractHtmlReferences('plain <b>text</b>')).toEqual([]);
    expect(extractHtmlReferences('<img alt="x">')).toEqual([]);
    expect(extractHtmlReferences('<img src="a.png')).toEqual([]);
    expect(extractHtmlReferences('<img src="a.png"')).toEqual([]);
    expect(extractHtmlReferences('<!-- never closed <img src="a.png">')).toEqual([]);
    expect(extractHtmlReferences('')).toEqual([]);
  });

  it('keeps repeats, leaving de-duplication to the caller', () => {
    expect(extractHtmlReferences('<img src="a.png"><img src="a.png">')).toEqual(['a.png', 'a.png']);
  });

  it('finishes on a long run of odd characters', () => {
    const hostile = `<img ${'= '.repeat(50000)}`;

    expect(extractHtmlReferences(hostile)).toEqual([]);
  });
});

describe('extractCssReferences', () => {
  it('reads url() with double quotes, single quotes and none', () => {
    expect(extractCssReferences('a{background:url("a.png")} b{background:url(\'b.png\')} c{background:url(c.png)}')).toEqual([
      'a.png',
      'b.png',
      'c.png',
    ]);
  });

  it('tolerates spaces inside the parentheses and any letter case', () => {
    expect(extractCssReferences("a{background:URL( 'a.png' )} b{background:Url(  b.png  )}")).toEqual([
      'a.png',
      'b.png',
    ]);
  });

  it('ignores @import, with url() or a bare string', () => {
    expect(
      extractCssReferences('@import url("other.css");\n@import "more.css";\n@import url(x.css) screen;\na{background:url(a.png)}'),
    ).toEqual(['a.png']);
  });

  it('ignores comments', () => {
    expect(extractCssReferences('/* url(no.png) */ a{background:url(a.png)}')).toEqual(['a.png']);
  });

  it('returns a data URI as written, for the resolver to refuse', () => {
    expect(extractCssReferences('a{background:url(data:image/png;base64,AAAA)}')).toEqual([
      'data:image/png;base64,AAAA',
    ]);
  });

  it('reads several in one rule and across rules', () => {
    expect(extractCssReferences('a{background:url(a.png),url(b.png)}\nb{cursor:url(c.png)}')).toEqual([
      'a.png',
      'b.png',
      'c.png',
    ]);
  });

  it('returns nothing for CSS with no url()', () => {
    expect(extractCssReferences('p{color:red}')).toEqual([]);
    expect(extractCssReferences('')).toEqual([]);
  });
});

describe('findMissingFiles', () => {
  const card = (question: string, answer: string) => ({ question, answer });

  it('finds a file referenced on either side of a card', () => {
    const cards = [card('<img src="q.png">', '<img src="a.png">')];

    expect(findMissingFiles(cards, [])).toEqual(['q.png', 'a.png']);
  });

  it('does not count a file that is present', () => {
    const files = [{ path: 'images/a.svg', bytes: bytesOf('<svg/>') }];

    expect(findMissingFiles([card('x', '<img src="images/a.svg">')], files)).toEqual([]);
  });

  it('counts a file once however many cards refer to it', () => {
    const cards = [card('<img src="a.png">', '<img src="./a.png">'), card('<img src="a.png?x">', 'y')];

    expect(findMissingFiles(cards, [])).toEqual(['a.png']);
  });

  it('matches paths case-sensitively', () => {
    const files = [{ path: 'images/a.svg', bytes: bytesOf('<svg/>') }];

    expect(findMissingFiles([card('x', '<img src="Images/a.svg">')], files)).toEqual(['Images/a.svg']);
  });

  it('matches a percent-encoded reference to the decoded path', () => {
    const files = [{ path: 'my images/a b.svg', bytes: bytesOf('<svg/>') }];

    expect(findMissingFiles([card('x', '<img src="my%20images/a%20b.svg">')], files)).toEqual([]);
  });

  it('does not count a reference that is not a deck file', () => {
    const cards = [
      card('<img src="https://example.com/a.png">', '<img src="data:image/png;base64,AA==">'),
      card('<img src="/abs.png">', '<img src="../up.png"><img src="#x">'),
    ];

    expect(findMissingFiles(cards, [])).toEqual([]);
  });

  it('counts a reference to a skipped type as missing, since it is not among the files', () => {
    expect(findMissingFiles([card('x', '<img src="anim.gif">')], [])).toEqual(['anim.gif']);
  });

  it('reads the url() of a CSS file against that file\u2019s folder', () => {
    const files = [
      { path: 'css/site.css', bytes: bytesOf('a{background:url(../images/bg.png)} b{background:url(missing.png)}') },
      { path: 'images/bg.png', bytes: PNG },
    ];

    expect(findMissingFiles([], files)).toEqual(['css/missing.png']);
  });

  it('counts a file missing from a card and from a CSS file once', () => {
    const files = [{ path: 'site.css', bytes: bytesOf('a{background:url(a.png)}') }];

    expect(findMissingFiles([card('x', '<img src="a.png">')], files)).toEqual(['a.png']);
  });

  it('ignores @import in a CSS file, and CSS in a file with another extension', () => {
    const files = [
      { path: 'site.css', bytes: bytesOf('@import url(other.css);') },
      { path: 'notes.svg', bytes: bytesOf('a{background:url(x.png)}') },
    ];

    expect(findMissingFiles([], files)).toEqual([]);
  });
});

describe('buildDeckPackage', () => {
  const deck: Deck = {
    id: 'd',
    name: 'Flags',
    description: 'Flags of the world',
    categoryId: 'default_history',
    sourceFileName: null,
    createdAt: 0,
    lastStudiedAt: null,
    cards: [
      {
        id: 'c0',
        question: 'Flag of <b>Italy</b>',
        answer: "<img src='images/it.svg' width='90%' />",
        okCount: 4,
        okeishCount: 3,
        notOkCount: 2,
        lastReviewedAt: 9,
      },
      {
        id: 'c1',
        question: 'Flag of France',
        answer: '<img src="images/fr.png"><br />Zażółć 😀',
        okCount: 0,
        okeishCount: 0,
        notOkCount: 0,
        lastReviewedAt: null,
      },
    ],
  };
  const category = DEFAULT_CATEGORIES.find(entry => entry.id === 'default_history') ?? null;
  const files: DeckFile[] = [
    { path: 'images/it.svg', bytes: bytesOf('<svg xmlns="http://www.w3.org/2000/svg"/>') },
    { path: 'images/fr.png', bytes: PNG },
    { path: 'css/site.css', bytes: bytesOf('img{border:1px solid}') },
  ];

  it('writes deck.json at the root and every file at its path', () => {
    const zip = buildDeckPackage(deck, category, files);

    const result = extractDeckPackage(zip);

    expect(DECK_PACKAGE_JSON_NAME).toBe('deck.json');
    expect(pathsOf(result.files)).toEqual(['images/it.svg', 'images/fr.png', 'css/site.css']);
  });

  it('re-imports with the deck, the files byte for byte, and nothing missing', () => {
    const zip = buildDeckPackage(deck, category, files);

    const result = readDeckPackage(zip);

    expect(result.deck).toEqual({
      title: 'Flags',
      description: 'Flags of the world',
      categoryRef: 'default_history',
      cards: [
        { question: 'Flag of <b>Italy</b>', answer: "<img src='images/it.svg' width='90%' />" },
        { question: 'Flag of France', answer: '<img src="images/fr.png"><br />Zażółć 😀' },
      ],
      skippedCards: 0,
    });
    expect(result.missingFileCount).toBe(0);
    expect(textOf(result.files[0].bytes)).toBe('<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect(Array.from(result.files[1].bytes)).toEqual(Array.from(PNG));
    expect(textOf(result.files[2].bytes)).toBe('img{border:1px solid}');
  });

  it('writes no progress and no identity', () => {
    const zip = buildDeckPackage(deck, category, files);

    const json = JSON.parse(extractDeckPackage(zip).deckJson);

    expect(Object.keys(json).sort()).toEqual(['cards', 'category', 'description', 'format', 'title', 'version']);
    expect(json.version).toBe(2);
    expect(Object.keys(json.cards[0])).toEqual(['question', 'answer']);
  });

  it('writes a package of a deck with no category and no files', () => {
    const result = readDeckPackage(buildDeckPackage(deck, null, []));

    expect(result.deck.categoryRef).toBeNull();
    expect(result.files).toEqual([]);
  });

  it('counts the files a re-import misses when one was left out', () => {
    const result = readDeckPackage(buildDeckPackage(deck, category, files.slice(1)));

    expect(result.missingFileCount).toBe(1);
  });

  it('writes the same bytes for the same deck and files', () => {
    expect(Array.from(buildDeckPackage(deck, category, files))).toEqual(
      Array.from(buildDeckPackage(deck, category, files)),
    );
  });

  it('refuses a file named deck.json, which would collide with the deck file', () => {
    expect(() => buildDeckPackage(deck, category, [{ path: 'deck.json', bytes: bytesOf('{}') }])).toThrow(Error);
  });

  it('writes a package that passes every default limit', () => {
    const zip = buildDeckPackage(deck, category, files);

    expect(zip.length).toBeLessThan(MAX_ZIP_BYTES);
    expect(codeOf(() => extractDeckPackage(zip))).toBeUndefined();
  });
});

// The Worker bundles communityPackage.ts and cannot import this module (it pulls in PapaParse), so
// the archive rules exist twice and these tests are what holds the copies together.
describe('the archive rules shared with communityPackage', () => {
  const NAMES = [
    'deck.json',
    'images/a.svg',
    'images/',
    'a b/ü.png',
    'café/été.png',
    '日本語/旗.svg',
    'emoji-😀.png',
    '.hidden',
    '..a/b..',
    'ab:c',
    '',
    '/',
    '/abs.png',
    'C:/x.png',
    'c:x.png',
    '../x.png',
    'a/../x.png',
    'a/./x.png',
    '.',
    '..',
    'a//b.png',
    'a/b//',
    'a\\b.png',
    'a\u0000.png',
    'a\u001f.png',
    'a\u007f.png',
    'a\u0080.png',
    'a\u0085.png',
    'a\u009f.png',
    'a\u00a0.png',
    'a\u00a1.png',
  ];

  it.each(NAMES)('judges the entry name %j the same way', name => {
    expect(isUnsafeEntryName(name)).toBe(!isSafeEntryName(name));
  });

  it('rejects the C1 control characters on both sides and keeps accented and CJK names', () => {
    expect(isUnsafeEntryName('a\u0085.png')).toBe(true);
    expect(isUnsafeEntryName('café/日本語.png')).toBe(false);
    expect(isSafeEntryName('café/日本語.png')).toBe(true);
  });

  it('keeps the entry limits that a shared package keeps from a deck package', () => {
    expect(SHARED_PACKAGE_LIMITS.maxEntries).toBe(DECK_PACKAGE_LIMITS.maxEntries);
    expect(SHARED_PACKAGE_LIMITS.maxTotalBytes).toBe(DECK_PACKAGE_LIMITS.maxTotalBytes);
    expect(SHARED_PACKAGE_LIMITS.maxEntryBytes).toBe(DECK_PACKAGE_LIMITS.maxEntryBytes);
    expect(SHARED_PACKAGE_LIMITS.maxSvgBytes).toBe(DECK_PACKAGE_LIMITS.maxSvgBytes);
  });

  it('only ever makes the zip and the deck file smaller for a shared package', () => {
    expect(SHARED_PACKAGE_LIMITS.maxZipBytes).toBeLessThanOrEqual(DECK_PACKAGE_LIMITS.maxZipBytes);
    expect(SHARED_PACKAGE_LIMITS.maxDeckFileBytes).toBeLessThanOrEqual(DECK_PACKAGE_LIMITS.maxJsonBytes);
  });

  it('keeps the same file extensions', () => {
    expect([...PACKAGE_FILE_EXTENSIONS]).toEqual([...DECK_FILE_EXTENSIONS]);
  });

  it('keeps the same paths, with the top-level folder stripped alike', () => {
    const layouts: ZipFile[][] = [
      [deckFile(), file('images/a.svg', '<svg/>'), file('site.css', 'p{}'), file('P.PNG', 'x')],
      [deckFile('flags/deck.json'), file('flags/images/a.svg', '<svg/>')],
      [
        deckFile(),
        file('images/', ''),
        file('.DS_Store', 'x'),
        file('images/.hidden.png', 'x'),
        file('__MACOSX/deck.json', 'x'),
        file('Thumbs.db', 'x'),
        file('font.ttf', 'x'),
        file('images/a.svg', '<svg/>'),
      ],
    ];

    for (const layout of layouts) {
      const zip = writeZip(layout);
      const community = inspectPackageArchive(zip);

      expect(community.ok).toBe(true);
      expect(community.ok && community.files.map(entry => entry.path)).toEqual([
        'deck.json',
        ...pathsOf(extractDeckPackage(zip).files),
      ]);
    }
  });

  it.each([
    ['a path climbing out', [deckFile(), file('a/../../x.svg', 'x')]],
    ['two deck files', [deckFile(), file('other.json', '{}')]],
    ['no deck file at the root', [file('sub/deck.json', '{}'), file('x.svg', 'x'), file('y/z.svg', 'x')]],
  ] as Array<[string, ZipFile[]]>)('refuses %s alike', (_label, layout) => {
    const zip = writeZip(layout);

    expect(codeOf(() => extractDeckPackage(zip))).toBeDefined();
    expect(inspectPackageArchive(zip).ok).toBe(false);
  });
});
