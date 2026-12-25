export type ElementSymbol = 'C' | 'H' | 'O' | 'Br' | 'Cl' | 'N' | 'Li' | 'S' | 'I' | 'F' | 'P' | 'Pt';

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
  kind: 'distance' | 'angle' | 'dihedral';
  atomIds: string[];
  highlightNote: string;
  unit: 'Å' | '°';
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
  /** Relative potential energy in kJ/mol */
  curve: (t: number) => number;
  ea: number;
  deltaH: number;
  tsT: number;
  reactantLabel: string;
  tsLabel: string;
  productLabel: string;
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
}
