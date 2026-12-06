export const deckLists = {
  filterButton: {
    a11yLabel: 'Filter by deck list',
  },
  deckListArea: {
    groupA11yLabel: 'Deck lists',
    allButton: 'All',
    manageButtonA11yLabel: 'Manage lists',
    manageButtonA11yHint: 'Show, hide, add and edit lists',
    closeButtonA11yLabel: 'Close deck lists',
    closeButtonA11yHint: 'Removes the filter and hides the lists',
  },
  // The dialog's Close button is `common.actions.close`.
  manageListsDialog: {
    title: 'Manage deck lists',
    hint: 'Hidden lists are not shown in the filter.',
    emptyHint: 'No lists yet. Create one to filter your decks.',
    defaultPill: 'Default',
    allToggleA11yLabel: 'All, the default list',
    toggleA11yHint: 'Shows or hides this list in the filter',
    editButtonA11yLabel: 'Edit {name}',
    newListButton: 'New list',
  },
  deckListEditScreen: {
    saveButtonA11yLabel: 'Save list',
    nameField: 'Name',
    nameCounter: '{length}/{max}',
    nameErrors: {
      empty: 'Enter a name.',
      tooLong: {
        one: 'Use {count} character or fewer.',
        other: 'Use {count} characters or fewer.',
      },
      duplicate: 'A list with this name already exists.',
    },
    selectionHeading: 'Categories and decks',
    selectionCaption: 'Check a category to include all its decks, also those added later. Or check decks one by one.',
    includedCount: {
      one: '{count} deck included',
      other: '{count} decks included',
    },
    noCategoryHeading: 'Decks with no category',
    emptyCategoriesHeading: 'Categories with no decks yet',
    categoryPartialTrailing: '{selected} of {count}',
    categoryA11yLabel: {
      one: '{name}, {count} deck',
      other: '{name}, {count} decks',
    },
    categoryPartialA11yLabel: {
      one: '{name}, {selected} of {count} deck selected',
      other: '{name}, {selected} of {count} decks selected',
    },
    categorySelectA11yHint: 'Includes all its decks, also those added later',
    categoryDeselectA11yHint: 'Removes the category and its decks from the list',
    deckA11yLabel: {
      one: '{name}, {count} card',
      other: '{name}, {count} cards',
    },
    deckWithDescriptionA11yLabel: {
      one: '{name}, {description}, {count} card',
      other: '{name}, {description}, {count} cards',
    },
    deckInCategoryA11yHint: 'Included through its category. Unchecking it removes the category and keeps its other decks.',
    noDecksHint: 'You have no decks yet.',
  },
  listOptionsMenu: {
    triggerA11yLabel: 'List options',
    deleteItem: 'Delete list',
  },
  deleteDeckListAlert: {
    title: 'Delete list?',
    message: '"{name}" will be deleted. Your decks, categories and statistics are not affected.',
  },
  discardChangesAlert: {
    title: 'Discard changes?',
    messageNew: 'This list has not been saved.',
    messageEdit: 'Your edits to this list have not been saved.',
  },
  listNotFound: {
    title: 'List not found',
    message: 'This list has been deleted.',
  },
  listEmptyState: {
    decksTitle: 'No decks in this list',
    decksMessage: 'No deck is in "{name}" yet. Edit the list to add some.',
    sessionsTitle: 'No sessions in this list',
    sessionsMessage: 'No sessions to show for the decks in "{name}".',
    showAllButton: 'Show all',
  },
  searchEmptyState: {
    messageInList: 'Nothing matches "{query}" in "{name}".',
  },
  statTile: {
    decksCaptionInList: 'In "{name}"',
    totalCardsCaptionInList: 'Across decks in "{name}"',
  },
} as const;
