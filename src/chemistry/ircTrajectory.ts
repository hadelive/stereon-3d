import { AtomSpec, BondSpec, ElementSymbol, ReactionMechanism, Vec3 } from './types';
import { getElementStyle } from './parsers';
import { clamp, lerpVec3 } from './math';

interface ParsedEnergyToken {
  value: number;
  unit: 'hartree' | 'kj' | 'kcal' | 'ev' | 'unknown';
}

interface IrcFrame {
  energy?: ParsedEnergyToken;
  coords: Vec3[];
}

const MAX_FRAMES = 500;
const MAX_ATOMS = 500;

const VALID_ELEMENT_RE = /^[A-Z][a-z]?$/;

function normalizeElementSymbol(raw: string): ElementSymbol {
  const clean = raw.trim();
  const norm = clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
  if (!VALID_ELEMENT_RE.test(norm)) {
    throw new Error(`Ký hiệu nguyên tố không hợp lệ trong .xyz: "${raw}".`);
  }
  return norm;
}

function detectUnit(text: string): ParsedEnergyToken['unit'] {
  const lower = text.toLowerCase();
  if (/\b(?:kj\/mol|kj)\b/.test(lower)) return 'kj';
  if (/\b(?:kcal\/mol|kcal)\b/.test(lower)) return 'kcal';
  if (/\bev\b/.test(lower)) return 'ev';
  if (/\b(?:eh|hartree|au|a\.u\.)\b/.test(lower)) return 'hartree';
  return 'unknown';
}

/**
 * Parses an energy value & unit from an XYZ comment line.
 * Supports xTB ("energy: -12.345"), ORCA ("E -7.40", "Coordinates from ORCA-job ... E -7.40"),
 * Gaussian ("SCF Done: ... = -93.12"), explicit units ("12.5 kJ/mol"), or a standalone float.
 */
