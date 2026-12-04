# ADR-0008: Clearing a completed session archives it under the existing v1 key

- Status: Active
- Date: 2026-10-27
- Decision makers: Project owner

## Context

The Learn screen lists every session, active ones first and then most recently touched first
(`sortSessions`). Completed sessions are never removed by anything except the user, so the list
grows by one row per pass and the sessions that matter — the active ones and the last few — are
pushed down by history. The user asked for a way to clear completed sessions, both all at once and
one at a time.

Today the only way to remove a completed session is **Delete session** in the Session options
menu, which calls `deleteSession` and removes the record from `@easy-flashcards/sessions/v1`
outright. That is not neutral, because the sessions array is the **only** source of four
statistics:

- a deck's session count and last-session date on its **Deck meta row** and its **Deck stats row**
  (`summarizeSessionsByDeck`);
- the **Sessions** tile in the **Global summary** (the length of the sessions array);
- the `{n} sessions` and `Last session {date}` line of the **Deck summary** (`summarizeSessions`).

Deleting a completed session lowers the first three and can move the last-session date backwards.
Tidying a list should not rewrite history. ([ADR-0007](0007-okeish-third-answer.md) already relies
on a card's counters, not its sessions, for a card's history; this record is about the session
statistics, which have no such second copy.)

Keeping a session but hiding it changes what is persisted, which in this repo always needs an ADR
and the owner's approval ([ADR-0004](0004-versioned-defensive-storage.md), `AGENTS.md` *What to ask
before doing*). **The project owner approved the decision below on 2026-10-27.**

The constraints are the ones ADR-0007 met:

- **Every existing record is already correct under the new shape.** No session has ever been
  cleared, so a session with no `clearedAt` has a cleared time of exactly `null`, not an unknown
  one.
- **The loaders are the only migration path, and they are untested**
  ([ARCHITECTURE.md §8](../ARCHITECTURE.md)). A route that needs conversion code is new untested
  code against the user's only copy of their data.
- **Downgrades are not blocked** — see ADR-0007's *Context*.

## Decision

**Clearing is archiving.** A cleared session is hidden from the Learn screen's list and is still
counted by every statistic that counts sessions. Nothing that is a statistic changes.

### Storage

**`clearedAt` is stored under the existing `/v1` key, with no new key and no migration.**

- `Session` gains a **required** `clearedAt: number | null` — the `Date.now()` at which it was
  cleared, or `null` while it is listed.
- The sessions loader reads a missing or non-numeric `clearedAt` as `null`.
- The sessions loader **forces `clearedAt` to `null` for any session whose `completedAt` is
  `null`**, so an active session can never be hidden, whatever was written.
- Every place that creates a session — `startSession` — sets `clearedAt: null`.

This is the additive case [ADR-0004](0004-versioned-defensive-storage.md) Amendment 1 keeps under
`/v1`: the default the normaliser fills in is the true value for every record written before this
change.

### Who may be cleared

**Only a completed session can be cleared.** A session is cleared while `clearedAt !== null`; that
definition is written once, in `isSessionCleared` in
[`src/utils/stats.ts`](../../../src/utils/stats.ts), beside `isSessionActive`. A session is
therefore in exactly one of three states: active, completed and listed, or completed and cleared.

### Store operations

Two new reducer actions, each exposed as a function on `DecksContextValue`
([ADR-0003](0003-single-context-reducer-store.md)):

- **`clearCompletedSessions()`** marks every completed, not-yet-cleared session with **one shared
  timestamp**. Sessions already cleared keep their original `clearedAt`.
- **`clearSession(id)`** marks one completed session. It leaves the state unchanged for an unknown
  id, an active session, or a session already cleared — the same guard shape as `recordAnswer`.

**Delete session on a completed session now clears it.** The destructive item in the Session
options menu calls `clearSession` for a completed session. The menu item's label and the
confirmation copy are UI decisions and belong to
[the UI vocabulary](../../../.github/instructions/ui-vocabulary.instructions.md).

**Removal is unchanged where it already happens:**

- **Discard session** on an active session stays a real delete, through `deleteSession`. An
  abandoned pass is not history; it is a mistake being undone.
- **Delete deck** and **Reset statistics** still remove every session with that `deckId`,
  **cleared ones included**. Both already delete the statistics the cleared sessions feed.

### Derived values

