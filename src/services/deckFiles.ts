import {
  DocumentDirectoryPath,
  exists,
  mkdir,
  moveFile,
  readDir,
  readFile,
  unlink,
  writeFile,
} from '@dr.pogodin/react-native-fs';
import {
  childrenToSweep,
  deckFilePath,
  deckFilesRoot,
  deckFolderPath,
  pendingFolderName,
} from '../utils/deckFilesPaths';
import { DeckImportError } from '../utils/deckImport';
import { DeckFile } from '../utils/deckPackage';
import { base64ToBytes, bytesToBase64 } from '../utils/zipArchive';

// The only module that builds a deck-files path (ADR-0023). A deck is linked to its folder by its id.
const ROOT = deckFilesRoot(DocumentDirectoryPath);
const READ_BATCH = 16;

/** Files written to a staging folder and not yet under any deck's id. */
export type StagedDeckFiles = { folder: string; fileCount: number };

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

async function removeQuietly(path: string): Promise<void> {
  try {
    if (await exists(path)) {
      await unlink(path);
    }
  } catch {
    // Best effort: the launch sweep removes what is left.
  }
}

/**
 * Writes the files to a new `pending-*` folder. Nothing to write stages nothing and returns null.
 * On failure the folder is removed and a `filesNotSaved` DeckImportError is thrown.
 */
export async function stageDeckFiles(files: readonly DeckFile[]): Promise<StagedDeckFiles | null> {
  if (files.length === 0) {
    return null;
  }
  const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const folder = `${ROOT}/${pendingFolderName(token)}`;
  try {
    await mkdir(folder);
    const made = new Set<string>([folder]);
    for (const file of files) {
      const target = deckFilePath(folder, file.path);
      if (target === null) {
        throw new Error(`Unsafe file path "${file.path}".`);
      }
      const parent = target.slice(0, target.lastIndexOf('/'));
      if (!made.has(parent)) {
        await mkdir(parent);
        made.add(parent);
      }
      await writeFile(target, bytesToBase64(file.bytes), 'base64');
    }
  } catch (error) {
    await removeQuietly(folder);
    throw new DeckImportError('filesNotSaved', `The deck's files could not be saved: ${reasonOf(error)}`);
  }
  return { folder, fileCount: files.length };
}

/**
 * Moves a staging folder to `deck-files/<deckId>/` (a rename on the same volume). On failure the
 * staging folder is removed and a `filesNotSaved` DeckImportError is thrown; the caller then
 * deletes the deck it had just added.
 */
export async function commitStagedDeckFiles(
  staged: StagedDeckFiles,
  deckId: string,
): Promise<void> {
  try {
    const target = deckFolderPath(ROOT, deckId);
    if (target === null) {
      throw new Error(`Deck id "${deckId}" cannot name a folder.`);
    }
    await removeQuietly(target);
    await moveFile(staged.folder, target);
  } catch (error) {
    await removeQuietly(staged.folder);
    throw new DeckImportError('filesNotSaved', `The deck's files could not be saved: ${reasonOf(error)}`);
  }
}

/** Deletes a staging folder that was never committed. Never throws. */
export async function discardStagedDeckFiles(staged: StagedDeckFiles): Promise<void> {
  await removeQuietly(staged.folder);
}

async function walk(folder: string, prefix: string, found: string[]): Promise<void> {
  for (const child of await readDir(folder)) {
    if (child.isDirectory()) {
      await walk(child.path, `${prefix}${child.name}/`, found);
    } else if (child.isFile()) {
      found.push(`${prefix}${child.name}`);
    }
  }
}

// Empty when the deck has no folder; throws when the folder exists and cannot be listed.
async function listDeckFilePathsOrThrow(deckId: string): Promise<string[]> {
  const folder = deckFolderPath(ROOT, deckId);
  if (folder === null || !(await exists(folder))) {
    return [];
  }
  const found: string[] = [];
  await walk(folder, '', found);
  return found.sort();
}

/** The stored paths of a deck's files, sorted; empty when the deck has no folder. Never throws. */
export async function listDeckFilePaths(deckId: string): Promise<string[]> {
  try {
    return await listDeckFilePathsOrThrow(deckId);
  } catch {
    return [];
  }
}

/** True when the deck's folder holds at least one file. Never throws. */
export async function hasDeckFiles(deckId: string): Promise<boolean> {
  return (await listDeckFilePaths(deckId)).length > 0;
}

/** One stored file's bytes, or null when it is missing, unsafe or unreadable. */
export async function readDeckFile(deckId: string, path: string): Promise<Uint8Array | null> {
  const folder = deckFolderPath(ROOT, deckId);
  const target = folder === null ? null : deckFilePath(folder, path);
  if (target === null) {
    return null;
  }
  try {
    return base64ToBytes(await readFile(target, 'base64'));
  } catch {
    return null;
  }
}

// Reads the listed paths in batches; `unreadable` holds the ones that could not be read.
async function readListedFiles(
  deckId: string,
  paths: readonly string[],
): Promise<{ files: DeckFile[]; unreadable: string[] }> {
  const files: DeckFile[] = [];
  const unreadable: string[] = [];
  for (let start = 0; start < paths.length; start += READ_BATCH) {
    const batch = paths.slice(start, start + READ_BATCH);
    const bytes = await Promise.all(batch.map(path => readDeckFile(deckId, path)));
    batch.forEach((path, index) => {
      const content = bytes[index];
      if (content !== null) {
        files.push({ path, bytes: content });
      } else {
        unreadable.push(path);
      }
    });
  }
  return { files, unreadable };
}

/** Every stored file of a deck with its bytes; a file that cannot be read is left out. Never throws. */
export async function readDeckFiles(deckId: string): Promise<DeckFile[]> {
  const { files } = await readListedFiles(deckId, await listDeckFilePaths(deckId));
  return files;
}

/**
 * Like `readDeckFiles`, but throws when the folder cannot be listed or any file in it cannot be
 * read, so an export is never silently missing files. Study keeps the tolerant `readDeckFiles`.
 */
export async function readDeckFilesStrict(deckId: string): Promise<DeckFile[]> {
  let paths: string[];
  try {
    paths = await listDeckFilePathsOrThrow(deckId);
  } catch (error) {
    throw new Error(`The deck's files could not be listed, so the deck was not exported: ${reasonOf(error)}`);
  }
  const { files, unreadable } = await readListedFiles(deckId, paths);
  if (unreadable.length > 0) {
    throw new Error(
      `${unreadable.length} of the deck's ${paths.length} files could not be read, so the deck was not exported.`,
    );
  }
  return files;
}

/** Removes a deck's folder; nothing to remove is fine. Throws when the removal itself fails. */
export async function deleteDeckFiles(deckId: string): Promise<void> {
  const folder = deckFolderPath(ROOT, deckId);
  if (folder !== null && (await exists(folder))) {
    await unlink(folder);
  }
}

/**
 * The launch backstop: removes staging folders, stray files and folders of no loaded deck. Call it
 * only after a successful load and before `loaded` is dispatched; after a failed load there is no
 * deck list to compare with. Never throws: a failed sweep is tried again next launch.
 */
export async function sweepDeckFiles(loadedDeckIds: readonly string[]): Promise<void> {
  try {
    if (!(await exists(ROOT))) {
      return;
    }
    const children = (await readDir(ROOT)).map(child => ({
      name: child.name,
      isDirectory: child.isDirectory(),
    }));
    for (const name of childrenToSweep(children, loadedDeckIds)) {
      await removeQuietly(`${ROOT}/${name}`);
    }
  } catch {
    // Swallowed on purpose: a sweep must never turn into a failed load.
  }
}
