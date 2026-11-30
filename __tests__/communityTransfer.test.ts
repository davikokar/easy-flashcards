import { englishT } from '../src/locales';
import { hashAuthor } from '../src/utils/communityDeck';
import { MAX_SHARED_PACKAGE_BYTES } from '../src/utils/communityPackage';
import {
  CommunityError,
  buildSharedPackage,
  downloadSizeErrorCode,
  downloadSizeProblem,
  keepsCommunityId,
  publishErrorCode,
  readCommunityPackage,
  sharedPackageProblem,
} from '../src/utils/communityTransfer';
import { DeckImportError } from '../src/utils/deckImport';
import { formatFileSize } from '../src/utils/fileSize';
import { writeZip } from '../src/utils/zipArchive';

const DECK_ID = '0b9f6d1c-5a3e-4f7b-8c2d-1e4a6b8c9d0e';
const OTHER_ID = '11111111-2222-4333-8444-555555555555';
const AUTHOR = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const AUTHOR_HASH = hashAuthor(AUTHOR);
const EXPECTED = { deckId: DECK_ID, authorHash: AUTHOR_HASH };

const content = {
  title: 'Flags',
  description: 'Flags of the world',
  category: 'default_geography',
  cards: [{ question: "<img src='images/a.svg' />", answer: 'Italy' }],
};
const files = [{ path: 'images/a.svg', bytes: new Uint8Array([60, 115, 118, 103, 47, 62]) }];

function sharedZip() {
  return buildSharedPackage({ deckId: DECK_ID, authorHash: AUTHOR_HASH, content, files });
}

