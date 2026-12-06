import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AnswerIcon } from './AnswerIcons';
import { colors, radius, spacing } from '../theme';

type Props = {
  label: string;
  /** 'mixed' is a partly chosen group: a bar in the box, and `accessibilityState.checked` 'mixed'. */
  checked: boolean | 'mixed';
  /** Receives the next state: true unless the row is checked. */
  onChange: (checked: boolean) => void;
  /** Drawn between the box and the label, e.g. a Category square. */
  leading?: React.ReactNode;
  /** A short muted line under the label; '' or undefined draws nothing. */
  description?: string;
  /** A short muted figure at the end of the row, e.g. a card count. */
  trailing?: string;
  /** Moves the row in by one level, for a row that belongs to the row above. */
  indented?: boolean;
  /** Draws the label semi-bold. */
  emphasized?: boolean;
  /** Defaults to `label`; build it with the description in it, which is not a focus stop of its own. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

const TICK_SIZE = 18;

export default function CheckRow({
  label,
  checked,
  onChange,
  leading,
  description,
  trailing,
  indented,
  emphasized,
  accessibilityLabel,
  accessibilityHint,
}: Props) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked }}
      onPress={() => onChange(checked !== true)}
      style={({ pressed }) => [styles.row, indented && styles.indented, pressed && styles.pressed]}>
      <View
        style={[
          styles.box,
          checked === true && styles.boxChecked,
          checked === 'mixed' && styles.boxMixed,
        ]}>
        {checked === true ? (
          <AnswerIcon name="tick" color={colors.background} size={TICK_SIZE} />
        ) : null}
        {checked === 'mixed' ? <View style={styles.mixedBar} /> : null}
      </View>
      {leading}
      <View style={styles.text}>
        <Text style={[styles.label, emphasized && styles.labelEmphasized]} numberOfLines={2}>
          {label}
        </Text>
        {description ? (
          <Text style={styles.description} numberOfLines={2}>
            {description}
          </Text>
        ) : null}
      </View>
      {trailing !== undefined ? (
        <Text style={styles.trailing} numberOfLines={1}>
          {trailing}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  indented: {
    marginLeft: spacing.lg,
  },
  pressed: {
    opacity: 0.75,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.textDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChecked: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  boxMixed: {
    borderColor: colors.primary,
  },
  mixedBar: {
    width: 12,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.primary,
  },
  text: {
    flex: 1,
    gap: spacing.xs / 2,
  },
  label: {
    color: colors.text,
    fontSize: 16,
  },
  labelEmphasized: {
    fontWeight: '600',
  },
  description: {
    color: colors.textMuted,
    fontSize: 12,
  },
  trailing: {
    flexShrink: 0,
    color: colors.textMuted,
    fontSize: 12,
  },
});
