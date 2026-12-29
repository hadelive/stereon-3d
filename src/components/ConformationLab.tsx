import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Check,
  Eye,
  HelpCircle,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Undo2
} from 'lucide-react';
import type { Locale } from '../i18n';
import type { ConformationUrlState } from '../lessonState';
import {
  buildButaneConformation,
  buildE2Conformation,
  butaneQualitativeEnergy,
  classifyButaneConformation,
  CONFORMATION_CHALLENGES,
  ConformationAtom,
  ConformationChallengeId,
  ConformationSampleId,
  evaluateButaneChallenge,
  normalizePhi360,
  projectNewmanSpokes
} from '../chemistry/conformations';
import { distance3 } from '../chemistry/math';
import { e2Antiperiplanar } from '../chemistry/reactions/e2Antiperiplanar';
import { getElementStyle } from '../chemistry/parsers';
import { attachWebglContextLifecycle } from './webglLifecycle';
import {
  finishTorsionDrag,
  moveTorsionDrag,
  startTorsionDrag,
  TorsionDragState
} from './torsionDrag';

interface ConformationLabProps {
  locale: Locale;
  presentMode: boolean;
  drawingActive?: boolean;
  initialState: ConformationUrlState;
  onStateChange?: (state: ConformationUrlState) => void;
  onSwitchToMechanisms: () => void;
  onSwitchToPathway: () => void;
  onViewportChange?: () => void;
  overlay?: React.ReactNode;
}

const UP_VEC = new THREE.Vector3(0, 1, 0);

function createLabFloorGrid(halfExtent = 6): THREE.LineSegments {
  const verts: number[] = [];
  for (let i = -halfExtent; i <= halfExtent; i++) {
    verts.push(i, 0, -halfExtent, i, 0, halfExtent);
    verts.push(-halfExtent, 0, i, halfExtent, 0, i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xbcb4a4,
    transparent: true,
    opacity: 0.3,
    depthWrite: false
  });
  return new THREE.LineSegments(geo, mat);
}

function placeCylinder(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, radius: number) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-4) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP_VEC, dir.normalize());
  mesh.scale.set(radius, len, radius);
}

function createOrbitalLobeGeo(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * (Math.PI / 2);
    const rad = Math.cos(a);
    pts.push(new THREE.Vector2(Math.max(0.001, rad * Math.sin(a)), rad * Math.cos(a)));
  }
  return new THREE.LatheGeometry(pts, 22);
}

/**
 * Synchronized 2D Newman Projection SVG derived directly from live 3D atom coordinates
 * sighting down C2 -> C3 (matches Three.js Newman camera 1:1 with zero stereochemical mirroring).
 * Keeps spokes at exact geometric angles and only nudges colliding rear text labels smoothly.
 */
