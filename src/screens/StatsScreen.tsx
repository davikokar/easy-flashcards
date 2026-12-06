import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import DeckListArea from '../components/DeckListArea';
import DeckStatsCard from '../components/DeckStatsCard';
import EmptyState from '../components/EmptyState';
import HeaderToolbar from '../components/HeaderToolbar';
import ManageListsDialog from '../components/ManageListsDialog';
import MasteryRing from '../components/MasteryRing';
import MenuIcon from '../components/MenuIcons';
import SearchBar from '../components/SearchBar';
import TimeframeChips from '../components/TimeframeChips';
import { useT } from '../i18n/I18nProvider';
import { DecksIcon } from '../navigation/TabIcons';
import { useDecks } from '../state/DecksContext';
import { StatsStackParamList } from '../navigation/types';
import { useOpenDeckListEditor } from '../navigation/useOpenDeckListEditor';
import { useOpenSettings } from '../navigation/useOpenSettings';
import {
  EMPTY_SESSION_SUMMARY,
  answerShares,
  countSessionsByDeckSince,
  countSessionsSince,
  getDeckStatsSince,
  getGlobalStatsSince,
  summarizeSessionsByDeck,
} from '../utils/stats';
import { findCategory } from '../utils/categories';
import {
  filterDecksByList,
  filterSessionsByDecks,
  resolveActiveList,
  visibleDeckLists,
} from '../utils/deckLists';
import { filterByTitle } from '../utils/search';
import { timeframeStart, type Timeframe } from '../utils/timeframe';
import { colors, radius, spacing } from '../theme';

type Props = NativeStackScreenProps<StatsStackParamList, 'StatsOverview'>;

