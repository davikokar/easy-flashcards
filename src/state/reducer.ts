import { Answer, AnswerTally, Category, Deck, DeckList, Session, SessionResult } from '../types';
import { findCategory, resolveCategoryReference } from '../utils/categories';
import { SavedCardDraft, applyDeckEdit, reconcileSession, removedCardIds } from '../utils/deckEdit';
import {
  resolveDeckListIds,
  stripCategoryFromLists,
  stripDeckFromLists,
} from '../utils/deckLists';
import {
  applyReviewAnswer,
  canRecordAnswer,
  clearCompletedSessionsAt,
  clearSessionAt,
  isSessionActive,
  prependSessionClearing,
} from '../utils/stats';

export type State = {
  decks: Deck[];
  sessions: Session[];
  /** Custom categories only; the defaults are constants. */
  categories: Category[];
  /** Saved with `allListVisible` under the deck-lists key (ADR-0026). */
  deckLists: DeckList[];
  allListVisible: boolean;
  /** Never saved: the list filtering the Decks, Learn and Statistics screens; null for none. */
  activeDeckListId: string | null;
  /** Never saved: whether the list area is showing. A list is active only while it is. */
  listAreaOpen: boolean;
  isLoading: boolean;
  error: string | null;
};

export type Action =
  | {
      type: 'loaded';
      decks: Deck[];
      sessions: Session[];
      categories: Category[];
      deckLists: DeckList[];
      allListVisible: boolean;
    }
  | { type: 'loadFailed'; message: string }
  | { type: 'addDeck'; deck: Deck }
  | {
      type: 'updateDeck';
      deckId: string;
      name: string;
      description: string;
      categoryId: string | null;
      cards: SavedCardDraft[];
      at: number;
    }
  | { type: 'deleteDeck'; deckId: string }
  | { type: 'setDeckCommunityId'; deckId: string; communityId: string }
  | { type: 'startSession'; session: Session }
  | { type: 'replaySession'; session: Session; sourceSessionId: string; at: number }
  | { type: 'recordAnswer'; sessionId: string; cardId: string; answer: Answer; at: number }
  | { type: 'recordReviewAnswer'; sessionId: string; cardId: string; answer: Answer }
  | { type: 'deleteSession'; sessionId: string }
  | { type: 'deleteActiveSessions' }
  | { type: 'clearCompletedSessions'; at: number }
  | { type: 'clearSession'; sessionId: string; at: number }
  | { type: 'resetDeckStats'; deckId: string }
  | { type: 'addCategory'; category: Category }
  | { type: 'deleteCategory'; categoryId: string }
  /** The list carries the request; the reducer keeps only the ids that resolve. */
  | { type: 'addDeckList'; list: DeckList }
  | {
      type: 'updateDeckList';
      listId: string;
      name: string;
      deckIds: string[];
      categoryIds: string[];
    }
  | { type: 'deleteDeckList'; listId: string }
  | { type: 'setDeckListVisible'; listId: string; visible: boolean }
  | { type: 'setAllListVisible'; visible: boolean }
  | { type: 'selectDeckList'; listId: string | null }
  | { type: 'setListAreaOpen'; open: boolean };

export const initialState: State = {
  decks: [],
  sessions: [],
  categories: [],
  deckLists: [],
  allListVisible: true,
  activeDeckListId: null,
  listAreaOpen: false,
  isLoading: true,
  error: null,
};

