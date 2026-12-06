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
import { Category, Deck, DeckList } from '../types';
import { categoryDisplayName, getAllCategories } from '../utils/categories';
import {
  DECK_LIST_NAME_MAX_LENGTH,
  DeckListSelection,
  canonicalizeSelection,
  categoryCheckState,
  countIncludedDecks,
  groupDecksByCategory,
  sameSelection,
  toggleCategoryInSelection,
  toggleDeckInSelection,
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

function GroupHeading({ title }: { title: string }) {
  return (
    <Text accessibilityRole="header" style={styles.groupHeading}>
      {title}
    </Text>
  );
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
  const [selection, setSelection] = useState<DeckListSelection>(() =>
    list ? canonicalizeSelection(list, decks, categories) : { deckIds: [], categoryIds: [] },
  );
  // The name's error stays hidden until the user has typed, so a fresh form is not red.
  const [nameTouched, setNameTouched] = useState(false);
  // Set once the list is saved or deleted, so leaving the screen afterwards is not treated as discarding it.
  const saved = useRef(false);

  // A deck or category deleted or re-categorised elsewhere mid-edit is resolved in the draft and the stored list alike.
  const draft = useMemo(
    () => canonicalizeSelection(selection, decks, categories),
    [selection, decks, categories],
  );
  const stored = useMemo(
    () => (list ? canonicalizeSelection(list, decks, categories) : null),
    [list, decks, categories],
  );
  const draftDeckSet = useMemo(() => new Set(draft.deckIds), [draft.deckIds]);
  const draftCategorySet = useMemo(() => new Set(draft.categoryIds), [draft.categoryIds]);
  const includedCount = useMemo(
    () => countIncludedDecks(draft, decks, categories),
    [draft, decks, categories],
  );

  const allNames = useMemo(() => [t('deckLists.deckListArea.allButton'), 'All'], [t]);
  const validation = useMemo(
    () => validateDeckListName(name, deckLists, { excludeId: list?.id, allNames }),
    [name, deckLists, list, allNames],
  );

  const isChanged = useMemo(() => {
    if (list && stored) {
      return name.trim() !== list.name || !sameSelection(draft, stored);
    }
    return name.trim() !== '' || draft.deckIds.length > 0 || draft.categoryIds.length > 0;
  }, [list, stored, name, draft]);
  const canSave = validation.ok && (list === null || isChanged);

  const allCategories = useMemo(() => getAllCategories(categories, t), [categories, t]);
  const groups = useMemo(() => groupDecksByCategory(decks, allCategories), [decks, allCategories]);

  const toggleCategory = useCallback(
    (categoryId: string) =>
      setSelection(previous => toggleCategoryInSelection(previous, categoryId, decks, categories)),
    [decks, categories],
  );
  const toggleDeck = useCallback(
    (deckId: string) =>
      setSelection(previous => toggleDeckInSelection(previous, deckId, decks, categories)),
    [decks, categories],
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

  const renderCategoryRow = (category: Category, groupDecks: readonly Deck[]) => {
    const state = categoryCheckState(draft, category.id, decks, categories);
    const categoryName = categoryDisplayName(category, t);
    const count = groupDecks.length;
    const selected = groupDecks.filter(item => draftDeckSet.has(item.id)).length;
    const partial = state === 'mixed';
    let trailing: string | undefined;
    if (partial) {
      trailing = t('deckLists.deckListEditScreen.categoryPartialTrailing', { selected, count });
    } else if (count > 0) {
      trailing = t('common.counts.decks', { count });
    }
    return (
      <CheckRow
        key={category.id}
        label={categoryName}
        checked={state === 'mixed' ? 'mixed' : state === 'checked'}
        onChange={() => toggleCategory(category.id)}
        leading={<CategorySquare category={category} size={CATEGORY_SQUARE_SIZE} />}
        trailing={trailing}
        emphasized
        accessibilityLabel={
          partial
            ? t('deckLists.deckListEditScreen.categoryPartialA11yLabel', {
                name: categoryName,
                selected,
                count,
              })
            : t('deckLists.deckListEditScreen.categoryA11yLabel', { name: categoryName, count })
        }
        accessibilityHint={
          state === 'checked'
            ? t('deckLists.deckListEditScreen.categoryDeselectA11yHint')
            : t('deckLists.deckListEditScreen.categorySelectA11yHint')
        }
      />
    );
  };

  const renderDeckRow = (item: Deck, categoryChecked: boolean) => {
    const count = item.cards.length;
    const description = item.description.trim();
    return (
      <CheckRow
        key={item.id}
        label={item.name}
        description={description}
        checked={categoryChecked || draftDeckSet.has(item.id)}
        onChange={() => toggleDeck(item.id)}
        trailing={t('common.counts.cards', { count })}
        indented
        accessibilityLabel={
          description
            ? t('deckLists.deckListEditScreen.deckWithDescriptionA11yLabel', {
                name: item.name,
                description,
                count,
              })
            : t('deckLists.deckListEditScreen.deckA11yLabel', { name: item.name, count })
        }
        accessibilityHint={
          categoryChecked ? t('deckLists.deckListEditScreen.deckInCategoryA11yHint') : undefined
        }
      />
    );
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
          title={t('deckLists.deckListEditScreen.selectionHeading')}
          selectedLabel={t('deckLists.deckListEditScreen.includedCount', {
            count: includedCount,
          })}
          caption={t('deckLists.deckListEditScreen.selectionCaption')}
        />
        <View style={styles.groups}>
          {groups.categoryGroups.map(group => (
            <View key={group.category.id} style={styles.rows}>
              {renderCategoryRow(group.category, group.decks)}
              {group.decks.map(item => renderDeckRow(item, draftCategorySet.has(group.category.id)))}
            </View>
          ))}
          {groups.uncategorized.length > 0 ? (
            <View style={styles.rows}>
              <GroupHeading title={t('deckLists.deckListEditScreen.noCategoryHeading')} />
              {groups.uncategorized.map(item => renderDeckRow(item, false))}
            </View>
          ) : null}
          {groups.emptyCategories.length > 0 ? (
            <View style={styles.rows}>
              {decks.length === 0 ? (
                <Text style={styles.hint}>{t('deckLists.deckListEditScreen.noDecksHint')}</Text>
              ) : (
                <GroupHeading title={t('deckLists.deckListEditScreen.emptyCategoriesHeading')} />
              )}
              {groups.emptyCategories.map(category => renderCategoryRow(category, []))}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );

  return (
    // The keyboard overlays the window on this device instead of resizing it.
    <KeyboardAvoidingView behavior="padding" style={styles.container}>
      {/* Every row is rendered: a FlatList's windowing stopped at its first 10 rows below the tall header. */}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}>
        {header}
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
  groups: {
    gap: spacing.md,
  },
  groupHeading: {
    paddingHorizontal: spacing.xs,
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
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
