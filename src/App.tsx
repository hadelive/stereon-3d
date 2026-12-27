import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Layers,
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
  Sn2LeavingId,
  Sn2NucleophileId,
  Sn2Recipe,
  Sn2SubstrateId
} from './chemistry/reactions/sn2Composer';
import {
  parseMultiFrameXyzTrajectory,
  SAMPLE_HCN_HNC_XYZ
} from './chemistry/ircTrajectory';
import { ReactionMechanism } from './chemistry/types';
import { CameraPreset, MoleculeViewer3D } from './components/MoleculeViewer3D';
import { EnergyDiagram } from './components/EnergyDiagram';
import { GeometryPanel } from './components/GeometryPanel';
import { ReactionRuler } from './components/ReactionRuler';
import { AtomInspectorChip } from './components/AtomInspectorChip';
import { Mechanism2DCard } from './components/Mechanism2DCard';
import { AnnotationOverlay } from './components/AnnotationOverlay';
import { StudioErrorBoundary } from './components/StudioErrorBoundary';
import { Locale, REACTION_TRANSLATIONS, ReactionLocaleText, UI_STRINGS } from './i18n';

const VseprStudio = lazy(() =>
  import('./components/VseprStudio').then((m) => ({ default: m.VseprStudio }))
);
const CrystalStudio = lazy(() =>
  import('./components/CrystalStudio').then((m) => ({ default: m.CrystalStudio }))
);
const MoleculeExplorer = lazy(() =>
  import('./components/MoleculeExplorer').then((m) => ({ default: m.MoleculeExplorer }))
);

type StudioMode = 'reactions' | 'vsepr' | 'crystals' | 'explore';

function readInitialUrlState(): {
  mode: StudioMode;
  rxnId: string;
  lang: Locale;
  present: boolean;
  sn2: Sn2Recipe;
} {
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const mode: StudioMode =
    modeParam === 'vsepr' || modeParam === 'crystals' || modeParam === 'explore'
      ? modeParam
      : 'reactions';
  const rxnParam = params.get('rxn');
  const rxnId = rxnParam === 'irc' ? 'irc' : getReactionById(rxnParam ?? REACTIONS[0].id).id;
  const langParam = params.get('lang');
  const lang: Locale = langParam === 'en' ? 'en' : 'vi';
  const present = params.get('view') === 'present';

  const subP = params.get('sub');
  const lgP = params.get('lg');
  const nuP = params.get('nu');
  const substrate: Sn2SubstrateId =
    subP === 'methyl' || subP === 'ethyl' || subP === 'secbutyl' || subP === 'tbutyl'
      ? subP
      : 'secbutyl';
  const leaving: Sn2LeavingId = lgP === 'Cl' || lgP === 'Br' || lgP === 'I' ? lgP : 'Br';
  const nucleophile: Sn2NucleophileId =
    nuP === 'OH' || nuP === 'CN' || nuP === 'SH' || nuP === 'I' ? nuP : 'OH';

  return { mode, rxnId, lang, present, sn2: { substrate, leaving, nucleophile } };
}

const DEFAULT_IRC_MECHANISM = parseMultiFrameXyzTrajectory(
  SAMPLE_HCN_HNC_XYZ,
  'HCN ⇌ HNC (Minh hoạ)'
);