The listing and the counting are pure functions in
[`src/utils/stats.ts`](../../../src/utils/stats.ts), so they are tested:

- `isSessionCleared(session)` — the one definition above;
- `listedSessions(sessions)` — the sessions the Learn screen shows, i.e. every session not cleared;
- `clearableSessionCount(sessions)` — completed sessions not yet cleared, which is what a *clear
  all* control enables on and confirms;
- the transform the reducer applies to mark sessions cleared at a given time, so the guard rules
  above are tested rather than only written in a `.tsx` file.

**`summarizeSessions` and `summarizeSessionsByDeck` keep counting cleared sessions**, and the
Sessions tile keeps counting the whole array. A regression test pins that a cleared session is
still counted, because the obvious edit — filtering cleared sessions out early — compiles and
changes four numbers.

### Retention

**Cleared sessions are kept indefinitely and are not recoverable from the UI.** There is no
*restore* and no *show cleared*. Both are accepted as debt; see *Consequences*.

## Alternatives Considered

- **Delete completed sessions outright.** The simplest change and no storage change at all.
  Rejected because sessions are the only source of the per-deck session count, the per-deck
  last-session date, the Sessions tile and the Deck summary's session line, and all four would
  drop. Clearing a list would silently rewrite the user's history.
- **Delete, but keep per-deck session aggregates stored on the deck** (a count and a last date that
  survive the deletion). Rejected: it stores derived values, which
  [ADR-0003](0003-single-context-reducer-store.md) forbids — they can go stale against the
  sessions they summarise — and seeding them for existing decks is a migration of the decks key,
  which is new untested code against the user's data. It would also leave the Sessions tile with
  two sources to add together.
- **A third storage key holding cleared sessions, or the ids of cleared sessions.** Rejected as
  unjustified: it adds a module, a second whole-array write per change, and a cross-key integrity
  rule (deleting a deck would have to cascade into it) to express one nullable field.
- **A boolean `cleared` instead of a timestamp.** Rejected: every other state change on a session
  is a `Date.now()` timestamp, and a shared timestamp keeps one *clear all* identifiable as a batch,
  which is what a future restore would need.
- **Allow clearing an active session.** Rejected: an active session hidden from the Learn screen
  cannot be resumed from anywhere, yet it still decides the launch tab
  ([ADR-0006](0006-launch-on-the-tab-with-unfinished-work.md)) and the Active pill. The loader rule
  makes the combination unrepresentable rather than merely unused.

## Consequences

### Positive

- The Learn screen can be kept short without changing a single statistic, because every number the
  app shows about sessions is computed over the same array as before.
- No migration, no new key, and no conversion code. Upgrading changes nothing visible until the
  user clears something.
- `clearedAt` is required on the type and the sessions loader is typed to return `Session`, so a
  creation site or loader that forgets it **fails `npm run typecheck`** rather than compiling.
- "Active" keeps its single definition, and the launch tab, the Active pill and the Sessions header
  are unaffected, because an active session cannot be cleared.

### Negative

- **Storage only grows.** Clearing removes nothing, so the sessions key — written whole on every
  answer ([ADR-0005](0005-answers-recorded-immediately.md)) — keeps every completed session for the
  life of its deck. This adds to the whole-store-write debt in
  [ARCHITECTURE.md §8](../ARCHITECTURE.md); only *Delete deck* and *Reset statistics* shrink it.
- **There is no restore.** A session cleared by mistake stays hidden. Its data is intact and still
  counted, but nothing in the UI shows it again. Accepted by the owner as debt.
- **Downgrading un-clears everything, permanently.** An older APK's sessions loader rebuilds each
  session field by field and drops `clearedAt`, and its first save writes that back. Every cleared
  session reappears in the older build's Learn list, and reinstalling the newer app does not hide
  them again. No statistic is lost — the older build counts the same sessions — so this is a
  nuisance, not data loss. Accepted by the owner, and not mitigated.
- **The sessions loader is again the place a mistake compiles.** Dropping the `completedAt === null`
  rule type-checks, and nothing tests the loaders; a missed edit would make a corrupt record able to
  hide an active session.
- **Delete session no longer deletes.** The word on the menu item and the behaviour diverge until
  the UI vocabulary renames it; a label that still says *Delete* misdescribes a reversible-in-data,
  irreversible-in-UI archive.
