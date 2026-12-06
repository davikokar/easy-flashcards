import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import DeckListArea from '../components/DeckListArea';
import EmptyState from '../components/EmptyState';
import HeaderToolbar from '../components/HeaderToolbar';
import ManageListsDialog from '../components/ManageListsDialog';
import SearchBar from '../components/SearchBar';
import SessionCard from '../components/SessionCard';
import SessionSwipeRow from '../components/SessionSwipeRow';
import { useT } from '../i18n/I18nProvider';
import { useDecks } from '../state/DecksContext';
import { LearnStackParamList, RootTabParamList } from '../navigation/types';
import { useOpenDeckListEditor } from '../navigation/useOpenDeckListEditor';
import { useOpenSettings } from '../navigation/useOpenSettings';
import { Category, Session } from '../types';
import {
  clearableSessionCount,
  formatDate,
  getReviewState,
  getSessionTally,
  isSessionActive,
  listedSessions,
  resolvableCardIds,
  sessionProgressShares,
  sortSessions,
} from '../utils/stats';
import { findCategory } from '../utils/categories';
import {
  filterDecksByList,
  filterSessionsByDecks,
  resolveActiveList,
  visibleDeckLists,
} from '../utils/deckLists';
import { filterByTitle } from '../utils/search';
import { colors, spacing } from '../theme';

type Props = CompositeScreenProps<
  NativeStackScreenProps<LearnStackParamList, 'LearnList'>,
  BottomTabScreenProps<RootTabParamList>
>;

