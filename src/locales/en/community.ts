export const community = {
  title: 'Community decks',
  searchPlaceholder: 'Search community decks',
  retryButton: 'Try again',
  emptyTitle: 'No community decks yet',
  emptyMessage: 'Share one of your decks from its options menu to start the collection.',
  loadFailedTitle: 'Could not load decks',
  yoursBadge: 'Yours',
  downloadA11yLabel: 'Download {name}',
  // The decks with no category, or a category this device does not have.
  otherGroup: {
    name: 'Other',
  },
  communityDecksScreen: {
    categoryTileA11yLabel: {
      one: '{name}, {count} deck',
      other: '{name}, {count} decks',
    },
  },
  shareAlert: {
    confirmTitle: 'Share to community',
    confirmMessage:
      'Publish "{name}" so anyone can download it? If you shared this deck before, the shared copy is updated.',
    confirmButton: 'Share',
    // Shown instead of confirmMessage when the deck has files, which are published with it.
    confirmWithFilesMessage:
      'Publish "{name}" and its files so anyone can download them? If you shared this deck before, the shared copy is updated.',
    noCardsMessage: 'Add at least one card before sharing this deck.',
    successTitle: 'Deck shared',
    successMessage: '"{name}" is now in the community decks.',
    failedTitle: 'Sharing failed',
  },
  errors: {
    network: 'The community could not be reached. Check your internet connection and try again.',
    server: 'The community service had a problem. Try again later.',
    notOwner: 'This deck was shared from another device, so it cannot be updated from this one.',
    invalid: 'This deck cannot be shared. Check that it has a title and complete cards.',
    tooLarge:
      'This deck, with its files, is too large to share to the community. Remove or shrink some files and try again.',
    kindMismatch:
      'The shared copy of this deck was published with or without files differently from now, so it cannot be updated from here.',
    // Shown when a download does not match the list: the deck was updated meanwhile, or its file is damaged or gone.
    packageMismatch:
      'This deck changed or its file could not be checked, so it was not downloaded. Reload the list and try again.',
    filesUnreadable: "Some of this deck's files could not be read, so it was not shared. Try again.",
  },
} as const;