- **"No sessions yet" can be false.** When every session is cleared the Learn screen's list is
  empty although sessions exist and are counted on the Statistics screen. The empty-state copy is a
  UI decision, but it has to be made.
- **`deleteSession` still deletes whatever it is given.** Nothing in the reducer stops a future
  caller deleting a completed session and changing the statistics; the rule that it is only for
  active sessions lives in the Learn screen.
- `DecksContextValue` gains two functions and `Session` gains a field. Every screen consumes the
  context value, so the blast radius is wider than the diff.

## Amendment 1 — 2026-10-30

The project owner decided that replaying a completed session should feel like playing the same
session again, rather than adding a row to the Learn list each time. The decision above is
unchanged — clearing is still archiving, and nothing that is a statistic changes when a session is
cleared. One more path now clears a session:

- **Replay clears its original.** The **Replay button** on a completed Session card starts a new
  session over the original's cards that still exist in the deck, in the original's order, **and
  clears the original**, in **one reducer action, `replaySession`**, exposed on
  `DecksContextValue`. One dispatch means there is no state, and no save, in which both sessions or
  neither are listed.
- **The new session is an ordinary session.** It is active, counts in every session statistic, and
  its answers bump card counters like any other. The Sessions tile and the deck's session count go
  up by one per replay; only the Learn list stays the same length.
- **The original is cleared with exactly `clearSessionAt` semantics** — the same guard: an unknown,
  active, or already cleared session is left as it is. The new session is started regardless.
- **No clear without a replay.** When none of the original's cards still exists, the Learn screen
  alerts and dispatches nothing.
- A cleared original takes its error-review state ([ADR-0009](0009-error-review-marks-cards-fixed.md))
  with it; since there is no restore, that state is no longer visible anywhere.
- **Unchanged:** *Start a new session* in the Session options menu, *Study the whole deck again* on
  the Session summary, and the Decks screen's start actions clear nothing.

Two existing consequences become more frequent: storage grows by one session per replay, as
before, and a downgrade un-clears every replayed original along with every hand-cleared session.

## Amendment 2 — 2026-11-03

[ADR-0015](0015-answers-carry-a-timestamp-under-v2-keys.md) makes session results the source of
the Statistics screen's figures, in every timeframe. The decision above is unchanged — clearing is
archiving, and a cleared session's answers count in every timeframe. One detail moved:

- **Discard session also withdraws its answers.** `deleteSession` still really deletes, and now, in
  the same dispatch, decrements its deck's card counters by the session's results. This finishes
  the thought above that an abandoned pass "is a mistake being undone": before, its answers stayed
  in the counters after the pass itself was gone. *Delete deck* and *Reset statistics* are
  unchanged. The *Negative* consequence that `deleteSession` deletes whatever it is given still
  holds, and a completed session deleted through it would now lower the counters too.

The sessions key is now `@easy-flashcards/sessions/v2`
([ADR-0004](0004-versioned-defensive-storage.md) Amendment 4); `clearedAt` keeps its meaning there.

## Amendment 3 — 2026-12-04

The project owner asked that clearing a session by swiping its card should not ask for
confirmation. The decision above is unchanged — clearing is archiving, a cleared session stays
stored and is counted by every statistic, and only a completed session can be cleared. Two details
are recorded here:

- **Swipe to clear is one more way to clear one session.** It landed without an amendment, as a
  gesture onto the existing `clearSession`: dragging a completed, not-yet-cleared Session card to
  the right past a threshold clears it. An active session's card does not move, so the gesture can
  never reach `deleteSession`. Its rules are pure, in
  [`src/utils/swipeToClear.ts`](../../../src/utils/swipeToClear.ts).
- **The swipe clears without a confirmation.** Once the card has slid off the row, the Learn screen
  calls `clearSession` directly; no `Alert` is shown. The reasons:
  - **Clearing deletes nothing.** The session, its results and the card counters are untouched,
    and every statistic reads the same before and after. What a confirmation protects here is the
    session's place in the Learn list, not the user's data.
  - **A swipe is a deliberate gesture.** It has to be mostly sideways, rightward, and released past
    a distance or as a fling from far enough; a shorter drag springs back, and an active card does
    not move at all. The thresholds are unchanged by this amendment.
  - **A confirmation after the gesture defeats it.** The swipe exists to clear quickly; asking
    again makes it slower than the menu item it accelerates.
