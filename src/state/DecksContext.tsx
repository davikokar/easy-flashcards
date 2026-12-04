import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { Answer, Category, CategoryIcon, Deck, Session } from '../types';
import { ParsedCard } from '../utils/deckImport';
import { DeckEdit } from '../utils/deckEdit';
import { loadCategories, saveCategories } from '../storage/categoriesStorage';
import { loadDecks, saveDecks } from '../storage/decksStorage';
import { loadSessions, saveSessions } from '../storage/sessionsStorage';
import { deleteDeckFiles, sweepDeckFiles } from '../services/deckFiles';
import { State, initialState, reducer } from './reducer';

type SessionOptions = { inverted: boolean };

type DecksContextValue = State & {
  getDeck: (deckId: string) => Deck | undefined;
  getSession: (sessionId: string) => Session | undefined;
  /** `categoryId` is a request, an id or an imported file's category reference; the reducer stores the id it resolves to, else null. The returned deck still carries the request. */
  addDeck: (input: {
    name: string;
    description: string;
    categoryId: string | null;
    sourceFileName: string | null;
    /** Set only for a downloaded copy of the user's own community deck (ADR-0022). */
    communityId?: string;
    cards: ParsedCard[];
  }) => Deck;
  updateDeck: (deckId: string, edit: DeckEdit) => void;
  deleteDeck: (deckId: string) => void;
  setDeckCommunityId: (deckId: string, communityId: string) => void;
  startSession: (deck: Deck, options: SessionOptions, cardIds?: string[]) => Session;
  replaySession: (
    sourceSessionId: string,
    deck: Deck,
    options: SessionOptions,
    cardIds: string[],
  ) => Session;
  recordAnswer: (sessionId: string, cardId: string, answer: Answer) => void;
  recordReviewAnswer: (sessionId: string, cardId: string, answer: Answer) => void;
  deleteSession: (sessionId: string) => void;
  deleteActiveSessions: () => void;
  clearCompletedSessions: () => void;
  clearSession: (sessionId: string) => void;
  resetDeckStats: (deckId: string) => void;
  /** The caller validates the name first (validateCategoryName); this trims it and mints the id. */
  addCategory: (input: { name: string; color: string; icon: CategoryIcon }) => Category;
  deleteCategory: (categoryId: string) => void;
};

const DecksContext = createContext<DecksContextValue | null>(null);

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function createSession(
  deck: Deck,
  options: SessionOptions,
  cardIds: string[] | undefined,
): Session {
  const now = Date.now();
  return {
    id: createId('session'),
    deckId: deck.id,
    deckName: deck.name,
    cardIds: cardIds ?? deck.cards.map(card => card.id),
    results: [],
    startedAt: now,
    updatedAt: now,
    completedAt: null,
    clearedAt: null,
    fixedCardIds: [],
    inverted: options.inverted,
  };
}

