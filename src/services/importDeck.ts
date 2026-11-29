import { errorCodes, isErrorWithCode, keepLocalCopy, pick } from '@react-native-documents/picker';
import { read, readFile, stat, unlink } from '@dr.pogodin/react-native-fs';
import { deckNameFromFileName, parseFlashcardsCsv } from '../utils/csv';
import {
  DeckImportError,
  DeckImportFormat,
  PACKAGE_SIGNATURE_BYTES,
  ParsedCard,
  detectDeckFormat,
  isDeckPackage,
  parseDeckJson,
} from '../utils/deckImport';
import { MAX_ZIP_BYTES, readDeckPackage } from '../utils/deckPackage';
import { fileUriToPath } from '../utils/fileUri';
import { base64ToBytes } from '../utils/zipArchive';
import { StagedDeckFiles, stageDeckFiles } from './deckFiles';

const MIME_TYPES = [
  'text/csv',
  'text/comma-separated-values',
  'text/tab-separated-values',
  'text/plain',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  '*/*',
];

export type ImportedPackage = {
  /** Where the package's files wait for the new deck's id; null when the zip held only its deck file. */
  staged: StagedDeckFiles | null;
  /** Distinct files the cards or the CSS refer to that were not in the zip. */
  missingFileCount: number;
};

export type ImportedFile = {
  /** Detected from the file's content. */
  format: DeckImportFormat;
  /** The file's title, else its name; null when neither is usable, and the screen then supplies the default. */
  deckName: string | null;
  fileName: string | null;
  description: string;
  /** Unresolved; `addDeck` stores null for a reference that matches no category. */
  categoryRef: string | null;
  cards: ParsedCard[];
  skipped: number;
  /** Set when the file was a zip (its deck file is JSON, so `format` is 'json'); null for CSV and JSON. */
  package: ImportedPackage | null;
};

export class ImportCancelledError extends Error {
  constructor() {
    super('Import cancelled');
    this.name = 'ImportCancelledError';
  }
}

async function startsLikeDeckPackage(path: string): Promise<boolean> {
  try {
    const leading = base64ToBytes(await read(path, PACKAGE_SIGNATURE_BYTES, 0, 'base64'));
    return isDeckPackage(leading);
  } catch {
    // An empty or unreadable file goes the text way, which reports it as before.
    return false;
  }
}

// The caller owns the staged files: it commits them under the new deck's id or discards them.
async function readPackage(path: string, fileName: string | null): Promise<ImportedFile> {
  const { size } = await stat(path);
  if (size > MAX_ZIP_BYTES) {
    throw new DeckImportError('zipTooLarge', `The zip file is larger than ${MAX_ZIP_BYTES} bytes.`);
  }
  const bytes = base64ToBytes(await readFile(path, 'base64'));
  const parsed = readDeckPackage(bytes);
  const staged = await stageDeckFiles(parsed.files);
  return {
    format: 'json',
    deckName: parsed.deck.title ?? deckNameFromFileName(fileName),
    fileName,
    description: parsed.deck.description,
    categoryRef: parsed.deck.categoryRef,
    cards: parsed.deck.cards,
    skipped: parsed.deck.skippedCards,
    package: { staged, missingFileCount: parsed.missingFileCount },
  };
}

/**
 * Opens the system file picker, copies the chosen file into the app cache so it
 * can be read reliably from a `content://` uri, and parses it as a deck of the format its content shows.
 * A zip is a deck package: its files are staged and returned for the caller to commit.
 */
export async function pickAndParseDeck(): Promise<ImportedFile> {
  let picked;
  try {
    [picked] = await pick({ type: MIME_TYPES });
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
      throw new ImportCancelledError();
    }
    throw error;
  }

  const fileName = picked.name ?? 'deck';
  const [copy] = await keepLocalCopy({
    files: [{ uri: picked.uri, fileName }],
    destination: 'cachesDirectory',
  });

  if (copy.status !== 'success') {
    throw new DeckImportError('unreadable', 'Could not read the selected file.');
  }

  const localPath = fileUriToPath(copy.localUri);
  if (await startsLikeDeckPackage(localPath)) {
    try {
      return await readPackage(localPath, picked.name);
    } finally {
      await unlink(localPath).catch(() => undefined);
    }
  }

  const raw = await readFile(localPath, 'utf8');
  const fileDeckName = deckNameFromFileName(picked.name);
  const format = detectDeckFormat(raw);
  if (format === 'json') {
    const parsed = parseDeckJson(raw);
    return {
      format,
      deckName: parsed.title ?? fileDeckName,
      fileName: picked.name,
      description: parsed.description,
      categoryRef: parsed.categoryRef,
      cards: parsed.cards,
      skipped: parsed.skippedCards,
      package: null,
    };
  }

  const parsed = parseFlashcardsCsv(raw);
  return {
    format,
    deckName: parsed.title ?? fileDeckName,
    fileName: picked.name,
    description: parsed.description,
    categoryRef: parsed.categoryRef,
    cards: parsed.cards,
    skipped: parsed.skippedRows,
    package: null,
  };
}
