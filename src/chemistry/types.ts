export type ElementSymbol = string;

export type Vec3 = [number, number, number];

export interface AtomSpec {
  id: string;
  element: ElementSymbol;
  label?: string;
  role?: 'center' | 'nucleophile' | 'leaving' | 'electrophile' | 'hydrogen' | 'spectator' | 'catalyst';
  pos: (t: number) => Vec3;
  charge?: (t: number) => string | null;
}

export interface BondSpec {
  id: string;
  from: string;
  to: string;
  order: (t: number) => number;
  kind?: 'covalent' | 'forming' | 'breaking' | 'coordination';
}

export interface OrbitalLobeInstance {
  position: Vec3;
  direction: Vec3;
  /** [radius, length] in Angstroms */
  size: [number, number];
  phase: 1 | -1;
  opacity: number;
}

export interface OrbitalSpec {
  id: string;
  kind: 'HOMO' | 'LUMO' | 'secondary';
  label: string;
  description: string;
  lobes: (t: number) => OrbitalLobeInstance[];
}

export interface GeometryReadout {
  id: string;
  label: string;
  /** Concise label shown in compact telemetry tiles and 3D overlays */
  shortLabel?: string;
  kind: 'distance' | 'angle' | 'dihedral';
  atomIds: string[];
  highlightNote: string;
  unit: 'Å' | '°';
  /** Whether to draw this readout directly as a 3D spatial caliper or angle arc */
  showIn3D?: boolean;
}

export interface ReactionStage {
  t: number;
  name: string;
  shortName: string;
  hybridization: string;
  stereochemistry: string;
  explanation: string;
}

export interface EnergyProfile {
  /** Relative potential energy in kJ/mol (or relative schematic units when qualitative is true) */
  curve: (t: number) => number;
  ea: number;
  deltaH: number;
  tsT: number;
  reactantLabel: string;
  tsLabel: string;
  productLabel: string;
  /** False when imported trajectory has no energy data */
  hasData?: boolean;
  /** True when the profile is a qualitative schematic curve rather than a computed/experimental value */
  qualitative?: boolean;
  /** True when reaction is sterically blocked (no product pathway) */
  blocked?: boolean;
  /** Label for energy change, e.g. 'ΔE' for electronic energies or 'ΔH' */
  deltaLabel?: string;
  /** Exact sampled points for imported trajectories so narrow peaks are never skipped */
  samplePoints?: Array<{ t: number; e: number }>;
  /** Whether tsT represents a verified interior peak */
  hasInteriorPeak?: boolean;
}

export interface LessonProvenance {
  origin: 'illustrated' | 'imported' | 'computed';
  labelVi: string;
  labelEn: string;
}

export interface ReferenceNote {
  domain: string;
  principle: string;
  bondTheoryNote: string;
}

export interface PlaneGuide {
  label: string;
  center: (t: number) => Vec3;
  normal: (t: number) => Vec3;
  radius: number;
  opacity: (t: number) => number;
}

export interface TrajectoryGuide {
  from: (t: number) => Vec3;
  to: (t: number) => Vec3;
  opacity: (t: number) => number;
}

export interface ReactionMechanism {
  id: string;
  index: string;
  code: string;
  shortTitle: string;
  vietnameseTitle: string;
  equation: string;
  category: string;
  summary: string;
  keyInsight: string;
  cameraPosition: Vec3;
  cameraTarget: Vec3;
  atoms: AtomSpec[];
  bonds: BondSpec[];
  orbitals: OrbitalSpec[];
  readouts: GeometryReadout[];
  stages: ReactionStage[];
  energy: EnergyProfile;
  planeGuides?: PlaneGuide[];
  trajectoryGuides?: TrajectoryGuide[];
  reference: ReferenceNote;
  provenance?: LessonProvenance;
}
