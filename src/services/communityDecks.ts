import { CommunityDeckFile, CommunityPayload, isRecord, parseCommunityFile } from '../utils/communityDeck';
import {
  CommunityItem,
  ListedFile,
  ListedManifest,
  ListedPackage,
  mergeCommunityItems,
  pairPackageListing,
  parseCommunityManifest,
} from '../utils/communityPackage';
import { CommunityError, publishErrorCode } from '../utils/communityTransfer';

export { CommunityError } from '../utils/communityTransfer';
export type { CommunityErrorCode } from '../utils/communityTransfer';

export const COMMUNITY_WORKER_URL = 'https://autumn-dew-fc59.davide-seddio.workers.dev';
const CONTENTS_URL = 'https://api.github.com/repos/davikokar/community-decks/contents';
const DECKS_URL = `${CONTENTS_URL}/decks`;
const PACKAGES_URL = `${CONTENTS_URL}/packages`;

const REQUEST_TIMEOUT_MS = 20000;
// The listing makes one request per deck, so the catalogue is capped until an index file exists
// (ADR-0022). The cap covers both folders together (ADR-0025).
const MAX_LISTED_DECKS = 100;
const FETCH_CONCURRENCY = 6;

/** Rejects with a `network` CommunityError when the request is not answered in `timeoutMs`. */
export async function request(
  url: string,
  init?: RequestInit,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new CommunityError('network', 'The community did not answer in time.')),
      timeoutMs,
    );
  });
  try {
    return await Promise.race([fetch(url, init), timeout]);
  } catch (requestError) {
    throw requestError instanceof CommunityError
      ? requestError
      : new CommunityError('network', 'The community could not be reached.');
  } finally {
    clearTimeout(timer);
  }
}

// Every file of a folder listing; a deck file is a `.json`, a package is a `.json` and a `.zip`.
function listingFiles(data: unknown): ListedFile[] {
  if (!Array.isArray(data)) {
    return [];
  }
  const files: ListedFile[] = [];
  for (const item of data as unknown[]) {
    const entry = item as Record<string, unknown> | null;
    if (
      entry &&
      entry.type === 'file' &&
      typeof entry.name === 'string' &&
      typeof entry.download_url === 'string'
    ) {
      files.push({ name: entry.name, downloadUrl: entry.download_url });
    }
  }
  return files;
}

/** A folder that does not exist yet is empty, not an error. */
async function listFolder(url: string): Promise<ListedFile[]> {
  const response = await request(url, { headers: { Accept: 'application/vnd.github+json' } });
  if (response.status === 404) {
    return [];
  }
  if (!response.ok) {
    throw new CommunityError('server', `The deck list request failed with status ${response.status}.`);
  }
  return listingFiles(await response.json());
}

/** Null when the file could not be fetched; a file that is not a deck is skipped, not an error. */
async function fetchDeckFile(entry: ListedFile): Promise<CommunityDeckFile | null | 'skip'> {
  try {
    const response = await request(entry.downloadUrl);
    if (!response.ok) {
      return null;
    }
    const file = parseCommunityFile(await response.json());
    return file !== null && `${file.deck_id}.json` === entry.name.toLowerCase() ? file : 'skip';
  } catch (error) {
    return error instanceof CommunityError ? null : 'skip';
  }
}

/** Only the manifest is fetched, never the zip. Null when it could not be fetched; one that is not a manifest is skipped. */
async function fetchManifest(listed: ListedPackage): Promise<ListedManifest | null | 'skip'> {
  try {
    const response = await request(listed.manifestUrl);
    if (!response.ok) {
      return null;
    }
    const manifest = parseCommunityManifest(await response.json());
    return manifest !== null && manifest.deck_id === listed.deckId
      ? { manifest, zipUrl: listed.zipUrl }
      : 'skip';
  } catch (error) {
    return error instanceof CommunityError ? null : 'skip';
  }
}

type Outcome = { file: CommunityDeckFile } | { listed: ListedManifest } | null | 'skip';

// Runs every task, a few at a time, and returns the outcomes in task order.
async function runTasks(tasks: readonly (() => Promise<Outcome>)[]): Promise<Outcome[]> {
  const results: Outcome[] = new Array(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const index = next;
      next += 1;
      results[index] = await tasks[index]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(FETCH_CONCURRENCY, tasks.length) }, worker));
  return results;
}

type FolderListing = { files: ListedFile[] } | { error: unknown };

const settleListing = (url: string): Promise<FolderListing> =>
  listFolder(url).then(
    files => ({ files }),
    (error: unknown) => ({ error }),
  );

/**
 * Lists `decks/` and `packages/` and returns both kinds as one list. One folder failing leaves
 * the other's items; both failing is an error. A package is listed from its manifest alone.
 */
export async function fetchCommunityDecks(): Promise<CommunityItem[]> {
  const [decksListing, packagesListing] = await Promise.all([
    settleListing(DECKS_URL),
    settleListing(PACKAGES_URL),
  ]);
  if ('error' in decksListing && 'error' in packagesListing) {
    throw decksListing.error;
  }
  const deckEntries = ('files' in decksListing ? decksListing.files : [])
    .filter(entry => entry.name.endsWith('.json'))
    .slice(0, MAX_LISTED_DECKS);
  const packageEntries = pairPackageListing('files' in packagesListing ? packagesListing.files : []).slice(
    0,
    MAX_LISTED_DECKS - deckEntries.length,
  );

  const tasks: (() => Promise<Outcome>)[] = [
    ...deckEntries.map(
      entry => async (): Promise<Outcome> => {
        const result = await fetchDeckFile(entry);
        return result === null || result === 'skip' ? result : { file: result };
      },
    ),
    ...packageEntries.map(
      entry => async (): Promise<Outcome> => {
        const result = await fetchManifest(entry);
        return result === null || result === 'skip' ? result : { listed: result };
      },
    ),
  ];
  const outcomes = await runTasks(tasks);

  if (tasks.length > 0 && outcomes.every(outcome => outcome === null)) {
    throw new CommunityError('network', 'No deck file could be fetched.');
  }
  const files: CommunityDeckFile[] = [];
  const manifests: ListedManifest[] = [];
  for (const outcome of outcomes) {
    if (outcome !== null && outcome !== 'skip') {
      if ('file' in outcome) {
        files.push(outcome.file);
      } else {
        manifests.push(outcome.listed);
      }
    }
  }
  return mergeCommunityItems(files, manifests);
}

/** What a publish that the Worker refused is, as the user should hear it. */
export async function publishFailure(response: Response): Promise<CommunityError> {
  let error: string | null = null;
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.error === 'string') {
      error = body.error;
    }
  } catch {
    // An answer with no JSON body is judged by its status alone.
  }
  return new CommunityError(
    publishErrorCode(response.status, error),
    `The community service answered ${response.status}${error === null ? '' : ` (${error})`}.`,
  );
}

/** Creates or updates the deck's file through the Worker; resolves when the Worker accepted it. */
export async function publishCommunityDeck(payload: CommunityPayload): Promise<void> {
  const response = await request(COMMUNITY_WORKER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await publishFailure(response);
  }
}
