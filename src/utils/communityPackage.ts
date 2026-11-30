import {
  isNewerThanReadable,
  isRecord,
  isSha256Hex,
  isUuid,
  validateCommunityContent,
} from './communityDeck';
import type { CommunityContent, CommunityDeckFile, ContentProblem } from './communityDeck';
import { ZipError, hasZipSignature, inflateZipEntries, listZipEntries, utf8Decode } from './zipArchive';
import type { ZipEntry } from './zipArchive';

// Imported by the Cloudflare Worker as well as the app: keep it free of react and react-native,
// and of Node-only APIs. Community packages are ADR-0025's.

const MEGABYTE = 1024 * 1024;

// ---------------------------------------------------------------------------------------------
// Limits and archive rules

/** The limits that apply to a package. The shared ones are the Worker's, and the app's before it sends. */
export interface PackageLimits {
  /** The zip file itself. */
  maxZipBytes: number;
  /** Entries in the central directory, directories and ignored entries included. */
  maxEntries: number;
  /** Uncompressed total of the entries kept. */
  maxTotalBytes: number;
  /** Any one kept entry, uncompressed. */
  maxEntryBytes: number;
  /** The deck JSON, uncompressed. */
  maxDeckFileBytes: number;
  /** Any one SVG, uncompressed. */
  maxSvgBytes: number;
}

/** A shared package's zip, ADR-0025: what fits the Worker's CPU budget on the Free plan. */
export const MAX_SHARED_PACKAGE_BYTES = 3 * MEGABYTE;
/** A shared package's deck file, uncompressed: the legacy body limit. */
export const MAX_SHARED_DECK_FILE_BYTES = 400000;

/** ADR-0023's entry limits, which a shared package keeps because none of them is smaller. */
export const SHARED_PACKAGE_LIMITS: PackageLimits = {
  maxZipBytes: MAX_SHARED_PACKAGE_BYTES,
  maxEntries: 2000,
  maxTotalBytes: 50 * MEGABYTE,
  maxEntryBytes: 10 * MEGABYTE,
  maxDeckFileBytes: MAX_SHARED_DECK_FILE_BYTES,
  maxSvgBytes: MEGABYTE,
};

/** The file types a package keeps, by extension, ignoring case (ADR-0023). Others are skipped. */
export const PACKAGE_FILE_EXTENSIONS: readonly string[] = [
  '.json',
  '.css',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
];

export type PackageArchiveProblem =
  | 'zipTooLarge'
  | 'notAZip'
  | 'corrupt'
  | 'encrypted'
  | 'tooManyEntries'
  | 'unsafePath'
  | 'entryTooLarge'
  | 'totalTooLarge'
  | 'deckFileTooLarge'
  | 'noDeckFile'
  | 'severalDeckFiles';

/** One kept entry: `path` is as it will be stored, after the top-level folder is stripped. */
export interface PackageFile {
  path: string;
  entry: ZipEntry;
}

export type PackageArchiveResult =
  | {
      ok: true;
      /** Every kept entry, the deck file included. */
      files: PackageFile[];
      deckFile: PackageFile;
    }
  | { ok: false; problem: PackageArchiveProblem };

/** The shared check for an entry name, as written: ADR-0023 rule 1, without the duplicate test. */
export function isSafeEntryName(name: string): boolean {
  if (name === '' || name.startsWith('/') || /^[A-Za-z]:/.test(name)) {
    return false;
  }
  for (let i = 0; i < name.length; i++) {
    const code = name.charCodeAt(i);
    // Control characters (C0 and C1) and the backslash.
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x5c) {
      return false;
    }
  }
  // A directory entry may end in one `/`.
  const body = name.endsWith('/') ? name.slice(0, -1) : name;
  return body.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..');
}

function isIgnored(entry: ZipEntry): boolean {
  if (entry.isDirectory) {
    return true;
  }
  const segments = entry.name.split('/');
  return segments[0] === '__MACOSX' || segments.some(segment => segment.startsWith('.'));
}

function extensionOf(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot < 0 ? '' : base.slice(dot).toLowerCase();
}

function archiveProblemOf(error: unknown): 'corrupt' | 'encrypted' {
  return error instanceof ZipError && error.code === 'encrypted' ? 'encrypted' : 'corrupt';
}

/**
 * Applies ADR-0023's archive rules to a zip from its central directory alone: nothing is inflated,
 * so a bomb is refused by its declared sizes. The result lists what would be kept, with the
 * top-level folder stripped. A rule that fails rejects the whole package.
 */
