import { publishDeck } from '../worker/src/publish';
import type { StoredFile } from '../worker/src/publish';
import { MAX_PACKAGE_REQUEST_BYTES, publishPackage } from '../worker/src/publishPackage';
import type { PackageStore } from '../worker/src/publishPackage';
import { hashAuthor } from '../src/utils/communityDeck';
import {
  MAX_SHARED_DECK_FILE_BYTES,
  MAX_SHARED_PACKAGE_BYTES,
  parseCommunityManifest,
} from '../src/utils/communityPackage';
import { writeZip } from '../src/utils/zipArchive';

const DECK_ID = '0b9f6d1c-5a3e-4f7b-8c2d-1e4a6b8c9d0e';
const AUTHOR = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const OTHER = '11111111-2222-4333-8444-555555555555';
const AUTHOR_HASH = hashAuthor(AUTHOR);
const ZIP_PATH = `packages/${DECK_ID}.zip`;
const MANIFEST_PATH = `packages/${DECK_ID}.json`;
const DECK_PATH = `decks/${DECK_ID}.json`;
const REQUEST = { deckId: DECK_ID, authorUuid: AUTHOR };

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

function zipOf(files: Record<string, string>): Uint8Array {
  return writeZip(Object.entries(files).map(([path, text]) => ({ path, bytes: bytesOf(text) })));
}

function packageOf(json: unknown = deckFile(), others: Record<string, string> = { 'images/a.svg': '<svg/>' }) {
  return zipOf({ 'deck.json': JSON.stringify(json), ...others });
}

type Write = { op: 'text' | 'bytes'; path: string; sha: string | undefined; message: string };
type Stored = { sha: string; data: string | Uint8Array };

// Like GitHub: a write needs the existing file's sha, and none for a new file, or it conflicts.
function memoryStore(seed: Record<string, string> = {}) {
  const files = new Map<string, Stored>();
  const writes: Write[] = [];
  const failures = new Set<string>();
  let version = 0;
  const put = (op: Write['op'], path: string, data: string | Uint8Array, sha: string | undefined, message: string) => {
    if (failures.delete(path)) {
      throw new Error('GitHub is down');
    }
    if (sha !== files.get(path)?.sha) {
      return 'conflict' as const;
    }
    version += 1;
    files.set(path, { sha: `sha-${version}`, data });
    writes.push({ op, path, sha, message });
    return 'ok' as const;
  };
  Object.entries(seed).forEach(([path, text]) => files.set(path, { sha: `seed-${path}`, data: text }));

  const store: PackageStore = {
    async read(path): Promise<StoredFile | null> {
      const file = files.get(path);
      return file && typeof file.data === 'string' ? { sha: file.sha, text: file.data } : null;
    },
    async sha(path) {
      return files.get(path)?.sha ?? null;
    },
    async write(path, text, sha, message) {
      return put('text', path, text, sha, message);
    },
    async writeBytes(path, bytes, sha, message) {
      return put('bytes', path, bytes, sha, message);
    },
  };
  return { store, files, writes, failNextWriteOf: (path: string) => failures.add(path) };
}

function storedManifest(files: Map<string, Stored>) {
  return parseCommunityManifest(JSON.parse(files.get(MANIFEST_PATH)?.data as string));
}