const NewmanProjectionSvg: React.FC<{
  sample: ConformationSampleId;
  atoms: readonly ConformationAtom[];
  locale: Locale;
}> = ({ sample, atoms, locale }) => {
  const cx = 100;
  const cy = 96;
  const rCircle = 36;
  const rFront = 60;
  const rRear = 66;

  const { front, rear } = useMemo(() => projectNewmanSpokes(sample, atoms), [sample, atoms]);

  const pt = (deg: number, r: number) => {
    const rad = (deg * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  const frontLabelPts = front.map((g) => pt(g.angleDeg, rFront + 15));

  return (
    <svg
      viewBox="0 0 200 192"
      className="newman-svg"
      role="img"
      aria-label={locale === 'vi' ? 'Hình chiếu Newman C2–C3' : 'C2–C3 Newman projection'}
    >
      <circle cx={cx} cy={cy} r={rCircle} className="newman-rear-circle" />

      {rear.map((g) => {
        const p0 = pt(g.angleDeg, rCircle);
        const p1 = pt(g.angleDeg, rRear);
        // Smooth tangential label nudge if a rear label overlaps a front label at eclipse
        let lblAngle = g.angleDeg;
        const rawLbl = pt(g.angleDeg, rRear + 16);
        for (const fp of frontLabelPts) {
          if (Math.hypot(rawLbl.x - fp.x, rawLbl.y - fp.y) < 16) {
            lblAngle += 14;
            break;
          }
        }
        const ptLbl = pt(lblAngle, rRear + 17);
        return (
          <g key={`r-${g.id}`}>
            <line
              x1={p0.x}
              y1={p0.y}
              x2={p1.x}
              y2={p1.y}
              className={`newman-spoke ${g.accent ? 'newman-spoke--rear-accent' : 'newman-spoke--rear'}`}
            />
            <text
              x={ptLbl.x}
              y={ptLbl.y}
              textAnchor="middle"
              dominantBaseline="central"
              className={`newman-label ${g.accent ? 'newman-label--accent' : ''}`}
            >
              {g.label}
            </text>
          </g>
        );
      })}

      {front.map((g, idx) => {
        const p1 = pt(g.angleDeg, rFront);
        const ptLbl = frontLabelPts[idx];
        return (
          <g key={`f-${g.id}`}>
            <line
              x1={cx}
              y1={cy}
              x2={p1.x}
              y2={p1.y}
              className={`newman-spoke ${g.accent ? 'newman-spoke--front-accent' : 'newman-spoke--front'}`}
            />
            <text
              x={ptLbl.x}
              y={ptLbl.y}
              textAnchor="middle"
              dominantBaseline="central"
              className={`newman-label ${g.accent ? 'newman-label--front-accent' : ''}`}
            >
              {g.label}
            </text>
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r={3.5} className="newman-center-dot" />
    </svg>
  );
};

/** Qualitative periodic conformational energy SVG for n-butane (exact 0..360 right endpoint) */
const ButaneEnergySvg: React.FC<{
  phi360: number;
  locale: Locale;
  onSelectPhi: (nextPhi: number) => void;
}> = ({ phi360, locale, onSelectPhi }) => {
  const width = 312;
  const height = 128;
  const padL = 22;
  const padR = 14;
  const padT = 18;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  // Keep 360° strictly at the right endpoint (never wrap 360 -> 0 inside the SVG path!)
  const toX = (deg: number) => padL + (Math.max(0, Math.min(360, deg)) / 360) * innerW;
  const toY = (e: number) => padT + (1 - e) * innerH;

  const pathD = useMemo(() => {
    const pts: string[] = [];
    for (let deg = 0; deg <= 360; deg += 4) {
      const e = butaneQualitativeEnergy(deg);
      pts.push(`${deg === 0 ? 'M' : 'L'}${toX(deg).toFixed(1)},${toY(e).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  const displayPhi = normalizePhi360(phi360);
  const curE = butaneQualitativeEnergy(displayPhi);
  const curX = toX(displayPhi);
  const curY = toY(curE);
  const ticks = [0, 60, 120, 180, 240, 300, 360];

  return (
    <div className="butane-energy-wrap">
      <div className="energy-qual-caption">
        {locale === 'vi'
          ? 'Năng lượng tương đối · mô hình định tính'
          : 'Relative energy · qualitative model'}
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="butane-energy-svg"
        role="slider"
        tabIndex={0}
        aria-label={
          locale === 'vi'
            ? 'Đồ thị thế năng quay định tính của Butane theo góc nhị diện'
            : 'Qualitative butane torsional energy profile'
        }
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(displayPhi)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSelectPhi(displayPhi + (e.shiftKey ? 15 : 5));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSelectPhi(displayPhi - (e.shiftKey ? 15 : 5));
          }
        }}
        onClick={(ev) => {
          const rect = ev.currentTarget.getBoundingClientRect();
          const frac = (((ev.clientX - rect.left) / rect.width) * width - padL) / innerW;
          const deg = Math.max(0, Math.min(359, Math.round(frac * 360)));
          onSelectPhi(deg);
        }}
      >
        <line x1={padL} y1={padT + innerH} x2={width - padR} y2={padT + innerH} className="energy-axis" />
        <line x1={padL} y1={padT} x2={padL} y2={padT + innerH} className="energy-axis" />

        {ticks.map((deg) => {
          const x = toX(deg);
          return (
            <g key={deg}>
              <line x1={x} y1={padT} x2={x} y2={padT + innerH} className="energy-grid" />
              <text x={x} y={height - 8} textAnchor="middle" className="energy-tick-text">
                {deg}°
              </text>
            </g>
          );
        })}

        <path d={pathD} className="energy-curve-path" />
        <line x1={curX} y1={padT} x2={curX} y2={padT + innerH} className="energy-cursor-line" />
        <circle cx={curX} cy={curY} r={5} className="energy-cursor-dot" />
      </svg>
    </div>
  );
};

interface SharedScenePool {
  sphereGeo: THREE.SphereGeometry;
  cylGeo: THREE.CylinderGeometry;
  haloGeo: THREE.TorusGeometry;
  lobeGeo: THREE.LatheGeometry;
  atomMats: Map<string, THREE.MeshPhysicalMaterial>;
  vdwMats: Map<string, THREE.MeshPhysicalMaterial>;
  bondNormalMat: THREE.MeshPhysicalMaterial;
  bondFormMat: THREE.MeshPhysicalMaterial;
  bondBreakMat: THREE.MeshPhysicalMaterial;
  haloPrimaryMat: THREE.MeshBasicMaterial;
  haloLeavingMat: THREE.MeshBasicMaterial;
  orbPosMat: THREE.MeshPhysicalMaterial;
  orbNegMat: THREE.MeshPhysicalMaterial;
  atomMeshes: Map<string, THREE.Mesh>;
  vdwMeshes: Map<string, THREE.Mesh>;
  haloMeshes: Map<string, THREE.Mesh>;
  bondMeshes: Map<string, [THREE.Mesh, THREE.Mesh]>;
  orbMeshes: THREE.Mesh[];
}

export const ConformationLab: React.FC<ConformationLabProps> = ({
  locale,
  presentMode,
  drawingActive = false,
  initialState,
  onStateChange,
  onSwitchToMechanisms,
  onSwitchToPathway,
  onViewportChange,
  overlay
}) => {
  const [sample, setSample] = useState<ConformationSampleId>(initialState.sample);
  const [challenge, setChallenge] = useState<ConformationChallengeId>(initialState.challenge);
  const [phi, setPhi] = useState<number>(() => {
    if (initialState.challenge !== 'none') {
      return CONFORMATION_CHALLENGES[initialState.challenge].startPhi;
    }
    return normalizePhi360(initialState.phi);
  });
  const [undoPhi, setUndoPhi] = useState<number | null>(null);
  const [snapDetents, setSnapDetents] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'default' | 'newman'>(
    initialState.sample === 'butane' ? 'newman' : 'default'
  );
  const [showVdw, setShowVdw] = useState<boolean>(false);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  // challengeUnlocked unlocks the explanation & energy curve once solved; live badge tracks current angle honestly
  const [challengeUnlocked, setChallengeUnlocked] = useState<boolean>(false);
  const [e2Unlocked, setE2Unlocked] = useState<boolean>(false);
  const [e2Playing, setE2Playing] = useState<boolean>(false);
  const [e2T, setE2T] = useState<number>(0);
  const [challengeToast, setChallengeToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number>(0);
  const [contextLost, setContextLost] = useState<boolean>(false);
  const contextLostRef = useRef<boolean>(false);
  const [resetSignal, setResetSignal] = useState<number>(0);

  // Sync URL contract (challenge links omit phi so sharing always opens fresh unsolved pose)
  useEffect(() => {
    onStateChange?.({
      sample,
      phi: normalizePhi360(phi),
      challenge
    });
  }, [sample, phi, challenge, onStateChange]);

  useEffect(() => () => window.clearTimeout(toastTimerRef.current), []);

  // Pause E2 animation immediately whenever the presenter enables the annotation pen
  useEffect(() => {
    if (drawingActive && e2Playing) {
      setE2Playing(false);
    }
  }, [drawingActive, e2Playing]);

  const model = useMemo(() => {
    if (sample === 'butane') {
      const b = buildButaneConformation(phi);
      return {
        atoms: b.atoms,
        bonds: b.bonds,
        signedPhi: b.signedPhi,
        butaneEnergy: b.energy,
        e2Alignment: null
      };
    }
    const e = buildE2Conformation(phi, {
      includeBase: e2Unlocked,
      reactionT: e2Unlocked ? e2T : 0
    });
    return {
      atoms: e.atoms,
      bonds: e.bonds,
      signedPhi: e.alignment.phiHBeta,
      butaneEnergy: null,
      e2Alignment: e.alignment
    };
  }, [sample, phi, e2Unlocked, e2T]);

  const activeChallengeSpec =
    challenge !== 'none' ? CONFORMATION_CHALLENGES[challenge] : null;

  // Live truth of whether the current conformation satisfies the active challenge right now
  const inTargetNow = useMemo(() => {
    if (sample === 'butane' && (challenge === 'lowest' || challenge === 'highest')) {
      return evaluateButaneChallenge(challenge, phi);
    }
    if (sample === 'e2') {
      return e2Unlocked || Boolean(model.e2Alignment?.alignedForE);
    }
    return false;
  }, [sample, challenge, phi, e2Unlocked, model.e2Alignment]);

  // Snap ONCE on initial completion so subsequent ArrowRight/ArrowLeft exploration never gets stuck at 180°!
  const checkProgressAfterSetPhi = useCallback(
    (nextPhi: number) => {
      if (sample === 'butane' && (challenge === 'lowest' || challenge === 'highest')) {
        if (!challengeUnlocked && evaluateButaneChallenge(challenge, nextPhi)) {
          const snapped = challenge === 'lowest' ? 180 : 0;
          setPhi(snapped);
          setChallengeUnlocked(true);
        }
      } else if (sample === 'e2' && !e2Unlocked) {
        const evalRes = buildE2Conformation(nextPhi).alignment;
        if (evalRes.alignedForE) {
          setPhi(180);
          setE2Unlocked(true);
          setChallengeUnlocked(true);
          setE2T(0);
          setE2Playing(true);
        }
      }
    },
    [sample, challenge, challengeUnlocked, e2Unlocked]
  );

  // E2 forward playback once unlocked (locks torsion during playback)
  useEffect(() => {
    if (!e2Playing || !e2Unlocked || sample !== 'e2' || drawingActive) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let done = false;
      setE2T((prev) => {
        const next = prev + dt * 0.28;
        if (next >= 1) {
          done = true;
          return 1;
        }
        return next;
      });
      if (done) {
        setE2Playing(false);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [e2Playing, e2Unlocked, sample, drawingActive]);

  const selectMode = (nextSample: ConformationSampleId, nextChallenge: ConformationChallengeId) => {
    onViewportChange?.();
    setE2Playing(false);
    setE2Unlocked(false);
    setE2T(0);
    setChallengeUnlocked(false);
    setHintLevel(0);
    setUndoPhi(null);
    setSample(nextSample);
    setChallenge(nextChallenge);
    if (nextChallenge !== 'none') {
      setSnapDetents(false);
      setPhi(CONFORMATION_CHALLENGES[nextChallenge].startPhi);
    } else {
      setPhi(nextSample === 'butane' ? 60 : 90);
    }
    setViewMode(nextSample === 'butane' ? 'newman' : 'default');
    setResetSignal((n) => n + 1);
  };

  const handleRetry = () => {
    onViewportChange?.();
    setE2Playing(false);
    setE2Unlocked(false);
    setE2T(0);
    setChallengeUnlocked(false);
    setHintLevel(0);
    setUndoPhi(null);
    const startAngle =
      challenge !== 'none'
        ? CONFORMATION_CHALLENGES[challenge].startPhi
        : sample === 'butane'
          ? 60
          : 90;
    setPhi(startAngle);
  };

  const handleCopyChallengeLink = async () => {
    window.clearTimeout(toastTimerRef.current);
    const params = new URLSearchParams();
    params.set('mode', 'reactions');
    params.set('lang', locale);
    params.set('lesson', 'conformation');
    params.set('sample', sample);
    const shareChallenge: ConformationChallengeId =
      challenge !== 'none' ? challenge : sample === 'e2' ? 'e2' : 'lowest';
    params.set('challenge', shareChallenge);
    const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no-clipboard');
      await navigator.clipboard.writeText(url);
      setChallengeToast(
        locale === 'vi'
          ? 'Đã chép link thử thách chưa giải — gửi cho bạn bè!'
          : 'Copied fresh unsolved challenge link!'
      );
    } catch {
      // Never instruct users to copy a free-mode URL with phi=; show the exact unsolved challenge link!
      setChallengeToast(
        locale === 'vi'
          ? `Link thử thách: ${url}`
          : `Challenge link: ${url}`
      );
    }
    toastTimerRef.current = window.setTimeout(() => setChallengeToast(null), 3800);
  };

  // Three.js scene & persistent mesh pool refs
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const molGroupRef = useRef<THREE.Group | null>(null);
  const orbGroupRef = useRef<THREE.Group | null>(null);
  const poolRef = useRef<SharedScenePool | null>(null);
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;
  const drawingActiveRef = useRef(drawingActive);
  drawingActiveRef.current = drawingActive;

  const [ringLayout, setRingLayout] = useState<{
    cx: number;
    cy: number;
    radius: number;
    knobX: number;
    knobY: number;
    visible: boolean;
    sideOnBlocked: boolean;
    sign: 1 | -1;
  }>({ cx: 0, cy: 0, radius: 74, knobX: 0, knobY: -74, visible: false, sideOnBlocked: false, sign: 1 });

  const modelRef = useRef(model);
  modelRef.current = model;
  const sampleRef = useRef(sample);
  sampleRef.current = sample;

  // Initialize Three.js WebGL stage + shared pooled geometries/materials ONCE
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 12, 34);
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(7.6, 0.12, 0.08);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.appendChild(renderer.domElement);

    const detachLifecycle = attachWebglContextLifecycle(renderer.domElement, {
      onLost: () => {
        contextLostRef.current = true;
        setContextLost(true);
      },
      onRestored: () => {
        contextLostRef.current = false;
        setContextLost(false);
      }
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 3.2;
    controls.maxDistance = 22;
    controls.target.set(0, 0, 0);
    controls.update();
    controlsRef.current = controls;
    const onControlsStart = () => onViewportChangeRef.current?.();
    controls.addEventListener('start', onControlsStart);

    scene.add(new THREE.HemisphereLight(0xfffdf8, 0xd4cdc0, 1.15));
    const key = new THREE.DirectionalLight(0xfff9ee, 1.75);
    key.position.set(6, 10, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 3;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.68);
    fill.position.set(-6, 3, 5);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.55);
    rim.position.set(-3, 5, -7);
    scene.add(rim);

    const floorGeo = new THREE.PlaneGeometry(28, 28);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.14, color: 0x24201b });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.1;
    floor.receiveShadow = true;
    scene.add(floor);

    const floorGrid = createLabFloorGrid(7);
    floorGrid.position.y = -4.095;
    scene.add(floorGrid);

    const molGroup = new THREE.Group();
    scene.add(molGroup);
    molGroupRef.current = molGroup;

    const orbGroup = new THREE.Group();
    scene.add(orbGroup);
    orbGroupRef.current = orbGroup;

    const pool: SharedScenePool = {
      sphereGeo: new THREE.SphereGeometry(1, 28, 20),
      cylGeo: new THREE.CylinderGeometry(1, 1, 1, 16),
      haloGeo: new THREE.TorusGeometry(0.42, 0.045, 12, 32),
      lobeGeo: createOrbitalLobeGeo(),
      atomMats: new Map(),
      vdwMats: new Map(),
      bondNormalMat: new THREE.MeshPhysicalMaterial({ color: 0x52525b, roughness: 0.36 }),
      bondFormMat: new THREE.MeshPhysicalMaterial({ color: 0x0f766e, roughness: 0.32 }),
      bondBreakMat: new THREE.MeshPhysicalMaterial({ color: 0xc84324, roughness: 0.32 }),
      haloPrimaryMat: new THREE.MeshBasicMaterial({ color: 0xc84324 }),
      haloLeavingMat: new THREE.MeshBasicMaterial({ color: 0x0f766e }),
      orbPosMat: new THREE.MeshPhysicalMaterial({
        color: 0x0f766e,
        roughness: 0.28,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false
      }),
      orbNegMat: new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.28,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false
      }),
      atomMeshes: new Map(),
      vdwMeshes: new Map(),
      haloMeshes: new Map(),
      bondMeshes: new Map(),
      orbMeshes: []
    };
    poolRef.current = pool;

    const onResize = () => {
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    const tmpCenter = new THREE.Vector3();
    const tmpKnob = new THREE.Vector3();
    const tmpCamDir = new THREE.Vector3();
    const c2ToC3 = new THREE.Vector3(-1, 0, 0);

    let raf = 0;
    let lastRingSync = 0;
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      controls.enabled = !drawingActiveRef.current;
      controls.update();
      if (!contextLostRef.current) {
        renderer.render(scene, camera);
      }

      if (now - lastRingSync > 24) {
        lastRingSync = now;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w > 40 && h > 40) {
          tmpCenter.set(0, 0, 0).project(camera);
          const cx = (tmpCenter.x * 0.5 + 0.5) * w;
          const cy = (-tmpCenter.y * 0.5 + 0.5) * h;

          tmpCamDir.subVectors(controls.target, camera.position).normalize();
          const axisDot = tmpCamDir.dot(c2ToC3);
          const sideOnBlocked = Math.abs(axisDot) < 0.35;
          const sign: 1 | -1 = axisDot >= 0 ? 1 : -1;

          const activeAtoms = modelRef.current.atoms;
          const refAtom = activeAtoms.find((a) =>
            sampleRef.current === 'butane' ? a.id === 'me3' : a.id === 'h_beta'
          );
          let knobX = cx;
          let knobY = cy - 78;
          const radius = Math.max(58, Math.min(86, Math.min(w, h) * 0.16));
          if (refAtom) {
            tmpKnob.set(refAtom.pos[0], refAtom.pos[1], refAtom.pos[2]).project(camera);
            const sx = (tmpKnob.x * 0.5 + 0.5) * w;
            const sy = (-tmpKnob.y * 0.5 + 0.5) * h;
            const dx = sx - cx;
            const dy = sy - cy;
            const d = Math.hypot(dx, dy);
            if (d > 4) {
              knobX = cx + (dx / d) * radius;
              knobY = cy + (dy / d) * radius;
            }
          }

          setRingLayout((prev) => {
            if (
              Math.abs(prev.cx - cx) < 0.7 &&
              Math.abs(prev.cy - cy) < 0.7 &&
              Math.abs(prev.knobX - knobX) < 0.7 &&
              Math.abs(prev.knobY - knobY) < 0.7 &&
              prev.sign === sign &&
              prev.sideOnBlocked === sideOnBlocked &&
              prev.visible
            ) {
              return prev;
            }
            return { cx, cy, radius, knobX, knobY, visible: true, sideOnBlocked, sign };
          });
        }
      }
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      detachLifecycle();
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();

      // Explicitly dispose ALL owned geometries, materials, and shadow map BEFORE renderer.dispose()
      molGroup.clear();
      orbGroup.clear();
      pool.sphereGeo.dispose();
      pool.cylGeo.dispose();
      pool.haloGeo.dispose();
      pool.lobeGeo.dispose();
      pool.atomMats.forEach((m) => m.dispose());
      pool.vdwMats.forEach((m) => m.dispose());
      pool.bondNormalMat.dispose();
      pool.bondFormMat.dispose();
      pool.bondBreakMat.dispose();
      pool.haloPrimaryMat.dispose();
      pool.haloLeavingMat.dispose();
      pool.orbPosMat.dispose();
      pool.orbNegMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorGrid.geometry.dispose();
      (floorGrid.material as THREE.Material).dispose();
      if (key.shadow.map) key.shadow.map.dispose();
      poolRef.current = null;

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Frame camera cleanly across butane, E2 torsion (well-conditioned 3/4), and E2 playback (no O/Br clipping!)
  useEffect(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const narrowScale = cam.aspect < 1 ? Math.min(1.42, 1 / Math.max(0.62, cam.aspect)) : 1;
    if (sample === 'e2' && e2Unlocked) {
      // Generous distance guarantees product H2O (+3.52 Å) and Br- (-3.75 Å) stay inside NDC [-0.86, +0.86]
      if (viewMode === 'newman') {
        cam.position.set(14.8 * narrowScale, 0.15, 0.1);
      } else {
        cam.position.set(5.4 * narrowScale, 2.4 * narrowScale, 13.8 * narrowScale);
      }
    } else if (viewMode === 'newman') {
      cam.position.set(7.8 * narrowScale, 0.12, 0.08);
    } else if (sample === 'e2') {
      // 3/4 view with axisDot ≈ 0.62 -> monotonic circular drag + full substrate visibility
      cam.position.set(5.8 * narrowScale, 2.4 * narrowScale, 7.2 * narrowScale);
    } else {
      cam.position.set(5.0 * narrowScale, 2.3 * narrowScale, 5.4 * narrowScale);
    }
    ctrl.target.set(0, 0, 0);
    ctrl.update();
  }, [viewMode, sample, e2Unlocked, resetSignal]);

  // True in-place mesh pool update (zero per-frame geometry/material allocation!)
  useEffect(() => {
    const group = molGroupRef.current;
    const pool = poolRef.current;
    if (!group || !pool) return;

    const getAtomMat = (atom: ConformationAtom) => {
      const key = `${atom.element}-${atom.highlight ?? 'none'}`;
      let mat = pool.atomMats.get(key);
      if (!mat) {
        const st = getElementStyle(atom.element);
        const color = new THREE.Color(st.color);
        if (atom.highlight === 'primary' && atom.element === 'H') {
          color.set(0xc84324);
        }
        mat = new THREE.MeshPhysicalMaterial({
          color,
          roughness: 0.24,
          metalness: 0.04,
          clearcoat: 0.45
        });
        pool.atomMats.set(key, mat);
      }
      return mat;
    };

    const getVdwMat = (element: string) => {
      let mat = pool.vdwMats.get(element);
      if (!mat) {
        const st = getElementStyle(element);
        mat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(st.color),
          roughness: 0.4,
          transparent: true,
          opacity: element === 'H' ? 0.16 : 0.14,
          depthWrite: false
        });
        pool.vdwMats.set(element, mat);
      }
      return mat;
    };

    // Hide all pooled meshes first, then activate only current atoms & bonds
    pool.atomMeshes.forEach((m) => (m.visible = false));
    pool.vdwMeshes.forEach((m) => (m.visible = false));
    pool.haloMeshes.forEach((m) => (m.visible = false));
    pool.bondMeshes.forEach(([s1, s2]) => {
      s1.visible = false;
      s2.visible = false;
    });

    const posMap = new Map<string, THREE.Vector3>();
    for (const atom of model.atoms) {
      const v = new THREE.Vector3(atom.pos[0], atom.pos[1], atom.pos[2]);
      posMap.set(atom.id, v);
      const style = getElementStyle(atom.element);
      const r = style.radius * 0.92;

      let mesh = pool.atomMeshes.get(atom.id);
      const mat = getAtomMat(atom);
      if (!mesh) {
        mesh = new THREE.Mesh(pool.sphereGeo, mat);
        mesh.castShadow = true;
        pool.atomMeshes.set(atom.id, mesh);
        group.add(mesh);
      } else if (mesh.material !== mat) {
        mesh.material = mat;
      }
      mesh.visible = true;
      mesh.position.copy(v);
      mesh.scale.setScalar(r);

      if (atom.highlight === 'primary' || atom.highlight === 'leaving') {
        let ring = pool.haloMeshes.get(atom.id);
        const hMat = atom.highlight === 'primary' ? pool.haloPrimaryMat : pool.haloLeavingMat;
        if (!ring) {
          ring = new THREE.Mesh(pool.haloGeo, hMat);
          ring.rotation.y = Math.PI / 2;
          pool.haloMeshes.set(atom.id, ring);
          group.add(ring);
        } else if (ring.material !== hMat) {
          ring.material = hMat;
        }
        ring.visible = true;
        ring.position.copy(v);
        ring.scale.setScalar(r * 2.5);
      }

      if (showVdw && style.vdwRadius !== null) {
        let vdw = pool.vdwMeshes.get(atom.id);
        const vMat = getVdwMat(atom.element);
        if (!vdw) {
          vdw = new THREE.Mesh(pool.sphereGeo, vMat);
          pool.vdwMeshes.set(atom.id, vdw);
          group.add(vdw);
        } else if (vdw.material !== vMat) {
          vdw.material = vMat;
        }
        vdw.visible = true;
        vdw.position.copy(v);
        vdw.scale.setScalar(style.vdwRadius);
      }
    }

    for (const bond of model.bonds) {
      const a = posMap.get(bond.from);
      const b = posMap.get(bond.to);
      if (!a || !b || bond.order <= 0.05) continue;
      const mat =
        bond.kind === 'forming'
          ? pool.bondFormMat
          : bond.kind === 'breaking'
            ? pool.bondBreakMat
            : pool.bondNormalMat;

      let pair = pool.bondMeshes.get(bond.id);
      if (!pair) {
        const s1 = new THREE.Mesh(pool.cylGeo, mat);
        const s2 = new THREE.Mesh(pool.cylGeo, mat);
        pair = [s1, s2];
        pool.bondMeshes.set(bond.id, pair);
        group.add(s1, s2);
      }
      const [s1, s2] = pair;
      s1.material = mat;
      s2.material = mat;

      if (bond.order >= 1.55) {
        const dir = new THREE.Vector3().subVectors(b, a).normalize();
        const perp = new THREE.Vector3(0, 1, 0).cross(dir);
        if (perp.lengthSq() < 1e-4) perp.set(0, 0, 1);
        perp.normalize().multiplyScalar(0.065);
        placeCylinder(s1, a.clone().add(perp), b.clone().add(perp), 0.058);
        placeCylinder(s2, a.clone().sub(perp), b.clone().sub(perp), 0.058);
      } else {
        const rad =
          bond.kind === 'forming' || bond.kind === 'breaking'
            ? 0.052 + 0.03 * bond.order
            : 0.075;
        placeCylinder(s1, a, b, rad);
        s2.visible = false;
      }
    }
  }, [model, showVdw]);

  // Pooled E2 HOMO/LUMO orbitals shown ONLY after E2 is unlocked (zero premature spoiler!)
  useEffect(() => {
    const grp = orbGroupRef.current;
    const pool = poolRef.current;
    if (!grp || !pool) return;

    pool.orbMeshes.forEach((m) => (m.visible = false));
    if (sample !== 'e2' || !e2Unlocked) return;

    let idx = 0;
    for (const orb of e2Antiperiplanar.orbitals) {
      for (const lobe of orb.lobes(e2T)) {
        if (lobe.opacity <= 0.02) continue;
        let m = pool.orbMeshes[idx];
        const mat = lobe.phase > 0 ? pool.orbPosMat : pool.orbNegMat;
        if (!m) {
          m = new THREE.Mesh(pool.lobeGeo, mat);
          pool.orbMeshes.push(m);
          grp.add(m);
        } else {
          m.material = mat;
        }
        m.visible = true;
        m.position.set(...lobe.position);
        const dir = new THREE.Vector3(...lobe.direction).normalize();
        m.quaternion.setFromUnitVectors(UP_VEC, dir);
        m.scale.set(lobe.size[0], lobe.size[1], lobe.size[0]);
        idx++;
      }
    }
  }, [sample, e2Unlocked, e2T]);

  // Circular pointer torsion drag handler
  const dragRef = useRef<TorsionDragState | null>(null);
  const torsionLocked = (sample === 'e2' && e2Unlocked) || drawingActive;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragRef.current?.active) {
        const outcome = finishTorsionDrag(dragRef.current, true);
        dragRef.current = null;
        if (outcome.kind === 'cancel') {
          setPhi(outcome.restorePhi);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleRingPointerDown = (e: React.PointerEvent<SVGElement>) => {
    if (torsionLocked) return;
    const host = containerRef.current;
    if (!host) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = host.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    dragRef.current = startTorsionDrag(phi, ringLayout.cx, ringLayout.cy, px, py, ringLayout.sign);
    onViewportChange?.();
  };

  const handleRingPointerMove = (e: React.PointerEvent<SVGElement>) => {
    const cur = dragRef.current;
    if (!cur?.active) return;
    const host = containerRef.current;
    if (!host) return;
    e.stopPropagation();
    const rect = host.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const next = moveTorsionDrag(cur, px, py, snapDetents && challenge === 'none');
    dragRef.current = next;
    setPhi(next.currentPhi);
  };

  const handleRingPointerEnd = (e: React.PointerEvent<SVGElement>, cancelled: boolean) => {
    const cur = dragRef.current;
    if (!cur?.active) return;
    e.stopPropagation();
    dragRef.current = null;
    const outcome = finishTorsionDrag(cur, cancelled);
    if (outcome.kind === 'cancel') {
      setPhi(outcome.restorePhi);
      return;
    }
    setUndoPhi(outcome.previousPhi);
    setPhi(outcome.phi);
    checkProgressAfterSetPhi(outcome.phi);
  };

  const handleManualPhiChange = (nextPhi: number) => {
    if (torsionLocked) return;
    onViewportChange?.();
    const normalized = normalizePhi360(nextPhi);
    setUndoPhi(phi);
    setPhi(normalized);
    checkProgressAfterSetPhi(normalized);
  };

  const signedPhiDisplay = Number.isFinite(model.signedPhi)
    ? `${model.signedPhi > 0.05 ? '+' : ''}${model.signedPhi.toFixed(1)}°`
    : '—';

  const butaneZone = sample === 'butane' ? classifyButaneConformation(model.signedPhi) : null;
  const hideSpoilers = challenge !== 'none' && !challengeUnlocked;
  const isE2Eliminating = sample === 'e2' && e2Unlocked && e2T > 0.02;

  const headerEquation =
    sample === 'butane'
      ? hideSpoilers
        ? `n-Butane (C₄H₁₀) · φ = ${signedPhiDisplay}`
        : `n-Butane (C₄H₁₀) · ${butaneZone?.label[locale] ?? ''} · φ = ${signedPhiDisplay}`
      : e2Unlocked
        ? 'HO⁻ + 2-bromobutane → (E)-but-2-ene + H₂O + Br⁻'
        : `2-bromobutane + HO⁻ → ? · ∠Hβ–C3–C2–Br = ${signedPhiDisplay}`;

  // Live E2 bond metrics when playing elimination (replaces invalid tetrahedral Newman diagram)
  const e2PlaybackMetrics = useMemo(() => {
    if (!isE2Eliminating) return null;
    const byId = new Map(model.atoms.map((a) => [a.id, a.pos]));
    const dCC =
      byId.has('c2') && byId.has('c3') ? distance3(byId.get('c2')!, byId.get('c3')!) : 1.54;
    const dCH =
      byId.has('c3') && byId.has('h_beta') ? distance3(byId.get('c3')!, byId.get('h_beta')!) : 1.09;
    const dCBr =
      byId.has('c2') && byId.has('br') ? distance3(byId.get('c2')!, byId.get('br')!) : 1.94;
    const stageIdx = e2T < 0.3 ? 0 : e2T < 0.72 ? 1 : 2;
    return { dCC, dCH, dCBr, stage: e2Antiperiplanar.stages[stageIdx] };
  }, [isE2Eliminating, model.atoms, e2T]);

  return (
    <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
      <section
        className="studio-stage"
        aria-label={locale === 'vi' ? 'Phòng thí nghiệm Cấu dạng 3D & Newman' : '3D Conformations & Newman Lab'}
      >
        <div className="viewport-canvas-region">
          <div className="three-canvas-host" ref={containerRef} />

          {/* Interactive circular torsion drag ring (hidden on degenerate side-on views) */}
          {ringLayout.visible && !ringLayout.sideOnBlocked && !torsionLocked && (
            <svg
              className="torsion-drag-overlay"
              aria-label={
                locale === 'vi'
                  ? 'Vòng xoay góc nhị diện 3D — kéo để xoay phân tử'
                  : '3D torsion ring — drag to rotate molecule'
              }
            >
              <g
                className="torsion-drag-ring"
                onPointerDown={handleRingPointerDown}
                onPointerMove={handleRingPointerMove}
                onPointerUp={(e) => handleRingPointerEnd(e, false)}
                onPointerCancel={(e) => handleRingPointerEnd(e, true)}
              >
                <circle
                  cx={ringLayout.cx}
                  cy={ringLayout.cy}
                  r={ringLayout.radius}
                  className="torsion-drag-hit"
                />
                <circle
                  cx={ringLayout.cx}
                  cy={ringLayout.cy}
                  r={ringLayout.radius}
                  className="torsion-drag-track"
                />
                <circle
                  cx={ringLayout.knobX}
                  cy={ringLayout.knobY}
                  r={13}
                  className="torsion-drag-knob"
                />
                <circle
                  cx={ringLayout.knobX}
                  cy={ringLayout.knobY}
                  r={4}
                  className="torsion-drag-knob-core"
                />
              </g>
            </svg>
          )}

          {contextLost && (
            <div className="webgl-recovery-banner" role="alert">
              <p className="body-copy-sm">
                {locale === 'vi'
                  ? 'Ngữ cảnh đồ hoạ 3D tạm gián đoạn. Góc xoắn hiện tại được giữ nguyên.'
                  : '3D graphics context interrupted. Your torsion state is preserved.'}
              </p>
              <button type="button" className="btn-vermilion" onClick={() => window.location.reload()}>
                {locale === 'vi' ? 'Khởi động lại 3D' : 'Restore 3D'}
              </button>
            </div>
          )}

          <div className="stage-float-tl">
            <nav className="float-index" aria-label={locale === 'vi' ? 'Bài học phản ứng' : 'Reaction modes'}>
              <button type="button" className="float-tab" onClick={onSwitchToMechanisms}>
                <span>{locale === 'vi' ? 'Cơ chế 3D' : '3D Mechanisms'}</span>
              </button>
              <button type="button" className="float-tab is-active" aria-current="page">
                <span className="index-num">NEWMAN</span>
                <span>{locale === 'vi' ? 'Cấu dạng 3D' : 'Conformations'}</span>
              </button>
              <button type="button" className="float-tab" onClick={onSwitchToPathway}>
                <span className="index-num">3D</span>
                <span>{locale === 'vi' ? 'Sơ đồ tổng hợp' : 'Pathway'}</span>
              </button>
            </nav>

            <div className="float-equation">{headerEquation}</div>

            {/* Strictly spoiler-free live status cues */}
            <div className="stage-cue-row" role="status" aria-live="polite">
              {ringLayout.sideOnBlocked && !torsionLocked ? (
                <button
                  type="button"
                  className="stage-cue-btn"
                  onClick={() => {
                    onViewportChange?.();
                    setViewMode('newman');
                  }}
                >
                  {locale === 'vi' ? 'Góc nhìn Newman' : 'Newman View'}
                </button>
              ) : inTargetNow ? (
                <span className="stage-cue-pill stage-cue-pill--solved">
                  <Check size={13} aria-hidden="true" />
                  <span>
                    {sample === 'e2'
                      ? locale === 'vi'
                        ? 'Đã căn 180° đối song — Mở khóa E2 → (E)-but-2-ene!'
                        : '180° anti-periplanar aligned — E2 → (E)-but-2-ene unlocked!'
                      : locale === 'vi'
                        ? 'Hoàn thành thử thách!'
                        : 'Challenge solved!'}
                  </span>
                </span>
              ) : sample === 'e2' && model.e2Alignment?.altHAntiAligned ? (
                <span className="stage-cue-pill stage-cue-pill--blocked">
                  {locale === 'vi'
                    ? 'H thứ hai trên C3 đang thẳng hàng với Br (hướng đồng phân khác) — hãy xoay lại với Hβ tô đỏ!'
                    : 'Alternate C3 hydrogen is aligned with Br (different isomer pathway) — align the highlighted Hβ instead!'}
                </span>
              ) : sample === 'e2' && model.e2Alignment?.synAligned ? (
                <span className="stage-cue-pill stage-cue-pill--blocked">
                  {locale === 'vi'
                    ? 'Hai nhóm đang cùng phía (che khuất) — hãy xoay tìm hướng thuận lợi hơn!'
                    : 'Both groups are on the same side (eclipsed) — try a more favorable dihedral!'}
                </span>
              ) : (
                <span className="stage-cue-pill">
                  {locale === 'vi'
                    ? 'Kéo vòng xoay 3D hoặc thanh góc để xoay quanh trục C2–C3'
                    : 'Drag the 3D ring or angle slider to rotate around C2–C3'}
                </span>
              )}
            </div>
          </div>

          <div className="stage-float-tr" role="toolbar">
            <button
              type="button"
              className={`hud-btn ${viewMode === 'newman' ? 'is-active' : ''}`}
              aria-pressed={viewMode === 'newman'}
              onClick={() => {
                onViewportChange?.();
                setViewMode((v) => (v === 'newman' ? 'default' : 'newman'));
              }}
            >
              <Eye size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Chiếu Newman' : 'Newman View'}</span>
            </button>
            <button
              type="button"
              className={`hud-btn ${showVdw ? 'is-active' : ''}`}
              aria-pressed={showVdw}
              onClick={() => setShowVdw((v) => !v)}
            >
              <Layers size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Vỏ vdW' : 'vdW Shell'}</span>
            </button>
            <button
              type="button"
              className="hud-btn"
              onClick={() => void handleCopyChallengeLink()}
            >
              <Share2 size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Thách đố bạn bè' : 'Challenge Friend'}</span>
            </button>
            <button
              type="button"
              className="hud-btn"
              aria-label={locale === 'vi' ? 'Đặt lại góc nhìn' : 'Reset view'}
              title={locale === 'vi' ? 'Đặt lại góc nhìn' : 'Reset view'}
              onClick={() => {
                onViewportChange?.();
                setResetSignal((n) => n + 1);
              }}
            >
              <RotateCcw size={13} aria-hidden="true" />
            </button>
          </div>

          {challengeToast && (
            <div className="share-toast" role="status" aria-live="polite">
              {challengeToast}
            </div>
          )}

          {presentMode && activeChallengeSpec && (
            <div className="presenter-challenge-bar" role="region" aria-label={activeChallengeSpec.title[locale]}>
              <strong>{activeChallengeSpec.title[locale]}</strong>
              {!challengeUnlocked && hintLevel < 2 && (
                <button
                  type="button"
                  className="mini-chip"
                  onClick={() => setHintLevel((h) => (h < 2 ? ((h + 1) as 1 | 2) : 2))}
                >
                  {hintLevel === 0 ? (locale === 'vi' ? 'Gợi ý 1' : 'Hint 1') : (locale === 'vi' ? 'Gợi ý 2' : 'Hint 2')}
                </button>
              )}
              {!challengeUnlocked && hintLevel >= 1 && (
                <span className="body-copy-sm">
                  {activeChallengeSpec.hints[hintLevel - 1][locale]}
                </span>
              )}
            </div>
          )}

          {overlay}
        </div>

        {/* Bottom tactile control dock */}
        <div className="reaction-ruler-dock">
          <div className="ruler-bar">
            {sample === 'e2' && e2Unlocked ? (
              <>
                <button
                  type="button"
                  className="play-dial"
                  aria-label={
                    e2Playing
                      ? locale === 'vi'
                        ? 'Tạm dừng E2'
                        : 'Pause E2'
                      : locale === 'vi'
                        ? 'Chạy E2'
                        : 'Play E2'
                  }
                  onClick={() => {
                    onViewportChange?.();
                    if (!e2Playing && e2T >= 0.99) setE2T(0);
                    setE2Playing((p) => !p);
                  }}
                >
                  {e2Playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                </button>
                <div className="ruler-track-wrap">
                  <label className="sr-only" htmlFor="e2-progress-slider">
                    {locale === 'vi' ? 'Tiến trình phản ứng E2' : 'E2 reaction progress'}
                  </label>
                  <input
                    id="e2-progress-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={e2T}
                    onChange={(e) => {
                      onViewportChange?.();
                      setE2Playing(false);
                      setE2T(parseFloat(e.target.value));
                    }}
                    className="ruler-range"
                  />
                  <div className="ruler-stage-labels">
                    <span>{locale === 'vi' ? 'Cấu dạng 180°' : '180° Aligned'}</span>
                    <span>TS ‡</span>
                    <span>(E)-but-2-ene</span>
                  </div>
                </div>
                <button type="button" className="segment-btn" onClick={handleRetry}>
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>{locale === 'vi' ? 'Thử lại' : 'Retry'}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="icon-action"
                  aria-label={locale === 'vi' ? 'Đặt lại góc' : 'Reset angle'}
                  title={locale === 'vi' ? 'Đặt lại góc' : 'Reset angle'}
                  onClick={handleRetry}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                </button>
                {undoPhi !== null && (
                  <button
                    type="button"
                    className="icon-action"
                    aria-label={locale === 'vi' ? 'Hoàn tác' : 'Undo'}
                    title={locale === 'vi' ? 'Hoàn tác' : 'Undo'}
                    onClick={() => {
                      onViewportChange?.();
                      setPhi(undoPhi);
                      setUndoPhi(null);
                    }}
                  >
                    <Undo2 size={15} aria-hidden="true" />
                  </button>
                )}

                <div className="ruler-track-wrap">
                  <label className="sr-only" htmlFor="torsion-angle-slider">
                    {locale === 'vi' ? 'Góc nhị diện C2–C3' : 'C2–C3 dihedral angle'}
                  </label>
                  <input
                    id="torsion-angle-slider"
                    type="range"
                    min={0}
                    max={359}
                    step={1}
                    value={Math.round(normalizePhi360(phi))}
                    onChange={(e) => handleManualPhiChange(parseFloat(e.target.value))}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        handleManualPhiChange(phi + (e.shiftKey ? 15 : 5));
                      } else if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        handleManualPhiChange(phi - (e.shiftKey ? 15 : 5));
                      }
                    }}
                    className="ruler-range"
                  />
                  <div className="ruler-stage-labels">
                    <span>0°</span>
                    <span>90°</span>
                    <span>180°</span>
                    <span>270°</span>
                    <span>360°</span>
                  </div>
                </div>

                <div className="ruler-readout">
                  <span className="ruler-coord-label">φ</span>
                  <span className="ruler-coord-val">{signedPhiDisplay}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {!presentMode && (
        <aside className="monograph-rail monograph-rail--lean">
          <div className="monograph-header">
            <h1 className="monograph-title">
              {locale === 'vi' ? 'Cấu dạng 3D & Thử thách Newman' : '3D Conformations & Newman Challenges'}
            </h1>
          </div>

          <section className="monograph-section">
            <h2 className="section-heading">
              {locale === 'vi' ? 'Chế độ tự do & 3 thử thách 3D' : 'Free Sandbox & 3D Challenges'}
            </h2>
            <div className="preset-grid">
              <button
                type="button"
                className={`segment-btn ${sample === 'butane' && challenge === 'none' ? 'is-active' : ''}`}
                onClick={() => selectMode('butane', 'none')}
              >
                {locale === 'vi' ? 'Butane (Tự do)' : 'Butane (Free)'}
              </button>
              <button
                type="button"
                className={`segment-btn ${challenge === 'lowest' ? 'is-active' : ''}`}
                onClick={() => selectMode('butane', 'lowest')}
              >
                {locale === 'vi' ? 'Thử thách 1: Bền nhất' : 'Challenge 1: Lowest E'}
              </button>
              <button
                type="button"
                className={`segment-btn ${challenge === 'highest' ? 'is-active' : ''}`}
                onClick={() => selectMode('butane', 'highest')}
              >
                {locale === 'vi' ? 'Thử thách 2: Cao nhất' : 'Challenge 2: Highest E'}
              </button>
              <button
                type="button"
                className={`segment-btn ${sample === 'e2' ? 'is-active' : ''}`}
                onClick={() => selectMode('e2', 'e2')}
              >
                {locale === 'vi' ? 'Thử thách 3: Kích hoạt E2' : 'Challenge 3: Make E2 Happen'}
              </button>
            </div>

            {sample === 'butane' && challenge === 'none' && (
              <div className="conformation-toggle-row">
                <button
                  type="button"
                  className={`mini-chip ${snapDetents ? 'is-active' : ''}`}
                  aria-pressed={snapDetents}
                  onClick={() => setSnapDetents((v) => !v)}
                >
                  {locale === 'vi' ? 'Khớp nấc 60°' : '60° Detents'}
                </button>
                <span className="body-copy-sm">
                  {locale === 'vi' ? 'Bật để dính nhẹ tại 0°, 60°, 120°, 180°' : 'Soft snap at 0°, 60°, 120°, 180°'}
                </span>
              </div>
            )}
          </section>

          {activeChallengeSpec && (
            <section className="monograph-section">
              <div className={`challenge-card ${inTargetNow ? 'is-solved' : ''}`}>
                <div className="challenge-card-head">
                  <Sparkles size={14} aria-hidden="true" />
                  <strong>{activeChallengeSpec.title[locale]}</strong>
                </div>
                <p className="body-copy-sm">{activeChallengeSpec.prompt[locale]}</p>

                {!challengeUnlocked && (
                  <div className="challenge-actions-row">
                    {hintLevel < 2 && (
                      <button
                        type="button"
                        className="mini-chip"
                        onClick={() => setHintLevel((h) => (h < 2 ? ((h + 1) as 1 | 2) : 2))}
                      >
                        <HelpCircle size={13} aria-hidden="true" />
                        <span>
                          {hintLevel === 0
                            ? locale === 'vi'
                              ? 'Gợi ý 1'
                              : 'Hint 1'
                            : locale === 'vi'
                              ? 'Gợi ý 2'
                              : 'Hint 2'}
                        </span>
                      </button>
                    )}
                    <button type="button" className="mini-chip" onClick={handleRetry}>
                      {locale === 'vi' ? 'Đặt lại' : 'Reset'}
                    </button>
                  </div>
                )}

                {!challengeUnlocked && hintLevel >= 1 && (
                  <p className="body-copy-sm challenge-hint-box">
                    <strong>{locale === 'vi' ? 'Gợi ý 1: ' : 'Hint 1: '}</strong>
                    {activeChallengeSpec.hints[0][locale]}
                  </p>
                )}
                {!challengeUnlocked && hintLevel >= 2 && (
                  <p className="body-copy-sm challenge-hint-box">
                    <strong>{locale === 'vi' ? 'Gợi ý 2: ' : 'Hint 2: '}</strong>
                    {activeChallengeSpec.hints[1][locale]}
                  </p>
                )}

                {sample === 'e2' && !challengeUnlocked && model.e2Alignment?.altHAntiAligned && (
                  <p className="body-copy-sm challenge-alt-note">
                    {locale === 'vi'
                      ? 'Bạn vừa đưa nguyên tử H thứ hai trên C3 vào hướng tách đồng phân (Z)-but-2-ene. Để mở khóa con đường (E)-but-2-ene minh hoạ, hãy thử xoay lại với Hβ (tô đỏ)!'
                      : 'You aligned the alternate C3 hydrogen (which leads to (Z)-but-2-ene). To trigger the illustrated (E)-but-2-ene pathway, try rotating the highlighted Hβ instead!'}
                  </p>
                )}

                {challengeUnlocked && (
                  <div className="challenge-solved-box">
                    <p className="body-copy-sm">{activeChallengeSpec.successExplanation[locale]}</p>
                    <div className="challenge-actions-row">
                      <button
                        type="button"
                        className="btn-vermilion"
                        onClick={() => void handleCopyChallengeLink()}
                      >
                        <Share2 size={14} aria-hidden="true" />
                        <span>{locale === 'vi' ? 'Thách đố bạn bè' : 'Challenge a Friend'}</span>
                      </button>
                      <button type="button" className="segment-btn" onClick={handleRetry}>
                        {locale === 'vi' ? 'Chơi lại' : 'Try Again'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Synchronized 2D Newman Projection (replaced by live E2 reaction metrics during elimination playback!) */}
          <section className="monograph-section">
            {isE2Eliminating && e2PlaybackMetrics ? (
              <>
                <div className="section-head-row">
                  <h2 className="section-heading">
                    {locale === 'vi' ? 'Đang tách E2 → (E)-but-2-ene' : 'E2 Elimination → (E)-but-2-ene'}
                  </h2>
                  <span className="mono-figure">{Math.round(e2T * 100)}%</span>
                </div>
                <div className="stat-pair-grid">
                  <div className="stat-box">
                    <span className="stat-label">d(C2–C3)</span>
                    <span className="stat-value mono-figure">{e2PlaybackMetrics.dCC.toFixed(2)} Å</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-label">d(C3···Hβ)</span>
                    <span className="stat-value mono-figure">{e2PlaybackMetrics.dCH.toFixed(2)} Å</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-label">d(C2···Br)</span>
                    <span className="stat-value mono-figure">{e2PlaybackMetrics.dCBr.toFixed(2)} Å</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-label">{locale === 'vi' ? 'Trạng thái' : 'State'}</span>
                    <span className="stat-value">{e2PlaybackMetrics.stage.shortName}</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="section-head-row">
                  <h2 className="section-heading">
                    {locale === 'vi' ? 'Hình chiếu Newman C2 → C3' : 'Newman Projection (C2 → C3)'}
                  </h2>
                  <span className="mono-figure">{signedPhiDisplay}</span>
                </div>
                <NewmanProjectionSvg sample={sample} atoms={model.atoms} locale={locale} />
              </>
            )}
          </section>

          {/* Qualitative Periodic Butane Energy Curve (hidden during unsolved challenges to prevent spoilers!) */}
          {sample === 'butane' && !hideSpoilers && (
            <section className="monograph-section">
              <h2 className="section-heading">
                {locale === 'vi' ? 'Đường cong thế năng quay Butane' : 'Butane Torsional Energy Profile'}
              </h2>
              <ButaneEnergySvg
                phi360={phi}
                locale={locale}
                onSelectPhi={handleManualPhiChange}
              />
              <p className="body-copy-sm" style={{ marginTop: '8px' }}>
                {locale === 'vi'
                  ? 'Thứ tự bền: Anti (180°) > Gauche (±60°) > Che khuất CH₃–H (±120°) > Che khuất syn CH₃–CH₃ (0°). Bấm trực tiếp lên đồ thị để nhảy nhanh tới góc bất kỳ.'
                  : 'Stability order: Anti (180°) > Gauche (±60°) > CH₃–H eclipsed (±120°) > Syn-eclipsed CH₃–CH₃ (0°). Click anywhere along the curve to inspect that dihedral.'}
              </p>
            </section>
          )}

          {sample === 'e2' && challengeUnlocked && (
            <section className="monograph-section">
              <h2 className="section-heading">
                {locale === 'vi' ? 'Đặc thù lập thể E2 (2-bromobutane)' : 'E2 Stereospecificity'}
              </h2>
              <p className="body-copy-sm">
                {locale === 'vi'
                  ? 'Phản ứng E2 mạch hở ưu tiên mạnh cấu dạng đối song 180° (anti-periplanar), dù vẫn có các ngoại lệ tách syn ở hệ vòng cứng. Dung sai ±8° ở đây là ngưỡng hỗ trợ thao tác tương tác.'
                  : 'Acyclic E2 strongly favors 180° anti-periplanar geometry (with known syn exceptions in rigid rings). The ±8° window here is an interactive alignment tolerance, not a hard physical cutoff.'}
              </p>
            </section>
          )}
        </aside>
      )}
    </main>
  );
};

export default ConformationLab;
