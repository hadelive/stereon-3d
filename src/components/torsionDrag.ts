import { normalizePhi360 } from '../chemistry/conformations';

export interface TorsionDragStart {
  startPhi: number;
  centerX: number;
  centerY: number;
  startPointerAngleRad: number;
  /** +1 or -1 depending on whether camera sights down C2->C3 or C3->C2 */
  sign: 1 | -1;
}

export interface TorsionDragState {
  active: boolean;
  startPhi: number;
  currentPhi: number;
  centerX: number;
  centerY: number;
  lastPointerAngleRad: number;
  accumulatedRad: number;
  sign: 1 | -1;
  moved: boolean;
}

/**
 * Wraps an angular delta in radians to (-PI, PI] for continuous wraparound across the +-PI seam.
 */
export function wrapDeltaRad(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

export function startTorsionDrag(
  startPhi: number,
  centerX: number,
  centerY: number,
  pointerX: number,
  pointerY: number,
  sign: 1 | -1 = 1
): TorsionDragState {
  const angle = Math.atan2(pointerY - centerY, pointerX - centerX);
  return {
    active: true,
    startPhi: normalizePhi360(startPhi),
    currentPhi: normalizePhi360(startPhi),
    centerX,
    centerY,
    lastPointerAngleRad: angle,
    accumulatedRad: 0,
    sign,
    moved: false
  };
}

export function moveTorsionDrag(
  state: TorsionDragState,
  pointerX: number,
  pointerY: number,
  snapDetents = false
): TorsionDragState {
  if (!state.active) return state;
  const dist = Math.hypot(pointerX - state.centerX, pointerY - state.centerY);
  if (dist < 10) return state;
  const nextAngle = Math.atan2(pointerY - state.centerY, pointerX - state.centerX);
  const step = wrapDeltaRad(nextAngle - state.lastPointerAngleRad);
  const accumulatedRad = state.accumulatedRad + step;
  const rawPhi = normalizePhi360(state.startPhi + state.sign * ((accumulatedRad * 180) / Math.PI));

  let currentPhi = rawPhi;
  if (snapDetents) {
    const nearest60 = Math.round(rawPhi / 60) * 60;
    if (Math.abs(rawPhi - nearest60) <= 5) {
      currentPhi = normalizePhi360(nearest60);
    }
  }

  return {
    ...state,
    lastPointerAngleRad: nextAngle,
    accumulatedRad,
    currentPhi,
    moved: state.moved || Math.abs(accumulatedRad) > 0.015
  };
}

export type TorsionDragOutcome =
  | { kind: 'cancel'; restorePhi: number }
  | { kind: 'commit'; phi: number; previousPhi: number };

export function finishTorsionDrag(
  state: TorsionDragState,
  cancelled: boolean
): TorsionDragOutcome {
  if (cancelled || !state.moved) {
    return { kind: 'cancel', restorePhi: state.startPhi };
  }
  return {
    kind: 'commit',
    phi: normalizePhi360(state.currentPhi),
    previousPhi: state.startPhi
  };
}
