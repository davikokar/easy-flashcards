import { CachesDirectoryPath, unlink, writeFile } from '@dr.pogodin/react-native-fs';
import { errorCodes, isErrorWithCode, saveDocuments } from '@react-native-documents/picker';
import { Category, Deck } from '../types';
import { pathToFileUri } from '../utils/fileUri';
import {
  DeckExportOptions,
  EXPORT_MIME_TYPES,
  PACKAGE_CACHE_FILE_NAME,
  PACKAGE_MIME_TYPE,
  exportFileName,
  serializeDeck,
} from '../utils/deckExport';
import { buildDeckPackage } from '../utils/deckPackage';
import { bytesToBase64 } from '../utils/zipArchive';
import { readDeckFilesStrict } from './deckFiles';

export class ExportCancelledError extends Error {
  constructor() {
    super('Export cancelled');
    this.name = 'ExportCancelledError';
  }
}

// Opens the save dialog for a file already in the cache, then deletes the cache file.
async function saveFromCache(path: string, mimeType: string, fileName: string): Promise<string | null> {
  try {
    let saved;
    try {
      [saved] = await saveDocuments({
        sourceUris: [pathToFileUri(path)],
        mimeType,
        fileName,
      });
    } catch (error) {
      if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
        throw new ExportCancelledError();
      }
      throw error;
    }

    if (saved.error) {
      throw new Error(saved.error);
    }
    return saved.name;
  } finally {
    // The copy the user chose is already saved; a leftover cache file is harmless.
    await unlink(path).catch(() => undefined);
  }
}

/**
 * Writes the deck to the cache under a fixed name (never the deck's title: user text must not
 * reach a path), opens the system "save as" dialog, and returns the name the file was saved as.
 * Throws ExportCancelledError when the user cancels.
 */
export async function exportDeck(
  deck: Deck,
  category: Category | null,
  options: DeckExportOptions,
): Promise<string | null> {
  const path = `${CachesDirectoryPath}/easy-flashcards-export.${options.format}`;
  await writeFile(path, serializeDeck(deck, category, options), 'utf8');
  return saveFromCache(path, EXPORT_MIME_TYPES[options.format], exportFileName(deck.name, options.format));
}

/**
 * Exports a deck with files as one zip: deck.json and every file of its folder (ADR-0023). Saved
 * as `exportDeck` saves; throws ExportCancelledError when the user cancels, and an Error (shown
 * by the Export failed alert) when a file of the folder cannot be read, rather than save a zip
 * that is missing it.
 */
export async function exportDeckPackage(deck: Deck, category: Category | null): Promise<string | null> {
  const files = await readDeckFilesStrict(deck.id);
  const path = `${CachesDirectoryPath}/${PACKAGE_CACHE_FILE_NAME}`;
  await writeFile(path, bytesToBase64(buildDeckPackage(deck, category, files)), 'base64');
  return saveFromCache(path, PACKAGE_MIME_TYPE, exportFileName(deck.name, 'zip'));
}
