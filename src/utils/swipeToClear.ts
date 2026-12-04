// Rules for swiping a Session card to the right: to clear a completed one, to discard an active
// one. Both gestures share these rules. Pure: no react-native.
// The layout is always left-to-right, so positive horizontal movement is "right".

/** Sideways distance, in px, before a move may claim the swipe (the Study screen's value). */
export const SWIPE_CLAIM_MIN_DISTANCE = 14;
/** The move must be this many times more sideways than vertical, so list scrolling is kept. */
export const SWIPE_CLAIM_RATIO = 1.5;
/** A slow release clears from this share of the row's width... */
export const CLEAR_DISTANCE_FRACTION = 0.4;
/** ...but never from less than this, in px, however narrow the row. */
export const CLEAR_MIN_DISTANCE = 72;
/** A fling at this speed, in px per ms, clears from a shorter distance... */
export const FLING_VELOCITY = 0.8;
/** ...but only from this distance, in px, so a flick that barely moved cancels. */
export const FLING_MIN_DISTANCE = 48;

export type SwipeRelease = 'clear' | 'cancel';

/** Only a rightward, mostly sideways move claims the swipe; leftward moves are left alone. */
export function shouldClaimSwipe(dx: number, dy: number): boolean {
  return dx > SWIPE_CLAIM_MIN_DISTANCE && dx > Math.abs(dy) * SWIPE_CLAIM_RATIO;
}

/** The card follows the finger to the right only; it never goes left of its resting place. */
export function clampSwipeOffset(dx: number): number {
  return Number.isFinite(dx) && dx > 0 ? dx : 0;
}

/** Whether a released swipe clears the session: far enough, or a fast fling from far enough. */
export function decideSwipeRelease(dx: number, vx: number, width: number): SwipeRelease {
  const distance = clampSwipeOffset(dx);
  const farEnough = distance >= Math.max(width * CLEAR_DISTANCE_FRACTION, CLEAR_MIN_DISTANCE);
  const fastEnough = vx >= FLING_VELOCITY && distance >= FLING_MIN_DISTANCE;
  return farEnough || fastEnough ? 'clear' : 'cancel';
}
