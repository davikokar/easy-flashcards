import { hashAuthor, serializeCommunityFile, toCommunityFile } from '../src/utils/communityDeck';
import type { CommunityDeckFile } from '../src/utils/communityDeck';
import {
  COMMUNITY_MANIFEST_FORMAT,
  MAX_SHARED_DECK_FILE_BYTES,
  MAX_SHARED_PACKAGE_BYTES,
  SHARED_PACKAGE_LIMITS,
  buildCommunityManifest,
  communityItemCardCount,
  inspectPackageArchive,
  isSafeEntryName,
  mergeCommunityItems,
  pairPackageListing,
  parseCommunityManifest,
  readPackageDeckJson,
  serializeCommunityManifest,
  sharedPackageLimitProblem,
  validatePackageDeckFile,
  validateSharedPackage,
} from '../src/utils/communityPackage';
import type { CommunityManifest } from '../src/utils/communityPackage';
import { parseDeckJson } from '../src/utils/deckImport';
import { writeZip } from '../src/utils/zipArchive';

const DECK_ID = '0b9f6d1c-5a3e-4f7b-8c2d-1e4a6b8c9d0e';
const OTHER_ID = '11111111-2222-4333-8444-555555555555';
const AUTHOR = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const AUTHOR_HASH = hashAuthor(AUTHOR);
const EXPECTED = { deckId: DECK_ID, authorHash: AUTHOR_HASH };

function bytesOf(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

function deckFile(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: 'easy-flashcards-deck',
    version: 2,
    deck_id: DECK_ID,
    author_hash: AUTHOR_HASH,
    title: 'Flags',
    description: 'Flags of the world',
    category: 'default_geography',
    cards: [{ question: "<img src='images/a.svg' width='90%' />", answer: 'Italy' }],
    ...extra,
  };
}

// Builds a zip in memory: `files` maps a path to its text.
function zipOf(files: Record<string, string>): Uint8Array {
  return writeZip(Object.entries(files).map(([path, text]) => ({ path, bytes: bytesOf(text) })));
}

