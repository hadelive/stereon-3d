import { getElementStyle, normalizeElementSymbol } from './elements';
import { MAX_STRUCTURE_FILE_BYTES } from './limits';
export { getElementStyle, type ElementStyle as ExtendedElementStyle } from './elements';
export { MAX_STRUCTURE_FILE_BYTES };

export interface ParsedAtom {
  index: number;
  element: string;
  x: number;
  y: number;
  z: number;
}

export interface ParsedBond {
  from: number;
  to: number;
  order: number; // 1, 2, 3, or 1.5 (aromatic)
}

export type QueryMode = 'auto' | 'name' | 'smiles' | 'cid';

export interface ParsedMolecule {
  name: string;
  formula: string;
  molecularWeight?: string;
  iupacName?: string;
  cid?: number;
  source: 'pubchem' | 'file' | 'builtin';
  /** Distinguishes genuine 3D physical coordinates from planar 2D schematics */
  dimension: 2 | 3;
  /** True when connectivity was inferred from interatomic distances (e.g. XYZ) */
  bondsInferred?: boolean;
  /** True when formula is summed only from explicit coordinates rather than verified metadata */
  formulaFromExplicitAtoms?: boolean;
  atoms: ParsedAtom[];
  bonds: ParsedBond[];
}

export type LookupFailureCode =
  | 'invalid-query'
  | 'not-found'
  | 'rate-limited'
  | 'service-unavailable'
  | 'timeout'
  | 'network'
  | 'invalid-response';

export class LookupError extends Error {
  constructor(
    readonly code: LookupFailureCode,
    readonly status?: number,
    message?: string
  ) {
    super(message ?? code);
    this.name = 'LookupError';
  }
}

export const MAX_STRUCTURE_ATOMS = 500;
const PUBCHEM_TIMEOUT_MS = 8000;

/**
 * Common Vietnamese chemical name aliases -> standard IUPAC/English PubChem query.
 */
const VI_ALIASES: Record<string, string> = {
  'nuoc': 'water',
  'nước': 'water',
  'amoniac': 'ammonia',
  'metan': 'methane',
  'etan': 'ethane',
  'etilen': 'ethylene',
  'axetilen': 'acetylene',
  'benzen': 'benzene',
  'toluen': 'toluene',
  'phenol': 'phenol',
  'etanol': 'ethanol',
  'rượu etylic': 'ethanol',
  'ruou etylic': 'ethanol',
  'metanol': 'methanol',
  'axit axetic': 'acetic acid',
  'axit fomic': 'formic acid',
  'axit sunfuric': 'sulfuric acid',
  'axit nitric': 'nitric acid',
  'axit photphoric': 'phosphoric acid',
  'axeton': 'acetone',
  'glucozo': 'glucose',
  'glucozơ': 'glucose',
  'fructozo': 'fructose',
  'saccarozo': 'sucrose',
  'saccarozơ': 'sucrose',
  'cafein': 'caffeine',
  'cà phê': 'caffeine',
  'vitamin c': 'ascorbic acid',
  'axit ascorbic': 'ascorbic acid',
  'paracetamol': 'acetaminophen',
  'ure': 'urea',
  'anilin': 'aniline',
  'glixerol': 'glycerol',
  'axit lactic': 'lactic acid',
  'axit citric': 'citric acid',
  'axit xitric': 'citric acid',
  'adamantan': 'adamantane',
  'xiclohexan': 'cyclohexane',
  'ciclohexan': 'cyclohexane'
};

export function normalizeChemQuery(raw: string): string {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  return VI_ALIASES[lower] ?? trimmed;
}

function centerAtoms(atoms: ParsedAtom[]): ParsedAtom[] {
  if (atoms.length === 0) return atoms;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const a of atoms) {
    cx += a.x;
    cy += a.y;
    cz += a.z;
  }
  cx /= atoms.length;
  cy /= atoms.length;
  cz /= atoms.length;
  return atoms.map((a) => ({
    ...a,
    x: a.x - cx,
    y: a.y - cy,
    z: a.z - cz
  }));
}

