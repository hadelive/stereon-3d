import { clamp } from '../chemistry/math';

export type Point2 = readonly [number, number];

export interface DragSession {
  pointerId: number;
  reactionId: string;
  start: Point2;
  axis: Point2;
  startT: number;
  limit: number;
  tsT: number;
  travelPx: number;
  thresholdPx: number;
  blocked: boolean;
}

export type ReactionDragState =
  | { phase: 'idle' }
  | { phase: 'armed'; session: DragSession }
  | {
      phase: 'dragging';
      session: DragSession;
      t: number;
    };

export type DragOutcome =
  | { kind: 'inspect' }
  | { kind: 'commit'; t: number; previousT: number }
  | { kind: 'recoil'; from: number; previousT: number }
  | { kind: 'cancel'; restoreT: number };

export interface ProjectedApproach {
  nu: Point2;
  center: Point2;
  nuStart: Point2;
  nuEnd: Point2;
}

export const MIN_AXIS_PX = 24;
export const MIN_PROJECTED_TRAVEL_PX = 16;
export const TS_SNAP_BAND = 0.015;
export const BLOCKED_CONTACT_EPS = 0.005;

function isFinitePoint(p: Point2): boolean {
  return Number.isFinite(p[0]) && Number.isFinite(p[1]);
}

/**
 * Projects the live 3D Nu -> C* attack axis and full useful nucleophile travel into CSS-pixel space.
 * Returns null when the view is effectively end-on (e.g. Newman projection) or degenerate.
 */
export function buildDragAxis(
  projected: ProjectedApproach,
  isTouch = false
): { axis: Point2; travelPx: number; projectedTravelPx: number } | null {
  if (
    !isFinitePoint(projected.nu) ||
    !isFinitePoint(projected.center) ||
    !isFinitePoint(projected.nuStart) ||
    !isFinitePoint(projected.nuEnd)
  ) {
    return null;
  }

  const dx = projected.center[0] - projected.nu[0];
  const dy = projected.center[1] - projected.nu[1];
  const axisLen = Math.hypot(dx, dy);
  if (axisLen < MIN_AXIS_PX) {
    return null;
  }

  const ux = dx / axisLen;
  const uy = dy / axisLen;
  const travelVecX = projected.nuEnd[0] - projected.nuStart[0];
  const travelVecY = projected.nuEnd[1] - projected.nuStart[1];
  const projectedTravelPx = travelVecX * ux + travelVecY * uy;

  if (projectedTravelPx < MIN_PROJECTED_TRAVEL_PX) {
    return null;
  }

  const minTravel = isTouch ? 80 : 64;
  return {
    axis: [ux, uy],
    travelPx: Math.max(minTravel, projectedTravelPx),
    projectedTravelPx
  };
}

/**
 * Maps a screen pointer location onto the constrained reaction coordinate t.
 * - Ordinary SN2 maps linearly across [0, 1] with a gentle snap near tsT.
 * - Blocked SN2 maps across [0, limit] using a concave resistance curve whose derivative
 *   approaches zero at steric contact (illustrated steric resistance).
 */
export function progressAtPointer(session: DragSession, point: Point2): number {
  if (!isFinitePoint(point)) return session.startT;
  const travel =
    (point[0] - session.start[0]) * session.axis[0] +
    (point[1] - session.start[1]) * session.axis[1];

  if (session.blocked) {
    const limit = Math.max(1e-4, session.limit);
    const startU = 1 - Math.sqrt(1 - clamp(session.startT / limit, 0, 1));
    const u = clamp(startU + travel / session.travelPx, 0, 1);
    return limit * (1 - (1 - u) * (1 - u));
  }

  const rawT = clamp(session.startT + travel / session.travelPx, 0, session.limit);
  if (Math.abs(rawT - session.tsT) <= TS_SNAP_BAND) {
    return session.tsT;
  }
  return rawT;
}

export function moveDrag(state: ReactionDragState, point: Point2): ReactionDragState {
  if (state.phase === 'idle') return state;
  const { session } = state;
  if (state.phase === 'armed') {
    const dist = Math.hypot(point[0] - session.start[0], point[1] - session.start[1]);
    if (dist < session.thresholdPx) {
      return state;
    }
    return {
      phase: 'dragging',
      session,
      t: progressAtPointer(session, point)
    };
  }
  return {
    phase: 'dragging',
    session,
    t: progressAtPointer(session, point)
  };
}

export function finishDrag(state: ReactionDragState, cancelled: boolean): DragOutcome | null {
  if (state.phase === 'idle') return null;
  if (cancelled) {
    return { kind: 'cancel', restoreT: state.session.startT };
  }
  if (state.phase === 'armed') {
    return { kind: 'inspect' };
  }
  if (state.session.blocked && state.t >= state.session.limit - BLOCKED_CONTACT_EPS) {
    return {
      kind: 'recoil',
      from: state.session.limit,
      previousT: state.session.startT
    };
  }
  return {
    kind: 'commit',
    t: state.t,
    previousT: state.session.startT
  };
}