export function inspectPackageArchive(
  zip: Uint8Array,
  limits: PackageLimits = SHARED_PACKAGE_LIMITS,
): PackageArchiveResult {
  if (zip.length > limits.maxZipBytes) {
    return { ok: false, problem: 'zipTooLarge' };
  }
  if (!hasZipSignature(zip)) {
    return { ok: false, problem: 'notAZip' };
  }
  let entries: ZipEntry[];
  try {
    entries = listZipEntries(zip);
  } catch (error) {
    return { ok: false, problem: archiveProblemOf(error) };
  }
  if (entries.length > limits.maxEntries) {
    return { ok: false, problem: 'tooManyEntries' };
  }

  const seen = new Set<string>();
  for (const entry of entries) {
    if (!isSafeEntryName(entry.name) || seen.has(entry.name)) {
      return { ok: false, problem: 'unsafePath' };
    }
    seen.add(entry.name);
  }
  for (const entry of entries) {
    if (entry.encrypted) {
      return { ok: false, problem: 'encrypted' };
    }
    // Only stored (0) and deflate (8) can be read, and the rest is corrupt as far as we can tell.
    if (entry.compression !== 0 && entry.compression !== 8) {
      return { ok: false, problem: 'corrupt' };
    }
  }

  const remaining = entries.filter(entry => !isIgnored(entry));
  const firstSegment = remaining.length > 0 ? remaining[0].name.split('/')[0] : '';
  const stripFolder =
    remaining.length > 0 &&
    remaining.every(entry => {
      const segments = entry.name.split('/');
      return segments.length >= 2 && segments[0] === firstSegment;
    });

  const files: PackageFile[] = [];
  for (const entry of remaining) {
    const path = stripFolder ? entry.name.slice(firstSegment.length + 1) : entry.name;
    if (PACKAGE_FILE_EXTENSIONS.includes(extensionOf(path))) {
      files.push({ path, entry });
    }
  }

  const jsonFiles = files.filter(file => extensionOf(file.path) === '.json');
  if (jsonFiles.length > 1) {
    return { ok: false, problem: 'severalDeckFiles' };
  }
  const deckFile = jsonFiles[0];
  if (deckFile === undefined || deckFile.path.includes('/')) {
    return { ok: false, problem: 'noDeckFile' };
  }

  let total = 0;
  for (const file of files) {
    const { size } = file.entry;
    if (file === deckFile && size > limits.maxDeckFileBytes) {
      return { ok: false, problem: 'deckFileTooLarge' };
    }
    if (
      size > limits.maxEntryBytes ||
      (extensionOf(file.path) === '.svg' && size > limits.maxSvgBytes)
    ) {
      return { ok: false, problem: 'entryTooLarge' };
    }
    total += size;
    if (total > limits.maxTotalBytes) {
      return { ok: false, problem: 'totalTooLarge' };
    }
  }

  return { ok: true, files, deckFile };
}

/** What the app can tell before it sends anything: null when the package fits the shared caps. */
export function sharedPackageLimitProblem(
  zipBytes: number,
  deckFileBytes: number,
  limits: PackageLimits = SHARED_PACKAGE_LIMITS,
): 'zipTooLarge' | 'deckFileTooLarge' | null {
  if (zipBytes > limits.maxZipBytes) {
    return 'zipTooLarge';
  }
  return deckFileBytes > limits.maxDeckFileBytes ? 'deckFileTooLarge' : null;
}

// ---------------------------------------------------------------------------------------------
// The deck file inside a package

export type DeckFileReadProblem = 'corrupt' | 'encrypted' | 'deckFileTooLarge' | 'badJson';

/** Inflates the deck file alone and parses it; the BOM, if any, is dropped. */
export function readPackageDeckJson(
  zip: Uint8Array,
  deckFile: PackageFile,
  limits: PackageLimits = SHARED_PACKAGE_LIMITS,
): { ok: true; value: unknown } | { ok: false; problem: DeckFileReadProblem } {
  let bytes: Uint8Array;
  try {
    [bytes] = inflateZipEntries(zip, [deckFile.entry], {
      maxEntryBytes: limits.maxDeckFileBytes,
      maxTotalBytes: limits.maxDeckFileBytes,
    });
  } catch (error) {
    if (error instanceof ZipError && error.code === 'tooLarge') {
      return { ok: false, problem: 'deckFileTooLarge' };
    }
    return { ok: false, problem: archiveProblemOf(error) };
  }
  let text = utf8Decode(bytes);
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, problem: 'badJson' };
  }
}

export type PackageDeckProblem =
  | ContentProblem
  | 'notAnObject'
  | 'newerVersion'
  | 'authorSecretPresent'
  | 'badDeckId'
  | 'deckIdMismatch'
  | 'badAuthorHash'
  | 'authorMismatch';

