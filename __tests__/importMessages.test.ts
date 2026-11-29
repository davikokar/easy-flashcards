import { englishT } from '../src/locales';
import { CommunityError } from '../src/utils/communityTransfer';
import { DeckImportError } from '../src/utils/deckImport';
import { importFailureMessage, importSuccessMessage } from '../src/utils/importMessages';

function success(overrides: Partial<Parameters<typeof importSuccessMessage>[1]> = {}): string {
  return importSuccessMessage(englishT, {
    name: 'Flags',
    cardCount: 2,
    skipped: 0,
    skippedUnit: 'rows',
    missingFiles: 0,
    ...overrides,
  });
}

describe('importSuccessMessage', () => {
  it('says how many cards the deck now has', () => {
    expect(success({ cardCount: 2 })).toBe('"Flags" now has 2 cards.');
    expect(success({ cardCount: 1 })).toBe('"Flags" now has 1 card.');
  });

  it('adds nothing when no row or file was lost', () => {
    expect(success()).not.toContain('\n');
  });

  it('adds a line for skipped rows when the source was a file of rows', () => {
    expect(success({ skipped: 3, skippedUnit: 'rows' })).toBe(
      '"Flags" now has 2 cards.\n3 incomplete rows skipped.',
    );
    expect(success({ skipped: 1, skippedUnit: 'rows' })).toContain('\n1 incomplete row skipped.');
  });

  it('adds a line for skipped cards when the source was a deck file', () => {
    expect(success({ skipped: 2, skippedUnit: 'cards' })).toBe(
      '"Flags" now has 2 cards.\n2 incomplete cards skipped.',
    );
    expect(success({ skipped: 1, skippedUnit: 'cards' })).toContain('\n1 incomplete card skipped.');
  });

  it('adds a line with the count of files missing from the zip', () => {
    expect(success({ missingFiles: 4 })).toBe(
      '"Flags" now has 2 cards.\n4 files used by the cards were missing from the zip.',
    );
    expect(success({ missingFiles: 1 })).toContain(
      '\n1 file used by the cards was missing from the zip.',
    );
  });

  it('puts the skipped line before the missing files line, each on its own line', () => {
    expect(success({ skipped: 2, skippedUnit: 'cards', missingFiles: 1 }).split('\n')).toEqual([
      '"Flags" now has 2 cards.',
      '2 incomplete cards skipped.',
      '1 file used by the cards was missing from the zip.',
    ]);
  });

  it('keeps the deck name as it is', () => {
    expect(success({ name: 'A "quoted" {name}' })).toBe('"A "quoted" {name}" now has 2 cards.');
  });
});

describe('importFailureMessage', () => {
  it('chooses the message of a deck import error by its code', () => {
    const message = importFailureMessage(englishT, new DeckImportError('emptyFile', 'diagnostic'));

    expect(message).toBe('The selected file is empty.');
  });

  it('chooses the message of a zip error by its code, not by its English text', () => {
    const message = importFailureMessage(englishT, new DeckImportError('zipEncrypted', 'x is encrypted'));

    expect(message).toBe('This zip file is password-protected. Remove the password and try again.');
  });

  it('chooses the message of a community error by its code', () => {
    const message = importFailureMessage(englishT, new CommunityError('tooLarge', 'diagnostic'));

    expect(message).toBe(englishT('community.errors.tooLarge'));
    expect(message).not.toContain('diagnostic');
  });

  it('shows the details of any other error', () => {
    expect(importFailureMessage(englishT, new Error('disk full'))).toBe(
      'The file could not be imported: disk full',
    );
  });

  it('has a generic message for a thrown value that is not an error', () => {
    expect(importFailureMessage(englishT, 'boom')).toBe('Unknown error while importing the file.');
    expect(importFailureMessage(englishT, undefined)).toBe('Unknown error while importing the file.');
  });
});
