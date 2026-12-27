import React, { useRef } from 'react';
import { Pause, Play, RotateCcw, Undo2 } from 'lucide-react';
import { ReactionMechanism } from '../chemistry/types';
import { clamp } from '../chemistry/math';
import { UiStrings } from '../i18n';

interface PresenterSubstrateOption {
  id: string;
  label: string;
  active: boolean;
  onSelect: () => void;
}

interface ReactionRulerProps {
  reaction: ReactionMechanism;
  stageLabels?: [string, string, string];
  strings: UiStrings;
  t: number;
  playing: boolean;
  canUndo?: boolean;
  onUndo?: () => void;
  presenterSubstrates?: PresenterSubstrateOption[];
  onTogglePlay: () => void;
  onReset: () => void;
  onChangeT: (nextT: number) => void;
}

const TICK_COUNT = 40;

export const ReactionRuler: React.FC<ReactionRulerProps> = ({
  reaction,
  stageLabels,
  strings,
  t,
  playing,
  canUndo = false,
  onUndo,
  presenterSubstrates,
  onTogglePlay,
  onReset,
  onChangeT
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nextT = clamp((clientX - rect.left) / rect.width, 0, 1);
    onChangeT(nextT);
  };

  return (
    <div className="ruler-dock" aria-label={strings.progress}>
      <div className="ruler-controls">
        <button
          type="button"
          className="play-dial"
          aria-label={playing ? strings.pauseLabel : strings.playLabel}
          onClick={onTogglePlay}
        >
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="icon-action"
          aria-label={strings.resetStart}
          title={strings.resetStart}
          onClick={onReset}
        >
          <RotateCcw size={15} aria-hidden="true" />
        </button>
        {canUndo && onUndo && (
          <button
            type="button"
            className="icon-action"
            aria-label={strings.undoLabel}
            title={strings.undoLabel}
            onClick={onUndo}
          >
            <Undo2 size={15} aria-hidden="true" />
          </button>
        )}
        {presenterSubstrates && presenterSubstrates.length > 0 && (
          <div className="presenter-sub-switch" role="group" aria-label={strings.substrateLabel}>
            {presenterSubstrates.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`mini-chip ${opt.active ? 'is-active' : ''}`}
                aria-pressed={opt.active}
                onClick={opt.onSelect}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="ruler-body">
        <div className="ruler-stages">
          {reaction.stages.map((st, idx) => {
            const isNear = Math.abs(t - st.t) < 0.14;
            const label = stageLabels?.[idx] ?? st.shortName;
            return (
              <button
                key={st.shortName}
                type="button"
                className={`ruler-stage-mark ${isNear ? 'is-active' : ''}`}
                style={{ left: `${st.t * 100}%` }}
                onClick={() => onChangeT(st.t)}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div
          ref={trackRef}
          className="ruler-track"
          role="slider"
          tabIndex={0}
          aria-label={strings.progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(t * 100)}
          onPointerDown={(e) => {
            draggingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (draggingRef.current) updateFromClientX(e.clientX);
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
          onPointerCancel={() => {
            draggingRef.current = false;
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              onChangeT(clamp(t + 0.04, 0, 1));
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onChangeT(clamp(t - 0.04, 0, 1));
            } else if (e.key === 'Home') {
              e.preventDefault();
              onChangeT(0);
            } else if (e.key === 'End') {
              e.preventDefault();
              onChangeT(1);
            }
          }}
        >
          <div className="ruler-ticks" aria-hidden="true">
            {Array.from({ length: TICK_COUNT + 1 }).map((_, idx) => {
              const isMajor = idx % 10 === 0;
              const isMid = idx % 5 === 0 && !isMajor;
              return (
                <span
                  key={idx}
                  className={`ruler-tick ${isMajor ? 'is-major' : isMid ? 'is-mid' : ''}`}
                />
              );
            })}
          </div>
          <div
            className="ruler-progress"
            style={{ transform: `scaleX(${t})` }}
            aria-hidden="true"
          />
          <div
            className="ruler-thumb"
            style={{ left: `${t * 100}%` }}
            aria-hidden="true"
          />
        </div>
      </div>

      <div className="ruler-readout" aria-live="off">
        <span className="ruler-coord-label">{strings.progress}</span>
        <span className="ruler-coord-val">{Math.round(t * 100)}%</span>
      </div>
    </div>
  );
};
