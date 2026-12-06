import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import CategorySquare from '../components/CategorySquare';
import CheckRow from '../components/CheckRow';
import EmptyState from '../components/EmptyState';
import FormField from '../components/FormField';
import KebabMenu from '../components/KebabMenu';
import { useT } from '../i18n/I18nProvider';
import { useDecks } from '../state/DecksContext';
import { RootStackParamList } from '../navigation/types';
import { Deck, DeckList } from '../types';
import {
  categoryDisplayName,
  countDecksInCategory,
  getAllCategories,
} from '../utils/categories';
import {
  DECK_LIST_NAME_MAX_LENGTH,
  resolveDeckListIds,
  validateDeckListName,
} from '../utils/deckLists';
import { colors, spacing } from '../theme';

// One component serves both routes: EditDeckList edits a stored list, NewDeckList creates one.
type Props =
  | NativeStackScreenProps<RootStackParamList, 'EditDeckList'>
  | NativeStackScreenProps<RootStackParamList, 'NewDeckList'>;

const CATEGORY_SQUARE_SIZE = 28;

export default function DeckListEditScreen({ navigation, route }: Props) {
  const { deckLists } = useDecks();
  const t = useT();
  // Set by the editor as it deletes its list, so the screen keeps showing that list while it pops.
  const deletedList = useRef<DeckList | null>(null);
  const rememberDeleted = useCallback((removed: DeckList) => {
    deletedList.current = removed;
  }, []);
  const stored =
    route.name === 'EditDeckList'
      ? deckLists.find(item => item.id === route.params.listId) ?? null
      : null;
  const list = stored ?? deletedList.current;
  const notFound = route.name === 'EditDeckList' && list === null;

  // Without this the header keeps the Save button of an editor that has just unmounted.
  useLayoutEffect(() => {
    if (notFound) {
      navigation.setOptions({ headerRight: undefined });
    }
  }, [navigation, notFound]);

  if (notFound) {
    return (
      <View style={styles.container}>
        <EmptyState
          title={t('deckLists.listNotFound.title')}
          message={t('deckLists.listNotFound.message')}
          actionLabel={t('common.actions.back')}
          onAction={() => navigation.goBack()}
        />
      </View>
    );
  }
  return <DeckListEditor list={list} navigation={navigation} onDeleting={rememberDeleted} />;
}

function withId(ids: string[], id: string, checked: boolean): string[] {
  const others = ids.filter(existing => existing !== id);
  return checked ? [...others, id] : others;
}

// Both arrays come out of resolveDeckListIds, so each holds an id once.
function sameIds(a: readonly string[], b: readonly string[]): boolean {
  const set = new Set(a);
  return a.length === b.length && b.every(id => set.has(id));
}

function SectionHeading({
  title,
  selectedLabel,
  caption,
}: {
  title: string;
  selectedLabel: string;
  caption: string;
}) {
  return (
    <View style={styles.heading}>
      <View style={styles.headingRow}>
        <Text accessibilityRole="header" style={styles.headingTitle}>
          {title}
        </Text>
        <Text accessibilityLiveRegion="polite" style={styles.headingCount}>
          {selectedLabel}
        </Text>
      </View>
      <Text style={styles.headingCaption}>{caption}</Text>
    </View>
  );
}