/** What the request says the package is: `deckId` and `authorHash` (the hash of the request's secret), as the Worker has them. */
export interface PackageDeckExpectation {
  deckId: string;
  authorHash: string;
}

export type PackageDeckResult =
  | { ok: true; content: CommunityContent }
  | { ok: false; problem: PackageDeckProblem };

/**
 * Checks the parsed deck file of a shared package. `format` and `version` are tolerated when
 * missing, and a recognised format with a newer version is refused. `deck_id` and `author_hash`
 * are optional, but when present they must be the expected ones; `author_uuid` must never be
 * there. The content rules are `validateCommunityPayload`'s.
 */
export function validatePackageDeckFile(
  value: unknown,
  expected: PackageDeckExpectation,
): PackageDeckResult {
  if (!isRecord(value)) {
    return { ok: false, problem: 'notAnObject' };
  }
  if (value.author_uuid !== undefined) {
    return { ok: false, problem: 'authorSecretPresent' };
  }
  if (isNewerThanReadable(value)) {
    return { ok: false, problem: 'newerVersion' };
  }
  if (value.deck_id !== undefined) {
    if (!isUuid(value.deck_id)) {
      return { ok: false, problem: 'badDeckId' };
    }
    if (value.deck_id.toLowerCase() !== expected.deckId.toLowerCase()) {
      return { ok: false, problem: 'deckIdMismatch' };
    }
  }
  if (value.author_hash !== undefined) {
    if (!isSha256Hex(value.author_hash)) {
      return { ok: false, problem: 'badAuthorHash' };
    }
    if (value.author_hash !== expected.authorHash) {
      return { ok: false, problem: 'authorMismatch' };
    }
  }
  return validateCommunityContent(value);
}

export type SharedPackageProblem = PackageArchiveProblem | DeckFileReadProblem | PackageDeckProblem;

export type SharedPackageResult =
  | {
      ok: true;
      content: CommunityContent;
      /** The zip's length in bytes: the manifest's `size`. */
      size: number;
    }
  | { ok: false; problem: SharedPackageProblem };

/**
 * Everything the Worker checks about a package, in ADR-0025's order: the archive rules from the
 * central directory, then the one deck file inflated, parsed and validated. No SVG or CSS is
 * inflated or inspected.
 */
export function validateSharedPackage(
  zip: Uint8Array,
  expected: PackageDeckExpectation,
  limits: PackageLimits = SHARED_PACKAGE_LIMITS,
): SharedPackageResult {
  const archive = inspectPackageArchive(zip, limits);
  if (!archive.ok) {
    return archive;
  }
  const json = readPackageDeckJson(zip, archive.deckFile, limits);
  if (!json.ok) {
    return json;
  }
  const deck = validatePackageDeckFile(json.value, expected);
  if (!deck.ok) {
    return deck;
  }
  return { ok: true, content: deck.content, size: zip.length };
}

// ---------------------------------------------------------------------------------------------
// The manifest

export const COMMUNITY_MANIFEST_FORMAT = 'easy-flashcards-package';
export const COMMUNITY_MANIFEST_VERSION = 1;

/** `packages/<deck_id>.json`: what the list reads instead of the zip. `format` and `version` are written always and required by no reader. */
export interface CommunityManifest {
  format?: typeof COMMUNITY_MANIFEST_FORMAT;
  version?: number;
  deck_id: string;
  author_hash: string;
  title: string;
  description: string;
  /** A category reference (ADR-0019); null for none. */
  category: string | null;
  card_count: number;
  /** The zip's length in bytes. */
  size: number;
}

/** The manifest the Worker writes for a package it has validated. `deckId` is the lower-case id. */
export function buildCommunityManifest(input: {
  deckId: string;
  authorHash: string;
  content: CommunityContent;
  size: number;
}): CommunityManifest {
  return {
    format: COMMUNITY_MANIFEST_FORMAT,
    version: COMMUNITY_MANIFEST_VERSION,
    deck_id: input.deckId,
    author_hash: input.authorHash,
    title: input.content.title,
    description: input.content.description,
    category: input.content.category,
    card_count: input.content.cards.length,
    size: input.size,
  };
}