function bytesOf(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

function zipWithDeck(json: unknown): Uint8Array {
  return writeZip([{ path: 'deck.json', bytes: bytesOf(JSON.stringify(json)) }, ...files]);
}

describe('publishErrorCode', () => {
  it('maps the Worker answers to the catalogue codes', () => {
    expect(publishErrorCode(403, 'not_owner')).toBe('notOwner');
    expect(publishErrorCode(409, 'kind_mismatch')).toBe('kindMismatch');
    expect(publishErrorCode(413, null)).toBe('tooLarge');
    expect(publishErrorCode(400, 'too_large')).toBe('tooLarge');
    expect(publishErrorCode(400, 'invalid')).toBe('invalid');
    expect(publishErrorCode(422, null)).toBe('invalid');
    expect(publishErrorCode(500, null)).toBe('server');
  });

  it('does not take any other 409 for a kind mismatch', () => {
    expect(publishErrorCode(409, 'conflict')).toBe('server');
  });
});

describe('buildSharedPackage and sharedPackageProblem', () => {
  it('builds a zip the Worker would accept', () => {
    const { zip, deckFileBytes } = sharedZip();
    expect(deckFileBytes).toBeGreaterThan(0);
    expect(sharedPackageProblem(zip, deckFileBytes, EXPECTED)).toBeNull();
  });

  it('holds the author hash and never the secret', () => {
    const { zip } = sharedZip();
    expect(Buffer.from(zip).includes(Buffer.from(AUTHOR))).toBe(false);
  });

  it('reports a package over the shared cap as too large', () => {
    const { zip, deckFileBytes } = sharedZip();
    expect(sharedPackageProblem(zip, 400001, EXPECTED)).toBe('tooLarge');
    expect(sharedPackageProblem(new Uint8Array(MAX_SHARED_PACKAGE_BYTES + 1), deckFileBytes, EXPECTED)).toBe(
      'tooLarge',
    );
  });

  it('reports a package that fails the Worker checks as invalid', () => {
    const { zip, deckFileBytes } = sharedZip();
    expect(sharedPackageProblem(zip, deckFileBytes, { deckId: OTHER_ID, authorHash: AUTHOR_HASH })).toBe(
      'invalid',
    );
  });
});

describe('downloadSizeProblem', () => {
  it('accepts the listed size', () => {
    expect(downloadSizeProblem(1000, 1000, MAX_SHARED_PACKAGE_BYTES, true)).toBeNull();
  });

  it('stops a download over the cap', () => {
    expect(downloadSizeProblem(MAX_SHARED_PACKAGE_BYTES + 1, 0, MAX_SHARED_PACKAGE_BYTES, false)).toBe(
      'tooLarge',
    );
  });

  it('stops a download over the listed size, and one that ends short of it', () => {
    expect(downloadSizeProblem(1001, 1000, MAX_SHARED_PACKAGE_BYTES, false)).toBe('sizeMismatch');
    expect(downloadSizeProblem(999, 1000, MAX_SHARED_PACKAGE_BYTES, false)).toBeNull();
    expect(downloadSizeProblem(999, 1000, MAX_SHARED_PACKAGE_BYTES, true)).toBe('sizeMismatch');
  });

  it('applies only the cap when the listing gave no size', () => {
    expect(downloadSizeProblem(5000, 0, MAX_SHARED_PACKAGE_BYTES, true)).toBeNull();
  });

  it('says too large for a download over the cap even when the listing gave a smaller size', () => {
    expect(
      downloadSizeProblem(MAX_SHARED_PACKAGE_BYTES + 1, 1000, MAX_SHARED_PACKAGE_BYTES, false),
    ).toBe('tooLarge');
  });
});

describe('downloadSizeErrorCode', () => {
  it('shows a download over the cap as too large', () => {
    expect(downloadSizeErrorCode('tooLarge')).toBe('tooLarge');
  });

  it('shows any other disagreement with the listing as a package mismatch', () => {
    expect(downloadSizeErrorCode('sizeMismatch')).toBe('packageMismatch');
  });
});

describe('readCommunityPackage', () => {
  it('reads a shared package back into a deck with its files', () => {
    const read = readCommunityPackage(sharedZip().zip, EXPECTED);
    expect(read.deck.title).toBe('Flags');
    expect(read.deck.cards).toHaveLength(1);
    expect(read.files.map(file => file.path)).toEqual(['images/a.svg']);
    expect(read.missingFileCount).toBe(0);
    expect(read.authorHashMatches).toBe(true);
  });

  it('tolerates a deck file with no format and no version', () => {
    const read = readCommunityPackage(
      zipWithDeck({ deck_id: DECK_ID, author_hash: AUTHOR_HASH, title: 'Flags', cards: content.cards }),
      EXPECTED,
    );
    expect(read.deck.cards).toHaveLength(1);
  });

  it('tolerates a deck file with no deck id', () => {
    const read = readCommunityPackage(zipWithDeck({ title: 'Flags', cards: content.cards }), EXPECTED);
    expect(read.authorHashMatches).toBe(false);
  });

  it('refuses a deck file that names another deck', () => {
    expect(() =>
      readCommunityPackage(zipWithDeck({ deck_id: OTHER_ID, title: 'Flags', cards: content.cards }), EXPECTED),
    ).toThrow(CommunityError);
  });

  it('counts a file the cards use that the zip lacks', () => {
    const missing = writeZip([
      {
        path: 'deck.json',
        bytes: bytesOf(
          JSON.stringify({ title: 'Flags', cards: [{ question: "<img src='images/b.svg' />", answer: 'x' }] }),
        ),
      },
    ]);
    expect(readCommunityPackage(missing, EXPECTED).missingFileCount).toBe(1);
  });

  it('throws DeckImportError for something that is not a zip', () => {
    expect(() => readCommunityPackage(bytesOf('not a zip'), EXPECTED)).toThrow(DeckImportError);
  });

  it('does not match an author hash that differs', () => {
    const read = readCommunityPackage(
      zipWithDeck({ deck_id: DECK_ID, author_hash: 'other', title: 'Flags', cards: content.cards }),
      EXPECTED,
    );
    expect(read.authorHashMatches).toBe(false);
  });
});

describe('keepsCommunityId', () => {
  it('keeps it only when the file and the manifest both name this device', () => {
    expect(keepsCommunityId({ authorHashMatches: true }, { author_hash: AUTHOR_HASH }, AUTHOR)).toBe(true);
    expect(keepsCommunityId({ authorHashMatches: false }, { author_hash: AUTHOR_HASH }, AUTHOR)).toBe(false);
    expect(keepsCommunityId({ authorHashMatches: true }, { author_hash: 'other' }, AUTHOR)).toBe(false);
  });

  it('does not keep it on a device that never shared anything', () => {
    expect(keepsCommunityId({ authorHashMatches: true }, { author_hash: AUTHOR_HASH }, null)).toBe(false);
  });
});

describe('formatFileSize', () => {
  const t = englishT;

  it('shows whole kilobytes under a megabyte, never 0', () => {
    expect(formatFileSize(1, t)).toBe('1 KB');
    expect(formatFileSize(1025, t)).toBe('2 KB');
  });

  it('shows megabytes to one decimal from a megabyte up', () => {
    expect(formatFileSize(1024 * 1024, t)).toMatch(/^1[.,]0 MB$/);
    expect(formatFileSize(2.5 * 1024 * 1024, t)).toMatch(/^2[.,]5 MB$/);
  });
});
