import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Eye,
  Layers,
  Link2,
  Maximize2,
  Minimize2,
  Orbit,
  PenTool,
  RotateCcw,
  Ruler,
  Tag,
  Upload
} from 'lucide-react';
import { REACTIONS, getReactionById } from './chemistry';
import {
  buildSn2Mechanism,
  getSn2LocalizedCopy,
  Sn2LeavingId,
  Sn2NucleophileId,
  Sn2Recipe,
  Sn2SubstrateId
} from './chemistry/reactions/sn2Composer';
import {
  parseMultiFrameXyzTrajectory,
  SAMPLE_HCN_HNC_XYZ
} from './chemistry/ircTrajectory';
import { MAX_STRUCTURE_FILE_BYTES, ParsedMolecule } from './chemistry/parsers';
import { dihedralDeg } from './chemistry/math';
import { ReactionMechanism } from './chemistry/types';
import { CameraPreset, MoleculeViewer3D, Sn2DragBinding } from './components/MoleculeViewer3D';
import { DragOutcome } from './components/reactionDrag';
import { EnergyDiagram } from './components/EnergyDiagram';
import { GeometryPanel } from './components/GeometryPanel';
import { ReactionRuler } from './components/ReactionRuler';
import { AtomInspectorChip } from './components/AtomInspectorChip';
import { Mechanism2DCard } from './components/Mechanism2DCard';
import { AnnotationOverlay } from './components/AnnotationOverlay';
import { StudioErrorBoundary } from './components/StudioErrorBoundary';
import type { CrystalId } from './components/CrystalStudio';
import { Locale, REACTION_TRANSLATIONS, ReactionLocaleText, UI_STRINGS } from './i18n';
import { ENGLISH_REACTION_DETAILS } from './i18n/reactionDetails';
import {
  ChiralityUrlState,
  ConformationUrlState,
  CrystalFieldUrlState,
  FccVoidMode,
  LessonId,
  MillerPlaneId,
  parseLessonStateFromSearch,
  PathwayRouteId,
  PathwayStepId,
  serializeLessonStateToSearch,
  StudioMode
} from './lessonState';

const VseprStudio = lazy(() =>
  import('./components/VseprStudio').then((m) => ({ default: m.VseprStudio }))
);
const CrystalStudio = lazy(() =>
  import('./components/CrystalStudio').then((m) => ({ default: m.CrystalStudio }))
);
const MoleculeExplorer = lazy(() =>
  import('./components/MoleculeExplorer').then((m) => ({ default: m.MoleculeExplorer }))
);
const ChiralityLab = lazy(() => import('./components/ChiralityLab'));
const CrystalFieldLab = lazy(() => import('./components/CrystalFieldLab'));
const PathwayStudio = lazy(() => import('./components/PathwayStudio'));
const ConformationLab = lazy(() => import('./components/ConformationLab'));
const SelfCheckPanel = lazy(() => import('./components/SelfCheckPanel'));

const DEFAULT_IRC_MECHANISM = parseMultiFrameXyzTrajectory(
  SAMPLE_HCN_HNC_XYZ,
  'HCN ⇌ HNC (Minh hoạ)',
  { origin: 'illustrated' }
);