export function serializeCommunityManifest(manifest: CommunityManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function countOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

/**
 * Reads a stored manifest, or null when it is unusable: not an object, no deck id, no author
 * hash, no title, or a recognised format of a newer version. A missing or unknown `format` and
 * `version` are fine, and a count or size that is not a number reads as 0.
 */
export function parseCommunityManifest(value: unknown): CommunityManifest | null {
  if (
    !isRecord(value) ||
    !isUuid(value.deck_id) ||
    !isSha256Hex(value.author_hash) ||
    typeof value.title !== 'string' ||
    value.title.trim() === ''
  ) {
    return null;
  }
  if (
    value.format === COMMUNITY_MANIFEST_FORMAT &&
    typeof value.version === 'number' &&
    value.version > COMMUNITY_MANIFEST_VERSION
  ) {
    return null;
  }
  const named: Pick<CommunityManifest, 'format' | 'version'> =
    value.format === COMMUNITY_MANIFEST_FORMAT && typeof value.version === 'number'
      ? { format: COMMUNITY_MANIFEST_FORMAT, version: value.version }
      : {};
  return {
    ...named,
    deck_id: value.deck_id.toLowerCase(),
    author_hash: value.author_hash,
    title: value.title.trim(),
    description: typeof value.description === 'string' ? value.description.trim() : '',
    category:
      typeof value.category === 'string' && value.category.trim() !== '' ? value.category : null,
    card_count: countOf(value.card_count),
    size: countOf(value.size),
  };
}

// ---------------------------------------------------------------------------------------------
// The two listings

/** A file of a folder listing, as the services read it from the contents API. */
export interface ListedFile {
  name: string;
  downloadUrl: string;
}

/** A package whose manifest and zip are both in the `packages/` listing. */
export interface ListedPackage {
  /** Lower-case. The manifest read from `manifestUrl` must carry the same `deck_id`. */
  deckId: string;
  manifestUrl: string;
  zipUrl: string;
}

/**
 * The manifests of a `packages/` listing that have their zip beside them, in listing order. A
 * manifest with no zip is a package whose upload did not finish, and a zip with no manifest is
 * unclaimed: neither is listed (ADR-0025). Names that are not `<uuid>.json` or `.zip` are skipped.
 */
export function pairPackageListing(entries: readonly ListedFile[]): ListedPackage[] {
  const zips = new Map<string, string>();
  for (const entry of entries) {
    const name = entry.name.toLowerCase();
    if (name.endsWith('.zip') && isUuid(name.slice(0, -4)) && !zips.has(name.slice(0, -4))) {
      zips.set(name.slice(0, -4), entry.downloadUrl);
    }
  }
  const listed: ListedPackage[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const name = entry.name.toLowerCase();
    if (!name.endsWith('.json')) {
      continue;
    }
    const deckId = name.slice(0, -5);
    const zipUrl = zips.get(deckId);
    if (isUuid(deckId) && zipUrl !== undefined && !seen.has(deckId)) {
      seen.add(deckId);
      listed.push({ deckId, manifestUrl: entry.downloadUrl, zipUrl });
    }
  }
  return listed;
}

/** A listed deck without files: today's file shape, plus its kind. */
export type CommunityJsonItem = CommunityDeckFile & { kind: 'json' };

/** A listed package: its manifest, plus where its zip is downloaded from. */
export type CommunityPackageItem = CommunityManifest & { kind: 'package'; downloadUrl: string };

export type CommunityItem = CommunityJsonItem | CommunityPackageItem;

/** A manifest read from the listing, with the zip beside it. */
export interface ListedManifest {
  manifest: CommunityManifest;
  zipUrl: string;
}

export function communityItemCardCount(item: CommunityItem): number {
  return item.kind === 'json' ? item.cards.length : item.card_count;
}

/**
 * The one list the Community decks screen shows, ordered by title. The Worker keeps a `deck_id`
 * to one kind, so the same id in both listings means a hand-edited repository; the package then
 * wins, because it is the newer kind and carries the files the deck needs, and the choice is the
 * same whatever order the listings came in.
 */
export function mergeCommunityItems(
  files: readonly CommunityDeckFile[],
  manifests: readonly ListedManifest[],
): CommunityItem[] {
  const byId = new Map<string, CommunityItem>();
  for (const file of files) {
    if (!byId.has(file.deck_id)) {
      byId.set(file.deck_id, { ...file, kind: 'json' });
    }
  }
  const packageIds = new Set<string>();
  for (const { manifest, zipUrl } of manifests) {
    if (!packageIds.has(manifest.deck_id)) {
      packageIds.add(manifest.deck_id);
      byId.set(manifest.deck_id, { ...manifest, kind: 'package', downloadUrl: zipUrl });
    }
  }
  return [...byId.values()].sort(
    (a, b) => a.title.localeCompare(b.title) || a.deck_id.localeCompare(b.deck_id),
  );
}
