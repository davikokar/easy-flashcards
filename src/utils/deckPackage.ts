// Deck packages (ADR-0023): the rules that decide what a zip may hold and what of it is kept, how
// cards and CSS refer to the files, and the export builder. Pure on purpose, so the Worker and
// Jest can import it: no react, no react-native, and no fflate (zipArchive.ts owns that).
import { Category, Deck } from '../types';
import { serializeDeckJson } from './deckExport';
import { DeckImportError, ParsedCard, ParsedDeckJson, parseDeckJson } from './deckImport';
import {
  ZipEntry,
  ZipError,
  ZipFile,
  inflateZipEntries,
  listZipEntries,
  utf8Decode,
  utf8Encode,
  writeZip,
} from './zipArchive';

/** A supporting file: its path inside the package, with no leading folder and no `./`. */
export type DeckFile = ZipFile;

const MEGABYTE = 1048576;

export const MAX_ZIP_BYTES = 25 * MEGABYTE;
export const MAX_ZIP_ENTRIES = 2000;
export const MAX_EXTRACTED_TOTAL_BYTES = 50 * MEGABYTE;
export const MAX_EXTRACTED_ENTRY_BYTES = 10 * MEGABYTE;
export const MAX_DECK_JSON_BYTES = 5 * MEGABYTE;
export const MAX_SVG_BYTES = 1 * MEGABYTE;

export interface DeckPackageLimits {
  maxZipBytes: number;
  /** Every entry of the central directory counts, ignored ones included. */
  maxEntries: number;
  /** Uncompressed, over the entries that are extracted, the deck JSON included. */
  maxTotalBytes: number;
  maxEntryBytes: number;
  maxJsonBytes: number;
  maxSvgBytes: number;
}

/** The limits for a package picked from the device. A caller with a stricter source passes its own. */
export const DECK_PACKAGE_LIMITS: DeckPackageLimits = {
  maxZipBytes: MAX_ZIP_BYTES,
  maxEntries: MAX_ZIP_ENTRIES,
  maxTotalBytes: MAX_EXTRACTED_TOTAL_BYTES,
  maxEntryBytes: MAX_EXTRACTED_ENTRY_BYTES,
  maxJsonBytes: MAX_DECK_JSON_BYTES,
  maxSvgBytes: MAX_SVG_BYTES,
};

/** The name the export gives the deck file at the root. An import accepts any name. */
export const DECK_PACKAGE_JSON_NAME = 'deck.json';

/** Extensions an entry may have to be kept, lower case. Anything else is skipped, not stored. */
export const DECK_FILE_EXTENSIONS: readonly string[] = [
  '.json',
  '.css',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
];

// ---------------------------------------------------------------------------------------------
// Reading a package

export interface ExtractedDeckPackage {
  /** The text of the deck file, decoded as UTF-8; a byte order mark is still in it. */
  deckJson: string;
  /** The kept files except the deck file, in archive order. */
  files: DeckFile[];
}

export interface DeckPackage {
  deck: ParsedDeckJson;
  files: DeckFile[];
  /** Distinct referenced files that are not in `files`. */
  missingFileCount: number;
}

function hasExtension(path: string, extension: string): boolean {
  return path.toLowerCase().endsWith(extension);
}

/**
 * True for a name ADR-0023 calls unsafe. Judged as written; a directory's trailing `/` is allowed.
 * Control characters are C0, DEL and C1. `communityPackage.ts` holds the same rule for the Worker,
 * and the last `describe` of `deckPackage.test.ts` holds the two equal.
 */
export function isUnsafeEntryName(name: string): boolean {
  if (name === '' || name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.includes('\\')) {
    return true;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f]/.test(name)) {
    return true;
  }
  const trimmed = name.endsWith('/') ? name.slice(0, -1) : name;
  return trimmed.split('/').some(segment => segment === '' || segment === '.' || segment === '..');
}

function isIgnoredEntry(entry: ZipEntry): boolean {
  if (entry.isDirectory) {
    return true;
  }
  const segments = entry.name.split('/');
  return (
    segments[0] === '__MACOSX' ||
    segments.some(segment => segment.startsWith('.')) ||
    segments[segments.length - 1].toLowerCase() === 'thumbs.db'
  );
}