export default function StatsScreen({ navigation }: Props) {
  const t = useT();
  const openSettings = useOpenSettings();
  const deckListEditor = useOpenDeckListEditor();
  const {
    decks,
    sessions,
    categories,
    deckLists,
    allListVisible,
    activeDeckListId,
    listAreaOpen,
    selectDeckList,
    openListArea,
    closeListArea,
    setDeckListVisible,
    setAllListVisible,
  } = useDecks();
  const [manageOpen, setManageOpen] = useState(false);
  const [focusArea, setFocusArea] = useState(false);
  const [focusFilter, setFocusFilter] = useState(false);
  const [timeframe, setTimeframe] = useState<Timeframe>('all');
  const activeList = useMemo(
    () => resolveActiveList(deckLists, activeDeckListId),
    [deckLists, activeDeckListId],
  );
  // Under All these are `decks` and `sessions` themselves, so sessions of deleted decks still count.
  const filteredDecks = useMemo(
    () => filterDecksByList(decks, activeList, categories),
    [decks, activeList, categories],
  );
  const filteredSessions = useMemo(
    () => (activeList === null ? sessions : filterSessionsByDecks(sessions, filteredDecks)),
    [sessions, activeList, filteredDecks],
  );
  // The window is cut from the clock when these are derived, so it is recomputed with the data.
  const windowed = useMemo(() => {
    const since = timeframeStart(timeframe, Date.now());
    const global = getGlobalStatsSince(filteredDecks, filteredSessions, since);
    return {
      global,
      globalShares: answerShares(global),
      sessionCount: countSessionsSince(filteredSessions, since),
      deckStats: getDeckStatsSince(filteredDecks, filteredSessions, since),
      deckSessions: countSessionsByDeckSince(filteredSessions, since),
    };
  }, [timeframe, filteredDecks, filteredSessions]);
  const { global, globalShares, sessionCount } = windowed;
  // `Last` is the latest session start over all time, whatever the timeframe.
  const sessionsByDeck = useMemo(
    () => summarizeSessionsByDeck(filteredSessions),
    [filteredSessions],
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const visibleDecks = useMemo(
    () => filterByTitle(filteredDecks, query, deck => deck.name),
    [filteredDecks, query],
  );
  const rows = useMemo(
    () =>
      visibleDecks.flatMap(deck => {
        const stats = windowed.deckStats.get(deck.id);
        if (!stats) {
          return [];
        }
        return [
          {
            deck,
            stats,
            shares: answerShares(stats),
            category: findCategory(deck.categoryId, categories),
            sessionTotal: windowed.deckSessions.get(deck.id)?.total ?? 0,
            lastSessionAt:
              (sessionsByDeck.get(deck.id) ?? EMPTY_SESSION_SUMMARY).lastSessionAt,
          },
        ];
      }),
    [visibleDecks, categories, windowed, sessionsByDeck],
  );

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

  const lists = useMemo(
    () => visibleDeckLists(deckLists).map(({ id, name }) => ({ id, name })),
    [deckLists],
  );
  const manageLists = useMemo(
    () => deckLists.map(({ id, name, visible }) => ({ id, name, visible })),
    [deckLists],
  );
  const openArea = useCallback(() => {
    setFocusArea(true);
    setFocusFilter(false);
    openListArea();
  }, [openListArea]);
  const closeArea = useCallback(() => {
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
    deckListEditor.openNew();
  }, [deckListEditor]);
  const editList = useCallback(
    (listId: string) => {
      setManageOpen(false);
      deckListEditor.openEdit(listId);
    },
    [deckListEditor],
  );
  const showAll = useCallback(() => selectDeckList(null), [selectDeckList]);
  const toolbar = useMemo(
    () => (
      <HeaderToolbar
        onSearch={toggleSearch}
        searchActive={searchOpen}
        searchLabel={t('stats.statsScreen.searchA11yLabel')}
        onFilter={openArea}
        filterLabel={t('deckLists.filterButton.a11yLabel')}
        filterHidden={listAreaOpen}
        focusFilter={focusFilter}
        onFocusSent={clearFocusFilter}
        onOpenSettings={openSettings}
      />
    ),
    [
      toggleSearch,
      searchOpen,
      t,
      openArea,
      listAreaOpen,
      focusFilter,
      clearFocusFilter,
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

  const listName = activeList?.name ?? '';
  const showListEmpty = decks.length > 0 && activeList !== null && filteredDecks.length === 0;
  const decksCaption =
    activeList === null
      ? t('stats.statsScreen.decksTile.caption')
      : t('deckLists.statTile.decksCaptionInList', { name: listName });
  const cardsCaption =
    activeList === null
      ? t('stats.statsScreen.totalCardsTile.caption')
      : t('deckLists.statTile.totalCardsCaptionInList', { name: listName });
  const searchMessage =
    activeList === null
      ? t('common.search.noMatchesMessage', { query: query.trim() })
      : t('deckLists.searchEmptyState.messageInList', { query: query.trim(), name: listName });

  return (
    <View style={styles.container}>
      {listAreaOpen ? (
        <DeckListArea
          lists={lists}
          showAll={allListVisible}
          activeId={activeList === null ? null : activeList.id}
          onSelect={selectDeckList}
          onManage={openManage}
          onClose={closeArea}
          focusOnMount={focusArea}
          onFocusSent={clearFocusArea}
        />
      ) : null}
      {searchOpen ? (
        <SearchBar
          value={query}
          onChangeText={setQuery}
          onClose={closeSearch}
          placeholder={t('stats.statsScreen.searchPlaceholder')}
        />
      ) : null}
      {decks.length === 0 || showListEmpty ? null : (
        <View style={styles.chips}>
          <TimeframeChips value={timeframe} onChange={setTimeframe} />
        </View>
      )}
      <FlatList
        data={rows}
        keyExtractor={row => row.deck.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.listContent, rows.length === 0 && styles.listContentEmpty]}
        ListHeaderComponent={
          decks.length === 0 || showListEmpty ? undefined : (
            <View style={styles.header}>
              <View style={styles.section}>
                <Text accessibilityRole="header" style={styles.sectionHeading}>
                  {t('stats.statsScreen.aggregatedHeading')}
                </Text>
                <View style={styles.aggregate}>
                  <MasteryRing shares={globalShares} rate={global.successRate} tally={global} />
                  <View style={styles.tileRow}>
                    <StatTile
                      icon={<DecksIcon color={colors.primary} />}
                      label={t('stats.statsScreen.decksTile.label')}
                      value={String(global.deckCount)}
                      caption={decksCaption}
                    />
                    <StatTile
                      icon={<MenuIcon name="file" color={colors.primary} />}
                      label={t('stats.statsScreen.totalCardsTile.label')}
                      value={String(global.cardCount)}
                      caption={cardsCaption}
                    />
                  </View>
                  <View style={styles.tileRow}>
                    <StatTile
                      icon={<MenuIcon name="tally" color={colors.primary} />}
                      label={t('stats.statsScreen.totalReviewsTile.label')}
                      value={String(global.reviewCount)}
                      caption={t(`stats.statsScreen.totalReviewsTile.caption.${timeframe}`)}
                    />
                    <StatTile
                      icon={<MenuIcon name="clock" color={colors.primary} />}
                      label={t('stats.statsScreen.sessionsTile.label')}
                      value={String(sessionCount.total)}
                      caption={t('stats.statsScreen.sessionsTile.caption', {
                        count: sessionCount.active,
                      })}
                    />
                  </View>
                </View>
              </View>
              <View style={styles.breakdownHeading}>
                <Text accessibilityRole="header" style={styles.sectionHeading}>
                  {t('stats.statsScreen.decksBreakdownHeading')}
                </Text>
                <Text style={styles.deckCount}>
                  {t('common.counts.decks', { count: rows.length })}
                </Text>
              </View>
            </View>
          )
        }
        ListEmptyComponent={
          decks.length === 0 ? (
            <EmptyState
              title={t('stats.statsScreen.emptyState.title')}
              message={t('stats.statsScreen.emptyState.message')}
            />
          ) : showListEmpty ? (
            <EmptyState
              title={t('deckLists.listEmptyState.decksTitle')}
              message={t('deckLists.listEmptyState.decksMessage', { name: listName })}
              actionLabel={t('deckLists.listEmptyState.showAllButton')}
              onAction={showAll}
            />
          ) : (
            <EmptyState
              title={t('common.search.noMatchesTitle')}
              message={searchMessage}
              actionLabel={t('common.search.clearSearchButton')}
              onAction={() => setQuery('')}
            />
          )
        }
        renderItem={({ item: row }) => (
          <DeckStatsCard
            name={row.deck.name}
            description={row.deck.description}
            category={row.category}
            cardCount={row.stats.cardCount}
            reviewCount={row.stats.reviewCount}
            shares={row.shares}
            sessionCount={row.sessionTotal}
            lastSessionAt={row.lastSessionAt}
            onPress={() => navigation.navigate('DeckStats', { deckId: row.deck.id })}
          />
        )}
      />
      <ManageListsDialog
        visible={manageOpen}
        allVisible={allListVisible}
        lists={manageLists}
        onToggleAll={setAllListVisible}
        onToggleList={setDeckListVisible}
        onEdit={editList}
        onNew={newList}
        onClose={closeManage}
      />
    </View>
  );
}

function StatTile({
  icon,
  label,
  value,
  caption,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  caption: string;
}) {
  const t = useT();
  const { fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale, MAX_TILE_FONT_SCALE);
  return (
    <View
      accessible
      accessibilityLabel={t('stats.statsScreen.tileA11yLabel', { label, value, caption })}
      style={styles.tile}>
      <View style={styles.tileHead}>
        {icon ? (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.tileIcon}>
            {icon}
          </View>
        ) : null}
        <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.tileLabel}>
          {label}
        </Text>
      </View>
      <View style={styles.tileBody}>
        <View style={[styles.tileValueBox, { height: Math.ceil(VALUE_LINE_HEIGHT * scale) }]}>
          <Text
            maxFontSizeMultiplier={MAX_TILE_FONT_SCALE}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.5}
            style={styles.tileValue}>
            {value}
          </Text>
        </View>
        <View style={{ height: 2 * Math.ceil(CAPTION_LINE_HEIGHT * scale) }}>
          <Text maxFontSizeMultiplier={MAX_TILE_FONT_SCALE} numberOfLines={2} style={styles.tileCaption}>
            {caption}
          </Text>
        </View>
      </View>
    </View>
  );
}

const MAX_TILE_FONT_SCALE = 1.3;
const VALUE_LINE_HEIGHT = 34;
const CAPTION_LINE_HEIGHT = 16;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  chips: {
    paddingHorizontal: spacing.md,
  },
  listContent: {
    padding: spacing.md,
    gap: spacing.md,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  header: {
    gap: spacing.lg,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeading: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  aggregate: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  tileRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  tile: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
    justifyContent: 'space-between',
  },
  // The body (value and a two-line caption) has the same height in every tile and sits at the
  // bottom of a stretched tile, so values line up in a row whatever the label or caption wraps to.
  tileBody: {
    gap: spacing.xs,
  },
  // Fixed-height box: a value shrunk to fit stays centred where an unshrunk one would be.
  tileValueBox: {
    justifyContent: 'center',
  },
  tileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 24,
  },
  tileIcon: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  tileValue: {
    color: colors.text,
    fontSize: 28,
    lineHeight: VALUE_LINE_HEIGHT,
    fontWeight: '700',
  },
  tileCaption: {
    color: colors.textDim,
    fontSize: 12,
    lineHeight: CAPTION_LINE_HEIGHT,
  },
  breakdownHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  deckCount: {
    color: colors.textMuted,
    fontSize: 12,
  },
});