export function DecksProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const hasLoaded = useRef(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadDecks(), loadSessions(), loadCategories()])
      .then(async ([decks, sessions, categories]) => {
        if (cancelled) {
          return;
        }
        // Never after a failed load: the loaded decks are what the sweep compares with.
        await sweepDeckFiles(decks.map(deck => deck.id));
        if (!cancelled) {
          dispatch({ type: 'loaded', decks, sessions, categories });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          dispatch({
            type: 'loadFailed',
            // Diagnostic only: the Decks screen shows its own translated message for any load error.
            message: error instanceof Error ? error.message : 'Could not read saved decks.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // After a failed load the state is empty, so saving it would overwrite what is stored.
    if (state.isLoading || state.error !== null) {
      return;
    }
    if (!hasLoaded.current) {
      hasLoaded.current = true;
      return;
    }
    Promise.all([
      saveDecks(state.decks),
      saveSessions(state.sessions),
      saveCategories(state.categories),
    ]).catch(() => {
      // Persistence failures must not break the running session.
    });
  }, [state.decks, state.sessions, state.categories, state.isLoading, state.error]);

  const addDeck = useCallback<DecksContextValue['addDeck']>(input => {
    const deck: Deck = {
      id: createId('deck'),
      name: input.name,
      description: input.description,
      categoryId: input.categoryId,
      sourceFileName: input.sourceFileName,
      createdAt: Date.now(),
      lastStudiedAt: null,
      ...(input.communityId ? { communityId: input.communityId } : {}),
      cards: input.cards.map(card => ({
        id: createId('card'),
        question: card.question,
        answer: card.answer,
        okCount: 0,
        okeishCount: 0,
        notOkCount: 0,
        lastReviewedAt: null,
      })),
    };
    dispatch({ type: 'addDeck', deck });
    return deck;
  }, []);

  const updateDeck = useCallback<DecksContextValue['updateDeck']>((deckId, edit) => {
    dispatch({
      type: 'updateDeck',
      deckId,
      name: edit.name,
      description: edit.description,
      categoryId: edit.categoryId,
      cards: edit.cards.map(card => ({ ...card, id: card.id ?? createId('card') })),
      at: Date.now(),
    });
  }, []);

  const deleteDeck = useCallback<DecksContextValue['deleteDeck']>(deckId => {
    dispatch({ type: 'deleteDeck', deckId });
    // Best effort: the launch sweep removes the folder if this fails.
    deleteDeckFiles(deckId).catch(() => undefined);
  }, []);

  const startSession = useCallback<DecksContextValue['startSession']>(
    (deck, options, cardIds) => {
      const session = createSession(deck, options, cardIds);
      dispatch({ type: 'startSession', session });
      return session;
    },
    [],
  );

  const replaySession = useCallback<DecksContextValue['replaySession']>(
    (sourceSessionId, deck, options, cardIds) => {
      const session = createSession(deck, options, cardIds);
      dispatch({ type: 'replaySession', session, sourceSessionId, at: session.startedAt });
      return session;
    },
    [],
  );

  const addCategory = useCallback<DecksContextValue['addCategory']>(input => {
    const category: Category = {
      id: createId('category'),
      name: input.name.trim(),
      color: input.color,
      icon: input.icon,
      createdAt: Date.now(),
    };
    dispatch({ type: 'addCategory', category });
    return category;
  }, []);

  const value = useMemo<DecksContextValue>(
    () => ({
      ...state,
      getDeck: deckId => state.decks.find(deck => deck.id === deckId),
      getSession: sessionId => state.sessions.find(session => session.id === sessionId),
      addDeck,
      updateDeck,
      deleteDeck,
      setDeckCommunityId: (deckId, communityId) =>
        dispatch({ type: 'setDeckCommunityId', deckId, communityId }),
      startSession,
      replaySession,
      recordAnswer: (sessionId, cardId, answer) =>
        dispatch({ type: 'recordAnswer', sessionId, cardId, answer, at: Date.now() }),
      recordReviewAnswer: (sessionId, cardId, answer) =>
        dispatch({ type: 'recordReviewAnswer', sessionId, cardId, answer }),
      deleteSession: sessionId => dispatch({ type: 'deleteSession', sessionId }),
      deleteActiveSessions: () => dispatch({ type: 'deleteActiveSessions' }),
      clearCompletedSessions: () => dispatch({ type: 'clearCompletedSessions', at: Date.now() }),
      clearSession: sessionId => dispatch({ type: 'clearSession', sessionId, at: Date.now() }),
      resetDeckStats: deckId => dispatch({ type: 'resetDeckStats', deckId }),
      addCategory,
      deleteCategory: categoryId => dispatch({ type: 'deleteCategory', categoryId }),
    }),
    [state, addDeck, updateDeck, deleteDeck, startSession, replaySession, addCategory],
  );

  return <DecksContext.Provider value={value}>{children}</DecksContext.Provider>;
}

export function useDecks(): DecksContextValue {
  const context = useContext(DecksContext);
  if (!context) {
    throw new Error('useDecks must be used inside a DecksProvider');
  }
  return context;
}