/** The first segment every entry sits under, or null when some entry is at the root or none remain. */
function commonTopFolder(entries: readonly ZipEntry[]): string | null {
  let folder: string | null = null;
  for (const entry of entries) {
    const slash = entry.name.indexOf('/');
    if (slash < 0) {
      return null;
    }
    const first = entry.name.slice(0, slash);
    if (folder !== null && first !== folder) {
      return null;
    }
    folder = first;
  }
  return folder;
}

function fromZipError(error: unknown): unknown {
  if (!(error instanceof ZipError)) {
    return error;
  }
  const code =
    error.code === 'encrypted'
      ? 'zipEncrypted'
      : error.code === 'tooLarge'
      ? 'zipTooLarge'
      : 'zipCorrupt';
  return new DeckImportError(code, error.message);
}

function tooLarge(message: string): DeckImportError {
  return new DeckImportError('zipTooLarge', message);
}

/**
 * Applies every archive rule of ADR-0023 to a zip and returns the deck file's text and the files
 * to keep. Nothing is inflated until the central directory has passed. Throws `DeckImportError`
 * with a `zip*` code; the deck file's contents are not judged here.
 */
export function extractDeckPackage(
  bytes: Uint8Array,
  limits: DeckPackageLimits = DECK_PACKAGE_LIMITS,
): ExtractedDeckPackage {
  if (bytes.length > limits.maxZipBytes) {
    throw tooLarge(`The zip file is larger than the limit of ${limits.maxZipBytes} bytes.`);
  }

  let entries: ZipEntry[];
  try {
    entries = listZipEntries(bytes);
  } catch (error) {
    throw fromZipError(error);
  }
  if (entries.length > limits.maxEntries) {
    throw tooLarge(`The zip file has more than the limit of ${limits.maxEntries} entries.`);
  }

  const seen = new Set<string>();
  for (const entry of entries) {
    if (isUnsafeEntryName(entry.name) || seen.has(entry.name)) {
      throw new DeckImportError('zipUnsafePath', `The zip file has an unsafe path: "${entry.name}".`);
    }
    seen.add(entry.name);
  }
  for (const entry of entries) {
    if (entry.encrypted) {
      throw new DeckImportError('zipEncrypted', `"${entry.name}" is encrypted.`);
    }
    if (entry.compression !== 0 && entry.compression !== 8) {
      throw new DeckImportError(
        'zipCorrupt',
        `"${entry.name}" uses compression method ${entry.compression}.`,
      );
    }
  }

  const remaining = entries.filter(entry => !isIgnoredEntry(entry));
  const folder = commonTopFolder(remaining);
  const kept = remaining
    .map(entry => ({
      entry,
      path: folder === null ? entry.name : entry.name.slice(folder.length + 1),
    }))
    .filter(({ path }) => DECK_FILE_EXTENSIONS.some(extension => hasExtension(path, extension)));

  const deckFiles = kept.filter(({ path }) => hasExtension(path, '.json'));
  if (deckFiles.length > 1) {
    throw new DeckImportError('zipSeveralDeckFiles', 'The zip file holds more than one JSON file.');
  }
  if (deckFiles.length === 0 || deckFiles[0].path.includes('/')) {
    throw new DeckImportError(
      'zipNoDeckFile',
      'The zip file has no deck JSON file at its root.',
    );
  }

  for (const { entry, path } of kept) {
    if (hasExtension(path, '.json') && entry.size > limits.maxJsonBytes) {
      throw tooLarge(`The deck file declares ${entry.size} bytes, over the limit of ${limits.maxJsonBytes}.`);
    }
    if (hasExtension(path, '.svg') && entry.size > limits.maxSvgBytes) {
      throw tooLarge(`"${path}" declares ${entry.size} bytes, over the limit of ${limits.maxSvgBytes}.`);
    }
  }

  let contents: Uint8Array[];
  try {
    contents = inflateZipEntries(
      bytes,
      kept.map(({ entry }) => entry),
      { maxEntryBytes: limits.maxEntryBytes, maxTotalBytes: limits.maxTotalBytes },
    );
  } catch (error) {
    throw fromZipError(error);
  }

  const files: DeckFile[] = [];
  let deckJson = '';
  kept.forEach(({ path }, index) => {
    if (path === deckFiles[0].path) {
      deckJson = utf8Decode(contents[index]);
    } else {
      files.push({ path, bytes: contents[index] });
    }
  });
  return { deckJson, files };
}

