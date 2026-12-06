import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Button from './Button';
import MenuIcon from './MenuIcons';
import { useT } from '../i18n/I18nProvider';
import { colors, radius, spacing } from '../theme';

type Props = {
  visible: boolean;
  allVisible: boolean;
  /** Every stored list, shown or hidden, in stored order. */
  lists: { id: string; name: string; visible: boolean }[];
  onToggleAll: (visible: boolean) => void;
  onToggleList: (id: string, visible: boolean) => void;
  onEdit: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
};

type ListRowProps = {
  name: string;
  toggleLabel: string;
  toggleHint: string;
  visible: boolean;
  onToggle: (visible: boolean) => void;
  /** Absent on the All row, which cannot be edited. */
  edit?: { label: string; onPress: () => void };
  /** Shown after the name on the All row. */
  pillLabel?: string;
};

function ListRow({
  name,
  toggleLabel,
  toggleHint,
  visible,
  onToggle,
  edit,
  pillLabel,
}: ListRowProps) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={toggleLabel}
        accessibilityHint={toggleHint}
        accessibilityState={{ checked: visible }}
        onPress={() => onToggle(!visible)}
        style={({ pressed }) => [styles.target, pressed && styles.pressed]}>
        <MenuIcon name={visible ? 'eye' : 'eyeOff'} color={visible ? colors.primary : colors.textDim} />
      </Pressable>
      <Text style={[styles.name, !visible && styles.nameHidden]} numberOfLines={2}>
        {name}
      </Text>
      {pillLabel ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.pill}>
          <Text style={styles.pillLabel} numberOfLines={1}>
            {pillLabel}
          </Text>
        </View>
      ) : null}
      {edit ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={edit.label}
          onPress={edit.onPress}
          style={({ pressed }) => [styles.target, pressed && styles.pressed]}>
          <MenuIcon name="edit" color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export default function ManageListsDialog({
  visible,
  allVisible,
  lists,
  onToggleAll,
  onToggleList,
  onEdit,
  onNew,
  onClose,
}: Props) {
  const t = useT();
  const toggleHint = t('deckLists.manageListsDialog.toggleA11yHint');
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable accessibilityViewIsModal style={styles.dialog}>
          <View style={styles.header}>
            <Text style={styles.title}>{t('deckLists.manageListsDialog.title')}</Text>
            <Text style={styles.hint}>{t('deckLists.manageListsDialog.hint')}</Text>
          </View>
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            <ListRow
              name={t('deckLists.deckListArea.allButton')}
              toggleLabel={t('deckLists.manageListsDialog.allToggleA11yLabel')}
              toggleHint={toggleHint}
              visible={allVisible}
              onToggle={onToggleAll}
              pillLabel={t('deckLists.manageListsDialog.defaultPill')}
            />
            {lists.length === 0 ? (
              <Text style={styles.emptyHint}>{t('deckLists.manageListsDialog.emptyHint')}</Text>
            ) : null}
            {lists.map(list => (
              <ListRow
                key={list.id}
                name={list.name}
                toggleLabel={list.name}
                toggleHint={toggleHint}
                visible={list.visible}
                onToggle={next => onToggleList(list.id, next)}
                edit={{
                  label: t('deckLists.manageListsDialog.editButtonA11yLabel', { name: list.name }),
                  onPress: () => onEdit(list.id),
                }}
              />
            ))}
          </ScrollView>
          <Button label={t('deckLists.manageListsDialog.newListButton')} onPress={onNew} />
          <Button label={t('common.actions.close')} variant="secondary" onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#000000aa',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  header: {
    gap: spacing.xs,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
  },
  hint: {
    color: colors.textMuted,
    fontSize: 13,
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    gap: spacing.xs,
  },
  emptyHint: {
    color: colors.textMuted,
    fontSize: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 56,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  target: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.5,
  },
  name: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
  },
  nameHidden: {
    color: colors.textDim,
  },
  pill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    marginRight: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pillLabel: {
    color: colors.textMuted,
    fontSize: 12,
  },
});