describe('publishPackage', () => {
  it('creates the zip and then its manifest, which holds the author hash and never the secret', async () => {
    const zip = packageOf();
    const { store, writes, files } = memoryStore();

    const result = await publishPackage(REQUEST, zip, store);

    expect(result).toEqual({ status: 200, body: { ok: true, created: true } });
    expect(writes.map(write => [write.op, write.path, write.sha])).toEqual([
      ['bytes', ZIP_PATH, undefined],
      ['text', MANIFEST_PATH, undefined],
    ]);
    expect(files.get(ZIP_PATH)?.data).toBe(zip);
    expect(storedManifest(files)).toEqual({
      format: 'easy-flashcards-package',
      version: 1,
      deck_id: DECK_ID,
      author_hash: AUTHOR_HASH,
      title: 'Flags',
      description: 'Flags of the world',
      category: 'default_geography',
      card_count: 1,
      size: zip.length,
    });
  });

  it('lets the author update it, passing both existing shas', async () => {
    const { store, writes, files } = memoryStore();
    await publishPackage(REQUEST, packageOf(), store);
    const zipSha = files.get(ZIP_PATH)?.sha;
    const manifestSha = files.get(MANIFEST_PATH)?.sha;

    const result = await publishPackage(REQUEST, packageOf(deckFile({ title: 'Flags 2' })), store);

    expect(result).toEqual({ status: 200, body: { ok: true, created: false } });
    expect(writes.slice(2).map(write => [write.path, write.sha])).toEqual([
      [ZIP_PATH, zipSha],
      [MANIFEST_PATH, manifestSha],
    ]);
    expect(storedManifest(files)?.title).toBe('Flags 2');
  });

  it('answers 403 to another author and writes nothing', async () => {
    const { store, writes } = memoryStore();
    await publishPackage(REQUEST, packageOf(), store);

    const result = await publishPackage(
      { deckId: DECK_ID, authorUuid: OTHER },
      packageOf(deckFile({ author_hash: undefined, title: 'Hijacked' })),
      store,
    );

    expect(result).toEqual({ status: 403, body: { error: 'not_owner' } });
    expect(writes).toHaveLength(2);
  });

  it('is not fooled by the case of the ids', async () => {
    const { store } = memoryStore();
    await publishPackage(REQUEST, packageOf(), store);

    const result = await publishPackage(
      { deckId: DECK_ID.toUpperCase(), authorUuid: AUTHOR.toUpperCase() },
      packageOf(),
      store,
    );

    expect(result).toEqual({ status: 200, body: { ok: true, created: false } });
  });

  it('answers 409 kind_mismatch when the id is already a deck without files', async () => {
    const { store, writes } = memoryStore({ [DECK_PATH]: '{}' });

    const result = await publishPackage(REQUEST, packageOf(), store);

    expect(result).toEqual({ status: 409, body: { error: 'kind_mismatch' } });
    expect(writes).toHaveLength(0);
  });

  it('refuses to overwrite a manifest it cannot read', async () => {
    const { store, writes } = memoryStore({ [MANIFEST_PATH]: 'not json' });

    const result = await publishPackage(REQUEST, packageOf(), store);

    expect(result).toEqual({ status: 409, body: { error: 'existing_file_unreadable' } });
    expect(writes).toHaveLength(0);
  });

  it('reports a conflict on the zip and does not write the manifest', async () => {
    const { store, writes, files } = memoryStore();
    files.set(ZIP_PATH, { sha: 'someone-else', data: new Uint8Array(1) });
    const raced: PackageStore = { ...store, sha: async () => null };

    const result = await publishPackage(REQUEST, packageOf(), raced);

    expect(result).toEqual({ status: 409, body: { error: 'conflict' } });
    expect(writes).toHaveLength(0);
  });

  it('rejects an id or a secret that is not a uuid', async () => {
    const { store, writes } = memoryStore();

    expect(await publishPackage({ deckId: '../x', authorUuid: AUTHOR }, packageOf(), store)).toEqual({
      status: 400,
      body: { error: 'badDeckId' },
    });
    expect(await publishPackage({ deckId: DECK_ID, authorUuid: '' }, packageOf(), store)).toEqual({
      status: 400,
      body: { error: 'badAuthorUuid' },
    });
    expect(writes).toHaveLength(0);
  });

  describe('the archive', () => {
    it('answers 413 above the shared cap', async () => {
      const { store, writes } = memoryStore();

      const result = await publishPackage(REQUEST, new Uint8Array(MAX_SHARED_PACKAGE_BYTES + 1), store);

      expect(result).toEqual({ status: 413, body: { error: 'too_large' } });
      expect(writes).toHaveLength(0);
    });

    it('answers 413 when the deck file is over its cap', async () => {
      const { store, writes } = memoryStore();
      const json = deckFile({ padding: 'x'.repeat(MAX_SHARED_DECK_FILE_BYTES + 1) });

      const result = await publishPackage(REQUEST, packageOf(json), store);

      expect(result).toEqual({ status: 413, body: { error: 'too_large' } });
      expect(writes).toHaveLength(0);
    });

    it('allows a request body somewhat above the zip cap for the multipart envelope', () => {
      expect(MAX_PACKAGE_REQUEST_BYTES).toBeGreaterThan(MAX_SHARED_PACKAGE_BYTES);
    });

    it('answers 400 unsafePath for a path that climbs out of the package', async () => {
      const { store, writes } = memoryStore();
      const zip = zipOf({ 'deck.json': JSON.stringify(deckFile()), '../evil.svg': '<svg/>' });

      const result = await publishPackage(REQUEST, zip, store);

      expect(result).toEqual({ status: 400, body: { error: 'unsafePath' } });
      expect(writes).toHaveLength(0);
    });

    it('answers 400 noDeckFile when the only json is not at the root', async () => {
      const { store } = memoryStore();
      const zip = zipOf({ 'a/b/deck.json': JSON.stringify(deckFile()) });

      const result = await publishPackage(REQUEST, zip, store);

      expect(result).toEqual({ status: 400, body: { error: 'noDeckFile' } });
    });

    it('answers 400 noDeckFile when the deck file has another extension', async () => {
      const { store } = memoryStore();
      const zip = zipOf({ 'deck.txt': JSON.stringify(deckFile()), 'images/a.svg': '<svg/>' });

      const result = await publishPackage(REQUEST, zip, store);

      expect(result).toEqual({ status: 400, body: { error: 'noDeckFile' } });
    });

    it('answers 400 notAZip for bytes that are not an archive', async () => {
      const { store } = memoryStore();

      const result = await publishPackage(REQUEST, bytesOf('hello'), store);

      expect(result).toEqual({ status: 400, body: { error: 'notAZip' } });
    });

    it('still accepts a package that carries files of types it does not keep', async () => {
      const { store } = memoryStore();

      const result = await publishPackage(REQUEST, packageOf(deckFile(), { 'notes.txt': 'hi', 'run.exe': 'x' }), store);

      expect(result.status).toBe(200);
    });
  });

  describe('the deck file', () => {
    it('answers 400 authorMismatch for an author_hash that is not the requester', async () => {
      const { store, writes } = memoryStore();

      const result = await publishPackage(REQUEST, packageOf(deckFile({ author_hash: hashAuthor(OTHER) })), store);

      expect(result).toEqual({ status: 400, body: { error: 'authorMismatch' } });
      expect(writes).toHaveLength(0);
    });

    it('answers 400 deckIdMismatch for a deck_id that is not the requested one', async () => {
      const { store } = memoryStore();

      const result = await publishPackage(REQUEST, packageOf(deckFile({ deck_id: OTHER })), store);

      expect(result).toEqual({ status: 400, body: { error: 'deckIdMismatch' } });
    });

    it('tolerates a missing format and version, and a missing deck_id and author_hash', async () => {
      const { store } = memoryStore();
      const bare = { title: 'Old', cards: [{ question: 'a', answer: 'b' }] };

      const result = await publishPackage(REQUEST, packageOf(bare), store);

      expect(result).toEqual({ status: 200, body: { ok: true, created: true } });
    });

    it('refuses a deck file that carries author_uuid, writing nothing', async () => {
      const { store, writes } = memoryStore();

      const result = await publishPackage(REQUEST, packageOf(deckFile({ author_uuid: AUTHOR })), store);

      expect(result).toEqual({ status: 400, body: { error: 'authorSecretPresent' } });
      expect(writes).toHaveLength(0);
    });

    it('answers 400 for a deck without usable cards', async () => {
      const { store } = memoryStore();

      const result = await publishPackage(REQUEST, packageOf(deckFile({ cards: [] })), store);

      expect(result).toEqual({ status: 400, body: { error: 'noCards' } });
    });
  });

  it('never writes the author secret: not in a path, a message, the manifest, or the result', async () => {
    const { store, writes, files } = memoryStore();

    const result = await publishPackage(REQUEST, packageOf(), store);
    await publishPackage(REQUEST, packageOf(deckFile({ title: 'Again' })), store);

    const everything = JSON.stringify({ result, writes: writes.map(({ op, path, message }) => ({ op, path, message })) });
    expect(everything).not.toContain(AUTHOR);
    expect(files.get(MANIFEST_PATH)?.data).not.toContain(AUTHOR);
    expect(files.get(MANIFEST_PATH)?.data).toContain(AUTHOR_HASH);
  });

  describe('a failure between the two writes', () => {
    it('leaves an invisible zip on create, and a retry writes the manifest', async () => {
      const { store, files, writes, failNextWriteOf } = memoryStore();
      failNextWriteOf(MANIFEST_PATH);

      await expect(publishPackage(REQUEST, packageOf(), store)).rejects.toThrow('GitHub is down');
      expect(files.has(ZIP_PATH)).toBe(true);
      expect(files.has(MANIFEST_PATH)).toBe(false);
      const zipSha = files.get(ZIP_PATH)?.sha;

      const retry = await publishPackage(REQUEST, packageOf(), store);

      expect(retry).toEqual({ status: 200, body: { ok: true, created: true } });
      expect(writes[1].path).toBe(ZIP_PATH);
      expect(writes[1].sha).toBe(zipSha);
      expect(storedManifest(files)?.title).toBe('Flags');
    });

    it('leaves a stale manifest on update, and a retry brings it up to date', async () => {
      const { store, files, failNextWriteOf } = memoryStore();
      await publishPackage(REQUEST, packageOf(), store);
      failNextWriteOf(MANIFEST_PATH);
      const newer = packageOf(deckFile({ title: 'Flags 2' }));

      await expect(publishPackage(REQUEST, newer, store)).rejects.toThrow('GitHub is down');
      expect(files.get(ZIP_PATH)?.data).toBe(newer);
      expect(storedManifest(files)?.title).toBe('Flags');

      const retry = await publishPackage(REQUEST, newer, store);

      expect(retry).toEqual({ status: 200, body: { ok: true, created: false } });
      expect(storedManifest(files)?.title).toBe('Flags 2');
      expect(storedManifest(files)?.size).toBe(newer.length);
    });
  });
});

describe('publishDeck beside the package publisher', () => {
  it('still writes decks/<id>.json with format and version, through the same store', async () => {
    const { store, writes, files } = memoryStore();
    const body = JSON.stringify({
      deck_id: DECK_ID,
      author_uuid: AUTHOR,
      title: 'German',
      description: '',
      category: null,
      cards: [{ question: 'Haus', answer: 'house' }],
    });

    const result = await publishDeck(body, store);

    expect(result).toEqual({ status: 200, body: { ok: true, created: true } });
    expect(writes.map(write => [write.op, write.path])).toEqual([['text', DECK_PATH]]);
    const written = JSON.parse(files.get(DECK_PATH)?.data as string);
    expect(written).toMatchObject({ format: 'easy-flashcards-deck', version: 2, author_hash: AUTHOR_HASH });
    expect(JSON.stringify(written)).not.toContain(AUTHOR);
  });
});
