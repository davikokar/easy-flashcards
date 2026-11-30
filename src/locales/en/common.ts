export const common = {
  actions: {
    back: 'Back',
    cancel: 'Cancel',
    clear: 'Clear',
    close: 'Close',
    delete: 'Delete',
    discard: 'Discard',
    export: 'Export',
    keepEditing: 'Keep editing',
    ok: 'OK',
    reset: 'Reset',
    save: 'Save',
    start: 'Start',
  },
  search: {
    noMatchesTitle: 'No matches',
    noMatchesMessage: 'Nothing matches "{query}".',
    clearSearchButton: 'Clear search',
  },
  // Accessibility actions on the title of a Deck card, Session card and Deck stats card.
  titleToggle: {
    expandA11yLabel: 'Show full title',
    collapseA11yLabel: 'Show shortened title',
  },
  // A file's size; `size` is already formatted in the device's number format.
  fileSize: {
    kilobytes: '{size} KB',
    megabytes: '{size} MB',
  },
  // Shown in place of an image that has no alt text, wherever card text is drawn without images.
  richText: {
    imagePlaceholder: '[image]',
  },
  counts: {
    decks: {
      one: '{count} deck',
      other: '{count} decks',
    },
    cards: {
      one: '{count} card',
      other: '{count} cards',
    },
    sessions: {
      one: '{count} session',
      other: '{count} sessions',
    },
    reviews: {
      one: '{count} review',
      other: '{count} reviews',
    },
  },
} as const;
