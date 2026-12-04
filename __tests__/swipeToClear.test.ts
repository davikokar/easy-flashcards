import {
  CLEAR_MIN_DISTANCE,
  clampSwipeOffset,
  decideSwipeRelease,
  FLING_MIN_DISTANCE,
  FLING_VELOCITY,
  shouldClaimSwipe,
} from '../src/utils/swipeToClear';

describe('shouldClaimSwipe', () => {
  it('claims a clearly rightward, mostly sideways move', () => {
    expect(shouldClaimSwipe(30, 5)).toBe(true);
  });

  it('does not claim a move of 14 px or less', () => {
    expect(shouldClaimSwipe(14, 0)).toBe(false);
  });

  it('does not claim a move that is not 1.5 times more sideways than vertical', () => {
    expect(shouldClaimSwipe(30, 20)).toBe(false);
    expect(shouldClaimSwipe(30, -20)).toBe(false);
  });

  it('claims a move exactly beyond the 1.5 ratio, up or down', () => {
    expect(shouldClaimSwipe(31, 20)).toBe(true);
    expect(shouldClaimSwipe(31, -20)).toBe(true);
  });

  it('does not claim a leftward move', () => {
    expect(shouldClaimSwipe(-60, 0)).toBe(false);
  });
});

describe('clampSwipeOffset', () => {
  it('keeps a rightward offset as it is', () => {
    expect(clampSwipeOffset(42)).toBe(42);
  });

  it('turns a leftward offset into 0', () => {
    expect(clampSwipeOffset(-42)).toBe(0);
  });

  it('turns 0 and a non-finite value into 0', () => {
    expect(clampSwipeOffset(0)).toBe(0);
    expect(clampSwipeOffset(Number.NaN)).toBe(0);
    expect(clampSwipeOffset(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('decideSwipeRelease', () => {
  it('clears a slow release past 40% of the row width', () => {
    expect(decideSwipeRelease(160, 0.1, 400)).toBe('clear');
  });

  it('cancels a slow release short of 40% of the row width', () => {
    expect(decideSwipeRelease(159, 0.1, 400)).toBe('cancel');
  });

  it('never clears a slow release below the minimum distance on a narrow row', () => {
    expect(decideSwipeRelease(CLEAR_MIN_DISTANCE - 1, 0, 100)).toBe('cancel');
    expect(decideSwipeRelease(CLEAR_MIN_DISTANCE, 0, 100)).toBe('clear');
  });

  it('clears a fast fling from a shorter distance', () => {
    expect(decideSwipeRelease(FLING_MIN_DISTANCE, FLING_VELOCITY, 400)).toBe('clear');
  });

  it('cancels a fast fling that barely moved', () => {
    expect(decideSwipeRelease(FLING_MIN_DISTANCE - 1, FLING_VELOCITY * 3, 400)).toBe('cancel');
  });

  it('cancels a short release that is not fast enough', () => {
    expect(decideSwipeRelease(FLING_MIN_DISTANCE + 20, FLING_VELOCITY - 0.1, 400)).toBe('cancel');
  });

  it('cancels a leftward release, however fast', () => {
    expect(decideSwipeRelease(-300, -2, 400)).toBe('cancel');
    expect(decideSwipeRelease(-300, 2, 400)).toBe('cancel');
  });

  it('cancels when the row has not been measured and the move is short', () => {
    expect(decideSwipeRelease(CLEAR_MIN_DISTANCE - 1, 0, 0)).toBe('cancel');
  });
});