- **Every other path keeps its confirmation.** **Clear session** in the Session options menu — the
  way to clear without a gesture, and the one screen-reader users have — **Clear completed
  sessions**, which clears many at once, and every path that really deletes: **Discard session**,
  *Delete deck* and *Reset statistics*. No delete is ever unconfirmed. The UI vocabulary's rule
  that a destructive action is confirmed by an `Alert` gains this one exception, and the wording
  of it belongs there.

**There is still no undo or restore**, and this makes the *Negative* consequence above costlier: a
mistaken swipe now hides a session with no chance to cancel, and its error-review state
([ADR-0009](0009-error-review-marks-cards-fixed.md)) is hidden with it. Its data stays intact and
counted. This amendment does not mitigate that. An undo after a swipe would need no storage change
— `clearedAt: null` on a completed session is already a valid record — but it would need a new
reducer action that un-clears a session, which reverses this record's *Retention* rule for that
case; it is not decided here and would be a further amendment.

## Amendment 4 — 2026-12-04

Recorded ahead of the work it governs. The project owner asked that discarding unfinished sessions
get the same two shortcuts clearing has: an item in the Learn screen's **App menu** that discards
every one, and a swipe to the right on an unfinished session's card that discards it with no
confirmation. The decision above is unchanged — clearing is archiving, only a completed session can
be cleared, and **Discard session** is a real delete that withdraws the session's answers from its
deck's card counters (Amendment 2). What is added, and what it reverses:

- **Discard uncompleted sessions**, a destructive item in the Learn screen's App menu after
  **Clear completed sessions**, with the `delete` glyph. It calls a new reducer action,
  **`deleteActiveSessions`**, exposed as `deleteActiveSessions()` on `DecksContextValue`
  ([ADR-0003](0003-single-context-reducer-store.md)). In **one dispatch** it removes every active
  session (`completedAt === null`) and withdraws each one's results from its deck's card counters,
  never below zero, exactly as `deleteSession` does for one. Completed sessions, cleared or not,
  are untouched, and so is every deck with no active session. With no active session it returns the
  state unchanged.
- **One action, not `deleteSession` in a loop.** A loop would keep the counters right after each
  dispatch, but the set to delete would be chosen by the screen from the state it last rendered,
  and each id would go to an action that does not check the session is still active. The action
  chooses the set in the reducer, against the state it changes, as `clearCompletedSessions` does;
  there is one state change and one save; and the reducer test can hold the counters equal to the
  answer log across it ([ADR-0015](0015-answers-carry-a-timestamp-under-v2-keys.md)).
- **The menu item keeps a confirmation.** An `Alert` gives the number of sessions and says their
  answers are also removed from Statistics, with **Cancel** and a destructive **Discard**; with
  none to discard it says so and dispatches nothing. The owner asked for no confirmation on the
  swipe only, and this item deletes several sessions' answers at once with no undo — the most
  destructive action on the screen. This is recorded as an assumption; the owner can reverse it
  with a further amendment.
- **Swipe to discard.** Dragging an **active** Session card to the right — which until now did not
  move at all — reveals a danger-red area on its left holding the `delete` glyph, and releasing it
  past the threshold calls `deleteSession` for that session **at once, with no `Alert`**. A
  completed card keeps **Swipe to clear** (Amendment 3). Both gestures use the same pure rules and
  thresholds, in [`src/utils/swipeToClear.ts`](../../../src/utils/swipeToClear.ts), and one row
  component serves both.
- **This reverses two lines of Amendment 3, for the swipe only.** Amendment 3 recorded that an
  active session's card does not move, "so the gesture can never reach `deleteSession`", and that
  "no delete is ever unconfirmed". Both stop holding for Swipe to discard, because the owner asked
  for it. Amendment 3's main reason does **not** carry over: clearing deletes nothing, and a
  discard deletes the session and its answers, which leave every statistic, All time included, and
  lower its cards' counters. Nothing takes that back. What remains of the reasoning is that the
  swipe is a deliberate, mostly sideways gesture past a threshold, and that a confirmation after it
  would defeat it. **Every other delete keeps its confirmation**: **Discard session** in the
  Session options menu — still the way to discard without a gesture, and what screen-reader users
  have — **Discard uncompleted sessions**, *Delete deck* and *Reset statistics*.