export function deriveFormula(atoms: ParsedAtom[]): string {
  const counts: Record<string, number> = {};
  for (const a of atoms) {
    counts[a.element] = (counts[a.element] ?? 0) + 1;
  }
  const order: string[] = [];
  if (counts.C) order.push('C');
  if (counts.H) order.push('H');
  for (const k of Object.keys(counts).sort()) {
    if (k !== 'C' && k !== 'H') order.push(k);
  }
  const subDigits = '₀₁₂₃₄₅₆₇₈₉';
  const toSub = (n: number) =>
    n === 1 ? '' : String(n).replace(/\d/g, (d) => subDigits[Number(d)]);
  return order.map((el) => `${el}${toSub(counts[el])}`).join('');
}

export function formatLookupError(err: unknown, query: string, locale: 'vi' | 'en'): string {
  if (err instanceof LookupError) {
    if (locale === 'en') {
      switch (err.code) {
        case 'invalid-query':
          return `Invalid query "${query}". Check the CID, SMILES, or compound name.`;
        case 'not-found':
          return `Compound "${query}" was not found in PubChem.`;
        case 'rate-limited':
          return 'PubChem is rate-limiting requests right now. Please retry in a few seconds.';
        case 'service-unavailable':
          return 'PubChem is temporarily unavailable. Use bundled offline molecules or retry shortly.';
        case 'timeout':
          return 'PubChem request timed out. Check your connection or open a bundled molecule.';
        case 'network':
          return 'Network unavailable. Bundled molecules and local .sdf/.mol/.xyz files remain usable offline.';
        case 'invalid-response':
          return 'PubChem returned an unreadable structure payload.';
      }
    }
    switch (err.code) {
      case 'invalid-query':
        return `Truy vấn "${query}" không hợp lệ. Kiểm tra lại CID, SMILES hoặc tên chất.`;
      case 'not-found':
        return `Không tìm thấy hợp chất "${query}" trong PubChem.`;
      case 'rate-limited':
        return 'PubChem đang giới hạn tốc độ truy vấn. Vui lòng thử lại sau vài giây.';
      case 'service-unavailable':
        return 'PubChem tạm thời không khả dụng. Bạn vẫn có thể xem các phân tử đóng gói ngoại tuyến.';
      case 'timeout':
        return 'Hết thời gian kết nối PubChem. Kiểm tra mạng hoặc mở phân tử mẫu ngoại tuyến.';
      case 'network':
        return 'Không có kết nối mạng. Các phân tử mẫu và tệp .sdf/.mol/.xyz cục bộ vẫn dùng bình thường.';
      case 'invalid-response':
        return 'Dữ liệu cấu trúc trả về từ PubChem không hợp lệ.';
    }
  }
  if (err instanceof Error && err.message) return err.message;
  return locale === 'vi'
    ? 'Không tải được dữ liệu cấu trúc.'
    : 'Could not load molecular structure.';
}

/**
 * Parses standard MDL Molfile / SDF (V2000) returned by PubChem or ChemDraw/Avogadro.
 * Strictly validates atom/bond counts, element symbols, and 2D vs 3D dimensionality.
 */
