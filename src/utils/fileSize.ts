import type { Translator } from './i18n';

const KILOBYTE = 1024;
const MEGABYTE = 1024 * KILOBYTE;

/** A size for display: whole kilobytes under a megabyte, else megabytes to one decimal in the device's number format. */
export function formatFileSize(bytes: number, t: Translator): string {
  if (bytes < MEGABYTE) {
    return t('common.fileSize.kilobytes', {
      size: Math.max(1, Math.ceil(bytes / KILOBYTE)).toLocaleString(),
    });
  }
  return t('common.fileSize.megabytes', {
    size: (bytes / MEGABYTE).toLocaleString(undefined, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }),
  });
}