/**
 * Reads a deck package: the archive rules, then the deck file by `parseDeckJson` (strict, so it
 * needs `format` and `version`), then the count of referenced files that are not in the package.
 * Throws `DeckImportError`.
 */
export function readDeckPackage(
  bytes: Uint8Array,
  limits: DeckPackageLimits = DECK_PACKAGE_LIMITS,
): DeckPackage {
  const { deckJson, files } = extractDeckPackage(bytes, limits);
  const deck = parseDeckJson(deckJson);
  return { deck, files, missingFileCount: findMissingFiles(deck.cards, files).length };
}

// ---------------------------------------------------------------------------------------------
// References

const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;

function decodePercent(text: string): string {
  return text.replace(/(?:%[0-9A-Fa-f]{2})+/g, run => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
}

/** The folder part of a stored path: `css/site.css` is `css`, `site.css` is the root, `''`. */
export function folderOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

/**
 * The stored path a reference names, or null when it is not a deck file: empty, absolute,
 * protocol-relative, fragment-only, any scheme (`http:`, `data:`, ...), or climbing above the root.
 * `baseFolder` is where the reference is written: `''` for a card, `folderOf(cssPath)` for CSS.
 * The query and fragment are dropped and percent-escapes decoded. Whether the file exists is for
 * the caller to ask, case-sensitively.
 */
export function resolveFileReference(reference: string, baseFolder: string = ''): string | null {
  const trimmed = reference.trim();
  if (
    trimmed === '' ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('\\') ||
    SCHEME.test(trimmed)
  ) {
    return null;
  }
  const cut = trimmed.search(/[?#]/);
  const decoded = decodePercent(cut < 0 ? trimmed : trimmed.slice(0, cut));
  if (decoded === '' || decoded.startsWith('/') || decoded.endsWith('/')) {
    return null;
  }

  const resolved: string[] = [];
  const segments = [...(baseFolder === '' ? [] : baseFolder.split('/')), ...decoded.split('/')];
  for (const segment of segments) {
    if (segment === '' || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (resolved.length === 0) {
        return null;
      }
      resolved.pop();
    } else {
      resolved.push(segment);
    }
  }
  return resolved.length === 0 ? null : resolved.join('/');
}

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&#x27;': "'",
};

function decodeEntities(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|apos|#39|#x27);/g, entity => HTML_ENTITIES[entity]);
}

type Attribute = { name: string; value: string };

function isSpace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 12 || code === 13;
}

function isLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

const STYLE_END = /<\/style/gi;

// A hand-written scan, linear in the text: card text can come from the community and is not
// trusted to be well formed. Tag and attribute names are lower-cased; values may be double-quoted,
// single-quoted or bare. A `<style>` element also passes the text up to its end tag.
function scanTags(html: string, visit: (tag: string, attributes: Attribute[], body: string) => void) {
  const length = html.length;
  let at = 0;
  while (at < length) {
    const lt = html.indexOf('<', at);
    if (lt < 0) {
      return;
    }
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end < 0) {
        return;
      }
      at = end + 3;
      continue;
    }
    if (!isLetter(html.charCodeAt(lt + 1))) {
      at = lt + 1;
      continue;
    }

    let p = lt + 1;
    while (p < length && !isSpace(html.charCodeAt(p)) && html[p] !== '/' && html[p] !== '>') {
      p++;
    }
    const tag = html.slice(lt + 1, p).toLowerCase();
    const attributes: Attribute[] = [];
    let closed = false;
    while (p < length) {
      while (p < length && (isSpace(html.charCodeAt(p)) || html[p] === '/')) {
        p++;
      }
      if (p >= length) {
        break;
      }
      if (html[p] === '>') {
        p++;
        closed = true;
        break;
      }
      const nameStart = p;
      while (
        p < length &&
        !isSpace(html.charCodeAt(p)) &&
        html[p] !== '=' &&
        html[p] !== '>' &&
        html[p] !== '/'
      ) {
        p++;
      }
      if (p === nameStart) {
        p++;
        continue;
      }
      const name = html.slice(nameStart, p).toLowerCase();
      while (p < length && isSpace(html.charCodeAt(p))) {
        p++;
      }
      let value = '';
      if (html[p] === '=') {
        p++;
        while (p < length && isSpace(html.charCodeAt(p))) {
          p++;
        }
        const quote = html[p];
        if (quote === '"' || quote === "'") {
          const end = html.indexOf(quote, p + 1);
          if (end < 0) {
            return;
          }
          value = html.slice(p + 1, end);
          p = end + 1;
        } else {
          const valueStart = p;
          while (p < length && !isSpace(html.charCodeAt(p)) && html[p] !== '>') {
            p++;
          }
          value = html.slice(valueStart, p);
        }
      }
      attributes.push({ name, value });
    }
    if (!closed) {
      return;
    }

    let body = '';
    if (tag === 'style') {
      STYLE_END.lastIndex = p;
      const end = STYLE_END.exec(html);
      body = html.slice(p, end === null ? length : end.index);
      p = end === null ? length : end.index;
    }
    visit(tag, attributes, body);
    at = p;
  }
}

