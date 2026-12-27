import React, { useCallback, useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';

interface AnnotationOverlayProps {
  active: boolean;
  hint: string;
  canvasLabel: string;
  clearLabel: string;
  clearedNotice?: string | null;
  clearSignal: number;
  onClear: () => void;
  onInkChange?: (hasInk: boolean) => void;
}

type NormPoint = { nx: number; ny: number };

/**
 * Classroom smartboard transparent vector ink canvas overlaid directly on the 3D studio.
 * Stores strokes in normalized [0..1] viewport coordinates so resizing or toggling
 * Classroom Presenter Mode preserves every stroke cleanly!
 */
export const AnnotationOverlay: React.FC<AnnotationOverlayProps> = ({
  active,
  hint,
  canvasLabel,
  clearLabel,
  clearedNotice,
  clearSignal,
  onClear,
  onInkChange
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<NormPoint[][]>([]);
  const activePointerIdRef = useRef<number | null>(null);
  const onInkChangeRef = useRef(onInkChange);
  onInkChangeRef.current = onInkChange;

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = parent.clientWidth;
    const h = parent.clientHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#c84324';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const stroke of strokesRef.current) {
      if (stroke.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0].nx * w, stroke[0].ny * h);
      for (let i = 1; i < stroke.length; i++) {
        ctx.lineTo(stroke[i].nx * w, stroke[i].ny * h);
      }
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, parent.clientWidth);
      const h = Math.max(1, parent.clientHeight);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      redrawAll();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [redrawAll]);

  useEffect(() => {
    strokesRef.current = [];
    activePointerIdRef.current = null;
    redrawAll();
    onInkChangeRef.current?.(false);
  }, [clearSignal, redrawAll]);

  useEffect(() => {
    if (!active && activePointerIdRef.current !== null) {
      const canvas = canvasRef.current;
      const pid = activePointerIdRef.current;
      activePointerIdRef.current = null;
      if (canvas && canvas.hasPointerCapture(pid)) {
        try {
          canvas.releasePointerCapture(pid);
        } catch {
          // Ignore already-released pointer captures
        }
      }
    }
  }, [active]);

  const getNormPt = (e: React.PointerEvent<HTMLCanvasElement>): NormPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    return {
      nx: (e.clientX - rect.left) / w,
      ny: (e.clientY - rect.top) / h
    };
  };

  const endStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore already-released capture
      }
    }
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`annotation-canvas ${active ? 'is-drawing' : ''}`}
        aria-label={canvasLabel}
        onPointerDown={(e) => {
          if (!active || activePointerIdRef.current !== null) return;
          activePointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          strokesRef.current.push([getNormPt(e)]);
          onInkChangeRef.current?.(true);
        }}
        onPointerMove={(e) => {
          if (!active || activePointerIdRef.current !== e.pointerId) return;
          const stroke = strokesRef.current[strokesRef.current.length - 1];
          if (!stroke) return;
          const prev = stroke[stroke.length - 1];
          const next = getNormPt(e);
          stroke.push(next);

          const canvas = canvasRef.current;
          const parent = canvas?.parentElement;
          const ctx = canvas?.getContext('2d');
          if (!ctx || !parent) return;
          const w = parent.clientWidth;
          const h = parent.clientHeight;
          ctx.strokeStyle = '#c84324';
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(prev.nx * w, prev.ny * h);
          ctx.lineTo(next.nx * w, next.ny * h);
          ctx.stroke();
        }}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
        onLostPointerCapture={endStroke}
      />

      {active && (
        <div className="annotation-banner" role="status">
          <span>{hint}</span>
          <button type="button" className="hud-btn is-active" onClick={onClear}>
            <Trash2 size={13} aria-hidden="true" />
            <span>{clearLabel}</span>
          </button>
        </div>
      )}

      {!active && clearedNotice && (
        <div className="annotation-cleared-toast" role="status" aria-live="polite">
          {clearedNotice}
        </div>
      )}
    </>
  );
};