export default function LearnScreen({ navigation }: Props) {
  const {
    decks,
    sessions,
    categories,
    deckLists,
    allListVisible,
    activeDeckListId,
    listAreaOpen,
    getDeck,
    replaySession,
    deleteSession,
    clearSession,
    clearCompletedSessions,
    deleteActiveSessions,
    selectDeckList,
    openListArea,
    closeListArea,
    setDeckListVisible,
    setAllListVisible,
  } = useDecks();
  const t = useT();
  const openSettings = useOpenSettings();
  const { openNew: openNewList, openEdit: openEditList } = useOpenDeckListEditor();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [manageOpen, setManageOpen] = useState(false);
  // Which of the Filter button and the Deck list area takes screen-reader focus after the other goes.
  const [focusArea, setFocusArea] = useState(false);
  const [focusFilter, setFocusFilter] = useState(false);
  const ordered = useMemo(() => sortSessions(listedSessions(sessions)), [sessions]);
  const activeList = useMemo(
    () => resolveActiveList(deckLists, activeDeckListId),
    [deckLists, activeDeckListId],
  );
  const areaLists = useMemo(() => visibleDeckLists(deckLists), [deckLists]);
  // A session whose deck has gone is in no list, so it shows only under All.
  const listSessions = useMemo(
    () =>
      activeList === null
        ? ordered
        : filterSessionsByDecks(ordered, filterDecksByList(decks, activeList, categories)),
    [ordered, decks, activeList, categories],
  );
  const visibleSessions = useMemo(
    () => filterByTitle(listSessions, query, session => session.deckName),
    [listSessions, query],
  );
  const clearableCount = useMemo(() => clearableSessionCount(sessions), [sessions]);
  const activeCount = useMemo(() => sessions.filter(isSessionActive).length, [sessions]);
  const reviewStates = useMemo(() => {
    const states = new Map<string, ReturnType<typeof getReviewState>>();
    for (const session of ordered) {
      states.set(session.id, getReviewState(session, getDeck(session.deckId)));
    }
    return states;
  }, [ordered, getDeck]);
  // A session stores no category: it takes its deck's, and none when the deck is gone.
  const sessionCategories = useMemo(() => {
    const byId = new Map<string, Category | null>();
    for (const session of ordered) {
      const deck = getDeck(session.deckId);
      byId.set(session.id, deck ? findCategory(deck.categoryId, categories) : null);
    }
    return byId;
  }, [ordered, getDeck, categories]);
  // Likewise the description: the deck's, and none when the deck is gone.
  const sessionDescriptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const session of ordered) {
      byId.set(session.id, getDeck(session.deckId)?.description ?? '');
    }
    return byId;
  }, [ordered, getDeck]);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setQuery('');
  }, []);
  const toggleSearch = useCallback(() => {
    if (searchOpen) {
      closeSearch();
    } else {
      setSearchOpen(true);
    }
  }, [searchOpen, closeSearch]);

  // Both bulk actions act on every session; while a list is active the alert says so.
  const confirmClearCompleted = useCallback(() => {
    if (clearableCount === 0) {
      Alert.alert(
        t('learn.clearCompletedSessionsAlert.title'),
        t('learn.clearCompletedSessionsAlert.nothingToClear'),
      );
      return;
    }
    Alert.alert(
      t('learn.clearCompletedSessionsAlert.title'),
      activeList === null
        ? t('learn.clearCompletedSessionsAlert.message', { count: clearableCount })
        : t('learn.clearCompletedSessionsAlert.messageInList', {
            count: clearableCount,
            name: activeList.name,
          }),
      [
        { text: t('common.actions.cancel'), style: 'cancel' },
        {
          text: t('common.actions.clear'),
          style: 'destructive',
          onPress: clearCompletedSessions,
        },
      ],
    );
  }, [clearableCount, clearCompletedSessions, activeList, t]);

  const confirmDiscardUncompleted = useCallback(() => {
    if (activeCount === 0) {
      Alert.alert(
        t('learn.discardUncompletedSessionsAlert.title'),
        t('learn.discardUncompletedSessionsAlert.nothingToDiscard'),
      );
      return;
    }
    Alert.alert(
      t('learn.discardUncompletedSessionsAlert.title'),
      activeList === null
        ? t('learn.discardUncompletedSessionsAlert.message', { count: activeCount })
        : t('learn.discardUncompletedSessionsAlert.messageInList', {
            count: activeCount,
            name: activeList.name,
          }),
      [
        { text: t('common.actions.cancel'), style: 'cancel' },
        {
          text: t('common.actions.discard'),
          style: 'destructive',
          onPress: deleteActiveSessions,
        },
      ],
    );
  }, [activeCount, deleteActiveSessions, activeList, t]);

  const showFilter = useCallback(() => {
    setFocusArea(true);
    setFocusFilter(false);
    openListArea();
  }, [openListArea]);
  const hideFilter = useCallback(() => {
    setFocusFilter(true);
    setFocusArea(false);
    closeListArea();
  }, [closeListArea]);
  const clearFocusArea = useCallback(() => setFocusArea(false), []);
  const clearFocusFilter = useCallback(() => setFocusFilter(false), []);
  const openManage = useCallback(() => setManageOpen(true), []);
  const closeManage = useCallback(() => setManageOpen(false), []);
  const newList = useCallback(() => {
    setManageOpen(false);
    openNewList();
  }, [openNewList]);
  const editList = useCallback(
    (listId: string) => {
      setManageOpen(false);
      openEditList(listId);
    },
    [openEditList],
  );

  const toolbar = useMemo(
    () => (
      <HeaderToolbar
        onSearch={toggleSearch}
        searchActive={searchOpen}
        searchLabel={t('learn.learnScreen.searchA11yLabel')}
        onFilter={showFilter}
        filterLabel={t('deckLists.filterButton.a11yLabel')}
        filterHidden={listAreaOpen}
        focusFilter={focusFilter}
        onFocusSent={clearFocusFilter}
        menuItems={[
          {
            label: t('learn.headerToolbar.clearCompletedItem'),
            icon: 'broom',
            destructive: true,
            onPress: confirmClearCompleted,
          },
          {
            label: t('learn.headerToolbar.discardUncompletedItem'),
            icon: 'delete',
            destructive: true,
            onPress: confirmDiscardUncompleted,
          },
        ]}
        onOpenSettings={openSettings}
      />
    ),
    [
      toggleSearch,
      searchOpen,
      showFilter,
      listAreaOpen,
      focusFilter,
      clearFocusFilter,
      confirmClearCompleted,
      confirmDiscardUncompleted,
      t,
      openSettings,
    ],
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      headerStyle: { backgroundColor: colors.background },
      headerTitleStyle: { color: colors.text, fontSize: 24, fontWeight: '700' },
      headerRight: () => toolbar,
    });
  }, [navigation, toolbar]);

  const confirmDelete = useCallback(
    (session: Session) => {
      if (isSessionActive(session)) {
        Alert.alert(
          t('learn.discardSessionAlert.title'),
          t('learn.discardSessionAlert.message', { deckName: session.deckName }),
          [
            { text: t('common.actions.cancel'), style: 'cancel' },
            {
              text: t('common.actions.discard'),
              style: 'destructive',
              onPress: () => deleteSession(session.id),
            },
          ],
        );
        return;
      }
      Alert.alert(
        t('learn.clearSessionAlert.title'),
        t('learn.clearSessionAlert.message', { deckName: session.deckName }),
        [
          { text: t('common.actions.cancel'), style: 'cancel' },
          {
            text: t('common.actions.clear'),
            style: 'destructive',
            onPress: () => clearSession(session.id),
          },
        ],
      );
    },
    [clearSession, deleteSession, t],
  );

  // Starts a counted session over the session's own cards and clears the original, atomically.
  const replay = useCallback(
    (session: Session) => {
      const deck = getDeck(session.deckId);
      const cardIds = deck ? resolvableCardIds(session.cardIds, deck) : [];
      if (!deck || cardIds.length === 0) {
        Alert.alert(t('learn.deckUnavailableAlert.title'), t('learn.deckUnavailableAlert.message'));
        return;
      }
      const next = replaySession(session.id, deck, { inverted: session.inverted }, cardIds);
      navigation.navigate('Study', { sessionId: next.id });
    },
    [getDeck, navigation, replaySession, t],
  );

  return (
    <View style={styles.container}>
      {listAreaOpen ? (
        <DeckListArea
          lists={areaLists}
          showAll={allListVisible}
          activeId={activeList === null ? null : activeList.id}
          onSelect={selectDeckList}
          onManage={openManage}
          onClose={hideFilter}
          focusOnMount={focusArea}
          onFocusSent={clearFocusArea}
        />
      ) : null}
      {searchOpen ? (
        <SearchBar
          value={query}
          onChangeText={setQuery}
          onClose={closeSearch}
          placeholder={t('learn.learnScreen.searchPlaceholder')}
        />
      ) : null}
      <FlatList
        data={visibleSessions}
        keyExtractor={session => session.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.listContent,
          // No matches stays top-aligned: the keyboard overlays the bottom half of the list.
          ordered.length === 0 && styles.listContentEmpty,
        ]}
        ListEmptyComponent={
          ordered.length === 0 ? (
            <EmptyState
              title={
                sessions.length === 0
                  ? t('learn.emptyState.noSessionsTitle')
                  : t('learn.emptyState.allClearedTitle')
              }
              message={
                sessions.length === 0
                  ? t('learn.emptyState.noSessionsMessage')
                  : t('learn.emptyState.allClearedMessage')
              }
              actionLabel={t('learn.emptyState.goToDecksButton')}
              onAction={() => navigation.navigate('DecksTab', { screen: 'DecksList' })}
            />
          ) : activeList !== null && listSessions.length === 0 ? (
            <EmptyState
              title={t('deckLists.listEmptyState.sessionsTitle')}
              message={t('deckLists.listEmptyState.sessionsMessage', { name: activeList.name })}
              actionLabel={t('deckLists.listEmptyState.showAllButton')}
              onAction={() => selectDeckList(null)}
            />
          ) : (
            <EmptyState
              title={t('common.search.noMatchesTitle')}
              message={
                activeList === null
                  ? t('common.search.noMatchesMessage', { query: query.trim() })
                  : t('deckLists.searchEmptyState.messageInList', {
                      query: query.trim(),
                      name: activeList.name,
                    })
              }
              actionLabel={t('common.search.clearSearchButton')}
              onAction={() => setQuery('')}
            />
          )
        }
        renderItem={({ item }) => {
          const isActive = isSessionActive(item);
          const tally = getSessionTally(item);
          const cardCount = item.cardIds.length;
          const reviewState = reviewStates.get(item.id);
          const review =
            !isActive && reviewState && reviewState.kind !== 'none'
              ? {
                  count: reviewState.kind === 'outstanding' ? reviewState.count : 0,
                  done: reviewState.kind === 'done',
                  onPress: () =>
                    navigation.navigate('Study', { sessionId: item.id, mode: 'review' }),
                }
              : undefined;
          return (
            <SessionSwipeRow
              key={item.id}
              action={isActive ? 'discard' : 'clear'}
              onSwipe={() => (isActive ? deleteSession(item.id) : clearSession(item.id))}>
              <SessionCard
                deckName={item.deckName}
                description={sessionDescriptions.get(item.id) ?? ''}
                category={sessionCategories.get(item.id) ?? null}
                isActive={isActive}
                inverted={item.inverted}
                answeredCount={item.results.length}
                cardCount={cardCount}
                tally={tally}
                shares={sessionProgressShares(tally, cardCount)}
                startedLabel={formatDate(item.startedAt, t)}
                menuItems={[
                  {
                    label: isActive
                      ? t('learn.sessionOptionsMenu.discardItem')
                      : t('learn.sessionOptionsMenu.clearItem'),
                    icon: isActive ? 'delete' : 'broom',
                    destructive: true,
                    onPress: () => confirmDelete(item),
                  },
                ]}
                onResume={
                  isActive ? () => navigation.navigate('Study', { sessionId: item.id }) : undefined
                }
                onReplay={isActive ? undefined : () => replay(item)}
                review={review}
              />
            </SessionSwipeRow>
          );
        }}
      />
      <ManageListsDialog
        visible={manageOpen}
        allVisible={allListVisible}
        lists={deckLists}
        onToggleAll={setAllListVisible}
        onToggleList={setDeckListVisible}
        onEdit={editList}
        onNew={newList}
        onClose={closeManage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  listContent: {
    padding: spacing.md,
    gap: spacing.md,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
});
