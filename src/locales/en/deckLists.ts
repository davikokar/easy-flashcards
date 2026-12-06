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
    categoriesHeading: 'Categories',
    categoriesCaption: 'Every deck in a chosen category is in the list.',
    decksHeading: 'Decks',
    decksCaption: 'Decks you choose are in the list as well.',
    selectedCount: {
      one: '{count} selected',
      other: '{count} selected',
    },
    noDecksHint: 'You have no decks yet.',
  },
  checkRow: {
    a11yLabel: '{name}, {details}',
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
