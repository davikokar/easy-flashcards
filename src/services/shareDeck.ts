import type { Category, Deck } from '../types';
import { categoryReference } from '../utils/categories';
import { buildCommunityPayload, hashAuthor } from '../utils/communityDeck';
import { buildSharedPackage, CommunityError, sharedPackageProblem } from '../utils/communityTransfer';
import type { DeckFile } from '../utils/deckPackage';
import { publishCommunityDeck } from './communityDecks';
import { publishCommunityPackage } from './communityPackages';
import { readDeckFilesStrict } from './deckFiles';
import { getOrCreateAuthorUuid, newCommunityDeckId } from './identity';

/**
 * Publishes a deck, or updates its published copy: as a zip when the deck has files (ADR-0025),
 * as a JSON file when it has none. `linkDeck` is called with the deck's community id before the
 * request, so a retry after a timeout updates the same file instead of creating another — but
 * only once the deck is known to fit, so a deck that is too large is never linked.
 */
export async function shareDeckToCommunity(
  deck: Deck,
  category: Category | null,
  linkDeck: (communityId: string) => void,
): Promise<void> {
  const authorUuid = await getOrCreateAuthorUuid();
  const communityId = deck.communityId ?? newCommunityDeckId();
  const payload = buildCommunityPayload(deck, communityId, authorUuid, categoryReference(category));
  if (payload.title === '' || payload.cards.length === 0) {
    throw new CommunityError('invalid', 'The deck has no title or no complete card.');
  }

  // Strict, so a file that cannot be read stops the share before anything is linked or published.
  let files: DeckFile[];
  try {
    files = await readDeckFilesStrict(deck.id);
  } catch (readError) {
    const reason = readError instanceof Error ? readError.message : 'unknown error';
    throw new CommunityError('filesUnreadable', `The deck's files could not be read: ${reason}`);
  }
  if (files.length === 0) {
    if (deck.communityId === undefined) {
      linkDeck(communityId);
    }
    await publishCommunityDeck(payload);
    return;
  }

  // The package holds the author's hash and never `author_uuid`; the secret only goes in the request.
  const authorHash = hashAuthor(authorUuid);
  const { zip, deckFileBytes } = buildSharedPackage({
    deckId: communityId,
    authorHash,
    content: payload,
    files,
  });
  const problem = sharedPackageProblem(zip, deckFileBytes, { deckId: communityId, authorHash });
  if (problem !== null) {
    throw new CommunityError(problem, `The package cannot be shared: ${problem}.`);
  }
  if (deck.communityId === undefined) {
    linkDeck(communityId);
  }
  await publishCommunityPackage(communityId, authorUuid, zip);
}
