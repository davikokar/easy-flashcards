import { CommunityError } from './communityTransfer';
import { DeckImportError } from './deckImport';
import type { Translator } from './i18n';

/** The text of the success `Alert` of an import or a download. `skippedUnit` names what `skipped` counts. */
export function importSuccessMessage(
  t: Translator,
  input: {
    name: string;
    cardCount: number;
    skipped: number;
    skippedUnit: 'rows' | 'cards';
    missingFiles: number;
  },
): string {
  const skippedMessage =
    input.skippedUnit === 'rows'
      ? t('importExport.importAlert.skippedRows', { count: input.skipped })
      : t('importExport.importAlert.skippedCards', { count: input.skipped });
  return (
    t('importExport.importAlert.successMessage', { name: input.name, count: input.cardCount }) +
    (input.skipped > 0 ? `\n${skippedMessage}` : '') +
    (input.missingFiles > 0
      ? `\n${t('importExport.importAlert.missingFiles', { count: input.missingFiles })}`
      : '')
  );
}

/** The text of the failure `Alert` of an import or a download, chosen by the error's code where it has one. */
export function importFailureMessage(t: Translator, error: unknown): string {
  if (error instanceof DeckImportError) {
    return t(`importExport.importErrors.${error.code}`);
  }
  if (error instanceof CommunityError) {
    return t(`community.errors.${error.code}`);
  }
  if (error instanceof Error) {
    return t('importExport.importAlert.failedWithDetails', { details: error.message });
  }
  return t('importExport.importAlert.failedUnknown');
}