/** The raw reference texts of one CSS text: each `url(...)`, quoted or not. `@import` is ignored. */
export function extractCssReferences(css: string): string[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const withoutImports = withoutComments.replace(/@import[^;]*;?/gi, '');
  const references: string[] = [];
  const pattern = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/gi;
  let match = pattern.exec(withoutImports);
  while (match !== null) {
    references.push(match[1] ?? match[2] ?? match[3] ?? '');
    match = pattern.exec(withoutImports);
  }
  return references;
}

/**
 * The raw reference texts in one side of a card: the `src` of any element, the `href` of `link`
 * and `image`, and the `url(...)` of a `style` attribute or `<style>` element. Entities in
 * attribute values are decoded; the result is neither resolved nor de-duplicated. Elements named
 * in `ignoredTags` (lower case) contribute nothing, neither their attributes nor a `<style>` body.
 */
export function extractHtmlReferences(html: string, ignoredTags: readonly string[] = []): string[] {
  const references: string[] = [];
  scanTags(html, (tag, attributes, body) => {
    if (ignoredTags.includes(tag)) {
      return;
    }
    for (const { name, value } of attributes) {
      if (
        name === 'src' ||
        ((name === 'href' || name === 'xlink:href') && (tag === 'link' || tag === 'image'))
      ) {
        references.push(decodeEntities(value));
      } else if (name === 'style') {
        references.push(...extractCssReferences(decodeEntities(value)));
      }
    }
    if (tag === 'style') {
      references.push(...extractCssReferences(body));
    }
  });
  return references;
}

/**
 * The distinct stored paths the cards (both sides) and the CSS files refer to that are not among
 * `files`, case-sensitively, in order of first appearance. A reference that is not a deck file is
 * not counted.
 */
export function findMissingFiles(
  cards: readonly ParsedCard[],
  files: readonly DeckFile[],
): string[] {
  const present = new Set(files.map(file => file.path));
  const missing = new Set<string>();
  const note = (path: string | null) => {
    if (path !== null && !present.has(path)) {
      missing.add(path);
    }
  };

  for (const card of cards) {
    for (const reference of extractHtmlReferences(card.question)) {
      note(resolveFileReference(reference));
    }
    for (const reference of extractHtmlReferences(card.answer)) {
      note(resolveFileReference(reference));
    }
  }
  for (const file of files) {
    if (hasExtension(file.path, '.css')) {
      const folder = folderOf(file.path);
      for (const reference of extractCssReferences(utf8Decode(file.bytes))) {
        note(resolveFileReference(reference, folder));
      }
    }
  }
  return [...missing];
}

// ---------------------------------------------------------------------------------------------
// Writing a package

/**
 * The zip of a deck with files: `deck.json` (format version 2, no progress) at the root and every
 * file at its path, CSS included. Re-imports through `readDeckPackage`. Throws an `Error` when a
 * file's path is empty or repeats another's, `deck.json` included.
 */
export function buildDeckPackage(
  deck: Deck,
  category: Category | null,
  files: readonly DeckFile[],
): Uint8Array {
  return writeZip([
    { path: DECK_PACKAGE_JSON_NAME, bytes: utf8Encode(serializeDeckJson(deck, category)) },
    ...files,
  ]);
}