export function parseSdfV2000(
  text: string,
  name: string,
  source: 'pubchem' | 'file' | 'builtin',
  forcedDimension?: 2 | 3
): ParsedMolecule {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let countsIdx = -1;
  for (let i = 0; i < Math.min(12, lines.length); i++) {
    if (lines[i].includes('V2000')) {
      countsIdx = i;
      break;
    }
  }
  if (countsIdx < 0) {
    if (lines.slice(0, 12).some((l) => l.includes('V3000'))) {
      throw new Error('Only MDL V2000 (.sdf/.mol) is supported; V3000 is not supported yet.');
    }
    countsIdx = 3;
  }

  const countsLine = lines[countsIdx] ?? '';
  const atomCountStr = countsLine.slice(0, 3).trim();
  const bondCountStr = countsLine.slice(3, 6).trim();
  if (!/^\d+$/.test(atomCountStr)) {
    throw new Error('Invalid V2000 atom count header (.sdf / .mol).');
  }
  const atomCount = parseInt(atomCountStr, 10);
  if (!Number.isFinite(atomCount) || atomCount <= 0 || atomCount > MAX_STRUCTURE_ATOMS) {
    throw new Error(`V2000 atom count (${atomCount}) must be between 1 and ${MAX_STRUCTURE_ATOMS}.`);
  }
  if (!/^\d+$/.test(bondCountStr)) {
    throw new Error(`Invalid V2000 bond count header ("${bondCountStr}").`);
  }
  const bondCount = parseInt(bondCountStr, 10);
  if (!Number.isFinite(bondCount) || bondCount < 0) {
    throw new Error('V2000 bond count cannot be negative.');
  }
  if (countsIdx + 1 + atomCount > lines.length) {
    throw new Error(`Truncated V2000 file: declared ${atomCount} atoms but fewer lines found.`);
  }

  const headerLine = countsIdx >= 2 ? lines[countsIdx - 2] ?? '' : '';
  const colDim = headerLine.slice(20, 22).trim().toUpperCase();
  const dimToken =
    colDim === '2D' || colDim === '3D'
      ? colDim
      : /\b2D\b/i.test(headerLine)
        ? '2D'
        : /\b3D\b/i.test(headerLine)
          ? '3D'
          : '';

  const rawAtoms: ParsedAtom[] = [];
  let maxAbsZ = 0;
  for (let i = 0; i < atomCount; i++) {
    const line = lines[countsIdx + 1 + i];
    if (!line || line.length < 32) {
      throw new Error(`Malformed V2000 atom line #${i + 1}.`);
    }
    const xStr = line.slice(0, 10).trim();
    const yStr = line.slice(10, 20).trim();
    const zStr = line.slice(20, 30).trim();
    const rawEl = line.slice(31, 34).trim();
    if (!xStr || !yStr || !zStr) {
      throw new Error(`Blank V2000 coordinates at atom #${i + 1}.`);
    }
    const x = Number(xStr);
    const y = Number(yStr);
    const z = Number(zStr);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new Error(`Non-numeric V2000 coordinates at atom #${i + 1}.`);
    }
    const element = normalizeElementSymbol(rawEl);
    maxAbsZ = Math.max(maxAbsZ, Math.abs(z));
    rawAtoms.push({ index: i, element, x, y, z });
  }

  const bonds: ParsedBond[] = [];
  const bondStart = countsIdx + 1 + atomCount;
  for (let i = 0; i < bondCount; i++) {
    const line = lines[bondStart + i];
    if (!line || line.length < 9) {
      throw new Error(`Truncated V2000 bond line #${i + 1}.`);
    }
    const a1 = parseInt(line.slice(0, 3).trim(), 10) - 1;
    const a2 = parseInt(line.slice(3, 6).trim(), 10) - 1;
    const rawOrder = parseInt(line.slice(6, 9).trim(), 10);
    if (
      !Number.isFinite(a1) ||
      !Number.isFinite(a2) ||
      a1 < 0 ||
      a2 < 0 ||
      a1 >= rawAtoms.length ||
      a2 >= rawAtoms.length ||
      a1 === a2
    ) {
      throw new Error(`Out-of-range V2000 bond indices at bond #${i + 1}.`);
    }
    if (![1, 2, 3, 4].includes(rawOrder)) {
      throw new Error(`Unsupported V2000 bond order (${rawOrder}) at bond #${i + 1}.`);
    }
    bonds.push({
      from: a1,
      to: a2,
      order: rawOrder === 4 ? 1.5 : rawOrder
    });
  }

  const dimension: 2 | 3 =
    forcedDimension ??
    (dimToken === '2D'
      ? 2
      : dimToken === '3D'
        ? 3
        : maxAbsZ < 1e-4 && rawAtoms.length > 3
          ? 2
          : 3);

  const atoms = centerAtoms(rawAtoms);
  return {
    name,
    formula: deriveFormula(atoms),
    source,
    dimension,
    formulaFromExplicitAtoms: source === 'file',
    atoms,
    bonds
  };
}