- **`deleteSession` now refuses a completed session.** It returns the state unchanged for an
  unknown id **or a session that is not active**. No caller passes a completed one today; the guard
  makes sure an unconfirmed gesture, or a later caller, cannot withdraw a completed session's
  answers. The *Negative* consequence above that "`deleteSession` still deletes whatever it is
  given", and Amendment 2's note repeating it, no longer hold. *Delete deck* and *Reset statistics*
  do not go through `deleteSession` and are unchanged.
- **Unaffected:** an active session's `fixedCardIds` is always empty
  ([ADR-0009](0009-error-review-marks-cards-fixed.md)), so no review state is lost; an active
  session with no answers is removed and changes no counter; an answer whose card has left the
  deck is skipped, as Amendment 2's withdrawal already does. [ADR-0005](0005-answers-recorded-immediately.md)
  Amendment 4's one exception to "there is no undo" — Discard withdraws its answers — now has a
  bulk path and an unconfirmed gesture; the exception itself is unchanged, so ADR-0005 is not
  amended. ADR-0003 governs the new action as written ("a new operation is a new action plus a new
  function", and its Amendment 1: the `Action` union is the list), so it is not amended either.
- **Nothing persisted changes.** No key, no stored shape.

The *Negative* side grows. **A mistaken swipe on an active card now loses real answers**, with no
chance to cancel and nothing to undo, where a mistaken Swipe to clear only hid a session. Active
cards also gain a horizontal drag beside their **Resume** button and Session options menu; the
claim rule is unchanged, and a tap still reaches both. `DecksContextValue` gains a function, and
every screen consumes it. **An undo is not decided here.** It would need no storage change — a
reducer action that puts the discarded session back and adds its results to the counters again,
plus a transient control to offer it, which the app does not have — but because the withdrawal
never takes a counter below zero, re-adding is exact only when no counter was clamped. It is the
recommended follow-up and would be a further amendment.

## References

- [ADR-0002](0002-sessions-are-snapshots.md) — amended by this record (Amendment 1)
- [ADR-0003](0003-single-context-reducer-store.md) — new operations are new reducer actions
- [ADR-0004](0004-versioned-defensive-storage.md) — Amendment 1, the additive-field rule under `/v1`
- [ADR-0005](0005-answers-recorded-immediately.md) — the whole-store write per answer
- [ADR-0006](0006-launch-on-the-tab-with-unfinished-work.md) — why an active session cannot be
  hidden
- [ADR-0007](0007-okeish-third-answer.md) — the precedent for an additive field and its downgrade
  cost
- [ADR-0009](0009-error-review-marks-cards-fixed.md) — the review state a cleared original keeps
  (Amendment 1)
- [ADR-0015](0015-answers-carry-a-timestamp-under-v2-keys.md) — Discard withdraws its answers
  (Amendment 2); the counters stay equal to the answer log across a bulk discard (Amendment 4)
- [`src/types.ts`](../../../src/types.ts) — `Session`
- [`src/storage/sessionsStorage.ts`](../../../src/storage/sessionsStorage.ts)
- [`src/state/reducer.ts`](../../../src/state/reducer.ts) — `deleteSession` (an active session
  only; a completed one leaves the state unchanged), `deleteActiveSessions` (Amendment 4),
  `deleteDeck`, `resetDeckStats`, `startSession`
- [`src/utils/stats.ts`](../../../src/utils/stats.ts) — `isSessionActive`, `summarizeSessions`,
  `summarizeSessionsByDeck`, `sortSessions`
- [`src/screens/LearnScreen.tsx`](../../../src/screens/LearnScreen.tsx) — the Session options menu
  and, since Amendment 3, the unconfirmed swipe; since Amendment 4, the unconfirmed discard swipe
  and the App menu's Discard uncompleted sessions
- [`src/components/SessionSwipeRow.tsx`](../../../src/components/SessionSwipeRow.tsx) and
  [`src/utils/swipeToClear.ts`](../../../src/utils/swipeToClear.ts) — Swipe to clear
  (Amendment 3) and Swipe to discard (Amendment 4)
- [ARCHITECTURE.md §2, §3, §5, §8](../ARCHITECTURE.md) — updated for this record by the change that
  implemented it, and links back to it
- [AGENTS.md](../../../AGENTS.md) — *Storage keys*, *What to ask before doing*
