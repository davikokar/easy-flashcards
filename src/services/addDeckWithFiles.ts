import type { ParsedCard } from '../utils/deckImport';
import type { Deck } from '../types';
import { StagedDeckFiles, commitStagedDeckFiles, discardStagedDeckFiles } from './deckFiles';

export type NewDeckInput = {
  name: string;
  description: string;
  categoryId: string | null;
  sourceFileName: string | null;
  communityId?: string;
  cards: ParsedCard[];
};

/**
 * Adds an imported or downloaded deck and moves its staged files under the new deck's id. The one
 * path a picked zip and a community package share. If the files cannot be saved the deck is deleted
 * again, so the user never keeps a deck whose files were lost, and the error is thrown. Staged
 * files that are not committed are discarded, so the caller has nothing to clean up.
 */
export async function addDeckWithFiles(
  input: NewDeckInput,
  staged: StagedDeckFiles | null,
  actions: { addDeck: (input: NewDeckInput) => Deck; deleteDeck: (deckId: string) => void },
): Promise<Deck> {
  let deck: Deck;
  try {
    deck = actions.addDeck(input);
  } catch (addError) {
    if (staged) {
      await discardStagedDeckFiles(staged);
    }
    throw addError;
  }
  if (staged) {
    try {
      await commitStagedDeckFiles(staged, deck.id);
    } catch (commitError) {
      actions.deleteDeck(deck.id);
      await discardStagedDeckFiles(staged);
      throw commitError;
    }
  }
  return deck;
}