export const App: React.FC = () => {
  const initial = readInitialUrlState();
  const [studioMode, setStudioMode] = useState<StudioMode>(initial.mode);
  const [locale, setLocale] = useState<Locale>(initial.lang);
  const [presentMode, setPresentMode] = useState<boolean>(initial.present);
  const [drawMode, setDrawMode] = useState<boolean>(false);
  const [clearDrawSignal, setClearDrawSignal] = useState<number>(0);

  const [reactionId, setReactionId] = useState<string>(initial.rxnId);
  const [sn2Recipe, setSn2Recipe] = useState<Sn2Recipe>(initial.sn2);
  const [ircReaction, setIrcReaction] = useState<ReactionMechanism>(DEFAULT_IRC_MECHANISM);
  const [ircError, setIrcError] = useState<string | null>(null);
  const ircInputRef = useRef<HTMLInputElement | null>(null);

  const [t, setT] = useState<number>(0.18);
  const [playing, setPlaying] = useState<boolean>(false);
  const [showOrbitals, setShowOrbitals] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [showRulers, setShowRulers] = useState<boolean>(true);
  const [showVdw, setShowVdw] = useState<boolean>(initial.sn2.substrate === 'tbutyl');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('default');
  const [selectedAtomId, setSelectedAtomId] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState<number>(0);

  const strings = UI_STRINGS[locale];
  const isIrcMode = reactionId === 'irc';
  const baseReaction = isIrcMode ? ircReaction : getReactionById(reactionId);

  const reaction = useMemo(() => {
    if (isIrcMode) return ircReaction;
    if (baseReaction.id === 'sn2-walden') return buildSn2Mechanism(sn2Recipe);
    return baseReaction;
  }, [isIrcMode, ircReaction, baseReaction, sn2Recipe]);

  const baseLocalized = REACTION_TRANSLATIONS[baseReaction.id]?.[locale];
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
    : reaction.energy.blocked && baseLocalized
      ? {
          ...baseLocalized,
          stageNames:
            locale === 'vi'
              ? ['Chất đầu', 'Cản trở vdW', 'Không phản ứng']
              : ['Reactants', 'Steric clash', 'No reaction']
        }
      : baseLocalized;

  const tweenRafRef = useRef<number>(0);

  // Sync shareable URL state (including SN2 recipe)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set('mode', studioMode);
    params.set('lang', locale);
    if (studioMode === 'reactions') {
      params.set('rxn', isIrcMode ? 'irc' : baseReaction.id);
      if (!isIrcMode && baseReaction.id === 'sn2-walden') {
        params.set('sub', sn2Recipe.substrate);
        params.set('lg', sn2Recipe.leaving);
        params.set('nu', sn2Recipe.nucleophile);
      } else {
        params.delete('sub');
        params.delete('lg');
        params.delete('nu');
      }
    } else {
      params.delete('rxn');
      params.delete('sub');
      params.delete('lg');
      params.delete('nu');
    }
    if (presentMode) params.set('view', 'present');
    else params.delete('view');
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, '', nextUrl);
  }, [studioMode, locale, isIrcMode, baseReaction.id, presentMode, sn2Recipe]);

  // Classroom keyboard shortcut: F toggles Classroom Presenter Mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.toLowerCase() === 'f') {
        setPresentMode((p) => !p);
      } else if (e.key === 'Escape' && drawMode) {
        setDrawMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawMode]);

  // Forward reaction playback stops cleanly at product (t = 1) rather than implying reversibility
  useEffect(() => {
    if (!playing || studioMode !== 'reactions') return;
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

  const animateToT = (targetT: number) => {
    cancelAnimationFrame(tweenRafRef.current);
    setPlaying(false);
    const startT = t;
    const startTime = performance.now();
    const duration = 620;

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
    setPlaying(false);
    setSelectedAtomId(null);
    setCameraPreset('default');
    setShowVdw(id === 'sn2-walden' && sn2Recipe.substrate === 'tbutyl');
    setIrcError(null);
    setReactionId(id);
    setT(0.18);
  };

  const handleUpdateSn2 = (patch: Partial<Sn2Recipe>) => {
    cancelAnimationFrame(tweenRafRef.current);
    setPlaying(false);
    setSelectedAtomId(null);
    setSn2Recipe((prev) => {
      const next = { ...prev, ...patch };
      if (patch.substrate === 'tbutyl') {
        setShowVdw(true);
        setT(0.35);
      } else if (patch.substrate) {
        setShowVdw(false);
      }
      return next;
    });
  };

  const handleIrcFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIrcError(null);
    try {
      const text = await file.text();
      const title = file.name.replace(/\.xyz$/i, '');
      const parsed = parseMultiFrameXyzTrajectory(text, title);
      setIrcReaction(parsed);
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
    } finally {
      e.target.value = '';
    }
  };

  const handleScrub = (nextT: number) => {
    cancelAnimationFrame(tweenRafRef.current);
    setPlaying(false);
    setT(nextT);
  };

  const annotationLayer = (
    <AnnotationOverlay
      active={drawMode}
      hint={strings.drawHint}
      clearLabel={strings.drawClear}
      clearSignal={clearDrawSignal}
      onClear={() => setClearDrawSignal((n) => n + 1)}
    />
  );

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
              onClick={() => {
                setStudioMode('reactions');
                setClearDrawSignal((n) => n + 1);
              }}
            >
              {strings.studioReactions}
            </button>
            <button
              type="button"
              className={`index-link ${studioMode === 'vsepr' ? 'is-active' : ''}`}
              aria-current={studioMode === 'vsepr' ? 'page' : undefined}
              onClick={() => {
                setPlaying(false);
                setStudioMode('vsepr');
                setClearDrawSignal((n) => n + 1);
              }}
            >
              {strings.studioVsepr}
            </button>
            <button
              type="button"
              className={`index-link ${studioMode === 'crystals' ? 'is-active' : ''}`}
              aria-current={studioMode === 'crystals' ? 'page' : undefined}
              onClick={() => {
                setPlaying(false);
                setStudioMode('crystals');
                setClearDrawSignal((n) => n + 1);
              }}
            >
              {strings.studioCrystals}
            </button>
            <button
              type="button"
              className={`index-link ${studioMode === 'explore' ? 'is-active' : ''}`}
              aria-current={studioMode === 'explore' ? 'page' : undefined}
              onClick={() => {
                setPlaying(false);
                setStudioMode('explore');
                setClearDrawSignal((n) => n + 1);
              }}
            >
              {locale === 'vi' ? 'Tra cứu chất' : 'Any Molecule'}
            </button>
          </nav>
        </div>

        <div className="masthead-actions">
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
            onClick={() => setDrawMode((d) => !d)}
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

      <StudioErrorBoundary locale={locale} resetKey={`${studioMode}-${reaction.id}`}>
        {studioMode === 'reactions' && (
          <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
            <section className="studio-stage" aria-label={strings.studioReactions}>
              <div className="viewport-canvas-region">
                <MoleculeViewer3D
                  reaction={reaction}
                  t={t}
                  showOrbitals={!isIrcMode && showOrbitals}
                  showLabels={showLabels}
                  showGuides={true}
                  showRulers={showRulers}
                  showVdw={showVdw}
                  autoRotate={false}
                  cameraPreset={cameraPreset}
                  selectedAtomId={selectedAtomId}
                  onSelectAtom={setSelectedAtomId}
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
                  </nav>
                  <div className="float-equation">{reaction.equation}</div>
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
                      onClick={() =>
                        setCameraPreset((p) => (p === 'newman' ? 'default' : 'newman'))
                      }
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
                ) : (
                  <div className="canvas-whisper">{strings.canvasWhisper}</div>
                )}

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
              </div>

              <ReactionRuler
                reaction={reaction}
                stageLabels={localized.stageNames}
                strings={strings}
                t={t}
                playing={playing}
                onTogglePlay={() => {
                  if (!playing && t >= 0.99) {
                    setT(0);
                  }
                  setPlaying((p) => !p);
                }}
                onReset={() => {
                  cancelAnimationFrame(tweenRafRef.current);
                  setPlaying(false);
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
                              onClick={() => handleUpdateSn2({ leaving: lg })}
                            >
                              –{lg}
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
          {studioMode === 'vsepr' && (
            <VseprStudio
              locale={locale}
              strings={strings}
              presentMode={presentMode}
              overlay={annotationLayer}
            />
          )}

          {studioMode === 'crystals' && (
            <CrystalStudio
              locale={locale}
              strings={strings}
              presentMode={presentMode}
              overlay={annotationLayer}
            />
          )}

          {studioMode === 'explore' && (
            <MoleculeExplorer
              locale={locale}
              presentMode={presentMode}
              overlay={annotationLayer}
            />
          )}
        </Suspense>
      </StudioErrorBoundary>
    </div>
  );
};