function packageOf(json: unknown = deckFile(), others: Record<string, string> = { 'images/a.svg': '<svg/>' }) {
  return zipOf({ 'deck.json': JSON.stringify(json), ...others });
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

function withEncryptedEntry(zip: Uint8Array, index: number): Uint8Array {
  const patched = zip.slice();
  const at = centralHeaderOf(zip, index) + 8;
  // Bit 0 of the general-purpose flag marks encryption and writeZip never sets it, so adding 1 sets it.
  view(patched).setUint16(at, view(patched).getUint16(at, true) + 1, true);
  return patched;
}

function withCompressionMethod(zip: Uint8Array, index: number, method: number): Uint8Array {
  const patched = zip.slice();
  view(patched).setUint16(centralHeaderOf(zip, index) + 10, method, true);
  return patched;
}

// Overwrites an entry's compressed bytes with 0xff, which is not a deflate stream.
function withBrokenData(zip: Uint8Array, index: number): Uint8Array {
  const patched = zip.slice();
  const data = view(zip);
  const central = centralHeaderOf(zip, index);
  const header = data.getUint32(central + 42, true);
  const start = header + 30 + data.getUint16(header + 26, true) + data.getUint16(header + 28, true);
  patched.fill(0xff, start, start + data.getUint32(central + 20, true));
  return patched;
}

// Renames entries in both headers; `from` and `to` must be the same length.
function withRenamedEntry(zip: Uint8Array, from: string, to: string): Uint8Array {
  const patched = zip.slice();
  const find = Buffer.from(from);
  const replace = Buffer.from(to);
  const buffer = Buffer.from(patched.buffer, patched.byteOffset, patched.byteLength);
  let at = buffer.indexOf(find);
  while (at >= 0) {
    replace.copy(buffer, at);
    at = buffer.indexOf(find, at + find.length);
  }
  return patched;
}

function pathsOf(zip: Uint8Array): string[] {
  const result = inspectPackageArchive(zip);
  if (!result.ok) {
    throw new Error(`unexpected problem ${result.problem}`);
  }
  return result.files.map(file => file.path);
}

describe('isSafeEntryName', () => {
  it.each(['deck.json', 'images/a.svg', 'images/', 'a b/ü.png', '.hidden', '..a'])(
    'accepts %j',
    name => {
      expect(isSafeEntryName(name)).toBe(true);
    },
  );

  it.each([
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
    'a\\b.png',
    'a\u0000.png',
    'a\u0001.png',
    'a\u007f.png',
    'a\u0085.png',
    'a/b//',
  ])('rejects %j', name => {
    expect(isSafeEntryName(name)).toBe(false);
  });
});

describe('inspectPackageArchive', () => {
  it('accepts a deck file with its files and lists the kept paths', () => {
    const zip = packageOf(deckFile(), { 'images/a.svg': '<svg/>', 'style.css': 'p{}', 'p.PNG': 'x' });

    const result = inspectPackageArchive(zip);

    expect(result.ok && result.deckFile.path).toBe('deck.json');
    expect(pathsOf(zip)).toEqual(['deck.json', 'images/a.svg', 'style.css', 'p.PNG']);
  });

  it('strips one top-level folder', () => {
    const zip = zipOf({ 'flags/deck.json': '{}', 'flags/images/a.svg': '<svg/>' });

    expect(pathsOf(zip)).toEqual(['deck.json', 'images/a.svg']);
  });

  it('does not strip a folder when something else sits at the root', () => {
    const zip = zipOf({ 'deck.json': '{}', 'images/a.svg': '<svg/>', 'images/b.svg': '<svg/>' });

    expect(pathsOf(zip)).toEqual(['deck.json', 'images/a.svg', 'images/b.svg']);
  });

  it('skips directories, hidden files, __MACOSX and other types without rejecting the package', () => {
    const zip = zipOf({
      'deck.json': '{}',
      'images/': '',
      '.DS_Store': 'x',
      'images/.hidden.png': 'x',
      '__MACOSX/deck.json': 'x',
      'font.ttf': 'x',
      'anim.gif': 'x',
      'images/a.svg': '<svg/>',
    });

    expect(pathsOf(zip)).toEqual(['deck.json', 'images/a.svg']);
  });

  it('matches extensions ignoring case', () => {
    const zip = zipOf({ 'DECK.JSON': '{}', 'A.SvG': '<svg/>', 'B.JpEg': 'x' });

    expect(pathsOf(zip)).toEqual(['DECK.JSON', 'A.SvG', 'B.JpEg']);
  });

  it('rejects a zip over the shared cap before reading it', () => {
    const result = inspectPackageArchive(new Uint8Array(MAX_SHARED_PACKAGE_BYTES + 1));

    expect(result).toEqual({ ok: false, problem: 'zipTooLarge' });
  });

  it('accepts a zip exactly at the cap as far as its size goes', () => {
    const result = inspectPackageArchive(new Uint8Array(MAX_SHARED_PACKAGE_BYTES));

    expect(result).toEqual({ ok: false, problem: 'notAZip' });
  });

  it('rejects what is not a zip, and a zip it cannot read', () => {
    expect(inspectPackageArchive(bytesOf('{"title":"x"}'))).toEqual({ ok: false, problem: 'notAZip' });
    expect(inspectPackageArchive(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).toEqual({
      ok: false,
      problem: 'corrupt',
    });
  });

  it('rejects more entries than the limit, ignored ones included', () => {
    const files: Record<string, string> = { 'deck.json': '{}' };
    for (let i = 0; i < SHARED_PACKAGE_LIMITS.maxEntries; i++) {
      files[`.hidden/${i}.png`] = '';
    }

    expect(inspectPackageArchive(zipOf(files))).toEqual({ ok: false, problem: 'tooManyEntries' });
  });

  it.each([
    ['a parent folder', { 'deck.json': '{}', '../x.png': 'x' }],
    ['an absolute path', { 'deck.json': '{}', '/x.png': 'x' }],
    ['a drive prefix', { 'deck.json': '{}', 'C:x.png': 'x' }],
    ['a backslash', { 'deck.json': '{}', 'a\\x.png': 'x' }],
    ['a control character', { 'deck.json': '{}', 'a\u0001.png': 'x' }],
    ['an empty segment', { 'deck.json': '{}', 'a//x.png': 'x' }],
    ['an ignored entry', { 'deck.json': '{}', '__MACOSX/../x.png': 'x' }],
    ['a type that is not kept', { 'deck.json': '{}', '../x.exe': 'x' }],
  ])('rejects an unsafe path: %s', (_name, files) => {
    expect(inspectPackageArchive(zipOf(files))).toEqual({ ok: false, problem: 'unsafePath' });
  });

  it('rejects two entries with the same path', () => {
    const zip = withRenamedEntry(zipOf({ 'deck.json': '{}', 'b.png': 'x', 'a.png': 'x' }), 'b.png', 'a.png');

    expect(inspectPackageArchive(zip)).toEqual({ ok: false, problem: 'unsafePath' });
  });

  it('rejects an encrypted entry, even one that would be skipped', () => {
    const zip = zipOf({ 'deck.json': '{}', '.hidden': 'x' });

    expect(inspectPackageArchive(withEncryptedEntry(zip, 1))).toEqual({ ok: false, problem: 'encrypted' });
  });

  it('rejects a compression method it cannot read as corrupt', () => {
    const zip = zipOf({ 'deck.json': '{}', 'a.png': 'x' });

    expect(inspectPackageArchive(withCompressionMethod(zip, 1, 99))).toEqual({
      ok: false,
      problem: 'corrupt',
    });
  });

  it('rejects a package with no deck file', () => {
    expect(inspectPackageArchive(zipOf({ 'a.svg': '<svg/>' }))).toEqual({
      ok: false,
      problem: 'noDeckFile',
    });
    expect(inspectPackageArchive(zipOf({}))).toEqual({ ok: false, problem: 'noDeckFile' });
  });

  it('does not take a deck file that is not at the root', () => {
    const zip = zipOf({ 'a.png': 'x', 'data/deck.json': '{}' });

    expect(inspectPackageArchive(zip)).toEqual({ ok: false, problem: 'noDeckFile' });
  });

  it('rejects several JSON files, wherever they are', () => {
    expect(inspectPackageArchive(zipOf({ 'deck.json': '{}', 'other.json': '{}' }))).toEqual({
      ok: false,
      problem: 'severalDeckFiles',
    });
    expect(inspectPackageArchive(zipOf({ 'deck.json': '{}', 'data/x.json': '{}' }))).toEqual({
      ok: false,
      problem: 'severalDeckFiles',
    });
  });

  it('rejects a deck file over its cap by its declared size', () => {
    const zip = zipOf({ 'deck.json': ' '.repeat(MAX_SHARED_DECK_FILE_BYTES + 1) });

    expect(inspectPackageArchive(zip)).toEqual({ ok: false, problem: 'deckFileTooLarge' });
  });

  it('accepts a deck file exactly at its cap', () => {
    const zip = zipOf({ 'deck.json': ' '.repeat(MAX_SHARED_DECK_FILE_BYTES) });

    expect(inspectPackageArchive(zip).ok).toBe(true);
  });

  it('rejects an SVG over 1 MB although it is smaller zipped', () => {
    const zip = zipOf({ 'deck.json': '{}', 'big.svg': ' '.repeat(1024 * 1024 + 1) });

    expect(zip.length).toBeLessThan(MAX_SHARED_PACKAGE_BYTES);
    expect(inspectPackageArchive(zip)).toEqual({ ok: false, problem: 'entryTooLarge' });
  });

  it('rejects an entry and a total over the limits it is given', () => {
    const zip = zipOf({ 'deck.json': '{}', 'a.css': 'x'.repeat(100), 'b.css': 'x'.repeat(100) });

    expect(inspectPackageArchive(zip, { ...SHARED_PACKAGE_LIMITS, maxEntryBytes: 99 })).toEqual({
      ok: false,
      problem: 'entryTooLarge',
    });
    expect(inspectPackageArchive(zip, { ...SHARED_PACKAGE_LIMITS, maxTotalBytes: 201 })).toEqual({
      ok: false,
      problem: 'totalTooLarge',
    });
    expect(inspectPackageArchive(zip, { ...SHARED_PACKAGE_LIMITS, maxTotalBytes: 202 }).ok).toBe(true);
  });

  it('counts only the entries it keeps towards the total', () => {
    const zip = zipOf({ 'deck.json': '{}', 'big.exe': 'x'.repeat(500) });

    expect(inspectPackageArchive(zip, { ...SHARED_PACKAGE_LIMITS, maxTotalBytes: 10 }).ok).toBe(true);
  });

  it('lists the archive without inflating any entry', () => {
    const zip = withBrokenData(packageOf(deckFile(), { 'images/a.svg': '<svg/>' }), 1);

    expect(inspectPackageArchive(zip).ok).toBe(true);
  });
});

describe('sharedPackageLimitProblem', () => {
  it('names the cap that is exceeded and is null at and under both', () => {
    expect(sharedPackageLimitProblem(MAX_SHARED_PACKAGE_BYTES, MAX_SHARED_DECK_FILE_BYTES)).toBeNull();
    expect(sharedPackageLimitProblem(MAX_SHARED_PACKAGE_BYTES + 1, 10)).toBe('zipTooLarge');
    expect(sharedPackageLimitProblem(10, MAX_SHARED_DECK_FILE_BYTES + 1)).toBe('deckFileTooLarge');
  });

  it('holds the sizes ADR-0025 gives', () => {
    expect(MAX_SHARED_PACKAGE_BYTES).toBe(3145728);
    expect(MAX_SHARED_DECK_FILE_BYTES).toBe(400000);
  });
});

describe('readPackageDeckJson', () => {
  function readOf(zip: Uint8Array) {
    const archive = inspectPackageArchive(zip);
    if (!archive.ok) {
      throw new Error(`unexpected problem ${archive.problem}`);
    }
    return readPackageDeckJson(zip, archive.deckFile);
  }

  it('parses the deck file, dropping a byte order mark', () => {
    const zip = zipOf({ 'deck.json': `\uFEFF${JSON.stringify({ title: 'é' })}` });

    expect(readOf(zip)).toEqual({ ok: true, value: { title: 'é' } });
  });

  it('reports text that is not JSON', () => {
    expect(readOf(zipOf({ 'deck.json': '{"title":' }))).toEqual({ ok: false, problem: 'badJson' });
  });

  it('reports deflate data that is broken as corrupt', () => {
    const zip = withBrokenData(zipOf({ 'deck.json': JSON.stringify(deckFile()) }), 0);

    expect(readOf(zip)).toEqual({ ok: false, problem: 'corrupt' });
  });

  it('reports a declared size over the deck file cap', () => {
    const zip = zipOf({ 'deck.json': '{}' });
    const archive = inspectPackageArchive(zip);

    const result =
      archive.ok &&
      readPackageDeckJson(zip, archive.deckFile, { ...SHARED_PACKAGE_LIMITS, maxDeckFileBytes: 1 });

    expect(result).toEqual({ ok: false, problem: 'deckFileTooLarge' });
  });
});

describe('validatePackageDeckFile', () => {
  it('accepts a version 2 deck file that carries its deck id and author hash', () => {
    const result = validatePackageDeckFile(deckFile({ title: ' Flags ' }), EXPECTED);

    expect(result).toEqual({
      ok: true,
      content: {
        title: 'Flags',
        description: 'Flags of the world',
        category: 'default_geography',
        cards: [{ question: "<img src='images/a.svg' width='90%' />", answer: 'Italy' }],
      },
    });
  });

  it('tolerates a file with no format and no version', () => {
    const file = deckFile();
    delete file.format;
    delete file.version;

    expect(validatePackageDeckFile(file, EXPECTED).ok).toBe(true);
  });

  it('tolerates a format it does not know, with any version', () => {
    expect(validatePackageDeckFile(deckFile({ format: 'something-else', version: 99 }), EXPECTED).ok).toBe(true);
    expect(validatePackageDeckFile(deckFile({ format: 7, version: 'x' }), EXPECTED).ok).toBe(true);
  });

  it('refuses its own format at a newer version', () => {
    expect(validatePackageDeckFile(deckFile({ version: 3 }), EXPECTED)).toEqual({
      ok: false,
      problem: 'newerVersion',
    });
  });

  it('tolerates a file that carries no deck id and no author hash', () => {
    const file = deckFile();
    delete file.deck_id;
    delete file.author_hash;

    expect(validatePackageDeckFile(file, EXPECTED).ok).toBe(true);
  });

  it('compares the deck id ignoring case', () => {
    expect(validatePackageDeckFile(deckFile({ deck_id: DECK_ID.toUpperCase() }), EXPECTED).ok).toBe(true);
  });

  it.each([
    ['notAnObject', null],
    ['notAnObject', [deckFile()]],
    ['authorSecretPresent', deckFile({ author_uuid: AUTHOR })],
    ['badDeckId', deckFile({ deck_id: '../x' })],
    ['deckIdMismatch', deckFile({ deck_id: OTHER_ID })],
    ['badAuthorHash', deckFile({ author_hash: 'abc' })],
    ['authorMismatch', deckFile({ author_hash: hashAuthor(OTHER_ID) })],
    ['badTitle', deckFile({ title: ' ' })],
    ['badDescription', deckFile({ description: 5 })],
    ['badCategory', deckFile({ category: 5 })],
    ['noCards', deckFile({ cards: [] })],
    ['badCard', deckFile({ cards: [{ question: 'Q', answer: ' ' }] })],
  ])('rejects with %s', (problem, file) => {
    expect(validatePackageDeckFile(file, EXPECTED)).toEqual({ ok: false, problem });
  });
});

describe('validateSharedPackage', () => {
  it('accepts a package and reports the zip size for the manifest', () => {
    const zip = packageOf();

    const result = validateSharedPackage(zip, EXPECTED);

    expect(result.ok && result.size).toBe(zip.length);
    expect(result.ok && result.content.title).toBe('Flags');
    expect(result.ok && result.content.cards).toHaveLength(1);
  });

  it('accepts a deck file with no format, version, deck id or author hash', () => {
    const json = deckFile();
    delete json.format;
    delete json.version;
    delete json.deck_id;
    delete json.author_hash;

    expect(validateSharedPackage(packageOf(json), EXPECTED).ok).toBe(true);
  });

  it('inflates only the deck file: another entry may be damaged', () => {
    const zip = withBrokenData(packageOf(deckFile(), { 'images/a.svg': '<svg/>' }), 1);

    expect(validateSharedPackage(zip, EXPECTED).ok).toBe(true);
  });

  it('does not look inside SVG or CSS', () => {
    const zip = packageOf(deckFile(), {
      'images/a.svg': '<svg><script>alert(1)</script></svg>',
      'style.css': '@import url(http://example.com/x.css);',
    });

    expect(validateSharedPackage(zip, EXPECTED).ok).toBe(true);
  });

  it('refuses a deck file that carries the author secret', () => {
    const zip = packageOf(deckFile({ author_uuid: AUTHOR }));

    expect(validateSharedPackage(zip, EXPECTED)).toEqual({ ok: false, problem: 'authorSecretPresent' });
  });

  it('refuses a deck file of another deck or author', () => {
    expect(validateSharedPackage(packageOf(deckFile({ deck_id: OTHER_ID })), EXPECTED)).toEqual({
      ok: false,
      problem: 'deckIdMismatch',
    });
    expect(validateSharedPackage(packageOf(deckFile()), { ...EXPECTED, authorHash: hashAuthor(OTHER_ID) })).toEqual({
      ok: false,
      problem: 'authorMismatch',
    });
  });

  it('passes archive and parse problems on', () => {
    expect(validateSharedPackage(new Uint8Array(MAX_SHARED_PACKAGE_BYTES + 1), EXPECTED)).toEqual({
      ok: false,
      problem: 'zipTooLarge',
    });
    expect(validateSharedPackage(zipOf({ 'a.svg': '<svg/>' }), EXPECTED)).toEqual({
      ok: false,
      problem: 'noDeckFile',
    });
    expect(validateSharedPackage(zipOf({ 'deck.json': '[' }), EXPECTED)).toEqual({
      ok: false,
      problem: 'badJson',
    });
    expect(validateSharedPackage(packageOf(deckFile({ cards: [] })), EXPECTED)).toEqual({
      ok: false,
      problem: 'noCards',
    });
  });

  it('keeps a deck file written by the app importable from disk', () => {
    const payload = {
      deck_id: DECK_ID,
      author_uuid: AUTHOR,
      title: 'Flags',
      description: 'About',
      category: 'default_geography',
      cards: [{ question: 'Q', answer: 'A' }],
    };
    const text = serializeCommunityFile(toCommunityFile(payload));

    const parsed = parseDeckJson(text);
    const shared = validateSharedPackage(zipOf({ 'deck.json': text }), EXPECTED);

    expect(parsed.title).toBe('Flags');
    expect(parsed.categoryRef).toBe('default_geography');
    expect(parsed.cards).toEqual([{ question: 'Q', answer: 'A' }]);
    expect(shared.ok).toBe(true);
    expect(text).not.toContain(AUTHOR);
  });
});

function manifest(id: string, title: string, category: string | null = null): CommunityManifest {
  return {
    format: 'easy-flashcards-package',
    version: 1,
    deck_id: id,
    author_hash: AUTHOR_HASH,
    title,
    description: '',
    category,
    card_count: 3,
    size: 1234,
  };
}

function listedDeckFile(id: string, title: string, category: string | null = null): CommunityDeckFile {
  return {
    deck_id: id,
    author_hash: AUTHOR_HASH,
    title,
    description: '',
    category,
    cards: [{ question: 'q', answer: 'a' }],
  };
}

function listedManifest(id: string, title: string, category: string | null = null) {
  return { manifest: manifest(id, title, category), zipUrl: `https://raw/${id}.zip` };
}

describe('the manifest', () => {
  const content = {
    title: 'Flags',
    description: 'About',
    category: 'default_geography',
    cards: [
      { question: 'Q', answer: 'A' },
      { question: 'Q2', answer: 'A2' },
    ],
  };

  it('is built from the validated content', () => {
    expect(buildCommunityManifest({ deckId: DECK_ID, authorHash: AUTHOR_HASH, content, size: 999 })).toEqual({
      format: COMMUNITY_MANIFEST_FORMAT,
      version: 1,
      deck_id: DECK_ID,
      author_hash: AUTHOR_HASH,
      title: 'Flags',
      description: 'About',
      category: 'default_geography',
      card_count: 2,
      size: 999,
    });
  });

  it('round-trips through serialisation and parsing', () => {
    const built = buildCommunityManifest({ deckId: DECK_ID, authorHash: AUTHOR_HASH, content, size: 999 });

    expect(parseCommunityManifest(JSON.parse(serializeCommunityManifest(built)))).toEqual(built);
  });

  it('never carries the author secret', () => {
    const built = buildCommunityManifest({ deckId: DECK_ID, authorHash: AUTHOR_HASH, content, size: 1 });

    expect(serializeCommunityManifest(built)).not.toContain(AUTHOR);
  });

  it('parses a manifest with no format and no version', () => {
    const old: Record<string, unknown> = { ...manifest(DECK_ID, 'Flags') };
    delete old.format;
    delete old.version;

    const parsed = parseCommunityManifest(old);

    expect(parsed).toEqual({ ...manifest(DECK_ID, 'Flags'), format: undefined, version: undefined });
    expect(parsed && 'format' in parsed).toBe(false);
  });

  it('tolerates an unknown format and a newer version of another format', () => {
    expect(parseCommunityManifest({ ...manifest(DECK_ID, 'Flags'), format: 'x', version: 9 })).not.toBeNull();
  });

  it('refuses its own format at a newer version', () => {
    expect(parseCommunityManifest({ ...manifest(DECK_ID, 'Flags'), version: 2 })).toBeNull();
  });

  it('normalises ids and text and reads missing figures as zero', () => {
    const parsed = parseCommunityManifest({
      deck_id: DECK_ID.toUpperCase(),
      author_hash: AUTHOR_HASH,
      title: ' Flags ',
      category: ' ',
      card_count: 'many',
      size: -5,
    });

    expect(parsed).toEqual({
      deck_id: DECK_ID,
      author_hash: AUTHOR_HASH,
      title: 'Flags',
      description: '',
      category: null,
      card_count: 0,
      size: 0,
    });
  });

  it.each([
    ['null', null],
    ['an array', [manifest(DECK_ID, 'x')]],
    ['no deck id', { ...manifest(DECK_ID, 'x'), deck_id: undefined }],
    ['a deck id that is not a uuid', { ...manifest(DECK_ID, 'x'), deck_id: '../x' }],
    ['no author hash', { ...manifest(DECK_ID, 'x'), author_hash: undefined }],
    ['an author hash that is not a hash', { ...manifest(DECK_ID, 'x'), author_hash: 'abc' }],
    ['a blank title', { ...manifest(DECK_ID, ' ') }],
    ['a title that is not text', { ...manifest(DECK_ID, 'x'), title: 3 }],
  ])('refuses %s', (_name, value) => {
    expect(parseCommunityManifest(value)).toBeNull();
  });
});

describe('pairPackageListing', () => {
  function listed(name: string) {
    return { name, downloadUrl: `https://raw/${name}` };
  }

  it('lists a manifest only when its zip is in the same listing', () => {
    const entries = [
      listed(`${DECK_ID}.json`),
      listed(`${DECK_ID}.zip`),
      listed(`${OTHER_ID}.json`),
    ];

    expect(pairPackageListing(entries)).toEqual([
      {
        deckId: DECK_ID,
        manifestUrl: `https://raw/${DECK_ID}.json`,
        zipUrl: `https://raw/${DECK_ID}.zip`,
      },
    ]);
  });

  it('does not list a zip that has no manifest', () => {
    expect(pairPackageListing([listed(`${DECK_ID}.zip`)])).toEqual([]);
  });

  it('skips names that are not a uuid, and keeps the listing order', () => {
    const entries = [
      listed('README.md'),
      listed('notes.json'),
      listed('notes.zip'),
      listed(`${OTHER_ID}.zip`),
      listed(`${OTHER_ID}.json`),
      listed(`${DECK_ID.toUpperCase()}.json`),
      listed(`${DECK_ID}.zip`),
    ];

    expect(pairPackageListing(entries).map(entry => entry.deckId)).toEqual([OTHER_ID, DECK_ID]);
  });

  it('returns nothing for an empty listing', () => {
    expect(pairPackageListing([])).toEqual([]);
  });
});

describe('mergeCommunityItems', () => {
  it('keeps a JSON deck in today\'s shape with its kind', () => {
    const items = mergeCommunityItems([listedDeckFile(DECK_ID, 'Flags', 'default_geography')], []);

    expect(items).toEqual([{ ...listedDeckFile(DECK_ID, 'Flags', 'default_geography'), kind: 'json' }]);
  });

  it('makes a package item from its manifest, with its size and zip url', () => {
    const items = mergeCommunityItems([], [listedManifest(DECK_ID, 'Flags')]);

    expect(items).toEqual([
      { ...manifest(DECK_ID, 'Flags'), kind: 'package', downloadUrl: `https://raw/${DECK_ID}.zip` },
    ]);
    expect(items[0].kind === 'package' && items[0].size).toBe(1234);
  });

  it('orders both kinds together by title', () => {
    const items = mergeCommunityItems(
      [listedDeckFile(DECK_ID, 'Birds')],
      [listedManifest(OTHER_ID, 'Animals'), listedManifest('22222222-2222-4333-8444-555555555555', 'Cars')],
    );

    expect(items.map(item => [item.kind, item.title])).toEqual([
      ['package', 'Animals'],
      ['json', 'Birds'],
      ['package', 'Cars'],
    ]);
  });

  it('lets the package win when one deck id is in both listings, whatever the order', () => {
    const files = [listedDeckFile(DECK_ID, 'As deck'), listedDeckFile(OTHER_ID, 'Other')];
    const manifests = [listedManifest(DECK_ID, 'As package')];

    const items = mergeCommunityItems(files, manifests);
    const reversed = mergeCommunityItems([...files].reverse(), manifests);

    expect(items.map(item => [item.deck_id, item.kind, item.title])).toEqual([
      [DECK_ID, 'package', 'As package'],
      [OTHER_ID, 'json', 'Other'],
    ]);
    expect(reversed).toEqual(items);
  });

  it('keeps the first of a deck id repeated within one listing', () => {
    const items = mergeCommunityItems([listedDeckFile(DECK_ID, 'First'), listedDeckFile(DECK_ID, 'Second')], []);

    expect(items.map(item => item.title)).toEqual(['First']);
  });

  it('is empty for two empty listings', () => {
    expect(mergeCommunityItems([], [])).toEqual([]);
  });
});

describe('communityItemCardCount', () => {
  it('counts a JSON deck\'s cards and reads a package\'s count from its manifest', () => {
    const twoCards = { ...listedDeckFile(DECK_ID, 'T'), cards: [{ question: 'q', answer: 'a' }, { question: 'q2', answer: 'a2' }] };
    const [json] = mergeCommunityItems([twoCards], []);
    const [pack] = mergeCommunityItems([], [{ manifest: { ...manifest(OTHER_ID, 'P'), card_count: 271 }, zipUrl: 'u' }]);

    expect(communityItemCardCount(json)).toBe(2);
    expect(communityItemCardCount(pack)).toBe(271);
  });
});
