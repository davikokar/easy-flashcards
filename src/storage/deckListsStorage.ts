import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeckListsData } from '../types';
import { normalizeDeckListsData } from '../utils/deckLists';

const DECK_LISTS_KEY = '@easy-flashcards/deck-lists/v1';

export async function loadDeckLists(): Promise<DeckListsData> {
  const raw = await AsyncStorage.getItem(DECK_LISTS_KEY);
  return normalizeDeckListsData(raw);
}

export async function saveDeckLists(data: DeckListsData): Promise<void> {
  await AsyncStorage.setItem(DECK_LISTS_KEY, JSON.stringify(data));
}