export function parseEnergyFromComment(line: string): ParsedEnergyToken | undefined {
  const trimmed = line.trim();
  if (!trimmed) return undefined;

  const unit = detectUnit(trimmed);

  // Labeled with = or :  (e.g. "Energy = -93.42850", "energy: -12.345", "SCF Done: E(RB3LYP) = -93.4")
  const labeled = trimmed.match(/(?:energy|scf(?:\s+done)?(?:\s*[:=]\s*e\([^)]+\))?|(?:\b)e)\s*[:=]\s*([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)/i);
  if (labeled) {
    const val = Number(labeled[1]);
    if (Number.isFinite(val)) return { value: val, unit };
  }

  // ORCA standalone "E <number>" without "=" (e.g. "Coordinates from ORCA-job ... E -7.400000")
  const orcaE = trimmed.match(/(?:^|\s)E\s+([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)(?:\s|$)/);
  if (orcaE) {
    const val = Number(orcaE[1]);
    if (Number.isFinite(val)) return { value: val, unit: unit === 'unknown' ? 'hartree' : unit };
  }

  // Bare number with explicit unit (e.g. "0 kJ/mol", "1 eV", "-93.4285 Eh")
  const bareWithUnit = trimmed.match(/^([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s*(kJ\/mol|kJ|kcal\/mol|kcal|eV|Eh|Hartree|au|a\.u\.)$/i);
  if (bareWithUnit) {
    const val = Number(bareWithUnit[1]);
    if (Number.isFinite(val)) return { value: val, unit: detectUnit(bareWithUnit[2]) };
  }

  // Bare decimal float ONLY (e.g. "-93.4285") — never mistake bare integer frame indices ("0", "1", "2") for energies!
  const bareFloat = trimmed.match(/^([-+]?\d+\.\d+(?:[eE][-+]?\d+)?)$/);
  if (bareFloat) {
    const val = Number(bareFloat[1]);
    if (Number.isFinite(val)) return { value: val, unit: 'unknown' };
  }

  return undefined;
}

/**
 * Parses a multi-frame quantum chemistry IRC / NEB trajectory (.xyz) exported from
 * xTB, ORCA, Gaussian, or Psi4 into a validated Stereon ReactionMechanism.
 *
 * Scientific integrity rules:
 * - Never invents synthetic energies when energy data is missing or incomplete.
 * - Preserves all real element symbols (never converts Pt/Fe/Na/B/Si to Carbon).
 * - Rejects malformed numbers, truncated frames, mismatched atom counts, or reordered elements.
 * - Preserves exact frame energies so narrow peaks are never skipped in EnergyDiagram.
 */
export function parseMultiFrameXyzTrajectory(
  xyzText: string,
  title: string
): ReactionMechanism {
  const rawLines = xyzText.replace(/\r\n/g, '\n').split('\n');
  const frames: IrcFrame[] = [];
  let elements: ElementSymbol[] = [];

  let i = 0;
  let frameIndex = 0;
  while (i < rawLines.length) {
    const trimmed = rawLines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }
    if (!/^\d+$/.test(trimmed)) {
      throw new Error(`Dòng ${i + 1}: cần số nguyên dương chỉ số lượng nguyên tử (nhận được "${trimmed}").`);
    }
    const nAtoms = parseInt(trimmed, 10);
    if (nAtoms <= 0 || nAtoms > MAX_ATOMS) {
      throw new Error(`Khung ${frameIndex + 1}: số nguyên tử (${nAtoms}) phải nằm trong khoảng 1–${MAX_ATOMS}.`);
    }
    if (i + 1 + nAtoms >= rawLines.length + 1) {
      throw new Error(`Khung ${frameIndex + 1}: thiếu dòng tọa độ (cần ${nAtoms} nguyên tử).`);
    }
    if (frames.length >= MAX_FRAMES) {
      throw new Error(`Tệp .xyz vượt quá giới hạn ${MAX_FRAMES} khung hình.`);
    }

    const comment = rawLines[i + 1] ?? '';
    const energy = parseEnergyFromComment(comment);
    const coords: Vec3[] = [];
    const frameEls: ElementSymbol[] = [];

    for (let k = 0; k < nAtoms; k++) {
      const lineIdx = i + 2 + k;
      const lineStr = rawLines[lineIdx];
      if (lineStr === undefined) {
        throw new Error(`Khung ${frameIndex + 1}: tệp bị cắt ngắn tại nguyên tử thứ ${k + 1}.`);
      }
      const parts = lineStr.trim().split(/\s+/);
      if (parts.length < 4) {
        throw new Error(`Khung ${frameIndex + 1}, dòng ${lineIdx + 1}: cần đủ 4 cột (Nguyên tố X Y Z).`);
      }
      const sym = normalizeElementSymbol(parts[0]);
      const x = Number(parts[1]);
      const y = Number(parts[2]);
      const z = Number(parts[3]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        throw new Error(`Khung ${frameIndex + 1}, dòng ${lineIdx + 1}: tọa độ không phải số hợp lệ.`);
      }
      frameEls.push(sym);
      coords.push([x, y, z]);
    }

    if (elements.length === 0) {
      elements = frameEls;
    } else {
      if (frameEls.length !== elements.length) {
        throw new Error(
          `Khung ${frameIndex + 1}: số nguyên tử (${frameEls.length}) không khớp khung đầu (${elements.length}).`
        );
      }
      for (let k = 0; k < elements.length; k++) {
        if (frameEls[k] !== elements[k]) {
          throw new Error(
            `Khung ${frameIndex + 1}: thứ tự nguyên tố khác khung đầu tại nguyên tử #${k + 1} (${frameEls[k]} ≠ ${elements[k]}).`
          );
        }
      }
    }

    frames.push({ energy, coords });
    frameIndex++;
    i += 2 + nAtoms;
  }

  if (frames.length < 2) {
    throw new Error('File .xyz cần ít nhất 2 khung hình (multi-frame IRC/NEB) để mô phỏng quỹ đạo.');
  }

  // Center every frame using the mid-trajectory centroid so the molecule stays grounded smoothly
  const midFrame = frames[Math.floor(frames.length / 2)];
  const centroid: Vec3 = [0, 0, 0];
  for (const p of midFrame.coords) {
    centroid[0] += p[0];
    centroid[1] += p[1];
    centroid[2] += p[2];
  }
  centroid[0] /= elements.length;
  centroid[1] /= elements.length;
  centroid[2] /= elements.length;

  for (const fr of frames) {
    for (let a = 0; a < fr.coords.length; a++) {
      fr.coords[a] = [
        fr.coords[a][0] - centroid[0],
        fr.coords[a][1] - centroid[1],
        fr.coords[a][2] - centroid[2]
      ];
    }
  }

  const sampleAtom = (atomIdx: number, t: number): Vec3 => {
    const f = clamp(t, 0, 1) * (frames.length - 1);
    const lo = Math.floor(f);
    const hi = Math.min(frames.length - 1, lo + 1);
    const frac = f - lo;
    return lerpVec3(frames[lo].coords[atomIdx], frames[hi].coords[atomIdx], frac);
  };

  // Strict per-frame energy handling: NEVER fabricate synthetic bell curves or mis-scale mixed units
  const allHaveTokens = frames.every((fr) => fr.energy !== undefined);
  const hasExplicitUnits = frames.some((fr) => fr.energy && fr.energy.unit !== 'unknown');
  const hasUnknownUnits = frames.some((fr) => fr.energy && fr.energy.unit === 'unknown');
  // Reject mixed explicit + unknown units rather than silently guessing
  const hasCompleteEnergies = allHaveTokens && !(hasExplicitUnits && hasUnknownUnits);

  let relEnergies: number[] = [];
  let peakIdx = Math.floor(frames.length / 2);
  let hasInteriorPeak = false;
  let ea = 0;
  let deltaE = 0;

  const unitFactor = (u: ParsedEnergyToken['unit']): number => {
    if (u === 'hartree') return 2625.5;
    if (u === 'kcal') return 4.184;
    if (u === 'ev') return 96.485;
    return 1;
  };

  if (hasCompleteEnergies) {
    let kjVals: number[];
    if (hasExplicitUnits) {
      // Convert EACH frame using its own declared unit (handles e.g. "0 kJ/mol, 1 eV, 0 kJ/mol" accurately!)
      kjVals = frames.map((fr) => fr.energy!.value * unitFactor(fr.energy!.unit));
    } else {
      const rawVals = frames.map((fr) => fr.energy!.value);
      const rawDiffs = rawVals.map((v) => v - rawVals[0]);
      const allNegativeQuantum = rawVals.every((v) => v < -1.0);
      const maxAbsDiff = Math.max(...rawDiffs.map(Math.abs));
      const scale = allNegativeQuantum && maxAbsDiff < 2.0 ? 2625.5 : 1;
      kjVals = rawVals.map((v) => v * scale);
    }

    const e0 = kjVals[0];
    relEnergies = kjVals.map((v) => v - e0);

    peakIdx = 0;
    for (let idx = 1; idx < relEnergies.length; idx++) {
      if (relEnergies[idx] > relEnergies[peakIdx]) peakIdx = idx;
    }
    hasInteriorPeak =
      peakIdx > 0 &&
      peakIdx < relEnergies.length - 1 &&
      relEnergies[peakIdx] > relEnergies[0] + 1e-3 &&
      relEnergies[peakIdx] > relEnergies[relEnergies.length - 1] + 1e-3;

    ea = hasInteriorPeak ? Math.round(relEnergies[peakIdx] * 10) / 10 : 0;
    deltaE = Math.round(relEnergies[relEnergies.length - 1] * 10) / 10;
  }

  const tsT = hasCompleteEnergies && hasInteriorPeak ? peakIdx / (frames.length - 1) : 0.5;
  const samplePoints = hasCompleteEnergies
    ? relEnergies.map((e, idx) => ({ t: idx / (frames.length - 1), e }))
    : undefined;

  const energyCurve = (t: number): number => {
    if (!hasCompleteEnergies || relEnergies.length === 0) return 0;
    const f = clamp(t, 0, 1) * (relEnergies.length - 1);
    const lo = Math.floor(f);
    const hi = Math.min(relEnergies.length - 1, lo + 1);
    const frac = f - lo;
    return relEnergies[lo] + (relEnergies[hi] - relEnergies[lo]) * frac;
  };

  const atoms: AtomSpec[] = elements.map((el, idx) => ({
    id: `a${idx}`,
    element: el,
    label: `${el}${idx + 1}`,
    pos: (t) => sampleAtom(idx, t)
  }));

  const bonds: BondSpec[] = [];
  const dynamicPairs: Array<{ i: number; j: number; change: number; d0: number; d1: number }> = [];

  for (let a = 0; a < elements.length; a++) {
    const rA = getElementStyle(elements[a]).covalentRadius;
    for (let b = a + 1; b < elements.length; b++) {
      const rB = getElementStyle(elements[b]).covalentRadius;
      const sumR = rA + rB;
      const distAt = (idx: number) => {
        const p1 = frames[idx].coords[a];
        const p2 = frames[idx].coords[b];
        return Math.hypot(p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]);
      };

      const d0 = distAt(0);
      const d1 = distAt(frames.length - 1);
      let minD = d0;
      for (let idx = 1; idx < frames.length; idx++) {
        const dd = distAt(idx);
        if (dd < minD) minD = dd;
      }
      if (minD > sumR * 1.48) continue;

      const delta = d1 - d0;
      const isForming = d0 > sumR * 1.32 && d1 <= sumR * 1.3;
      const isBreaking = d0 <= sumR * 1.3 && d1 > sumR * 1.32;
      const pairKey = [elements[a], elements[b]].sort().join('-');

      if (isForming || isBreaking || Math.abs(delta) > 0.35) {
        dynamicPairs.push({ i: a, j: b, change: Math.abs(delta), d0, d1 });
      }

      bonds.push({
        id: `irc_b_${a}_${b}`,
        from: `a${a}`,
        to: `a${b}`,
        kind: isForming ? 'forming' : isBreaking ? 'breaking' : 'covalent',
        order: (t) => {
          const p1 = sampleAtom(a, t);
          const p2 = sampleAtom(b, t);
          const d = Math.hypot(p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]);
          // Provisional multiple-bond hint for very short C-N / C-C / C-O bonds (e.g. HCN C≡N ~1.16 Å)
          if ((pairKey === 'C-N' || pairKey === 'C-C') && d <= 1.22) return 3;
          if ((pairKey === 'C-O' || pairKey === 'C-N' || pairKey === 'C-C') && d <= 1.36) return 2;
          if (d <= sumR * 1.24) return 1.0;
          if (d >= sumR * 1.85) return 0;
          return clamp(1 - (d - sumR * 1.24) / (sumR * 0.61), 0, 1);
        }
      });
    }
  }

  dynamicPairs.sort((a, b) => b.change - a.change);
  const readouts = dynamicPairs.slice(0, 3).map((dp, idx) => ({
    id: `irc_r_${idx}`,
    label: `d(${elements[dp.i]}${dp.i + 1}···${elements[dp.j]}${dp.j + 1})`,
    shortLabel: `${elements[dp.i]}${dp.i + 1}···${elements[dp.j]}${dp.j + 1}`,
    kind: 'distance' as const,
    atomIds: [`a${dp.i}`, `a${dp.j}`],
    highlightNote: `${dp.d0.toFixed(2)} Å → ${dp.d1.toFixed(2)} Å`,
    unit: 'Å' as const,
    showIn3D: idx < 2
  }));

  let maxR = 2.0;
  for (const fr of frames) {
    for (const p of fr.coords) {
      maxR = Math.max(maxR, Math.hypot(p[0], p[1], p[2]));
    }
  }
  const camDist = Math.max(6.2, maxR * 3.1);

  return {
    id: `irc-custom-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    index: 'XYZ',
    code: 'XYZ',
    shortTitle: title,
    vietnameseTitle: `${title} (Quỹ đạo .xyz · ${frames.length} khung)`,
    equation: `Multi-frame .xyz · ${elements.length} atoms · ${frames.length} frames`,
    category: 'Quỹ đạo .xyz',
    summary: hasCompleteEnergies
      ? `Quỹ đạo đọc trực tiếp từ tệp đa khung .xyz (${frames.length} khung tọa độ kèm năng lượng). Liên kết được ước lượng theo bán kính cộng hoá trị.`
      : `Quỹ đạo đọc trực tiếp từ tệp đa khung .xyz (${frames.length} khung tọa độ; không chứa dữ liệu năng lượng).`,
    keyInsight:
      'Mọi tọa độ nguyên tử được nội suy trực tiếp từ tệp .xyz người dùng tải lên; năng lượng chỉ hiển thị khi có mặt đầy đủ trong tệp gốc.',
    cameraPosition: [camDist * 0.25, camDist * 0.28, camDist],
    cameraTarget: [0, 0, 0],
    atoms,
    bonds,
    orbitals: [],
    readouts:
      readouts.length > 0
        ? readouts
        : elements.length >= 2
          ? [
              {
                id: 'irc_r_fallback',
                label: `d(${elements[0]}1–${elements[1]}2)`,
                shortLabel: `${elements[0]}1–${elements[1]}2`,
                kind: 'distance',
                atomIds: ['a0', 'a1'],
                highlightNote: 'Khoảng cách trực tiếp từ .xyz',
                unit: 'Å',
                showIn3D: true
              }
            ]
          : [],
    stages: [
      {
        t: 0,
        name: 'Khung đầu (Frame 1)',
        shortName: 'Frame 1',
        hybridization: `Frame 1 / ${frames.length}`,
        stereochemistry: 'Cấu trúc khung đầu từ tệp .xyz',
        explanation: 'Điểm xuất phát của quỹ đạo tọa độ (t = 0%).'
      },
      {
        t: tsT,
        name: hasInteriorPeak ? 'Đỉnh năng lượng ứng viên' : 'Khung giữa quỹ đạo',
        shortName: hasInteriorPeak ? 'Đỉnh ΔE' : 'Giữa',
        hybridization:
          hasCompleteEnergies && hasInteriorPeak
            ? `Frame ${peakIdx + 1} / ${frames.length} · ΔE max = ${ea >= 0 ? `+${ea}` : ea} kJ/mol`
            : `Frame ${Math.floor(frames.length / 2) + 1} / ${frames.length}`,
        stereochemistry: hasInteriorPeak
          ? 'Cực đại năng lượng dọc theo chuỗi khung .xyz (cần tần số ảo để xác nhận TS)'
          : 'Khung trung gian của chuỗi tọa độ .xyz (không có cực đại nội tại)',
        explanation: hasInteriorPeak
          ? 'Khung có năng lượng cao nhất dọc theo quỹ đạo đã nạp.'
          : 'Tệp .xyz không có cực đại năng lượng nội tại rõ rệt (hoặc không kèm dữ liệu năng lượng).'
      },
      {
        t: 1,
        name: `Khung cuối (Frame ${frames.length})`,
        shortName: `Frame ${frames.length}`,
        hybridization: hasCompleteEnergies
          ? `Frame ${frames.length} / ${frames.length} · ΔE = ${deltaE >= 0 ? `+${deltaE}` : deltaE} kJ/mol`
          : `Frame ${frames.length} / ${frames.length}`,
        stereochemistry: 'Cấu trúc khung cuối từ tệp .xyz',
        explanation: 'Điểm kết thúc của quỹ đạo tọa độ (t = 100%).'
      }
    ],
    energy: {
      curve: energyCurve,
      ea,
      deltaH: deltaE,
      tsT,
      hasData: hasCompleteEnergies,
      hasInteriorPeak,
      deltaLabel: 'ΔE',
      samplePoints,
      reactantLabel: 'Frame 1',
      tsLabel: hasInteriorPeak ? 'Đỉnh ΔE' : 'Mid',
      productLabel: `Frame ${frames.length}`
    },
    provenance: {
      origin: 'imported',
      labelVi: hasCompleteEnergies ? 'Quỹ đạo .xyz (kèm ΔE)' : 'Quỹ đạo .xyz (chỉ tọa độ)',
      labelEn: hasCompleteEnergies ? 'Imported .xyz (with ΔE)' : 'Imported .xyz (coords only)'
    },
    reference: {
      domain: 'Hoá Lượng tử · Quỹ đạo đa khung .xyz',
      principle: 'Nội suy tọa độ nguyên tử & năng lượng điện tử (ΔE)',
      bondTheoryNote:
        'Tương thích tệp đa khung .xyz từ GFN2-xTB, ORCA, Gaussian và Psi4. Liên kết được ước lượng hình học theo bán kính cộng hoá trị; để xác nhận trạng thái chuyển tiếp thật cần kiểm tra 1 tần số ảo từ file tính toán gốc.'
    }
  };
}

/**
 * Built-in illustrative 11-frame HCN <-> HNC 1,2-hydrogen shift trajectory sample
 * modeled after classic gas-phase isomerization energetics (~186 kJ/mol barrier, ΔE ≈ +60 kJ/mol).
 */
export const SAMPLE_HCN_HNC_XYZ = `3
Energy = -93.42850 Eh
C  -0.580   0.000   0.000
N   0.575   0.000   0.000
H  -1.645   0.000   0.000
3
Energy = -93.42210 Eh
C  -0.582  -0.025   0.000
N   0.578  -0.018   0.000
H  -1.570   0.380   0.000
3
Energy = -93.40680 Eh
C  -0.585  -0.055   0.000
N   0.582  -0.042   0.000
H  -1.365   0.785   0.000
3
Energy = -93.38450 Eh
C  -0.590  -0.088   0.000
N   0.588  -0.072   0.000
H  -1.010   1.095   0.000
3
Energy = -93.36420 Eh
C  -0.595  -0.115   0.000
N   0.595  -0.105   0.000
H  -0.540   1.245   0.000
3
Energy = -93.35740 Eh
C  -0.598  -0.128   0.000
N   0.598  -0.122   0.000
H  -0.020   1.265   0.000
3
Energy = -93.36290 Eh
C  -0.596  -0.118   0.000
N   0.596  -0.115   0.000
H   0.460   1.185   0.000
3
Energy = -93.37650 Eh
C  -0.592  -0.092   0.000
N   0.592  -0.090   0.000
H   0.920   0.985   0.000
3
Energy = -93.39120 Eh
C  -0.588  -0.058   0.000
N   0.588  -0.056   0.000
H   1.285   0.650   0.000
3
Energy = -93.40210 Eh
C  -0.585  -0.024   0.000
N   0.585  -0.022   0.000
H   1.515   0.265   0.000
3
Energy = -93.40560 Eh
C  -0.585   0.000   0.000
N   0.585   0.000   0.000
H   1.585   0.000   0.000
`;
