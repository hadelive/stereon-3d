/**
 * Shared demand-driven WebGL render scheduler and compact-device quality profile
 * across all eight Stereon 3D viewers.
 *
 * Eliminates continuous 60fps idle rendering when a scene is stationary (0 frames
 * over 10s after damping settles), while preserving smooth 60fps during camera orbit,
 * damping tail, pointer dragging, animations, and explicit auto-rotate.
 */

declare global {
  interface Window {
    __STEREON_RENDER_COUNT__?: number;
  }
}

export interface CompactRenderProfile {
  maxDpr: number;
  shadowMapSize: 1024 | 2048;
}

/**
 * Selects compact shadow map (1024²) and DPR (1.5) on narrow/mobile viewports
 * (reducing shadow texels by 75% and drawing-buffer pixels by 43.75%), while
 * respecting each viewer's desktop shadow-map budget (1024² or 2048²).
 */
export function getCompactRenderProfile(
  containerWidth: number,
  desktopShadowSize: 1024 | 2048 = 2048
): CompactRenderProfile {
  const isCompact =
    containerWidth <= 640 ||
    (typeof window !== 'undefined' && window.innerWidth <= 640);
  return isCompact
    ? { maxDpr: 1.5, shadowMapSize: 1024 }
    : { maxDpr: 2, shadowMapSize: desktopShadowSize };
}

/**
 * Updates a directional light's shadow map resolution in place on viewport resize
 * only when the compact/desktop tier actually changes.
 */
export function syncShadowMapSize(
  light: { shadow: { mapSize: { width: number; height: number; set: (w: number, h: number) => void }; map: { dispose: () => void } | null } },
  targetSize: 1024 | 2048
): void {
  if (light.shadow.mapSize.width === targetSize && light.shadow.mapSize.height === targetSize) {
    return;
  }
  if (light.shadow.map) {
    light.shadow.map.dispose();
    light.shadow.map = null;
  }
  light.shadow.mapSize.set(targetSize, targetSize);
}

export function bumpRenderTelemetry(): void {
  if (typeof window !== 'undefined') {
    window.__STEREON_RENDER_COUNT__ = (window.__STEREON_RENDER_COUNT__ ?? 0) + 1;
  }
}

export interface DemandRenderLoop {
  /** Schedule a single render frame (coalesced). Optionally keep rendering for `settleMs` (e.g. OrbitControls damping). */
  requestRender: (settleMs?: number) => void;
  /** Toggle continuous rendering (e.g. explicit autoRotate or active animation). */
  setContinuous: (active: boolean) => void;
  /** Cancel any pending animation frame and permanently stop the loop on unmount. */
  dispose: () => void;
}

/**
 * Creates a lightweight imperative demand-driven requestAnimationFrame loop.
 * `onFrame(now)` returns `true` if another frame is immediately needed (e.g. active lerp/converging physics),
 * or `false` once settled.
 */
export function createDemandRenderLoop(
  onFrame: (now: number) => boolean | void
): DemandRenderLoop {
  let rafId = 0;
  let disposed = false;
  let continuous = false;
  let settleUntil = 0;

  const schedule = () => {
    if (disposed || rafId !== 0) return;
    rafId = requestAnimationFrame(tick);
  };

  const tick = (now: number) => {
    rafId = 0;
    if (disposed) return;
    const needsMore = Boolean(onFrame(now));
    if (continuous || needsMore || now < settleUntil) {
      schedule();
    }
  };

  return {
    requestRender(settleMs = 0) {
      if (disposed) return;
      if (settleMs > 0) {
        settleUntil = Math.max(settleUntil, performance.now() + settleMs);
      }
      schedule();
    },
    setContinuous(active: boolean) {
      if (disposed) return;
      continuous = active;
      if (active) {
        schedule();
      }
    },
    dispose() {
      disposed = true;
      continuous = false;
      settleUntil = 0;
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }
  };
}