// `list` is null in new-list mode: the form starts blank and Save creates the list.
function DeckListEditor({
  list,
  navigation,
  onDeleting,
}: {
  list: DeckList | null;
  navigation: NativeStackNavigationProp<RootStackParamList, 'EditDeckList' | 'NewDeckList'>;
  onDeleting: (removed: DeckList) => void;
}) {
  const { decks, categories, deckLists, addDeckList, updateDeckList, deleteDeckList } = useDecks();
  const t = useT();
  const [name, setName] = useState(list ? list.name : '');
  const [selection, setSelection] = useState<{ deckIds: string[]; categoryIds: string[] }>(() =>
    list
      ? resolveDeckListIds(list.deckIds, list.categoryIds, decks, categories)
      : { deckIds: [], categoryIds: [] },
  );
  // The name's error stays hidden until the user has typed, so a fresh form is not red.
  const [nameTouched, setNameTouched] = useState(false);
  // Set once the list is saved or deleted, so leaving the screen afterwards is not treated as discarding it.
  const saved = useRef(false);

  // A deck or category deleted elsewhere mid-edit drops out of the draft and the stored list alike.
  const draft = useMemo(
    () => resolveDeckListIds(selection.deckIds, selection.categoryIds, decks, categories),
    [selection, decks, categories],
  );
  const stored = useMemo(
    () => (list ? resolveDeckListIds(list.deckIds, list.categoryIds, decks, categories) : null),
    [list, decks, categories],
  );
  const draftDeckSet = useMemo(() => new Set(draft.deckIds), [draft.deckIds]);
  const draftCategorySet = useMemo(() => new Set(draft.categoryIds), [draft.categoryIds]);

  const allNames = useMemo(() => [t('deckLists.deckListArea.allButton'), 'All'], [t]);
  const validation = useMemo(
    () => validateDeckListName(name, deckLists, { excludeId: list?.id, allNames }),
    [name, deckLists, list, allNames],
  );

  const isChanged = useMemo(() => {
    if (list && stored) {
      return (
        name.trim() !== list.name ||
        !sameIds(draft.deckIds, stored.deckIds) ||
        !sameIds(draft.categoryIds, stored.categoryIds)
      );
    }
    return name.trim() !== '' || draft.deckIds.length > 0 || draft.categoryIds.length > 0;
  }, [list, stored, name, draft]);
  const canSave = validation.ok && (list === null || isChanged);

  const allCategories = useMemo(() => getAllCategories(categories, t), [categories, t]);
  const sortedDecks = useMemo(
    () => [...decks].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [decks],
  );

  const toggleCategory = useCallback(
    (categoryId: string, checked: boolean) =>
      setSelection(previous => ({
        ...previous,
        categoryIds: withId(previous.categoryIds, categoryId, checked),
      })),
    [],
  );
  const toggleDeck = useCallback(
    (deckId: string, checked: boolean) =>
      setSelection(previous => ({
        ...previous,
        deckIds: withId(previous.deckIds, deckId, checked),
      })),
    [],
  );

  const saveButton = useMemo(() => {
    const save = () => {
      // addDeckList mints a new id on every call, so a repeated press must not reach it.
      if (!validation.ok || saved.current) {
        return;
      }
      saved.current = true;
      const input = { name: validation.name, ...draft };
      if (list) {
        updateDeckList(list.id, input);
      } else {
        addDeckList(input);
      }
      navigation.goBack();
    };
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('deckLists.deckListEditScreen.saveButtonA11yLabel')}
        accessibilityState={{ disabled: !canSave }}
        disabled={!canSave}
        hitSlop={8}
        onPress={save}
        style={({ pressed }) => [pressed && styles.pressed]}>
        <Text style={[styles.save, !canSave && styles.saveDisabled]}>
          {t('common.actions.save')}
        </Text>
      </Pressable>
    );
  }, [validation, canSave, draft, list, addDeckList, updateDeckList, navigation, t]);

  const optionsMenu = useMemo(() => {
    if (!list) {
      return null;
    }
    const confirmDelete = () =>
      Alert.alert(
        t('deckLists.deleteDeckListAlert.title'),
        t('deckLists.deleteDeckListAlert.message', { name: list.name }),
        [
          { text: t('common.actions.cancel'), style: 'cancel' },
          {
            text: t('common.actions.delete'),
            style: 'destructive',
            onPress: () => {
              saved.current = true;
              onDeleting(list);
              deleteDeckList(list.id);
              navigation.goBack();
            },
          },
        ],
      );
    return (
      <KebabMenu
        title={list.name}
        accessibilityLabel={t('deckLists.listOptionsMenu.triggerA11yLabel')}
        items={[
          {
            label: t('deckLists.listOptionsMenu.deleteItem'),
            icon: 'delete',
            destructive: true,
            onPress: confirmDelete,
          },
        ]}
      />
    );
  }, [list, deleteDeckList, onDeleting, navigation, t]);

  const headerRight = useMemo(
    () => (
      <View style={styles.headerRight}>
        {saveButton}
        {optionsMenu}
      </View>
    ),
    [saveButton, optionsMenu],
  );

  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => headerRight });
  }, [navigation, headerRight]);

  useEffect(
    () =>
      navigation.addListener('beforeRemove', event => {
        if (!isChanged || saved.current) {
          return;
        }
        event.preventDefault();
        Alert.alert(
          t('deckLists.discardChangesAlert.title'),
          list
            ? t('deckLists.discardChangesAlert.messageEdit')
            : t('deckLists.discardChangesAlert.messageNew'),
          [
            { text: t('common.actions.keepEditing'), style: 'cancel' },
            {
              text: t('common.actions.discard'),
              style: 'destructive',
              onPress: () => navigation.dispatch(event.data.action),
            },
          ],
        );
      }),
    [navigation, isChanged, list, t],
  );

  let nameError: string | null = null;
  if (nameTouched && !validation.ok) {
    if (validation.reason === 'empty') {
      nameError = t('deckLists.deckListEditScreen.nameErrors.empty');
    } else if (validation.reason === 'tooLong') {
      nameError = t('deckLists.deckListEditScreen.nameErrors.tooLong', {
        count: DECK_LIST_NAME_MAX_LENGTH,
      });
    } else {
      nameError = t('deckLists.deckListEditScreen.nameErrors.duplicate');
    }
  }

  const changeName = (text: string) => {
    setNameTouched(true);
    // Stands in for a maxLength prop, which FormField does not have.
    setName(text.slice(0, DECK_LIST_NAME_MAX_LENGTH));
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.group}>
        <FormField
          label={t('deckLists.deckListEditScreen.nameField')}
          value={name}
          onChangeText={changeName}
          autoFocus={!list}
        />
        <View style={styles.helperRow} accessibilityLiveRegion="polite">
          <Text style={[styles.helper, nameError !== null && styles.helperError]}>
            {nameError ?? ' '}
          </Text>
          <Text style={styles.count}>
            {t('deckLists.deckListEditScreen.nameCounter', {
              length: name.length,
              max: DECK_LIST_NAME_MAX_LENGTH,
            })}
          </Text>
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeading
          title={t('deckLists.deckListEditScreen.categoriesHeading')}
          selectedLabel={t('deckLists.deckListEditScreen.selectedCount', {
            count: draft.categoryIds.length,
          })}
          caption={t('deckLists.deckListEditScreen.categoriesCaption')}
        />
        <View style={styles.rows}>
          {allCategories.map(category => {
            const label = categoryDisplayName(category, t);
            const decksLabel = t('common.counts.decks', {
              count: countDecksInCategory(decks, category.id),
            });
            return (
              <CheckRow
                key={category.id}
                label={label}
                checked={draftCategorySet.has(category.id)}
                onChange={checked => toggleCategory(category.id, checked)}
                leading={<CategorySquare category={category} size={CATEGORY_SQUARE_SIZE} />}
                trailing={decksLabel}
                accessibilityLabel={t('deckLists.checkRow.a11yLabel', {
                  name: label,
                  details: decksLabel,
                })}
              />
            );
          })}
        </View>
      </View>

      <View style={styles.decksHeading}>
        <SectionHeading
          title={t('deckLists.deckListEditScreen.decksHeading')}
          selectedLabel={t('deckLists.deckListEditScreen.selectedCount', {
            count: draft.deckIds.length,
          })}
          caption={t('deckLists.deckListEditScreen.decksCaption')}
        />
      </View>
    </View>
  );

  const renderDeck = (item: Deck) => {
    const cardsLabel = t('common.counts.cards', { count: item.cards.length });
    return (
      <CheckRow
        key={item.id}
        label={item.name}
        checked={draftDeckSet.has(item.id)}
        onChange={checked => toggleDeck(item.id, checked)}
        trailing={cardsLabel}
        accessibilityLabel={t('deckLists.checkRow.a11yLabel', {
          name: item.name,
          details: cardsLabel,
        })}
      />
    );
  };

  return (
    // The keyboard overlays the window on this device instead of resizing it.
    <KeyboardAvoidingView behavior="padding" style={styles.container}>
      {/* Every deck is rendered: a FlatList's windowing stopped at its first 10 rows below the tall header. */}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}>
        {header}
        {sortedDecks.length === 0 ? (
          <Text style={styles.hint}>{t('deckLists.deckListEditScreen.noDecksHint')}</Text>
        ) : (
          sortedDecks.map(renderDeck)
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.md,
    gap: spacing.xs,
    paddingBottom: spacing.xl * 2,
  },
  header: {
    gap: spacing.lg,
  },
  group: {
    gap: spacing.xs,
  },
  section: {
    gap: spacing.sm,
  },
  rows: {
    gap: spacing.xs,
  },
  decksHeading: {
    paddingBottom: spacing.xs,
  },
  heading: {
    gap: spacing.xs,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headingTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  headingCount: {
    color: colors.textMuted,
    fontSize: 13,
  },
  headingCaption: {
    color: colors.textMuted,
    fontSize: 13,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 14,
  },
  helperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  helper: {
    flex: 1,
    color: colors.textDim,
    fontSize: 13,
  },
  helperError: {
    color: colors.danger,
  },
  count: {
    color: colors.textDim,
    fontSize: 13,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  save: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  saveDisabled: {
    color: colors.textDim,
  },
  pressed: {
    opacity: 0.5,
  },
});
