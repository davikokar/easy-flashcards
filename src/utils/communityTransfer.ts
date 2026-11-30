import { CommunityContent, isOwnedBy, isRecord } from './communityDeck';
import {
  SHARED_PACKAGE_LIMITS,
  sharedPackageLimitProblem,
  validateSharedPackage,
} from './communityPackage';
import type { PackageLimits } from './communityPackage';
import { DECK_FILE_FORMAT, DECK_FILE_VERSION } from './deckExport';
import { parseDeckJson, stripBom } from './deckImport';
import {
  DECK_PACKAGE_JSON_NAME,
  extractDeckPackage,
  findMissingFiles,
} from './deckPackage';
import type { DeckFile, DeckPackage, DeckPackageLimits } from './deckPackage';
import { utf8Encode, writeZip } from './zipArchive';

// Sharing a deck with files and downloading one, ADR-0025: the decisions the services make, kept pure
// so they can be tested. No react and no react-native.

export type CommunityErrorCode =
  | 'network'
  | 'server'
  | 'notOwner'
  | 'invalid'
  | 'tooLarge'
  | 'kindMismatch'
  | 'packageMismatch'
  | 'filesUnreadable';

/** `message` is English, for diagnostics; the user is shown a catalogue message chosen by `code`. */
export class CommunityError extends Error {
  readonly code: CommunityErrorCode;

  constructor(code: CommunityErrorCode, message: string) {
    super(message);
    this.name = 'CommunityError';
    this.code = code;
  }
}

// ---------------------------------------------------------------------------------------------
// Sharing

/** The Worker's answer to a publish, as the user should hear it. `error` is the body's `error`, when it had one. */
export function publishErrorCode(status: number, error: string | null): CommunityErrorCode {
  if (status === 403) {
    return 'notOwner';
  }
  if (status === 409 && error === 'kind_mismatch') {
    return 'kindMismatch';
  }
  if (status === 413 || error === 'too_large') {
    return 'tooLarge';
  }
  if (status === 400 || status === 422) {
    return 'invalid';
  }
  return 'server';
}

export interface SharedPackageInput {
  deckId: string;
  /** The hash of the author's secret, never the secret itself: the zip is public. */
  authorHash: string;
  content: CommunityContent;
  /** The deck's files, without the deck file. */
  files: readonly DeckFile[];
}

/**
 * The zip a deck with files is shared as: a deck file at the root carrying `format`, `version`,
 * `deck_id` and `author_hash` (so it still imports from disk, which ignores the last two), then
 * every file at its path. `deckFileBytes` is the deck file's uncompressed size, which the Worker caps.
 */
export function buildSharedPackage(input: SharedPackageInput): { zip: Uint8Array; deckFileBytes: number } {
  const deckFile = utf8Encode(
    JSON.stringify({
      format: DECK_FILE_FORMAT,
      version: DECK_FILE_VERSION,
      deck_id: input.deckId,
      author_hash: input.authorHash,
      title: input.content.title,
      description: input.content.description,
      category: input.content.category,
      cards: input.content.cards,
    }),
  );
  const zip = writeZip([{ path: DECK_PACKAGE_JSON_NAME, bytes: deckFile }, ...input.files]);
  return { zip, deckFileBytes: deckFile.length };
}

/**
 * What the app can tell before it sends: null when the Worker's own checks would pass, else the
 * code to show. Too large is said first, since it is the one the user can fix.
 */
export function sharedPackageProblem(
  zip: Uint8Array,
  deckFileBytes: number,
  expected: { deckId: string; authorHash: string },
): 'tooLarge' | 'invalid' | null {
  if (sharedPackageLimitProblem(zip.length, deckFileBytes) !== null) {
    return 'tooLarge';
  }
  const checked = validateSharedPackage(zip, expected);
  if (checked.ok) {
    return null;
  }
  return checked.problem === 'zipTooLarge' || checked.problem === 'deckFileTooLarge'
    ? 'tooLarge'
    : 'invalid';
}

// ---------------------------------------------------------------------------------------------
// Downloading

export type DownloadSizeProblem = 'tooLarge' | 'sizeMismatch';