/** Takes a discarded session's answers back out of the deck's card counters; never below zero. */
function withdrawAnswers(deck: Deck, results: SessionResult[]): Deck {
  const withdrawn = new Map<string, AnswerTally>();
  for (const result of results) {
    const tally = withdrawn.get(result.cardId) ?? { okCount: 0, okeishCount: 0, notOkCount: 0 };
    if (result.answer === 'ok') {
      tally.okCount += 1;
    } else if (result.answer === 'okeish') {
      tally.okeishCount += 1;
    } else {
      tally.notOkCount += 1;
    }
    withdrawn.set(result.cardId, tally);
  }
  return {
    ...deck,
    cards: deck.cards.map(card => {
      const tally = withdrawn.get(card.id);
      return tally
        ? {
            ...card,
            okCount: Math.max(0, card.okCount - tally.okCount),
            okeishCount: Math.max(0, card.okeishCount - tally.okeishCount),
            notOkCount: Math.max(0, card.notOkCount - tally.notOkCount),
          }
        : card;
    }),
  };
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded':
      return {
        decks: action.decks,
        sessions: action.sessions,
        categories: action.categories,
        deckLists: action.deckLists,
        allListVisible: action.allListVisible,
        activeDeckListId: null,
        listAreaOpen: false,
        isLoading: false,
        error: null,
      };
    case 'loadFailed':
      return {
        ...state,
        activeDeckListId: null,
        listAreaOpen: false,
        isLoading: false,
        error: action.message,
      };
    case 'addDeck': {
      // The request is an id from the New deck screen, or a category reference from an import.
      const categoryId =
        resolveCategoryReference(action.deck.categoryId, state.categories)?.id ?? null;
      return { ...state, decks: [{ ...action.deck, categoryId }, ...state.decks] };
    }
    case 'updateDeck': {
      const deck = state.decks.find(item => item.id === action.deckId);
      if (!deck) {
        return state;
      }
      const removed = removedCardIds(deck, action.cards);
      const categoryId = findCategory(action.categoryId, state.categories)?.id ?? null;
      return {
        ...state,
        decks: state.decks.map(item =>
          item === deck
            ? applyDeckEdit(deck, action.name, action.description, categoryId, action.cards)
            : item,
        ),
        sessions: state.sessions.flatMap(session => {
          if (session.deckId !== deck.id) {
            return [session];
          }
          const next = reconcileSession(session, action.name, removed, action.at);
          return next ? [next] : [];
        }),
      };
    }
    case 'deleteDeck':
      return {
        ...state,
        decks: state.decks.filter(deck => deck.id !== action.deckId),
        sessions: state.sessions.filter(session => session.deckId !== action.deckId),
        deckLists: stripDeckFromLists(state.deckLists, action.deckId),
      };
    case 'setDeckCommunityId': {
      const deck = state.decks.find(item => item.id === action.deckId);
      if (!deck || deck.communityId === action.communityId) {
        return state;
      }
      return {
        ...state,
        decks: state.decks.map(item =>
          item === deck ? { ...deck, communityId: action.communityId } : item,
        ),
      };
    }
    case 'startSession':
      return { ...state, sessions: [action.session, ...state.sessions] };
    case 'replaySession':
      return {
        ...state,
        sessions: prependSessionClearing(
          state.sessions,
          action.session,
          action.sourceSessionId,
          action.at,
        ),
      };
    case 'recordReviewAnswer': {
      const sessions = applyReviewAnswer(
        state.sessions,
        action.sessionId,
        action.cardId,
        action.answer,
      );
      return sessions === state.sessions ? state : { ...state, sessions };
    }
    case 'recordAnswer': {
      const session = state.sessions.find(item => item.id === action.sessionId);
      if (!session || !canRecordAnswer(session, action.cardId)) {
        return state;
      }
      const results = [
        ...session.results,
        { cardId: action.cardId, answer: action.answer, answeredAt: action.at },
      ];
      const updatedSession: Session = {
        ...session,
        results,
        updatedAt: action.at,
        completedAt: results.length >= session.cardIds.length ? action.at : null,
      };
      return {
        ...state,
        sessions: state.sessions.map(item => (item.id === session.id ? updatedSession : item)),
        decks: state.decks.map(deck => {
          if (deck.id !== session.deckId) {
            return deck;
          }
          return {
            ...deck,
            lastStudiedAt: action.at,
            cards: deck.cards.map(card =>
              card.id === action.cardId
                ? {
                    ...card,
                    okCount: card.okCount + (action.answer === 'ok' ? 1 : 0),
                    okeishCount: card.okeishCount + (action.answer === 'okeish' ? 1 : 0),
                    notOkCount: card.notOkCount + (action.answer === 'notOk' ? 1 : 0),
                    lastReviewedAt: action.at,
                  }
                : card,
            ),
          };
        }),
      };
    }
    case 'deleteSession': {
      const session = state.sessions.find(item => item.id === action.sessionId);
      if (!session || !isSessionActive(session)) {
        return state;
      }
      return {
        ...state,
        sessions: state.sessions.filter(item => item !== session),
        decks: state.decks.map(deck =>
          deck.id === session.deckId ? withdrawAnswers(deck, session.results) : deck,
        ),
      };
    }
    case 'deleteActiveSessions': {
      const active = state.sessions.filter(isSessionActive);
      if (active.length === 0) {
        return state;
      }
      const resultsByDeck = new Map<string, SessionResult[]>();
      for (const session of active) {
        resultsByDeck.set(session.deckId, [
          ...(resultsByDeck.get(session.deckId) ?? []),
          ...session.results,
        ]);
      }
      return {
        ...state,
        sessions: state.sessions.filter(session => !isSessionActive(session)),
        decks: state.decks.map(deck => {
          const results = resultsByDeck.get(deck.id);
          return results && results.length > 0 ? withdrawAnswers(deck, results) : deck;
        }),
      };
    }
    case 'clearCompletedSessions': {
      const sessions = clearCompletedSessionsAt(state.sessions, action.at);
      return sessions === state.sessions ? state : { ...state, sessions };
    }
    case 'clearSession': {
      const sessions = clearSessionAt(state.sessions, action.sessionId, action.at);
      return sessions === state.sessions ? state : { ...state, sessions };
    }
    case 'resetDeckStats':
      return {
        ...state,
        sessions: state.sessions.filter(session => session.deckId !== action.deckId),
        decks: state.decks.map(deck =>
          deck.id === action.deckId
            ? {
                ...deck,
                lastStudiedAt: null,
                cards: deck.cards.map(card => ({
                  ...card,
                  okCount: 0,
                  okeishCount: 0,
                  notOkCount: 0,
                  lastReviewedAt: null,
                })),
              }
            : deck,
        ),
      };
    case 'addCategory':
      return { ...state, categories: [...state.categories, action.category] };
    case 'deleteCategory': {
      // Defaults are not in state, so a default id falls through to the same state.
      if (!state.categories.some(category => category.id === action.categoryId)) {
        return state;
      }
      return {
        ...state,
        categories: state.categories.filter(category => category.id !== action.categoryId),
        decks: state.decks.map(deck =>
          deck.categoryId === action.categoryId ? { ...deck, categoryId: null } : deck,
        ),
        deckLists: stripCategoryFromLists(state.deckLists, action.categoryId),
      };
    }
    case 'addDeckList': {
      const ids = resolveDeckListIds(
        action.list.deckIds,
        action.list.categoryIds,
        state.decks,
        state.categories,
      );
      return { ...state, deckLists: [...state.deckLists, { ...action.list, ...ids }] };
    }
    case 'updateDeckList': {
      const list = state.deckLists.find(item => item.id === action.listId);
      if (!list) {
        return state;
      }
      const ids = resolveDeckListIds(
        action.deckIds,
        action.categoryIds,
        state.decks,
        state.categories,
      );
      return {
        ...state,
        deckLists: state.deckLists.map(item =>
          item === list ? { ...list, name: action.name, ...ids } : item,
        ),
      };
    }
    case 'deleteDeckList': {
      if (!state.deckLists.some(list => list.id === action.listId)) {
        return state;
      }
      return {
        ...state,
        deckLists: state.deckLists.filter(list => list.id !== action.listId),
        activeDeckListId: state.activeDeckListId === action.listId ? null : state.activeDeckListId,
      };
    }
    case 'setDeckListVisible': {
      const list = state.deckLists.find(item => item.id === action.listId);
      if (!list || list.visible === action.visible) {
        return state;
      }
      return {
        ...state,
        deckLists: state.deckLists.map(item =>
          item === list ? { ...list, visible: action.visible } : item,
        ),
        activeDeckListId:
          !action.visible && state.activeDeckListId === list.id ? null : state.activeDeckListId,
      };
    }
    case 'setAllListVisible':
      return state.allListVisible === action.visible
        ? state
        : { ...state, allListVisible: action.visible };
    case 'selectDeckList': {
      if (action.listId === null) {
        return state.activeDeckListId === null ? state : { ...state, activeDeckListId: null };
      }
      const list = state.deckLists.find(item => item.id === action.listId);
      if (!state.listAreaOpen || !list || !list.visible || state.activeDeckListId === list.id) {
        return state;
      }
      return { ...state, activeDeckListId: list.id };
    }
    case 'setListAreaOpen': {
      if (state.listAreaOpen === action.open) {
        return state;
      }
      // Closing the area removes the filter.
      return action.open
        ? { ...state, listAreaOpen: true }
        : { ...state, listAreaOpen: false, activeDeckListId: null };
    }
    default:
      return state;
  }
}
