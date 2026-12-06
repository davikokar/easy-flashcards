import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { Answer, Category, CategoryIcon, Deck, DeckList, Session } from '../types';
import { ParsedCard } from '../utils/deckImport';
import { DeckEdit } from '../utils/deckEdit';
import { loadCategories, saveCategories } from '../storage/categoriesStorage';
import { loadDeckLists, saveDeckLists } from '../storage/deckListsStorage';
import { loadDecks, saveDecks } from '../storage/decksStorage';
import { loadSessions, saveSessions } from '../storage/sessionsStorage';
import { deleteDeckFiles, sweepDeckFiles } from '../services/deckFiles';
import { State, initialState, reducer } from './reducer';

type SessionOptions = { inverted: boolean };

/** What a list's form commits: the name as typed, the chosen decks and the chosen categories. */
type DeckListInput = { name: string; deckIds: string[]; categoryIds: string[] };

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
  /** The caller validates the name first (validateDeckListName); this trims it and mints the id. The reducer keeps only the ids that resolve, so the returned list still carries the request. Not idempotent: guard a second Save. */
  addDeckList: (input: DeckListInput) => DeckList;
  /** An unknown list is ignored. */
  updateDeckList: (listId: string, input: DeckListInput) => void;
  deleteDeckList: (listId: string) => void;
  setDeckListVisible: (listId: string, visible: boolean) => void;
  setAllListVisible: (visible: boolean) => void;
  /** null removes the filter. Ignored for an unknown or hidden list, and while the list area is closed. */
  selectDeckList: (listId: string | null) => void;
  openListArea: () => void;
  /** Also removes the filter. */
  closeListArea: () => void;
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
    Promise.all([loadDecks(), loadSessions(), loadCategories(), loadDeckLists()])
      .then(async ([decks, sessions, categories, deckLists]) => {
        if (cancelled) {
          return;
        }
        // Never after a failed load: the loaded decks are what the sweep compares with.
        await sweepDeckFiles(decks.map(deck => deck.id));
        if (!cancelled) {
          dispatch({
            type: 'loaded',
            decks,
            sessions,
            categories,
            deckLists: deckLists.lists,
            allListVisible: deckLists.allVisible,
          });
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
      saveDeckLists({ allVisible: state.allListVisible, lists: state.deckLists }),
    ]).catch(() => {
      // Persistence failures must not break the running session.
    });
    // The selection (activeDeckListId, listAreaOpen) is never saved, so it is not a dependency.
  }, [
    state.decks,
    state.sessions,
    state.categories,
    state.deckLists,
    state.allListVisible,
    state.isLoading,
    state.error,
  ]);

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

  const addDeckList = useCallback<DecksContextValue['addDeckList']>(input => {
    const list: DeckList = {
      id: createId('decklist'),
      name: input.name.trim(),
      deckIds: input.deckIds,
      categoryIds: input.categoryIds,
      visible: true,
      createdAt: Date.now(),
    };
    dispatch({ type: 'addDeckList', list });
    return list;
  }, []);

  const updateDeckList = useCallback<DecksContextValue['updateDeckList']>((listId, input) => {
    dispatch({
      type: 'updateDeckList',
      listId,
      name: input.name.trim(),
      deckIds: input.deckIds,
      categoryIds: input.categoryIds,
    });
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
      addDeckList,
      updateDeckList,
      deleteDeckList: listId => dispatch({ type: 'deleteDeckList', listId }),
      setDeckListVisible: (listId, visible) =>
        dispatch({ type: 'setDeckListVisible', listId, visible }),
      setAllListVisible: visible => dispatch({ type: 'setAllListVisible', visible }),
      selectDeckList: listId => dispatch({ type: 'selectDeckList', listId }),
      openListArea: () => dispatch({ type: 'setListAreaOpen', open: true }),
      closeListArea: () => dispatch({ type: 'setListAreaOpen', open: false }),
    }),
    [
      state,
      addDeck,
      updateDeck,
      deleteDeck,
      startSession,
      replaySession,
      addCategory,
      addDeckList,
      updateDeckList,
    ],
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