/** Detects whether an .xyz file contains 2 or more coordinate frames (IRC/NEB trajectory). */
export function detectMultiFrameXyz(text: string): boolean {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  let frameCount = 0;
  while (i < lines.length && frameCount < 2) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }
    if (!/^\d+$/.test(trimmed)) return false;
    const n = parseInt(trimmed, 10);
    if (n <= 0 || n > MAX_STRUCTURE_ATOMS) return false;
    if (i + 1 + n >= lines.length + 1) return false;
    frameCount++;
    i += 2 + n;
  }
  return frameCount >= 2;
}

/**
 * Parses standard XYZ coordinates (xTB / ORCA / Gaussian output) and infers bonds from covalent radii.
 * Strictly preserves blank comment lines and validates element symbols and atom count limits.
 */
export function parseXyz(text: string, name: string): ParsedMolecule {
  const allLines = text.replace(/\r\n/g, '\n').split('\n');
  let start = 0;
  while (start < allLines.length && allLines[start].trim() === '') {
    start++;
  }

  if (start + 2 >= allLines.length) {
    throw new Error('Invalid .xyz file (requires atom count, comment line, and coordinates).');
  }

  const countStr = allLines[start].trim();
  if (!/^\d+$/.test(countStr)) {
    throw new Error(`First line of .xyz must be an integer atom count (got "${countStr}").`);
  }
  const count = parseInt(countStr, 10);
  if (count <= 0 || count > MAX_STRUCTURE_ATOMS) {
    throw new Error(`.xyz atom count (${count}) must be between 1 and ${MAX_STRUCTURE_ATOMS}.`);
  }

  const atomStart = start + 2;
  const rawAtoms: ParsedAtom[] = [];
  for (let i = 0; i < count; i++) {
    const line = allLines[atomStart + i];
    if (line === undefined) {
      throw new Error(`Truncated .xyz file: declared ${count} atoms but only ${i} found.`);
    }
    const parts = line.trim().split(/\s+/);
    if (parts.length < 4) {
      throw new Error(`Malformed .xyz atom line #${i + 1}: expected Element X Y Z.`);
    }
    const el = normalizeElementSymbol(parts[0]);
    const x = Number(parts[1]);
    const y = Number(parts[2]);
    const z = Number(parts[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new Error(`Non-numeric .xyz coordinates at atom #${i + 1}.`);
    }
    rawAtoms.push({ index: rawAtoms.length, element: el, x, y, z });
  }

  const atoms = centerAtoms(rawAtoms);
  const bonds: ParsedBond[] = [];
  for (let i = 0; i < atoms.length; i++) {
    const rA = getElementStyle(atoms[i].element).covalentRadius;
    if (rA === null) continue;
    for (let j = i + 1; j < atoms.length; j++) {
      const rB = getElementStyle(atoms[j].element).covalentRadius;
      if (rB === null) continue;
      const d = Math.hypot(
        atoms[i].x - atoms[j].x,
        atoms[i].y - atoms[j].y,
        atoms[i].z - atoms[j].z
      );
      if (d > 0.4 && d <= (rA + rB) * 1.24) {
        bonds.push({ from: i, to: j, order: 1 });
      }
    }
  }

  return {
    name,
    formula: deriveFormula(atoms),
    source: 'file',
    dimension: 3,
    bondsInferred: true,
    formulaFromExplicitAtoms: true,
    atoms,
    bonds
  };
}

export function looksLikeSmiles(q: string): boolean {
  if (/\s/.test(q) || q.length < 2) return false;
  if (/[=()[\]#@\\/]/.test(q)) return true;
  if (/^[a-z0-9]+$/.test(q) && /\d/.test(q) && /[cnos]/.test(q)) return true;
  if (/^(?:Cl|Br|[CNOSPFI])+$/.test(q) && q.includes('C') && q.length >= 2) return true;
  return false;
}

interface CandidateRequest {
  kind: 'cid' | 'name' | 'smiles';
  value: string;
  usePost: boolean;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  callerSignal?: AbortSignal,
  timeoutMs = PUBCHEM_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (callerSignal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (timedOut) {
      throw new LookupError('timeout');
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new LookupError('network');
  } finally {
    globalThis.clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}

async function requestSdf(
  cand: CandidateRequest,
  dim: 2 | 3,
  signal?: AbortSignal
): Promise<Response> {
  const suffix = dim === 3 ? '/SDF?record_type=3d' : '/SDF';
  if (cand.kind === 'smiles' && cand.usePost) {
    return fetchWithTimeout(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles${suffix}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `smiles=${encodeURIComponent(cand.value)}`
      },
      signal
    );
  }
  const encoded = encodeURIComponent(cand.value);
  return fetchWithTimeout(
    `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${cand.kind}/${encoded}${suffix}`,
    { method: 'GET' },
    signal
  );
}

/**
 * Fetches optional molecular weight, IUPAC name, and CID asynchronously so structure display is never delayed.
 */
export async function fetchPubChemMetadata(
  cand: { kind: 'cid' | 'name' | 'smiles'; value: string; usePost: boolean },
  signal?: AbortSignal
): Promise<{ cid?: number; molecularWeight?: string; iupacName?: string } | null> {
  const propPath = '/property/MolecularFormula,MolecularWeight,IUPACName/JSON';
  try {
    const res =
      cand.kind === 'smiles' && cand.usePost
        ? await fetchWithTimeout(
            `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles${propPath}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: `smiles=${encodeURIComponent(cand.value)}`
            },
            signal
          )
        : await fetchWithTimeout(
            `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${cand.kind}/${encodeURIComponent(cand.value)}${propPath}`,
            { method: 'GET' },
            signal
          );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      PropertyTable?: {
        Properties?: Array<{
          CID?: number;
          MolecularWeight?: string | number;
          IUPACName?: string;
        }>;
      };
    };
    const props = json.PropertyTable?.Properties?.[0];
    if (!props) return null;
    return {
      cid: props.CID,
      molecularWeight:
        props.MolecularWeight !== undefined
          ? `${Number(props.MolecularWeight).toFixed(2)} g/mol`
          : undefined,
      iupacName: props.IUPACName
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return null;
  }
}

/**
 * Fetches a 3D conformer (or honest 2D fallback flagged with dimension = 2) from PubChem PUG REST
 * with explicit HTTP error classification (429 / 5xx / 404 / 400 / timeout / network), POST SMILES,
 * and AbortSignal support.
 */
export async function fetchMoleculeFromPubChem(
  rawQuery: string,
  mode: QueryMode = 'auto',
  signal?: AbortSignal
): Promise<ParsedMolecule> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    throw new LookupError('invalid-query');
  }
  const query = mode === 'smiles' || mode === 'cid' ? trimmed : normalizeChemQuery(trimmed);
  const needsPostSmiles = (s: string) => /[#/?%\\+]/.test(s);

  const candidates: CandidateRequest[] = [];
  if (mode === 'cid') {
    if (!/^\d+$/.test(query)) {
      throw new LookupError('invalid-query');
    }
    candidates.push({ kind: 'cid', value: query, usePost: false });
  } else if (mode === 'smiles') {
    candidates.push({ kind: 'smiles', value: query, usePost: needsPostSmiles(query) });
  } else if (mode === 'name') {
    candidates.push({ kind: 'name', value: query, usePost: false });
  } else {
    const isCid = /^\d+$/.test(query);
    const isSmiles = !isCid && looksLikeSmiles(query);
    if (isCid) {
      candidates.push({ kind: 'cid', value: query, usePost: false });
    } else if (isSmiles) {
      candidates.push({ kind: 'smiles', value: query, usePost: needsPostSmiles(query) });
      candidates.push({ kind: 'name', value: query, usePost: false });
    } else {
      candidates.push({ kind: 'name', value: query, usePost: false });
      candidates.push({ kind: 'smiles', value: query, usePost: needsPostSmiles(query) });
    }
  }

  let sawBadRequest = false;
  let sawNotFound = false;

  for (const cand of candidates) {
    const res3d = await requestSdf(cand, 3, signal);
    if (res3d.status === 429) throw new LookupError('rate-limited', 429);
    if (res3d.status >= 500) throw new LookupError('service-unavailable', res3d.status);

    let matchedText: string | null = null;
    let matchedDim: 2 | 3 = 3;

    if (res3d.ok) {
      matchedText = await res3d.text();
      matchedDim = 3;
    } else if (res3d.status === 404) {
      // Only fall back to 2D on the SAME candidate identity when 3D conformer is 404
      const res2d = await requestSdf(cand, 2, signal);
      if (res2d.status === 429) throw new LookupError('rate-limited', 429);
      if (res2d.status >= 500) throw new LookupError('service-unavailable', res2d.status);
      if (res2d.ok) {
        matchedText = await res2d.text();
        matchedDim = 2;
      } else if (res2d.status === 404) {
        sawNotFound = true;
      } else if (res2d.status === 400) {
        sawBadRequest = true;
      } else {
        throw new LookupError('service-unavailable', res2d.status);
      }
    } else if (res3d.status === 400) {
      sawBadRequest = true;
    } else {
      throw new LookupError('service-unavailable', res3d.status);
    }

    if (matchedText !== null) {
      let parsed: ParsedMolecule;
      try {
        parsed = parseSdfV2000(matchedText, trimmed, 'pubchem', matchedDim);
      } catch {
        throw new LookupError('invalid-response');
      }
      // Preserve known PubChem CID independently of optional metadata (from CID request or SDF line 1)
      if (cand.kind === 'cid' && /^\d+$/.test(cand.value)) {
        parsed.cid = Number(cand.value);
      } else {
        const headerCid = matchedText.replace(/\r\n/g, '\n').split('\n')[0]?.trim() ?? '';
        if (/^\d+$/.test(headerCid) && Number(headerCid) > 0) {
          parsed.cid = Number(headerCid);
        }
      }
      // Best-effort metadata fetch (never fails a valid structure or strips known CID)
      const meta = await fetchPubChemMetadata(cand, signal);
      if (meta) {
        if (meta.cid !== undefined) parsed.cid = meta.cid;
        if (meta.molecularWeight) parsed.molecularWeight = meta.molecularWeight;
        if (meta.iupacName) parsed.iupacName = meta.iupacName;
      }
      return parsed;
    }
  }

  if (sawNotFound) throw new LookupError('not-found', 404);
  if (sawBadRequest) throw new LookupError('invalid-query', 400);
  throw new LookupError('not-found', 404);
}

/**
 * Exact 3D staggered Ethanol (C2H5OH) built-in fallback for instant offline rendering.
 */
export const BUILTIN_ETHANOL: ParsedMolecule = parseSdfV2000(
  `Ethanol
  Stereon         3D

  9  8  0  0  0  0  0  0  0  0999 V2000
   -1.1860   -0.2280    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    0.2250    0.3400    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    1.1580   -0.7370    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
   -1.9130    0.5880    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
   -1.3510   -0.8480    0.8880 H   0  0  0  0  0  0  0  0  0  0  0  0
   -1.3510   -0.8480   -0.8880 H   0  0  0  0  0  0  0  0  0  0  0  0
    0.3910    0.9610    0.8880 H   0  0  0  0  0  0  0  0  0  0  0  0
    0.3910    0.9610   -0.8880 H   0  0  0  0  0  0  0  0  0  0  0  0
    2.0410   -0.3480    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  1  0  0  0  0
  2  3  1  0  0  0  0
  1  4  1  0  0  0  0
  1  5  1  0  0  0  0
  1  6  1  0  0  0  0
  2  7  1  0  0  0  0
  2  8  1  0  0  0  0
  3  9  1  0  0  0  0
M  END`,
  'Ethanol',
  'builtin',
  3
);
BUILTIN_ETHANOL.molecularWeight = '46.07 g/mol';
BUILTIN_ETHANOL.iupacName = 'ethanol';
BUILTIN_ETHANOL.cid = 702;