export const App: React.FC = () => {
  const initial = useMemo(() => parseLessonStateFromSearch(window.location.search), []);
  const [studioMode, setStudioMode] = useState<StudioMode>(initial.mode);
  const [lesson, setLesson] = useState<LessonId>(initial.lesson);
  const [locale, setLocale] = useState<Locale>(initial.lang);
  const [presentMode, setPresentMode] = useState<boolean>(initial.present);
  const [drawMode, setDrawMode] = useState<boolean>(false);
  const [clearDrawSignal, setClearDrawSignal] = useState<number>(0);
  const hasInkRef = useRef<boolean>(false);
  const [inkClearedNotice, setInkClearedNotice] = useState<string | null>(null);
  const inkNoticeTimerRef = useRef<number>(0);

  const [reactionId, setReactionId] = useState<string>(initial.rxnId);
  const [sn2Recipe, setSn2Recipe] = useState<Sn2Recipe>(initial.sn2);
  const [ircReaction, setIrcReaction] = useState<ReactionMechanism>(DEFAULT_IRC_MECHANISM);
  const [ircIsLocalUpload, setIrcIsLocalUpload] = useState<boolean>(false);
  const [ircError, setIrcError] = useState<string | null>(null);
  const [isIrcDragOver, setIsIrcDragOver] = useState<boolean>(false);
  const ircInputRef = useRef<HTMLInputElement | null>(null);
  const ircReqIdRef = useRef<number>(0);

  const [t, setT] = useState<number>(initial.t);
  const [playing, setPlaying] = useState<boolean>(false);
  const [undoT, setUndoT] = useState<number | null>(null);
  const [hasDraggedSn2, setHasDraggedSn2] = useState<boolean>(false);
  const [sn2EndOn, setSn2EndOn] = useState<boolean>(false);
  const [blockedRecoilNotice, setBlockedRecoilNotice] = useState<boolean>(false);
  const [tBuOutcomeRevealed, setTBuOutcomeRevealed] = useState<boolean>(
    initial.sn2.substrate === 'tbutyl' && initial.t > 0.05
  );
  const [showOrbitals, setShowOrbitals] = useState<boolean>(initial.orbitals);
  const [showLabels, setShowLabels] = useState<boolean>(initial.labels);
  const [showRulers, setShowRulers] = useState<boolean>(initial.rulers);
  const [showVdw, setShowVdw] = useState<boolean>(initial.vdw);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>(initial.cam);
  const [selectedAtomId, setSelectedAtomId] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState<number>(0);

  // Shareable state across non-reaction studios + lazy lessons + clipboard feedback + offline badge
  const [vseprState, setVseprState] = useState(initial.vsepr);
  const [crystalState, setCrystalState] = useState<{
    crystalId: CrystalId;
    showAdamantane: boolean;
    voids: FccVoidMode;
    miller: MillerPlaneId;
  }>({
    crystalId: initial.crystal,
    showAdamantane: initial.cage,
    voids: initial.voids,
    miller: initial.miller
  });
  const [exploreShareState, setExploreShareState] = useState<{
    cid: number | null;
    bundled: string | null;
    isLocalFile: boolean;
  }>({
    cid: initial.exploreCid,
    bundled: initial.exploreBundled,
    isLocalFile: false
  });
  const [chiralityState, setChiralityState] = useState<ChiralityUrlState>(initial.chirality);
  const [customChiralityMol, setCustomChiralityMol] = useState<ParsedMolecule | null>(null);
  const [fieldState, setFieldState] = useState<CrystalFieldUrlState>(initial.field);
  const [pathwayRoute, setPathwayRoute] = useState<PathwayRouteId>(initial.pathwayRoute);
  const [pathwayStep, setPathwayStep] = useState<PathwayStepId>(initial.pathwayStep);
  const [conformationState, setConformationState] = useState<ConformationUrlState>(
    initial.conformation
  );
  const [conformationNavNonce, setConformationNavNonce] = useState<number>(0);
  const [crystalNavNonce, setCrystalNavNonce] = useState<number>(0);
  const [shareToast, setShareToast] = useState<{ text: string; copied: boolean } | null>(null);
  const shareTimerRef = useRef<number>(0);
  const [offlineReady, setOfflineReady] = useState<boolean>(false);

  const strings = UI_STRINGS[locale];
  const isIrcMode = reactionId === 'irc';
  const baseReaction = isIrcMode ? ircReaction : getReactionById(reactionId);
  const isSn2Active = !isIrcMode && baseReaction.id === 'sn2-walden';

  const clearStaleInk = (notify = true) => {
    if (!hasInkRef.current) return;
    hasInkRef.current = false;
    setClearDrawSignal((n) => n + 1);
    if (notify) {
      setInkClearedNotice(strings.drawClearedNotice);
      window.clearTimeout(inkNoticeTimerRef.current);
      inkNoticeTimerRef.current = window.setTimeout(() => {
        setInkClearedNotice(null);
      }, 2600);
    }
  };

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    const onOfflineReady = () => setOfflineReady(true);
    window.addEventListener('stereon:offline-ready', onOfflineReady);
    if (window.__STEREON_OFFLINE_READY__ === true) {
      setOfflineReady(true);
    }
    return () => {
      window.removeEventListener('stereon:offline-ready', onOfflineReady);
      window.clearTimeout(inkNoticeTimerRef.current);
      window.clearTimeout(shareTimerRef.current);
    };
  }, []);

  const reaction = useMemo(() => {
    if (isIrcMode) return ircReaction;
    if (baseReaction.id === 'sn2-walden') return buildSn2Mechanism(sn2Recipe);
    return baseReaction;
  }, [isIrcMode, ircReaction, baseReaction, sn2Recipe]);

  const baseLocalized = REACTION_TRANSLATIONS[baseReaction.id]?.[locale];
  const englishExtras = locale === 'en' ? ENGLISH_REACTION_DETAILS[baseReaction.id] : undefined;
  const localized: ReactionLocaleText = isIrcMode
    ? {
        shortTitle: ircReaction.shortTitle,
        title:
          locale === 'vi'
            ? ircReaction.vietnameseTitle
            : `${ircReaction.shortTitle} (.xyz Trajectory)`,
        category: locale === 'vi' ? 'Quỹ đạo .xyz' : '.xyz Trajectory',
        summary: ircReaction.summary,
        keyInsight: ircReaction.keyInsight,
        stageNames: [
          ircReaction.stages[0]?.shortName ?? 'Frame 1',
          ircReaction.stages[1]?.shortName ?? (locale === 'vi' ? 'Đỉnh ΔE' : 'Peak ΔE'),
          ircReaction.stages[2]?.shortName ?? (locale === 'vi' ? 'Cuối' : 'End')
        ]
      }
    : isSn2Active
      ? getSn2LocalizedCopy(sn2Recipe, locale)
      : englishExtras
        ? { ...baseLocalized, ...englishExtras }
        : baseLocalized;

  const isUnrevealedBlockedSn2 =
    isSn2Active && Boolean(reaction.energy.blocked) && !tBuOutcomeRevealed;

  const rawEquation = localized.equation ?? reaction.equation;
  const displayEquation = isUnrevealedBlockedSn2
    ? rawEquation.replace(/\s*↛.*$/, ' → ?')
    : rawEquation;

  const displayStageNames: [string, string, string] = isUnrevealedBlockedSn2
    ? [localized.stageNames[0], '?', '?']
    : localized.stageNames;

  const activeStageIndex = useMemo(() => {
    let bestIdx = 0;
    let bestDist = Infinity;
    reaction.stages.forEach((st, idx) => {
      const d = Math.abs(st.t - t);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }, [reaction.stages, t]);

  const activeStageAnnouncement =
    localized.stageNames[activeStageIndex] ?? reaction.stages[activeStageIndex]?.shortName ?? '';

  const presenterDihedral = useMemo(() => {
    if (!presentMode) return null;
    const dReadout = reaction.readouts.find((r) => r.kind === 'dihedral' && r.atomIds.length === 4);
    if (!dReadout) return null;
    const pts = dReadout.atomIds.map((id) => reaction.atoms.find((a) => a.id === id)?.pos(t));
    if (pts.some((p) => !p)) return null;
    const deg = dihedralDeg(pts[0]!, pts[1]!, pts[2]!, pts[3]!);
    return `${dReadout.shortLabel ?? dReadout.label} = ${deg.toFixed(1)}°`;
  }, [presentMode, reaction, t]);

  const tweenRafRef = useRef<number>(0);

  const currentSearch = useMemo(
    () =>
      serializeLessonStateToSearch({
        mode: studioMode,
        lesson,
        lang: locale,
        present: presentMode,
        rxnId: isIrcMode ? 'irc' : baseReaction.id,
        sn2: sn2Recipe,
        t,
        cam: cameraPreset,
        vdw: showVdw,
        labels: showLabels,
        rulers: showRulers,
        orbitals: showOrbitals,
        vsepr: vseprState,
        crystal: crystalState.crystalId,
        cage: crystalState.showAdamantane,
        voids: crystalState.voids,
        miller: crystalState.miller,
        exploreCid: exploreShareState.cid,
        exploreBundled: exploreShareState.bundled,
        chirality: chiralityState,
        field: fieldState,
        pathwayRoute,
        pathwayStep,
        conformation: conformationState
      }),
    [
      studioMode,
      lesson,
      locale,
      presentMode,
      isIrcMode,
      baseReaction.id,
      sn2Recipe,
      t,
      cameraPreset,
      showVdw,
      showLabels,
      showRulers,
      showOrbitals,
      vseprState,
      crystalState,
      exploreShareState,
      chiralityState,
      fieldState,
      pathwayRoute,
      pathwayStep,
      conformationState
    ]
  );

  // Sync shareable lesson URL gently (debounced so 60fps playback/drag never thrashes history API)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const nextUrl = `${window.location.pathname}${currentSearch}`;
      if (window.location.search !== currentSearch) {
        window.history.replaceState(null, '', nextUrl);
      }
    }, playing ? 300 : 120);
    return () => window.clearTimeout(timer);
  }, [currentSearch, playing]);

  const isLocalUnshareable =
    (studioMode === 'reactions' && lesson === null && isIrcMode && ircIsLocalUpload) ||
    (studioMode === 'reactions' && lesson === 'pathway' && pathwayRoute === 'custom') ||
    (studioMode === 'explore' && lesson === null && exploreShareState.isLocalFile) ||
    (studioMode === 'explore' && lesson === 'chirality' && customChiralityMol !== null);

  const handleCopyLessonLink = async () => {
    window.clearTimeout(shareTimerRef.current);
    if (isLocalUnshareable) {
      setShareToast({ text: strings.localFileNotShareable, copied: false });
      shareTimerRef.current = window.setTimeout(() => setShareToast(null), 3200);
      return;
    }
    const shareUrl = `${window.location.origin}${window.location.pathname}${currentSearch}`;
    window.history.replaceState(null, '', `${window.location.pathname}${currentSearch}`);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard-unavailable');
      await navigator.clipboard.writeText(shareUrl);
      setShareToast({ text: strings.lessonLinkCopied, copied: true });
    } catch {
      setShareToast({
        text:
          locale === 'vi'
            ? 'Không thể sao chép tự động — hãy copy URL từ thanh địa chỉ.'
            : 'Clipboard unavailable — copy the lesson URL from the address bar.',
        copied: false
      });
    }
    shareTimerRef.current = window.setTimeout(() => setShareToast(null), 2800);
  };

  // Classroom keyboard shortcuts: F toggles Presenter Mode, Escape exits Draw/Inspector/Presenter, Space toggles Play
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        el?.isContentEditable
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'f') {
        setPresentMode((p) => !p);
      } else if (e.key === 'Escape') {
        if (drawMode) {
          setDrawMode(false);
        } else if (selectedAtomId) {
          setSelectedAtomId(null);
        } else if (presentMode) {
          setPresentMode(false);
        }
      } else if (
        e.code === 'Space' &&
        studioMode === 'reactions' &&
        lesson === null &&
        !(el instanceof HTMLButtonElement) &&
        el?.getAttribute('role') !== 'slider'
      ) {
        e.preventDefault();
        cancelAnimationFrame(tweenRafRef.current);
        clearStaleInk(true);
        setBlockedRecoilNotice(false);
        setPlaying((p) => {
          if (!p) {
            setT((cur) => (cur >= 0.99 ? 0 : cur));
          }
          return !p;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawMode, selectedAtomId, presentMode, studioMode, lesson]);

  useEffect(() => {
    if (isSn2Active && reaction.energy.blocked && t >= 0.32 && !tBuOutcomeRevealed) {
      setTBuOutcomeRevealed(true);
    }
  }, [isSn2Active, reaction.energy.blocked, t, tBuOutcomeRevealed]);

  // Forward reaction playback stops cleanly at product (t = 1) rather than implying reversibility
  useEffect(() => {
    if (!playing || studioMode !== 'reactions' || lesson !== null) return;
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let reachedEnd = false;
      setT((prev) => {
        const next = prev + dt * 0.22;
        if (next >= 1) {
          reachedEnd = true;
          return 1;
        }
        return next;
      });
      if (reachedEnd) {
        setPlaying(false);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, studioMode]);

  const animateToT = (targetT: number, fromT?: number, duration = 620) => {
    cancelAnimationFrame(tweenRafRef.current);
    setPlaying(false);
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setT(targetT);
      return;
    }
    const startT = fromT ?? t;
    const startTime = performance.now();

    const step = (now: number) => {
      const p = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setT(startT + (targetT - startT) * eased);
      if (p < 1) {
        tweenRafRef.current = requestAnimationFrame(step);
      }
    };
    tweenRafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => () => cancelAnimationFrame(tweenRafRef.current), []);

  const handleSelectReaction = (id: string) => {
    cancelAnimationFrame(tweenRafRef.current);
    clearStaleInk(true);
    setPlaying(false);
    setSelectedAtomId(null);
    setUndoT(null);
    setBlockedRecoilNotice(false);
    setTBuOutcomeRevealed(false);
    setSn2EndOn(false);
    setCameraPreset('default');
    setShowVdw(id === 'sn2-walden' && sn2Recipe.substrate === 'tbutyl');
    setIrcError(null);
    setReactionId(id);
    setT(id === 'sn2-walden' ? 0 : 0.18);
  };

  const handleUpdateSn2 = (patch: Partial<Sn2Recipe>) => {
    cancelAnimationFrame(tweenRafRef.current);
    clearStaleInk(true);
    setPlaying(false);
    setSelectedAtomId(null);
    setUndoT(null);
    setBlockedRecoilNotice(false);
    setTBuOutcomeRevealed(false);
    setT(0);
    setSn2Recipe((prev) => {
      const next = { ...prev, ...patch };
      if (patch.substrate === 'tbutyl') {
        setShowVdw(true);
      } else if (patch.substrate) {
        setShowVdw(false);
      }
      return next;
    });
  };

  const loadIrcTrajectoryText = useCallback(
    (text: string, title: string, isLocal = true) => {
      setIrcError(null);
      try {
        const parsed = parseMultiFrameXyzTrajectory(text, title, {
          origin: isLocal ? 'imported' : 'illustrated'
        });
        setIrcReaction(parsed);
        setIrcIsLocalUpload(isLocal);
        setStudioMode('reactions');
        setLesson(null);
        setReactionId('irc');
        setPlaying(false);
        setSelectedAtomId(null);
        setCameraPreset('default');
        setT(0.15);
      } catch (err) {
        setIrcError(
          err instanceof Error
            ? err.message
            : locale === 'vi'
              ? 'Không đọc được file quỹ đạo .xyz.'
              : 'Failed to parse multi-frame .xyz trajectory.'
        );
      }
    },
    [locale]
  );

  const loadIrcFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.xyz')) {
      setIrcError(
        locale === 'vi'
          ? 'Quỹ đạo phản ứng chỉ hỗ trợ tệp đa khung .xyz.'
          : 'Reaction trajectories support multi-frame .xyz files only.'
      );
      return;
    }
    if (file.size > MAX_STRUCTURE_FILE_BYTES) {
      setIrcError(
        locale === 'vi'
          ? 'Tệp .xyz vượt quá giới hạn 2 MB.'
          : '.xyz trajectory exceeds the 2 MB browser limit.'
      );
      return;
    }
    const reqId = ++ircReqIdRef.current;
    setIrcError(null);
    try {
      const text = await file.text();
      if (reqId !== ircReqIdRef.current) return;
      const title = file.name.replace(/\.xyz$/i, '');
      loadIrcTrajectoryText(text, title, true);
    } catch (err) {
      if (reqId !== ircReqIdRef.current) return;
      setIrcError(
        err instanceof Error
          ? err.message
          : locale === 'vi'
            ? 'Không đọc được file quỹ đạo .xyz.'
            : 'Failed to parse multi-frame .xyz trajectory.'
      );
    }
  };

  const handleIrcFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await loadIrcFile(file);
  };

  const handleScrub = (nextT: number) => {
    cancelAnimationFrame(tweenRafRef.current);
    clearStaleInk(true);
    setPlaying(false);
    setBlockedRecoilNotice(false);
    if (reaction.energy.blocked && nextT >= 0.32) {
      setTBuOutcomeRevealed(true);
    }
    setT(nextT);
  };

  const handleSn2DragFinish = (outcome: DragOutcome) => {
    if (outcome.kind === 'cancel') {
      setT(outcome.restoreT);
      return;
    }
    if (outcome.kind === 'commit') {
      setHasDraggedSn2(true);
      setUndoT(outcome.previousT);
      setBlockedRecoilNotice(false);
      setT(outcome.t);
      return;
    }
    if (outcome.kind === 'recoil') {
      setHasDraggedSn2(true);
      setUndoT(outcome.previousT);
      setBlockedRecoilNotice(true);
      setTBuOutcomeRevealed(true);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(14);
      }
      setT(outcome.from);
      animateToT(1, outcome.from, 520);
    }
  };

  const sn2DragBinding: Sn2DragBinding | undefined = isSn2Active
    ? {
        enabled: true,
        onStart: () => {
          cancelAnimationFrame(tweenRafRef.current);
          clearStaleInk(true);
          setPlaying(false);
          setBlockedRecoilNotice(false);
        },
        onProgress: (nextT) => {
          if (reaction.energy.blocked && nextT >= 0.32) {
            setTBuOutcomeRevealed(true);
          }
          setT(nextT);
        },
        onFinish: handleSn2DragFinish,
        onEndOnChange: setSn2EndOn
      }
    : undefined;

  const annotationLayer = (
    <AnnotationOverlay
      active={drawMode}
      hint={strings.drawHint}
      canvasLabel={strings.drawCanvasLabel}
      clearLabel={strings.drawClear}
      clearedNotice={inkClearedNotice}
      clearSignal={clearDrawSignal}
      onInkChange={(hasInk) => {
        hasInkRef.current = hasInk;
      }}
      onClear={() => {
        hasInkRef.current = false;
        setInkClearedNotice(null);
        setClearDrawSignal((n) => n + 1);
      }}
    />
  );

  const navigateToStudio = (nextMode: StudioMode, nextLesson: LessonId = null) => {
    cancelAnimationFrame(tweenRafRef.current);
    setPlaying(false);
    setSelectedAtomId(null);
    clearStaleInk(false);
    setClearDrawSignal((n) => n + 1);
    setStudioMode(nextMode);
    setLesson(nextLesson);
  };

  return (
    <div className={`app-shell ${presentMode ? 'is-present-shell' : ''}`}>
      <header className="masthead">
        <div className="masthead-left">
          <div className="wordmark">
            <span className="wordmark-title">Stereon</span>
          </div>

          <nav className="studio-switcher" aria-label="Studio">
            <button
              type="button"
              className={`index-link ${studioMode === 'reactions' ? 'is-active' : ''}`}
              aria-current={studioMode === 'reactions' ? 'page' : undefined}
              onClick={() => navigateToStudio('reactions', null)}
            >
              {strings.studioReactions}
            </button>
            <button
              type="button"
              className={`index-link ${studioMode === 'vsepr' ? 'is-active' : ''}`}
              aria-current={studioMode === 'vsepr' ? 'page' : undefined}
              onClick={() => navigateToStudio('vsepr', null)}
            >
              {strings.studioVsepr}
            </button>
            <button
              type="button"
              className={`index-link ${studioMode === 'crystals' ? 'is-active' : ''}`}
              aria-current={studioMode === 'crystals' ? 'page' : undefined}
              onClick={() => navigateToStudio('crystals', null)}
            >
              {strings.studioCrystals}
            </button>
            <button
              type="button"
              className={`index-link ${studioMode === 'explore' ? 'is-active' : ''}`}
              aria-current={studioMode === 'explore' ? 'page' : undefined}
              onClick={() => navigateToStudio('explore', null)}
            >
              {strings.studioExplore}
            </button>
          </nav>
        </div>

        <div className="masthead-actions">
          {offlineReady && (
            <span className="offline-pill" title={strings.offlineReady}>
              {strings.offlineReady}
            </span>
          )}

          <button
            type="button"
            className={`hud-btn ${shareToast?.copied ? 'is-active' : ''}`}
            aria-label={strings.copyLessonLink}
            title={isLocalUnshareable ? strings.localFileNotShareable : strings.copyLessonLink}
            onClick={() => void handleCopyLessonLink()}
          >
            {shareToast?.copied ? (
              <Check size={14} aria-hidden="true" />
            ) : (
              <Link2 size={14} aria-hidden="true" />
            )}
            <span className="share-btn-label">{strings.copyLessonLink}</span>
          </button>

          <div className="lang-switch" role="group" aria-label="Language">
            {(['vi', 'en'] as Locale[]).map((code) => (
              <button
                key={code}
                type="button"
                className={`lang-btn ${locale === code ? 'is-active' : ''}`}
                onClick={() => setLocale(code)}
              >
                {code === 'vi' ? 'VI' : 'EN'}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`hud-btn ${drawMode ? 'is-active' : ''}`}
            aria-pressed={drawMode}
            onClick={() => {
              setDrawMode((d) => {
                const next = !d;
                if (next) {
                  cancelAnimationFrame(tweenRafRef.current);
                  setPlaying(false);
                }
                return next;
              });
            }}
          >
            <PenTool size={14} aria-hidden="true" />
            <span>{strings.drawTool}</span>
          </button>

          <button
            type="button"
            className={`hud-btn ${presentMode ? 'is-active' : ''}`}
            aria-pressed={presentMode}
            title="Shortcut: F"
            onClick={() => setPresentMode((p) => !p)}
          >
            {presentMode ? (
              <Minimize2 size={14} aria-hidden="true" />
            ) : (
              <Maximize2 size={14} aria-hidden="true" />
            )}
            <span>{presentMode ? strings.exitPresent : strings.presentMode}</span>
          </button>
        </div>
      </header>

      {shareToast && (
        <div className="share-toast" role="status" aria-live="polite">
          {shareToast.text}
        </div>
      )}

      {studioMode === 'reactions' && lesson === null && (
        <span className="sr-only" role="status" aria-live="polite">
          {localized.shortTitle}: {activeStageAnnouncement}
        </span>
      )}

      <StudioErrorBoundary locale={locale} resetKey={`${studioMode}-${lesson ?? 'base'}-${reaction.id}`}>
        {studioMode === 'reactions' && lesson === null && (
          <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
            <section className="studio-stage" aria-label={strings.studioReactions}>
              <div
                className={`viewport-canvas-region ${isIrcDragOver ? 'is-drop-active' : ''}`}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('Files')) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    if (!isIrcDragOver) setIsIrcDragOver(true);
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setIsIrcDragOver(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsIrcDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void loadIrcFile(file);
                }}
              >
                {isIrcDragOver && (
                  <div className="drop-zone-overlay" role="status">
                    <span>
                      {locale === 'vi'
                        ? 'Thả tệp quỹ đạo đa khung .xyz vào đây'
                        : 'Drop multi-frame .xyz trajectory file here'}
                    </span>
                  </div>
                )}
                <MoleculeViewer3D
                  reaction={reaction}
                  locale={locale}
                  t={t}
                  showOrbitals={!isIrcMode && showOrbitals}
                  showLabels={showLabels}
                  showGuides={true}
                  showRulers={showRulers}
                  showVdw={showVdw}
                  autoRotate={false}
                  drawingActive={drawMode}
                  cameraPreset={cameraPreset}
                  selectedAtomId={selectedAtomId}
                  onSelectAtom={setSelectedAtomId}
                  onViewportChange={() => clearStaleInk(true)}
                  sn2Drag={sn2DragBinding}
                  resetSignal={resetSignal}
                />

                <div className="stage-float-tl">
                  <nav className="float-index" aria-label="Reactions">
                    {REACTIONS.map((item) => {
                      const active = !isIrcMode && item.id === baseReaction.id;
                      const itemText = REACTION_TRANSLATIONS[item.id][locale];
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`float-tab ${active ? 'is-active' : ''}`}
                          aria-current={active ? 'page' : undefined}
                          onClick={() => handleSelectReaction(item.id)}
                        >
                          <span className="index-num">{item.index}</span>
                          <span>{itemText.shortTitle}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className={`float-tab ${isIrcMode ? 'is-active' : ''}`}
                      aria-current={isIrcMode ? 'page' : undefined}
                      onClick={() => handleSelectReaction('irc')}
                    >
                      <span className="index-num">XYZ</span>
                      <span>IRC</span>
                    </button>
                    <span className="float-divider" aria-hidden="true" />
                    <button
                      type="button"
                      className="float-tab float-tab--pathway"
                      onClick={() => {
                        setConformationState({ sample: 'butane', phi: 60, challenge: 'none' });
                        setConformationNavNonce((n) => n + 1);
                        navigateToStudio('reactions', 'conformation');
                      }}
                    >
                      <span className="index-num">NEWMAN</span>
                      <span>{locale === 'vi' ? 'Cấu dạng 3D' : 'Conformations'}</span>
                    </button>
                    <button
                      type="button"
                      className="float-tab float-tab--pathway"
                      onClick={() => navigateToStudio('reactions', 'pathway')}
                    >
                      <span className="index-num">3D</span>
                      <span>{locale === 'vi' ? 'Sơ đồ tổng hợp' : 'Pathway'}</span>
                    </button>
                  </nav>
                  <div className="float-equation">{displayEquation}</div>
                  {presenterDihedral && (
                    <div className="stage-cue-row" role="status" aria-live="off">
                      <span className="stage-cue-pill mono-figure">{presenterDihedral}</span>
                    </div>
                  )}
                  {!isIrcMode && baseReaction.id === 'e2-antiperiplanar' && !drawMode && (
                    <div className="stage-cue-row">
                      <button
                        type="button"
                        className="stage-cue-btn"
                        onClick={() => {
                          setConformationState({ sample: 'e2', phi: 90, challenge: 'e2' });
                          setConformationNavNonce((n) => n + 1);
                          navigateToStudio('reactions', 'conformation');
                        }}
                      >
                        {locale === 'vi' ? 'Tự xoay phân tử' : 'Rotate Molecule Yourself'}
                      </button>
                    </div>
                  )}
                  {isSn2Active && !selectedAtomId && !drawMode && (
                    <div className="stage-cue-row" role="status" aria-live="polite">
                      {sn2EndOn ? (
                        <button
                          type="button"
                          className="stage-cue-btn"
                          onClick={() => {
                            clearStaleInk(true);
                            setCameraPreset('orbital');
                          }}
                        >
                          {strings.sideViewAction}
                        </button>
                      ) : blockedRecoilNotice ? (
                        <>
                          <span className="stage-cue-pill stage-cue-pill--blocked">
                            {strings.stericBlockedBadge} · {strings.noSn2ActionNote}
                          </span>
                          <button
                            type="button"
                            className="stage-cue-btn"
                            onClick={() => {
                              cancelAnimationFrame(tweenRafRef.current);
                              setPlaying(false);
                              setBlockedRecoilNotice(false);
                              setT(0);
                            }}
                          >
                            {strings.tryAgainLabel}
                          </button>
                        </>
                      ) : !hasDraggedSn2 || isUnrevealedBlockedSn2 ? (
                        <span className="stage-cue-pill">{strings.dragNucleophileCue}</span>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="stage-float-tr" role="toolbar">
                  <button
                    type="button"
                    className={`hud-btn ${showRulers ? 'is-active' : ''}`}
                    aria-pressed={showRulers}
                    onClick={() => setShowRulers((v) => !v)}
                  >
                    <Ruler size={14} aria-hidden="true" />
                    <span>{locale === 'vi' ? 'Đo 3D' : '3D Rulers'}</span>
                  </button>
                  {!isIrcMode && (
                    <button
                      type="button"
                      className={`hud-btn ${showOrbitals ? 'is-active' : ''}`}
                      aria-pressed={showOrbitals}
                      onClick={() => setShowOrbitals((v) => !v)}
                    >
                      <Orbit size={14} aria-hidden="true" />
                      <span>{strings.orbitals}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={`hud-btn ${showVdw ? 'is-active' : ''}`}
                    aria-pressed={showVdw}
                    onClick={() => setShowVdw((v) => !v)}
                  >
                    <Layers size={14} aria-hidden="true" />
                    <span>{strings.vdwShell}</span>
                  </button>
                  <button
                    type="button"
                    className={`hud-btn ${showLabels ? 'is-active' : ''}`}
                    aria-pressed={showLabels}
                    onClick={() => setShowLabels((v) => !v)}
                  >
                    <Tag size={14} aria-hidden="true" />
                    <span>{strings.labels}</span>
                  </button>
                  {!isIrcMode && (
                    <button
                      type="button"
                      className={`hud-btn ${cameraPreset === 'newman' ? 'is-active' : ''}`}
                      aria-pressed={cameraPreset === 'newman'}
                      onClick={() => {
                        clearStaleInk(true);
                        setCameraPreset((p) => (p === 'newman' ? 'default' : 'newman'));
                      }}
                    >
                      <Eye size={14} aria-hidden="true" />
                      <span>{strings.cameraNewman}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="hud-btn"
                    aria-label={strings.resetView}
                    title={strings.resetView}
                    onClick={() => {
                      clearStaleInk(true);
                      setCameraPreset('default');
                      setResetSignal((n) => n + 1);
                    }}
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                  </button>
                </div>

                {annotationLayer}

                {selectedAtomId ? (
                  <AtomInspectorChip
                    reaction={reaction}
                    atomId={selectedAtomId}
                    locale={locale}
                    t={t}
                    onClose={() => setSelectedAtomId(null)}
                  />
                ) : presentMode && !isIrcMode ? (
                  <Suspense fallback={null}>
                    <SelfCheckPanel
                      topic="reactions"
                      reactionId={baseReaction.id}
                      locale={locale}
                      variant="presenter"
                    />
                  </Suspense>
                ) : (
                  <div className="canvas-whisper">{strings.canvasWhisper}</div>
                )}

                {!reaction.energy.blocked && (
                  <div className="bond-key">
                    <span className="bond-key-item">
                      <span className="bond-line bond-line--forming" aria-hidden="true" />
                      {strings.forming}
                    </span>
                    <span className="bond-key-item">
                      <span className="bond-line bond-line--breaking" aria-hidden="true" />
                      {strings.breaking}
                    </span>
                  </div>
                )}
              </div>

              <ReactionRuler
                reaction={reaction}
                stageLabels={displayStageNames}
                strings={strings}
                t={t}
                playing={playing}
                canUndo={undoT !== null}
                onUndo={() => {
                  if (undoT === null) return;
                  cancelAnimationFrame(tweenRafRef.current);
                  clearStaleInk(true);
                  setPlaying(false);
                  setBlockedRecoilNotice(false);
                  setT(undoT);
                  setUndoT(null);
                }}
                presenterSubstrates={
                  presentMode && isSn2Active
                    ? [
                        {
                          id: 'secbutyl',
                          label: '2-Bu',
                          active: sn2Recipe.substrate === 'secbutyl',
                          onSelect: () => handleUpdateSn2({ substrate: 'secbutyl' })
                        },
                        {
                          id: 'tbutyl',
                          label: 't-Bu',
                          active: sn2Recipe.substrate === 'tbutyl',
                          onSelect: () => handleUpdateSn2({ substrate: 'tbutyl' })
                        }
                      ]
                    : undefined
                }
                onTogglePlay={() => {
                  cancelAnimationFrame(tweenRafRef.current);
                  clearStaleInk(true);
                  setBlockedRecoilNotice(false);
                  if (!playing && t >= 0.99) {
                    setT(0);
                  }
                  setPlaying((p) => !p);
                }}
                onReset={() => {
                  cancelAnimationFrame(tweenRafRef.current);
                  clearStaleInk(true);
                  setPlaying(false);
                  setBlockedRecoilNotice(false);
                  setT(0);
                }}
                onChangeT={handleScrub}
              />
            </section>

            {!presentMode && (
              <aside className="monograph-rail monograph-rail--lean">
                <div className="monograph-header">
                  <h1 className="monograph-title">{localized.title}</h1>
                </div>

                {!isIrcMode && baseReaction.id === 'sn2-walden' && (
                  <section className="monograph-section">
                    <div className="section-head-row">
                      <h2 className="section-heading">
                        {locale === 'vi' ? 'Tự phối phản ứng SN2 (48 tổ hợp)' : 'Custom SN2 Composer (48 pairs)'}
                      </h2>
                    </div>

                    <div className="composer-grid">
                      <div className="composer-row">
                        <span className="composer-label">{locale === 'vi' ? 'Cơ chất' : 'R'}</span>
                        <div className="composer-chips" role="group">
                          {(
                            [
                              ['methyl', 'CH₃'],
                              ['ethyl', 'Et'],
                              ['secbutyl', '2-Bu'],
                              ['tbutyl', 't-Bu']
                            ] as Array<[Sn2SubstrateId, string]>
                          ).map(([id, lbl]) => (
                            <button
                              key={id}
                              type="button"
                              className={`mini-chip ${sn2Recipe.substrate === id ? 'is-active' : ''}`}
                              aria-pressed={sn2Recipe.substrate === id}
                              onClick={() => handleUpdateSn2({ substrate: id })}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="composer-row">
                        <span className="composer-label">{locale === 'vi' ? 'Nhóm xuất' : 'LG'}</span>
                        <div className="composer-chips" role="group">
                          {(['Cl', 'Br', 'I'] as Sn2LeavingId[]).map((lg) => (
                            <button
                              key={lg}
                              type="button"
                              className={`mini-chip ${sn2Recipe.leaving === lg ? 'is-active' : ''}`}
                              aria-pressed={sn2Recipe.leaving === lg}
                              aria-label={`${locale === 'vi' ? 'Nhóm xuất' : 'Leaving group'} ${lg}`}
                              onClick={() => handleUpdateSn2({ leaving: lg })}
                            >
                              <span className="lg-bond-chip">
                                <span className="chip-bond-line" aria-hidden="true" />
                                {lg}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="composer-row">
                        <span className="composer-label">{locale === 'vi' ? 'Tác nhân' : 'Nu⁻'}</span>
                        <div className="composer-chips" role="group">
                          {(
                            [
                              ['OH', 'HO⁻'],
                              ['CN', 'CN⁻'],
                              ['SH', 'HS⁻'],
                              ['I', 'I⁻']
                            ] as Array<[Sn2NucleophileId, string]>
                          ).map(([id, lbl]) => (
                            <button
                              key={id}
                              type="button"
                              className={`mini-chip ${sn2Recipe.nucleophile === id ? 'is-active' : ''}`}
                              aria-pressed={sn2Recipe.nucleophile === id}
                              onClick={() => handleUpdateSn2({ nucleophile: id })}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {isIrcMode && (
                  <section className="monograph-section">
                    <h2 className="section-heading">
                      {locale === 'vi'
                        ? 'Nạp quỹ đạo đa khung .xyz (xTB / ORCA / Gaussian)'
                        : 'Load Multi-Frame .xyz (xTB / ORCA / Gaussian)'}
                    </h2>
                    <p className="body-copy-sm">
                      {locale === 'vi'
                        ? 'Nội suy mượt mọi khung tọa độ .xyz, giữ nguyên ký hiệu nguyên tố, ước lượng liên kết theo bán kính cộng hoá trị và chỉ vẽ năng lượng khi tệp có dữ liệu thật.'
                        : 'Interpolates multi-frame .xyz coordinates, preserves all element symbols, infers bonds from covalent radii, and plots energies only when present in the file.'}
                    </p>
                    <div className="upload-row">
                      <input
                        ref={ircInputRef}
                        type="file"
                        accept=".xyz"
                        className="sr-only"
                        onChange={handleIrcFileUpload}
                      />
                      <button
                        type="button"
                        className="btn-vermilion"
                        onClick={() => ircInputRef.current?.click()}
                      >
                        <Upload size={14} aria-hidden="true" />
                        <span>{locale === 'vi' ? 'Mở file .xyz' : 'Open .xyz'}</span>
                      </button>
                      <button
                        type="button"
                        className="segment-btn"
                        onClick={() => {
                          setIrcReaction(DEFAULT_IRC_MECHANISM);
                          setIrcIsLocalUpload(false);
                          setIrcError(null);
                          setT(0.15);
                        }}
                      >
                        {locale === 'vi' ? 'Mẫu HCN ⇌ HNC' : 'Sample HCN ⇌ HNC'}
                      </button>
                    </div>
                    {ircError && <p className="error-inline">{ircError}</p>}
                  </section>
                )}

                {!isIrcMode && (
                  <Mechanism2DCard
                    reactionId={reaction.id}
                    locale={locale}
                    t={t}
                    tsT={reaction.energy.tsT}
                    blocked={reaction.energy.blocked}
                    heading={strings.mechanism2dHeading}
                    sn2Labels={
                      baseReaction.id === 'sn2-walden'
                        ? {
                            nu:
                              sn2Recipe.nucleophile === 'OH'
                                ? 'HO⁻'
                                : sn2Recipe.nucleophile === 'CN'
                                  ? 'CN⁻'
                                  : sn2Recipe.nucleophile === 'SH'
                                    ? 'HS⁻'
                                    : 'I⁻',
                            nuLeftBond:
                              sn2Recipe.nucleophile === 'OH'
                                ? 'HO'
                                : sn2Recipe.nucleophile === 'CN'
                                  ? 'NC'
                                  : sn2Recipe.nucleophile === 'SH'
                                    ? 'HS'
                                    : 'I',
                            lg: sn2Recipe.leaving
                          }
                        : undefined
                    }
                    onAnimateTo={animateToT}
                  />
                )}

                <EnergyDiagram
                  reaction={reaction}
                  locale={locale}
                  strings={strings}
                  energyLabels={localized.energyLabels}
                  t={t}
                  onChangeT={handleScrub}
                />

                <GeometryPanel
                  reaction={reaction}
                  localized={localized}
                  locale={locale}
                  strings={strings}
                  t={t}
                  showOrbitals={!isIrcMode && showOrbitals}
                />

                {!isIrcMode && (
                  <Suspense fallback={null}>
                    <SelfCheckPanel
                      topic="reactions"
                      reactionId={baseReaction.id}
                      locale={locale}
                    />
                  </Suspense>
                )}
              </aside>
            )}
          </main>
        )}

        <Suspense
          fallback={
            <main className="studio-loading" role="status">
              <span>{locale === 'vi' ? 'Đang mở phòng thí nghiệm 3D...' : 'Loading 3D studio...'}</span>
            </main>
          }
        >
          {studioMode === 'reactions' && lesson === 'conformation' && (
            <ConformationLab
              key={conformationNavNonce}
              locale={locale}
              presentMode={presentMode}
              drawingActive={drawMode}
              initialState={conformationState}
              onStateChange={setConformationState}
              onSwitchToMechanisms={() => navigateToStudio('reactions', null)}
              onSwitchToPathway={() => navigateToStudio('reactions', 'pathway')}
              onViewportChange={() => clearStaleInk(true)}
              overlay={annotationLayer}
            />
          )}

          {studioMode === 'reactions' && lesson === 'pathway' && (
            <PathwayStudio
              locale={locale}
              presentMode={presentMode}
              drawingActive={drawMode}
              initialRoute={pathwayRoute}
              initialStep={pathwayStep}
              onRouteChange={setPathwayRoute}
              onStepChange={setPathwayStep}
              onSwitchToMechanisms={() => navigateToStudio('reactions', null)}
              onSwitchToConformations={() => {
                setConformationState({ sample: 'butane', phi: 60, challenge: 'none' });
                setConformationNavNonce((n) => n + 1);
                navigateToStudio('reactions', 'conformation');
              }}
              onOpenDiamondCage={() => {
                setCrystalState({
                  crystalId: 'diamond',
                  showAdamantane: true,
                  voids: 'none',
                  miller: 'none'
                });
                setCrystalNavNonce((n) => n + 1);
                navigateToStudio('crystals', null);
              }}
              onViewportChange={() => clearStaleInk(true)}
              overlay={annotationLayer}
            />
          )}

          {studioMode === 'vsepr' && lesson === null && (
            <VseprStudio
              locale={locale}
              strings={strings}
              presentMode={presentMode}
              drawingActive={drawMode}
              initialConfig={vseprState}
              onStateChange={setVseprState}
              onSwitchToField={() => navigateToStudio('vsepr', 'field')}
              onViewportChange={() => clearStaleInk(true)}
              overlay={annotationLayer}
            />
          )}

          {studioMode === 'vsepr' && lesson === 'field' && (
            <CrystalFieldLab
              locale={locale}
              presentMode={presentMode}
              drawingActive={drawMode}
              initialState={fieldState}
              onStateChange={setFieldState}
              onSwitchToVsepr={() => navigateToStudio('vsepr', null)}
              onViewportChange={() => clearStaleInk(true)}
              overlay={annotationLayer}
            />
          )}

          {studioMode === 'crystals' && (
            <CrystalStudio
              key={crystalNavNonce}
              locale={locale}
              strings={strings}
              presentMode={presentMode}
              drawingActive={drawMode}
              initialCrystal={crystalState.crystalId}
              initialCage={crystalState.showAdamantane}
              initialVoids={crystalState.voids}
              initialMiller={crystalState.miller}
              onStateChange={setCrystalState}
              onViewportChange={() => clearStaleInk(true)}
              overlay={annotationLayer}
            />
          )}

          {studioMode === 'explore' && lesson === null && (
            <MoleculeExplorer
              locale={locale}
              presentMode={presentMode}
              drawingActive={drawMode}
              initialCid={exploreShareState.cid}
              initialBundled={exploreShareState.bundled}
              onShareStateChange={setExploreShareState}
              onSwitchToChirality={() => {
                setCustomChiralityMol(null);
                navigateToStudio('explore', 'chirality');
              }}
              onInspectMoleculeChirality={(mol) => {
                setCustomChiralityMol(mol);
                navigateToStudio('explore', 'chirality');
              }}
              onOpenTrajectory={(text, title) => loadIrcTrajectoryText(text, title, true)}
              onViewportChange={() => clearStaleInk(true)}
              overlay={annotationLayer}
            />
          )}

          {studioMode === 'explore' && lesson === 'chirality' && (
            <ChiralityLab
              locale={locale}
              presentMode={presentMode}
              drawingActive={drawMode}
              initialState={chiralityState}
              customMolecule={customChiralityMol}
              onClearCustomMolecule={() => setCustomChiralityMol(null)}
              onStateChange={setChiralityState}
              onSwitchToExplorer={() => navigateToStudio('explore', null)}
              onOpenSn2Lesson={() => {
                setReactionId('sn2-walden');
                setSn2Recipe({ substrate: 'secbutyl', leaving: 'Br', nucleophile: 'OH' });
                setT(1);
                setUndoT(null);
                setBlockedRecoilNotice(false);
                setSn2EndOn(false);
                setCameraPreset('default');
                setIrcError(null);
                setShowVdw(false);
                navigateToStudio('reactions', null);
              }}
              onViewportChange={() => clearStaleInk(true)}
              overlay={annotationLayer}
            />
          )}
        </Suspense>
      </StudioErrorBoundary>
    </div>
  );
};
