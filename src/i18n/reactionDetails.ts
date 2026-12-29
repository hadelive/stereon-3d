import type { ReactionLocaleText } from './index';

export type EnglishReactionExtras = Pick<
  ReactionLocaleText,
  'equation' | 'stageDetails' | 'orbitalDescriptions' | 'energyLabels' | 'reference'
>;

/**
 * Full English instructional copy (stages, orbitals, equations, references) for all curated
 * non-SN2 mechanisms so English mode contains zero Vietnamese scientific copy leaks.
 */
export const ENGLISH_REACTION_DETAILS: Record<string, EnglishReactionExtras> = {
  'e2-antiperiplanar': {
    equation: 'HO⁻ + 2-bromobutane → (E)-but-2-ene + H₂O + Br⁻',
    stageDetails: [
      {
        hybridization: 'sp³ Cα & Cβ · 180° anti-periplanar conformer',
        stereochemistry: 'Hβ and Br sit opposite across the C2–C3 bond (dihedral = 180.0°)',
        explanation:
          'Anti-periplanar alignment places the σ(C–H) bonding orbital strictly parallel to the backside lobe of σ*(C–Br), minimizing activation energy.'
      },
      {
        hybridization: 'Partial sp² rehybridization at both C2 and C3',
        stereochemistry: 'Concerted proton transfer, π-bond formation, and Br⁻ departure',
        explanation:
          'As HO⁻ abstracts Hβ, electron density flows directly into σ*(C–Br), expelling Br⁻ while the two methyl groups flatten into the trans (E) geometry.'
      },
      {
        hybridization: 'Planar sp² alkene (C=C = 1.34 Å) + bent H₂O (104.5°)',
        stereochemistry: '(E)-but-2-ene + H₂O + Br⁻',
        explanation:
          'Stereospecific elimination fixes the (E)-alkene directly from the anti-periplanar reactant conformer.'
      }
    ],
    orbitalDescriptions: {
      orb_e2_sigma_ch: 'Electron density in σ(Cβ–Hβ) donates into the parallel rear lobe of σ*(Cα–Br).',
      orb_e2_sigma_star_cbr: 'The backside lobe of σ*(Cα–Br) accepts electrons, weakening C–Br while forming the new π bond.'
    },
    energyLabels: {
      reactantLabel: 'HO⁻ + R–Br',
      tsLabel: '[HO···H···C=C···Br]‡',
      productLabel: '(E)-Alkene + H₂O + Br⁻'
    },
    reference: {
      domain: 'Organic Mechanisms · Bimolecular Elimination',
      principle: 'Stereospecific 180° anti-periplanar E2 elimination (σ → σ*)',
      bondTheoryNote:
        'Simultaneous C–H cleavage, C=C π formation, and C–Br departure require coplanar 180° alignment for maximal σ(C–H) → σ*(C–Br) hyperconjugative overlap.'
    }
  },
  'diels-alder-endo': {
    equation: '1,3-butadiene + acrolein → endo-cyclohex-3-ene-1-carbaldehyde',
    stageDetails: [
      {
        hybridization: 's-cis diene (4π) + conjugated dienophile (2π)',
        stereochemistry: 'Endo approach tucks –CHO beneath C2–C3 of the diene',
        explanation:
          'The diene adopts the s-cis conformation while the electron-withdrawing –CHO group sits underneath the diene π system for secondary orbital overlap.'
      },
      {
        hybridization: 'Pericyclic 6-electron aromatic transition state ‡',
        stereochemistry: 'Two σ bonds form synchronously as the C2=C3 double bond develops',
        explanation:
          'All bond-order reorganizations occur in a single concerted step without a carbocation or radical intermediate.'
      },
      {
        hybridization: 'Four new sp³ tetrahedral carbons (C–C ≈ 1.55 Å) + C2=C3 double bond',
        stereochemistry: 'endo-cyclohex-3-ene-1-carbaldehyde (syn addition preserved)',
        explanation:
          'Both new σ bonds form on the same face of the alkene, locking the endo stereochemistry.'
      }
    ],
    orbitalDescriptions: {
      orb_da_homo_diene: 'Diene HOMO (ψ₂) has matching terminal orbital phases with the dienophile LUMO (π*).',
      orb_da_lumo_dienophile: 'Acrolein LUMO (π*) extends onto –CHO, creating constructive secondary overlap in the endo orientation.'
    },
    energyLabels: {
      reactantLabel: 'Diene + Dienophile',
      tsLabel: '[4+2] Cyclic TS ‡',
      productLabel: 'Endo Adduct'
    },
    reference: {
      domain: 'Pericyclic Chemistry · [4+2] Cycloaddition',
      principle: 'Woodward–Hoffmann thermally allowed [4πs + 2πs] & Endo rule',
      bondTheoryNote:
        'Suprafacial overlap of diene HOMO (ψ₂) with dienophile LUMO (π*) is symmetry-allowed; secondary orbital interaction stabilizes the kinetic endo TS.'
    }
  },
  'carbonyl-burgi-dunitz': {
    equation: 'CH₃⁻ + (S)-2-chloropropanal → (2S,3S)-3-chlorobutan-2-olate (syn Felkin–Anh)',
    stageDetails: [
      {
        hybridization: 'Trigonal-planar sp² carbonyl C1 + tetrahedral (3S) α-carbon',
        stereochemistry: 'Cα–Cl sits perpendicular (90°) to C=O; CH₃⁻ approaches past small α-H',
        explanation:
          'Placing the electronegative Cl perpendicular to C=O maximizes σ*(C–Cl)–π*(C=O) stabilization while exposing the least hindered path past H.'
      },
      {
        hybridization: 'Pyramidalizing carbonyl C1 along the ~107° Bürgi–Dunitz angle',
        stereochemistry: 'C1–O lengthens as C_nu···C1 forms opposite the Cα–Cl bond',
        explanation:
          'Approaching at ~107° avoids lone-pair repulsion on oxygen while maximizing overlap with the larger carbon lobe of π*(C=O).'
      },
      {
        hybridization: 'Tetrahedral sp³ alkoxide C2 (109.5°)',
        stereochemistry: 'Major syn diastereomer: (2S,3S)-3-chlorobutan-2-olate',
        explanation:
          'Nucleophilic addition establishes a new (2S) stereocenter selectively controlled by the adjacent (3S) α-center.'
      }
    ],
    orbitalDescriptions: {
      orb_bd_homo: 'Methyl carbanion HOMO approaches at ~107° into the electrophilic carbon lobe of π*(C=O).',
      orb_bd_lumo_pi_star: 'Carbonyl LUMO π*(C=O) is polarized toward carbon and tilted away from oxygen lone pairs.'
    },
    energyLabels: {
      reactantLabel: 'CH₃⁻ + Aldehyde',
      tsLabel: '107° Felkin–Anh TS ‡',
      productLabel: '(2S,3S)-Alkoxide'
    },
    reference: {
      domain: 'Carbonyl Stereochemistry · 1,2-Asymmetric Induction',
      principle: '107° Bürgi–Dunitz trajectory & Felkin–Anh stereocontrol',
      bondTheoryNote:
        'Polar Felkin–Anh alignment places the lowest-energy σ*(C–Cl) bond perpendicular to C=O so nucleophilic attack over the smallest α-H yields the major syn diastereomer.'
    }
  },
  'aldol-zimmerman-traxler': {
    equation: '(Z)-Li-enolate + RCHO → syn-aldol Li-chelate',
    stageDetails: [
      {
        hybridization: 'Li⁺ coordinates both enolate and aldehyde oxygens',
        stereochemistry: 'Aldehyde R group sits equatorial to minimize 1,3-diaxial repulsion',
        explanation:
          'Lithium chelation organizes both reactants into a rigid six-membered chair array before C–C bond formation.'
      },
      {
        hybridization: 'Six-membered Zimmerman–Traxler chair transition state ‡',
        stereochemistry: 'Enolate C=C cleaves into C=O (1.22 Å) as the new C–C σ bond closes',
        explanation:
          'Because the aldehyde substituent occupies the equatorial position, the (Z)-enolate methyl sits directly syn to the developing alkoxide.'
      },
      {
        hybridization: 'sp³ β-hydroxy-ketone lithium alkoxide chelate',
        stereochemistry: 'syn-Aldol diastereomer (protonated upon aqueous workup)',
        explanation:
          'Chair-state geometry translates enolate (Z)/(E) geometry cleanly into syn/anti aldol stereochemistry.'
      }
    ],
    orbitalDescriptions: {
      orb_zt_homo: 'Enolate π HOMO at Cα donates into the coordinated aldehyde π*(C=O).',
      orb_zt_lumo: 'Li⁺ Lewis-acid coordination lowers the aldehyde π*(C=O) LUMO energy.'
    },
    energyLabels: {
      reactantLabel: '(Z)-Enolate + RCHO',
      tsLabel: 'Chair ZT TS ‡',
      productLabel: 'syn Li-Chelate'
    },
    reference: {
      domain: 'Stereoselective C–C Bond Formation · Aldol',
      principle: 'Zimmerman–Traxler 6-membered chair transition state',
      bondTheoryNote:
        'Minimizing 1,3-diaxial clash places the aldehyde R group equatorial, mapping (Z)-enolates selectively to syn-aldol products.'
    }
  },
  'pt-square-planar': {
    equation: '[PtCl₃(NH₃)]⁻ + NH₃ → cis-[PtCl₂(NH₃)₂] (Cisplatin) + Cl⁻',
    stageDetails: [
      {
        hybridization: 'd⁸ square-planar Pt(II) complex (90° cis, 180° trans)',
        stereochemistry: 'Cl trans to Cl is labilized by the stronger trans effect of Cl⁻ vs NH₃',
        explanation:
          'Incoming NH₃ approaches the open axial face of the 16-electron square-planar Pt(II) center.'
      },
      {
        hybridization: '18-electron 5-coordinate trigonal-bipyramidal (TBP) TS ‡',
        stereochemistry: 'Entering NH₃, leaving Cl, and trans-directing Cl share the 120° equatorial plane',
        explanation:
          'The trans-effect ligand stabilizes the equatorial plane of the TBP intermediate, lowering the barrier for displacing the Cl trans to Cl.'
      },
      {
        hybridization: 'Square-planar cis-[PtCl₂(NH₃)₂] + Cl⁻',
        stereochemistry: 'Cisplatin isomer (two NH₃ cis, two Cl cis)',
        explanation:
          'Axial spectators stay fixed while the equatorial leaving Cl departs, giving high cis selectivity.'
      }
    ],
    orbitalDescriptions: {
      orb_pt_acc: 'Empty Pt(II) 6pz axial orbital enables associative 5-coordinate ligand substitution.',
      orb_nh3_lp: 'Incoming NH₃ lone pair donates into the empty Pt 6pz orbital perpendicular to the square plane.'
    },
    energyLabels: {
      reactantLabel: '[PtCl₃(NH₃)]⁻ + NH₃',
      tsLabel: '5-Coord TBP TS ‡',
      productLabel: 'Cisplatin + Cl⁻'
    },
    reference: {
      domain: 'Inorganic Coordination Chemistry · d⁸ Pt(II)',
      principle: 'Associative 5-coordinate TBP substitution & Trans Effect',
      bondTheoryNote:
        'Square-planar Pt(II) substitutes associatively via a trigonal-bipyramidal transition state where Cl⁻ (stronger trans director than NH₃) labilizes the trans Cl ligand.'
    }
  }
};
