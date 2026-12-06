import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import CustomSeparatorDialog from '../components/CustomSeparatorDialog';
import DeckCard from '../components/DeckCard';
import DeckListArea from '../components/DeckListArea';
import EmptyState from '../components/EmptyState';
import HeaderToolbar from '../components/HeaderToolbar';
import ManageListsDialog from '../components/ManageListsDialog';
import MenuSheet from '../components/MenuSheet';
import SearchBar from '../components/SearchBar';
import SessionSetupDialog from '../components/SessionSetupDialog';
import { useT } from '../i18n/I18nProvider';
import { useDecks } from '../state/DecksContext';
import { DecksStackParamList, RootTabParamList } from '../navigation/types';
import { useOpenDeckListEditor } from '../navigation/useOpenDeckListEditor';
import { useOpenSettings } from '../navigation/useOpenSettings';
import { Deck } from '../types';
import {
  EMPTY_SESSION_SUMMARY,
  answerShares,
  formatDate,
  getDeckStats,
  summarizeSessionsByDeck,
} from '../utils/stats';
import { findCategory } from '../utils/categories';
import { filterDecksByList, resolveActiveList, visibleDeckLists } from '../utils/deckLists';
import {
  DeckExportOptions,
  EXPORT_FORMAT_NAMES,
  SEPARATOR_PRESETS,
  SeparatorError,
  validateCustomSeparator,
} from '../utils/deckExport';
import { filterByTitle } from '../utils/search';
import { importFailureMessage, importSuccessMessage } from '../utils/importMessages';
import { shuffle } from '../utils/shuffle';
import { ExportCancelledError, exportDeck, exportDeckPackage } from '../services/exportDeck';
import { addDeckWithFiles } from '../services/addDeckWithFiles';
import { hasDeckFiles } from '../services/deckFiles';
import { ImportCancelledError, pickAndParseDeck } from '../services/importDeck';
import { CommunityError } from '../services/communityDecks';
import { shareDeckToCommunity } from '../services/shareDeck';
import { colors, radius, spacing } from '../theme';

type Props = CompositeScreenProps<
  NativeStackScreenProps<DecksStackParamList, 'DecksList'>,
  BottomTabScreenProps<RootTabParamList>
>;

const START_DEBOUNCE_MS = 1000;

// A deck with files exports only as a zip (ADR-0023); every other deck as CSV or JSON.
type ExportRequest = DeckExportOptions | { format: 'zip' };

