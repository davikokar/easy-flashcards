import { hashAuthor, isUuid } from '../../src/utils/communityDeck';
import {
  MAX_SHARED_PACKAGE_BYTES,
  buildCommunityManifest,
  parseCommunityManifest,
  serializeCommunityManifest,
  validateSharedPackage,
} from '../../src/utils/communityPackage';
import type { CommunityManifest, SharedPackageProblem } from '../../src/utils/communityPackage';
import type { DeckStore, PublishResult } from './publish';

// What a multipart body may add to the zip: boundaries, part headers and the two text fields.
export const MULTIPART_ALLOWANCE_BYTES = 64 * 1024;
export const MAX_PACKAGE_REQUEST_BYTES = MAX_SHARED_PACKAGE_BYTES + MULTIPART_ALLOWANCE_BYTES;

/** The repository as the package publisher needs it: the deck store plus byte writes and a sha lookup that downloads nothing. */
export interface PackageStore extends DeckStore {
  /** The blob sha of the file, or null when there is none. Never returns the content. */
  sha(path: string): Promise<string | null>;
  /** `sha` is the existing file's, or undefined when creating. */
  writeBytes(
    path: string,
    bytes: Uint8Array,
    sha: string | undefined,
    message: string,
  ): Promise<'ok' | 'conflict'>;
}

/** The request's two text fields, as received: `publishPackage` checks them. `authorUuid` is the secret. */
export interface PackageRequest {
  deckId: string;
  authorUuid: string;
}

// A package over the cap, or whose deck file is, is `too_large`; every other problem names itself.
function failureOf(problem: SharedPackageProblem): PublishResult {
  if (problem === 'zipTooLarge' || problem === 'deckFileTooLarge') {
    return { status: 413, body: { error: 'too_large' } };
  }
  return { status: 400, body: { error: problem } };
}

/**
 * Publishes `packages/<deck_id>.zip` and then its manifest `packages/<deck_id>.json` (ADR-0025).
 * The zip goes first, so a manifest never points at a zip that was not written; a failure between
 * the two leaves an invisible zip or a stale manifest, and a retry repairs either. The secret
 * `authorUuid` is hashed and never written, logged or returned.
 */
export async function publishPackage(
  request: PackageRequest,
  zip: Uint8Array,
  store: PackageStore,
): Promise<PublishResult> {
  if (!isUuid(request.deckId)) {
    return { status: 400, body: { error: 'badDeckId' } };
  }
  if (!isUuid(request.authorUuid)) {
    return { status: 400, body: { error: 'badAuthorUuid' } };
  }
  const deckId = request.deckId.toLowerCase();
  const authorHash = hashAuthor(request.authorUuid);

  const checked = validateSharedPackage(zip, { deckId, authorHash });
  if (!checked.ok) {
    return failureOf(checked.problem);
  }

  const zipPath = `packages/${deckId}.zip`;
  const manifestPath = `packages/${deckId}.json`;
  const [deckSha, existingManifest, zipSha] = await Promise.all([
    store.sha(`decks/${deckId}.json`),
    store.read(manifestPath),
    store.sha(zipPath),
  ]);
  if (deckSha !== null) {
    return { status: 409, body: { error: 'kind_mismatch' } };
  }
  if (existingManifest !== null) {
    let current: CommunityManifest | null = null;
    try {
      current = parseCommunityManifest(JSON.parse(existingManifest.text));
    } catch {
      // Unreadable reads as null, like a manifest that is not one.
    }
    if (current === null) {
      return { status: 409, body: { error: 'existing_file_unreadable' } };
    }
    if (current.author_hash !== authorHash) {
      return { status: 403, body: { error: 'not_owner' } };
    }
  }

  const message = `${existingManifest ? 'Update' : 'Add'} package ${deckId}`;
  const zipOutcome = await store.writeBytes(zipPath, zip, zipSha ?? undefined, message);
  if (zipOutcome === 'conflict') {
    return { status: 409, body: { error: 'conflict' } };
  }
  const manifest = buildCommunityManifest({
    deckId,
    authorHash,
    content: checked.content,
    size: checked.size,
  });
  const manifestOutcome = await store.write(
    manifestPath,
    serializeCommunityManifest(manifest),
    existingManifest?.sha,
    message,
  );
  if (manifestOutcome === 'conflict') {
    return { status: 409, body: { error: 'conflict' } };
  }
  return { status: 200, body: { ok: true, created: existingManifest === null } };
}
