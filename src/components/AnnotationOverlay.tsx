import React, { useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';

interface AnnotationOverlayProps {
  active: boolean;
  hint: string;
  clearLabel: string;
  clearSignal: number;
  onClear: () => void;
}

/**
 * Classroom smartboard transparent ink canvas overlaid directly on the 3D studio.
 * Supports mouse, touch (Seewo 86" boards), and stylus via Pointer Events.
 */
export const AnnotationOverlay: React.FC<AnnotationOverlayProps> = ({
  active,
  hint,
  clearLabel,
  clearSignal,
  onClear
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<boolean>(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      // Preserve strokes across subtle resizes if already sized
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.scale(dpr, dpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  }, [clearSignal]);

  const getLocalPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`annotation-canvas ${active ? 'is-drawing' : ''}`}
        onPointerDown={(e) => {
          if (!active) return;
          drawingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          lastPtRef.current = getLocalPt(e);
        }}
        onPointerMove={(e) => {
          if (!active || !drawingRef.current || !lastPtRef.current) return;
          const ctx = canvasRef.current?.getContext('2d');
          if (!ctx) return;
          const next = getLocalPt(e);
          ctx.strokeStyle = '#c84324';
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
          ctx.lineTo(next.x, next.y);
          ctx.stroke();
          lastPtRef.current = next;
        }}
        onPointerUp={() => {
          drawingRef.current = false;
          lastPtRef.current = null;
        }}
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
    </>
  );
};