export default function DecksScreen({ navigation }: Props) {
  const {
    decks,
    sessions,
    categories,
    deckLists,
    allListVisible,
    activeDeckListId,
    listAreaOpen,
    error,
    addDeck,
    deleteDeck,
    setDeckCommunityId,
    startSession,
    selectDeckList,
    openListArea,
    closeListArea,
    setDeckListVisible,
    setAllListVisible,
  } = useDecks();
  const t = useT();
  const openSettings = useOpenSettings();
  const { openNew: openNewDeckList, openEdit: openEditDeckList } = useOpenDeckListEditor();
  const [isImporting, setIsImporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const shareInFlight = useRef(false);
  const lastStartAt = useRef(0);
  const [openMenu, setOpenMenu] = useState<'add' | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [manageOpen, setManageOpen] = useState(false);
  // Focus moves to the area when the Filter button disappears, and back when it returns.
  const [focusArea, setFocusArea] = useState(false);
  const [focusFilter, setFocusFilter] = useState(false);
  // The deck id stays set after the dialog closes so its title does not blank during the fade-out.
  const [setupDeckId, setSetupDeckId] = useState<string | null>(null);
  const [setupVisible, setSetupVisible] = useState(false);
  const [setupInverted, setSetupInverted] = useState(false);
  const [setupShuffled, setSetupShuffled] = useState(true);
  // The deck id stays set after the export menus close so the Custom separator dialog keeps its title.
  const [exportDeckId, setExportDeckId] = useState<string | null>(null);
  const [exportMenu, setExportMenu] = useState<'format' | 'separator' | null>(null);
  const [customVisible, setCustomVisible] = useState(false);
  const [customSeparator, setCustomSeparator] = useState('');
  const [isExportingDeck, setIsExportingDeck] = useState(false);
  const exportInFlight = useRef(false);
  const sessionsByDeck = useMemo(() => summarizeSessionsByDeck(sessions), [sessions]);
  const activeList = useMemo(
    () => resolveActiveList(deckLists, activeDeckListId),
    [deckLists, activeDeckListId],
  );
  const listDecks = useMemo(
    () => filterDecksByList(decks, activeList, categories),
    [decks, activeList, categories],
  );
  const visibleDecks = useMemo(
    () => filterByTitle(listDecks, query, deck => deck.name),
    [listDecks, query],
  );
  const visibleLists = useMemo(() => visibleDeckLists(deckLists), [deckLists]);
  const listIsEmpty = activeList !== null && listDecks.length === 0 && decks.length > 0;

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

  const showListArea = useCallback(() => {
    setFocusArea(true);
    setFocusFilter(false);
    openListArea();
  }, [openListArea]);
  const hideListArea = useCallback(() => {
    setFocusFilter(true);
    setFocusArea(false);
    closeListArea();
  }, [closeListArea]);
  const clearFocusArea = useCallback(() => setFocusArea(false), []);
  const clearFocusFilter = useCallback(() => setFocusFilter(false), []);
  const openManage = useCallback(() => setManageOpen(true), []);
  const closeManage = useCallback(() => setManageOpen(false), []);
  const newDeckList = useCallback(() => {
    setManageOpen(false);
    openNewDeckList();
  }, [openNewDeckList]);
  const editDeckList = useCallback(
    (listId: string) => {
      setManageOpen(false);
      openEditDeckList(listId);
    },
    [openEditDeckList],
  );
  const showAllDecks = useCallback(() => selectDeckList(null), [selectDeckList]);
  const clearQuery = useCallback(() => setQuery(''), []);

  const toolbar = useMemo(
    () => (
      <HeaderToolbar
        onSearch={toggleSearch}
        searchActive={searchOpen}
        searchLabel={t('decks.decksScreen.searchA11yLabel')}
        onFilter={showListArea}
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
      showListArea,
      listAreaOpen,
      focusFilter,
      clearFocusFilter,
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

  const handleImport = useCallback(async () => {
    setIsImporting(true);
    try {
      const imported = await pickAndParseDeck();
      const deck = await addDeckWithFiles(
        {
          name: imported.deckName ?? t('importExport.defaultDeckName'),
          description: imported.description,
          categoryId: imported.categoryRef,
          sourceFileName: imported.fileName,
          cards: imported.cards,
        },
        imported.package?.staged ?? null,
        { addDeck, deleteDeck },
      );
      Alert.alert(
        t('importExport.importAlert.successTitle'),
        importSuccessMessage(t, {
          name: deck.name,
          cardCount: deck.cards.length,
          skipped: imported.skipped,
          skippedUnit: imported.format === 'csv' ? 'rows' : 'cards',
          missingFiles: imported.package?.missingFileCount ?? 0,
        }),
      );
    } catch (importError) {
      if (importError instanceof ImportCancelledError) {
        return;
      }
      Alert.alert(t('importExport.importAlert.failedTitle'), importFailureMessage(t, importError));
    } finally {
      setIsImporting(false);
    }
  }, [addDeck, deleteDeck, t]);

  const startShare = useCallback(
    async (deck: Deck) => {
      // The ref, not the state, is the guard: state is stale until the next render.
      if (shareInFlight.current) {
        return;
      }
      shareInFlight.current = true;
      setIsSharing(true);
      try {
        await shareDeckToCommunity(deck, findCategory(deck.categoryId, categories), communityId =>
          setDeckCommunityId(deck.id, communityId),
        );
        Alert.alert(
          t('community.shareAlert.successTitle'),
          t('community.shareAlert.successMessage', { name: deck.name }),
        );
      } catch (shareError) {
        const code = shareError instanceof CommunityError ? shareError.code : 'server';
        Alert.alert(t('community.shareAlert.failedTitle'), t(`community.errors.${code}`));
      } finally {
        shareInFlight.current = false;
        setIsSharing(false);
      }
    },
    [categories, setDeckCommunityId, t],
  );

  const confirmShare = useCallback(
    async (deck: Deck) => {
      if (deck.cards.length === 0) {
        Alert.alert(
          t('community.shareAlert.confirmTitle'),
          t('community.shareAlert.noCardsMessage'),
        );
        return;
      }
      const withFiles = await hasDeckFiles(deck.id).catch(() => false);
      Alert.alert(
        t('community.shareAlert.confirmTitle'),
        t(withFiles ? 'community.shareAlert.confirmWithFilesMessage' : 'community.shareAlert.confirmMessage', {
          name: deck.name,
        }),
        [
          { text: t('common.actions.cancel'), style: 'cancel' },
          { text: t('community.shareAlert.confirmButton'), onPress: () => startShare(deck) },
        ],
      );
    },
    [startShare, t],
  );

  const confirmDelete = useCallback(
    (deck: Deck) => {
      Alert.alert(
        t('decks.deleteDeckAlert.title'),
        t('decks.deleteDeckAlert.message', { name: deck.name }),
        [
          { text: t('common.actions.cancel'), style: 'cancel' },
          {
            text: t('common.actions.delete'),
            style: 'destructive',
            onPress: () => deleteDeck(deck.id),
          },
        ],
      );
    },
    [deleteDeck, t],
  );

  const handleStartSession = useCallback(
    (deck: Deck, inverted = false, shuffled = true) => {
      if (deck.cards.length === 0) {
        Alert.alert(t('decks.emptyDeckAlert.title'), t('decks.emptyDeckAlert.message'));
        return;
      }
      // A double tap would otherwise start two sessions before the navigation lands.
      if (Date.now() - lastStartAt.current < START_DEBOUNCE_MS) {
        return;
      }
      lastStartAt.current = Date.now();
      const session = startSession(
        deck,
        { inverted },
        shuffled ? shuffle(deck.cards.map(card => card.id)) : undefined,
      );
      navigation.navigate('LearnTab', {
        screen: 'Study',
        params: { sessionId: session.id },
      });
    },
    [navigation, startSession, t],
  );

  const openSessionSetup = useCallback(
    (deck: Deck) => {
      if (deck.cards.length === 0) {
        Alert.alert(t('decks.emptyDeckAlert.title'), t('decks.emptyDeckAlert.message'));
        return;
      }
      setSetupDeckId(deck.id);
      setSetupInverted(false);
      setSetupShuffled(true);
      setSetupVisible(true);
    },
    [t],
  );

  const closeSessionSetup = useCallback(() => setSetupVisible(false), []);

  const setupDeck = useMemo(
    () => decks.find(deck => deck.id === setupDeckId),
    [decks, setupDeckId],
  );

  const startFromSetup = useCallback(() => {
    setSetupVisible(false);
    if (setupDeck) {
      handleStartSession(setupDeck, setupInverted, setupShuffled);
    }
  }, [setupDeck, setupInverted, setupShuffled, handleStartSession]);

  const addMenuItems = useMemo(
    () => [
      {
        label: t('decks.addDeckMenu.importItem'),
        icon: 'import' as const,
        onPress: handleImport,
      },
      {
        label: t('decks.addDeckMenu.communityItem'),
        icon: 'globe' as const,
        onPress: () => navigation.navigate('CommunityDecks'),
      },
      {
        label: t('decks.addDeckMenu.manualItem'),
        icon: 'edit' as const,
        onPress: () => navigation.navigate('NewDeck'),
      },
    ],
    [handleImport, navigation, t],
  );

  const exportDeckToFile = useMemo(
    () => decks.find(deck => deck.id === exportDeckId),
    [decks, exportDeckId],
  );

  const customSeparatorError = useMemo((): SeparatorError | null => {
    const result = validateCustomSeparator(customSeparator);
    return result.ok ? null : result.reason;
  }, [customSeparator]);

  const startExport = useCallback(
    async (request: ExportRequest, deckId: string | null = exportDeckId) => {
      // The ref, not the state, is the guard: state is stale until the next render.
      if (exportInFlight.current) {
        return;
      }
      // Read again by id: the deck may have been deleted since its menu opened.
      const deck = decks.find(candidate => candidate.id === deckId);
      if (!deck) {
        setCustomVisible(false);
        Alert.alert(t('importExport.exportAlert.failedTitle'), t('importExport.exportAlert.deckGone'));
        return;
      }
      exportInFlight.current = true;
      setIsExportingDeck(true);
      try {
        const category = findCategory(deck.categoryId, categories);
        const name =
          request.format === 'zip'
            ? await exportDeckPackage(deck, category)
            : await exportDeck(deck, category, request);
        setCustomVisible(false);
        Alert.alert(
          t('importExport.exportAlert.successTitle'),
          name
            ? t('importExport.exportAlert.savedAs', { name })
            : t('importExport.exportAlert.saved'),
        );
      } catch (exportError) {
        if (exportError instanceof ExportCancelledError) {
          return;
        }
        Alert.alert(
          t('importExport.exportAlert.failedTitle'),
          exportError instanceof Error
            ? exportError.message
            : t('importExport.exportAlert.failedFallback'),
        );
      } finally {
        exportInFlight.current = false;
        setIsExportingDeck(false);
      }
    },
    [decks, categories, exportDeckId, t],
  );

  // Asked of the file system each time: whether a deck has files is never stored.
  const openExport = useCallback(
    async (deck: Deck) => {
      setExportDeckId(deck.id);
      if (await hasDeckFiles(deck.id)) {
        startExport({ format: 'zip' }, deck.id);
      } else {
        setExportMenu('format');
      }
    },
    [startExport],
  );
  const exportFormatItems = useMemo(
    () => [
      { label: EXPORT_FORMAT_NAMES.json, icon: 'file' as const, onPress: () => startExport({ format: 'json' }) },
      { label: EXPORT_FORMAT_NAMES.csv, icon: 'file' as const, onPress: () => setExportMenu('separator') },
    ],
    [startExport],
  );

  const exportSeparatorItems = useMemo(
    () => [
      ...SEPARATOR_PRESETS.map(preset => ({
        label: t(`importExport.separators.${preset.key}`),
        onPress: () => startExport({ format: 'csv', separator: preset.value }),
      })),
      {
        label: t('decks.csvSeparatorMenu.customItem'),
        onPress: () => {
          setCustomSeparator('');
          setCustomVisible(true);
        },
      },
    ],
    [startExport, t],
  );

  const exportWithCustomSeparator = useCallback(() => {
    const result = validateCustomSeparator(customSeparator);
    if (result.ok) {
      startExport({ format: 'csv', separator: result.separator });
    }
  }, [customSeparator, startExport]);

  const closeCustomSeparator = useCallback(() => {
    if (!exportInFlight.current) {
      setCustomVisible(false);
    }
  }, []);

  return (
    <View style={styles.container}>
      {listAreaOpen ? (
        <DeckListArea
          lists={visibleLists}
          showAll={allListVisible}
          activeId={activeList ? activeList.id : null}
          onSelect={selectDeckList}
          onManage={openManage}
          onClose={hideListArea}
          focusOnMount={focusArea}
          onFocusSent={clearFocusArea}
        />
      ) : null}
      {searchOpen ? (
        <SearchBar
          value={query}
          onChangeText={setQuery}
          onClose={closeSearch}
          placeholder={t('decks.decksScreen.searchPlaceholder')}
        />
      ) : null}
      <FlatList
        data={visibleDecks}
        keyExtractor={deck => deck.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.listContent,
          // No matches stays top-aligned: the keyboard overlays the bottom half of the list.
          visibleDecks.length === 0 && (decks.length === 0 || listIsEmpty) && styles.listContentEmpty,
        ]}
        ListHeaderComponent={
          error ? <Text style={styles.error}>{t('decks.decksScreen.loadError')}</Text> : undefined
        }
        ListEmptyComponent={
          decks.length === 0 ? (
            <EmptyState
              title={t('decks.decksScreen.emptyTitle')}
              message={t('decks.decksScreen.emptyMessage')}
            />
          ) : activeList && listIsEmpty ? (
            <EmptyState
              title={t('deckLists.listEmptyState.decksTitle')}
              message={t('deckLists.listEmptyState.decksMessage', { name: activeList.name })}
              actionLabel={t('deckLists.listEmptyState.showAllButton')}
              onAction={showAllDecks}
            />
          ) : (
            <EmptyState
              title={t('common.search.noMatchesTitle')}
              message={
                activeList
                  ? t('deckLists.searchEmptyState.messageInList', {
                      query: query.trim(),
                      name: activeList.name,
                    })
                  : t('common.search.noMatchesMessage', { query: query.trim() })
              }
              actionLabel={t('common.search.clearSearchButton')}
              onAction={clearQuery}
            />
          )
        }
        renderItem={({ item }) => {
          const stats = getDeckStats(item);
          const summary = sessionsByDeck.get(item.id) ?? EMPTY_SESSION_SUMMARY;
          return (
            <DeckCard
              name={item.name}
              description={item.description}
              category={findCategory(item.categoryId, categories)}
              cardCount={stats.cardCount}
              shares={answerShares(stats)}
              sessionCount={summary.total}
              activeCount={summary.active}
              lastSession={formatDate(summary.lastSessionAt, t)}
              onStart={() => handleStartSession(item)}
              menuItems={[
                {
                  label: t('decks.deckOptionsMenu.startWithOptionsItem'),
                  icon: 'play',
                  onPress: () => openSessionSetup(item),
                },
                {
                  label: t('decks.deckOptionsMenu.editItem'),
                  icon: 'edit',
                  onPress: () => navigation.navigate('EditDeck', { deckId: item.id }),
                },
                {
                  label: t('decks.deckOptionsMenu.exportItem'),
                  icon: 'export',
                  onPress: () => openExport(item),
                },
                {
                  label: t('decks.deckOptionsMenu.shareItem'),
                  icon: 'share',
                  onPress: () => confirmShare(item),
                },
                {
                  label: t('decks.deckOptionsMenu.deleteItem'),
                  icon: 'delete',
                  destructive: true,
                  onPress: () => confirmDelete(item),
                },
              ]}
            />
          );
        }}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('decks.decksScreen.addDeckA11yLabel')}
        disabled={isImporting || isSharing}
        onPress={() => setOpenMenu('add')}
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}>
        {isImporting || isSharing ? (
          <ActivityIndicator color="#0c1118" />
        ) : (
          <>
            <View style={[styles.plusBar, styles.plusBarHorizontal]} />
            <View style={[styles.plusBar, styles.plusBarVertical]} />
          </>
        )}
      </Pressable>

      <MenuSheet
        visible={openMenu !== null}
        title={t('decks.addDeckMenu.title')}
        items={addMenuItems}
        onClose={() => setOpenMenu(null)}
      />

      <MenuSheet
        visible={exportMenu !== null}
        title={
          exportMenu === 'separator'
            ? t('decks.csvSeparatorMenu.title')
            : t('decks.exportFormatMenu.title')
        }
        items={exportMenu === 'separator' ? exportSeparatorItems : exportFormatItems}
        onClose={() => setExportMenu(null)}
      />

      <CustomSeparatorDialog
        visible={customVisible}
        deckName={exportDeckToFile?.name ?? ''}
        value={customSeparator}
        onChangeText={setCustomSeparator}
        error={customSeparatorError}
        exporting={isExportingDeck}
        onExport={exportWithCustomSeparator}
        onCancel={closeCustomSeparator}
      />

      <SessionSetupDialog
        visible={setupVisible}
        deckName={setupDeck?.name ?? ''}
        inverted={setupInverted}
        shuffled={setupShuffled}
        onInvertedChange={setSetupInverted}
        onShuffledChange={setSetupShuffled}
        onStart={startFromSetup}
        onCancel={closeSessionSetup}
      />

      <ManageListsDialog
        visible={manageOpen}
        allVisible={allListVisible}
        lists={deckLists}
        onToggleAll={setAllListVisible}
        onToggleList={setDeckListVisible}
        onEdit={editDeckList}
        onNew={newDeckList}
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
    paddingBottom: spacing.xl * 3,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
  },
  fab: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  fabPressed: {
    opacity: 0.8,
  },
  plusBar: {
    position: 'absolute',
    backgroundColor: '#0c1118',
    borderRadius: 2,
  },
  plusBarHorizontal: {
    width: 24,
    height: 3,
  },
  plusBarVertical: {
    width: 3,
    height: 24,
  },
});