/**
 * Judges the bytes of a package download against the manifest's `size` and the cap. While the
 * download runs, `complete` is false and only too many bytes count; once it ends, too few do too.
 * An `expectedSize` of 0 means the manifest did not say, and only the cap applies.
 */
export function downloadSizeProblem(
  bytes: number,
  expectedSize: number,
  maxBytes: number,
  complete: boolean,
): DownloadSizeProblem | null {
  if (bytes > maxBytes) {
    return 'tooLarge';
  }
  if (expectedSize > 0 && (bytes > expectedSize || (complete && bytes !== expectedSize))) {
    return 'sizeMismatch';
  }
  return null;
}

/** The error a size problem is shown as: over the cap is `tooLarge`, any other disagreement with the listing is `packageMismatch`. */
export function downloadSizeErrorCode(problem: DownloadSizeProblem): CommunityErrorCode {
  return problem === 'tooLarge' ? 'tooLarge' : 'packageMismatch';
}

/** A downloaded package is read under the shared caps, whatever the disk import allows. */
export function deckPackageLimitsOf(limits: PackageLimits): DeckPackageLimits {
  return {
    maxZipBytes: limits.maxZipBytes,
    maxEntries: limits.maxEntries,
    maxTotalBytes: limits.maxTotalBytes,
    maxEntryBytes: limits.maxEntryBytes,
    maxJsonBytes: limits.maxDeckFileBytes,
    maxSvgBytes: limits.maxSvgBytes,
  };
}

export const COMMUNITY_DOWNLOAD_LIMITS: DeckPackageLimits = deckPackageLimitsOf(SHARED_PACKAGE_LIMITS);

export type CommunityPackageRead = DeckPackage & {
  /** The deck file names the same author hash as the manifest did. */
  authorHashMatches: boolean;
};

// A community deck file may lack `format` and `version` (ADR-0025); the strict disk parser needs them.
function withDeckFormat(record: Record<string, unknown>): Record<string, unknown> {
  if (record.format !== DECK_FILE_FORMAT) {
    return { ...record, format: DECK_FILE_FORMAT, version: DECK_FILE_VERSION };
  }
  return typeof record.version === 'number' ? record : { ...record, version: DECK_FILE_VERSION };
}

/**
 * Reads a downloaded package as a picked zip is read, under the shared caps: the same archive
 * rules and the same deck-file parser, with `format` and `version` tolerated. The deck file's
 * `deck_id`, when it has one, must be the manifest's. Throws `DeckImportError` for the archive or
 * the deck, and `CommunityError('packageMismatch')` for another deck's id.
 */
export function readCommunityPackage(
  bytes: Uint8Array,
  expected: { deckId: string; authorHash: string },
): CommunityPackageRead {
  const { deckJson, files } = extractDeckPackage(bytes, COMMUNITY_DOWNLOAD_LIMITS);
  const text = stripBom(deckJson);

  let record: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(text);
    record = isRecord(parsed) ? parsed : null;
  } catch {
    // parseDeckJson reports it.
  }

  let readable = text;
  let authorHashMatches = false;
  if (record !== null) {
    const { deck_id: deckId, author_hash: authorHash } = record;
    if (
      deckId !== undefined &&
      (typeof deckId !== 'string' || deckId.toLowerCase() !== expected.deckId.toLowerCase())
    ) {
      throw new CommunityError('packageMismatch', 'The package is for another deck than its listing.');
    }
    authorHashMatches = authorHash === expected.authorHash;
    readable = JSON.stringify(withDeckFormat(record));
  }

  const deck = parseDeckJson(readable);
  return { deck, files, missingFileCount: findMissingFiles(deck.cards, files).length, authorHashMatches };
}

/**
 * Whether a downloaded package keeps its `communityId`: only the user's own deck does (ADR-0022),
 * so the manifest and the deck file must both name this device's hash. `authorUuid` is null when
 * this device never shared anything.
 */
export function keepsCommunityId(
  read: Pick<CommunityPackageRead, 'authorHashMatches'>,
  manifest: { author_hash: string },
  authorUuid: string | null,
): boolean {
  return read.authorHashMatches && authorUuid !== null && isOwnedBy(manifest, authorUuid);
}
