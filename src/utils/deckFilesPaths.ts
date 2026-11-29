// Where a deck's files live and which folders the launch sweep removes (ADR-0023). Pure on
// purpose, so the decisions are tested; src/services/deckFiles.ts does the file system work.
import { isUnsafeEntryName } from './deckPackage';

export const DECK_FILES_FOLDER = 'deck-files';

/** Staging folders are named `pending-<token>`; no deck folder may start so. */
export const PENDING_PREFIX = 'pending-';

const DECK_FOLDER_ID = /^[A-Za-z0-9_-]+$/;

export type FolderChild = { name: string; isDirectory: boolean };

/** A deck id may name a folder only when it is plain; others cannot own files. */
export function isDeckFolderId(deckId: string): boolean {
  return DECK_FOLDER_ID.test(deckId) && !deckId.startsWith(PENDING_PREFIX);
}

export function deckFilesRoot(baseDirectory: string): string {
  return `${baseDirectory}/${DECK_FILES_FOLDER}`;
}

/** The folder of a deck's files, or null when the id cannot name one. */
export function deckFolderPath(root: string, deckId: string): string | null {
  return isDeckFolderId(deckId) ? `${root}/${deckId}` : null;
}

export function pendingFolderName(token: string): string {
  return `${PENDING_PREFIX}${token}`;
}

/** A stored file's path inside a deck folder, or null when its package path is unsafe. */
export function deckFilePath(folder: string, filePath: string): string | null {
  return isUnsafeEntryName(filePath) || filePath.endsWith('/') ? null : `${folder}/${filePath}`;
}

/** The names under the deck-files root to delete: staging folders, plain files, and folders of no loaded deck. */
export function childrenToSweep(
  children: readonly FolderChild[],
  loadedDeckIds: readonly string[],
): string[] {
  const loaded = new Set(loadedDeckIds);
  return children
    .filter(
      child =>
        !child.isDirectory || child.name.startsWith(PENDING_PREFIX) || !loaded.has(child.name),
    )
    .map(child => child.name);
}
