import {
  CachesDirectoryPath,
  downloadFile,
  readFile,
  stat,
  stopDownload,
  unlink,
  writeFile,
} from '@dr.pogodin/react-native-fs';
import { loadAuthorUuid } from '../storage/identityStorage';
import { CommunityPackageItem, MAX_SHARED_PACKAGE_BYTES } from '../utils/communityPackage';
import {
  CommunityError,
  DownloadSizeProblem,
  downloadSizeErrorCode,
  downloadSizeProblem,
  keepsCommunityId,
  readCommunityPackage,
} from '../utils/communityTransfer';
import { ParsedDeckJson } from '../utils/deckImport';
import { pathToFileUri } from '../utils/fileUri';
import { base64ToBytes, bytesToBase64 } from '../utils/zipArchive';
import { COMMUNITY_WORKER_URL, publishFailure, request } from './communityDecks';
import { StagedDeckFiles, stageDeckFiles } from './deckFiles';

// A package is megabytes, so it gets more time than the listing's small requests (ADR-0025).
const UPLOAD_TIMEOUT_MS = 90000;
const DOWNLOAD_CONNECTION_TIMEOUT_MS = 15000;
const DOWNLOAD_READ_TIMEOUT_MS = 30000;
const DOWNLOAD_PROGRESS_INTERVAL_MS = 250;

// Fixed names, never derived from user text: one share and one download run at a time.
const UPLOAD_CACHE_FILE_NAME = 'easy-flashcards-share.zip';
const DOWNLOAD_CACHE_FILE_NAME = 'easy-flashcards-community-download.zip';

function removeQuietly(path: string): Promise<void> {
  return unlink(path).catch(() => undefined);
}

/**
 * Publishes a deck with files through the Worker's `POST /package`: `deck_id` and `author_uuid`
 * as text fields and the zip as the `package` file part, read from the cache by the network layer
 * so it is never held a second time in JavaScript. The secret goes in the request only; the zip
 * holds the hash. Resolves when the Worker accepted it.
 */
export async function publishCommunityPackage(
  deckId: string,
  authorUuid: string,
  zip: Uint8Array,
): Promise<void> {
  const path = `${CachesDirectoryPath}/${UPLOAD_CACHE_FILE_NAME}`;
  try {
    await writeFile(path, bytesToBase64(zip), 'base64');
    const form = new FormData();
    form.append('deck_id', deckId);
    form.append('author_uuid', authorUuid);
    form.append('package', { uri: pathToFileUri(path), type: 'application/zip', name: 'package.zip' });
    // No Content-Type header: fetch sets multipart/form-data with the boundary itself.
    const response = await request(
      `${COMMUNITY_WORKER_URL}/package`,
      // `new FormData()` is undici's type (from @types/node, which jest's types pull in), not React Native's that BodyInit_ expects.
      { method: 'POST', headers: { Accept: 'application/json' }, body: form as unknown as RequestInit['body'] },
      UPLOAD_TIMEOUT_MS,
    );
    if (!response.ok) {
      throw await publishFailure(response);
    }
  } finally {
    await removeQuietly(path);
  }
}

// Streams the zip to `path`, stopping it as soon as it is known to be over the cap or not the size
// the manifest said, then checks what landed on disk. Returns the zip's bytes.
async function fetchPackageBytes(item: CommunityPackageItem, path: string): Promise<Uint8Array> {
  const found: { problem: DownloadSizeProblem | null } = { problem: null };
  const judge = (jobId: number, bytes: number, complete: boolean) => {
    const problem = downloadSizeProblem(bytes, item.size, MAX_SHARED_PACKAGE_BYTES, complete);
    if (problem !== null && found.problem === null) {
      found.problem = problem;
      stopDownload(jobId);
    }
  };

  let statusCode: number;
  try {
    const job = downloadFile({
      fromUrl: item.downloadUrl,
      toFile: path,
      connectionTimeout: DOWNLOAD_CONNECTION_TIMEOUT_MS,
      readTimeout: DOWNLOAD_READ_TIMEOUT_MS,
      progressInterval: DOWNLOAD_PROGRESS_INTERVAL_MS,
      // `contentLength` is not known (zero or negative) for a chunked or compressed answer.
      begin: ({ jobId, contentLength }) => {
        if (contentLength > 0) {
          judge(jobId, contentLength, true);
        }
      },
      progress: ({ jobId, bytesWritten }) => judge(jobId, bytesWritten, false),
    });
    ({ statusCode } = await job.promise);
  } catch (downloadError) {
    if (found.problem !== null) {
      throw new CommunityError(
        downloadSizeErrorCode(found.problem),
        `The download was stopped: ${found.problem}.`,
      );
    }
    throw new CommunityError(
      'network',
      `The package could not be downloaded: ${downloadError instanceof Error ? downloadError.message : 'unknown error'}`,
    );
  }

  if (statusCode === 404) {
    throw new CommunityError('packageMismatch', 'The package is no longer in the community.');
  }
  if (statusCode < 200 || statusCode >= 300) {
    throw new CommunityError('server', `The package download failed with status ${statusCode}.`);
  }
  const { size } = await stat(path);
  const problem = found.problem ?? downloadSizeProblem(size, item.size, MAX_SHARED_PACKAGE_BYTES, true);
  if (problem !== null) {
    throw new CommunityError(
      downloadSizeErrorCode(problem),
      `The package is not the size listed: ${problem}.`,
    );
  }
  return base64ToBytes(await readFile(path, 'base64'));
}

export type DownloadedCommunityPackage = {
  deck: ParsedDeckJson;
  /** Where the package's files wait for the new deck's id; null when the zip held only its deck file. */
  staged: StagedDeckFiles | null;
  /** Distinct files the cards or the CSS refer to that were not in the zip. */
  missingFileCount: number;
  /** True for the user's own deck: the new deck then keeps the package's `deck_id` as its `communityId`. */
  isOwn: boolean;
};

/**
 * Downloads a package when the user asks, reads it as a picked zip is read, and stages its files.
 * The caller owns the staged files: it commits them under the new deck's id (`addDeckWithFiles`) or
 * discards them. Throws `CommunityError` for the network, the size and the listing's mismatch, and
 * `DeckImportError` for what is in the zip. The cache file is always deleted.
 */
export async function downloadCommunityPackage(
  item: CommunityPackageItem,
): Promise<DownloadedCommunityPackage> {
  const path = `${CachesDirectoryPath}/${DOWNLOAD_CACHE_FILE_NAME}`;
  try {
    const bytes = await fetchPackageBytes(item, path);
    const read = readCommunityPackage(bytes, { deckId: item.deck_id, authorHash: item.author_hash });
    const authorUuid = await loadAuthorUuid().catch(() => null);
    const staged = await stageDeckFiles(read.files);
    return {
      deck: read.deck,
      staged,
      missingFileCount: read.missingFileCount,
      isOwn: keepsCommunityId(read, item, authorUuid),
    };
  } finally {
    await removeQuietly(path);
  }
}
