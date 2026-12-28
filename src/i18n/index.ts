export type Locale = 'vi' | 'en';

export interface UiStrings {
  appSubtitle: string;
  studioReactions: string;
  studioVsepr: string;
  studioCrystals: string;
  studioExplore: string;
  presentMode: string;
  exitPresent: string;
  drawTool: string;
  drawClear: string;
  drawHint: string;
  drawCanvasLabel: string;
  drawClearedNotice: string;
  dragNucleophileCue: string;
  sideViewAction: string;
  stericBlockedBadge: string;
  noSn2ActionNote: string;
  recoilLabel: string;
  tryAgainLabel: string;
  undoLabel: string;
  substrateLabel: string;
  copyLessonLink: string;
  lessonLinkCopied: string;
  localFileNotShareable: string;
  offlineReady: string;
  orbitals: string;
  vdwShell: string;
  labels: string;
  guides: string;
  autoRotate: string;
  resetView: string;
  cameraDefault: string;
  cameraNewman: string;
  cameraOrbital: string;
  forming: string;
  breaking: string;
  canvasWhisper: string;
  progress: string;
  playLabel: string;
  pauseLabel: string;
  resetStart: string;
  energyHeading: string;
  stageHeading: string;
  telemetryHeading: string;
  orbitalHeading: string;
  orbitalShown: string;
  orbitalHidden: string;
  phasePos: string;
  phaseNeg: string;
  theoryHeading: string;
  mechanism2dHeading: string;
  whatIfHeading: string;
  whatIfSn2Subtitle: string;
  sn2Primary: string;
  sn2Secondary: string;
  sn2Tertiary: string;
  sn2PrimaryNote: string;
  sn2SecondaryNote: string;
  sn2TertiaryNote: string;
  vseprTitle: string;
  vseprSubtitle: string;
  bondingPairs: string;
  lonePairs: string;
  presets: string;
  showLonePairs: string;
  showDipole: string;
  stericNumber: string;
  hybridization: string;
  electronGeometry: string;
  molecularGeometry: string;
  bondAngle: string;
  polarity: string;
  polar: string;
  nonpolar: string;
  crystalsTitle: string;
  crystalsSubtitle: string;
  explodeLabel: string;
  sliceLabel: string;
  supercellLabel: string;
  unitCellBox: string;
  countingHeading: string;
  coordinationNumber: string;
  formulaUnits: string;
  crystalNacl: string;
  crystalCscl: string;
  crystalDiamond: string;
  crystalFcc: string;
}

export const UI_STRINGS: Record<Locale, UiStrings> = {
  vi: {
    appSubtitle: 'Phòng thí nghiệm cấu trúc & phản ứng 3D',
    studioReactions: 'Phản ứng & Tổng hợp',
    studioVsepr: 'Hình học & Vô cơ',
    studioCrystals: 'Ô mạng tinh thể',
    studioExplore: 'Phân tử & Lập thể',
    presentMode: 'Bảng giảng',
    exitPresent: 'Thoát bảng giảng',
    drawTool: 'Bút vẽ',
    drawClear: 'Xoá nét',
    drawHint: 'Chế độ bút vẽ đang bật — vẽ mũi tên hoặc khoanh vùng trực tiếp lên 3D',
    drawCanvasLabel: 'Lớp bút vẽ chú thích trên mô hình 3D',
    drawClearedNotice: 'Đã xoá nét vẽ do khung hình 3D vừa thay đổi',
    dragNucleophileCue: 'Kéo tác nhân về phía C',
    sideViewAction: 'Góc nhìn bên',
    stericBlockedBadge: 'Bị cản trở lập thể',
    noSn2ActionNote: 'Không xảy ra phản ứng SN2',
    recoilLabel: 'Bật ngược',
    tryAgainLabel: 'Thử lại',
    undoLabel: 'Hoàn tác',
    substrateLabel: 'Cơ chất',
    copyLessonLink: 'Link bài giảng',
    lessonLinkCopied: 'Đã sao chép link bài giảng',
    localFileNotShareable: 'File cục bộ không tạo được link chia sẻ — hãy gửi kèm tệp gốc',
    offlineReady: 'Sẵn sàng ngoại tuyến',
    orbitals: 'Orbital',
    vdwShell: 'Vỏ vdW',
    labels: 'Nhãn',
    guides: 'Quỹ đạo',
    autoRotate: 'Xoay',
    resetView: 'Đặt lại',
    cameraDefault: 'Góc chuẩn',
    cameraNewman: 'Chiếu Newman',
    cameraOrbital: 'Mặt phẳng orbital',
    forming: 'Hình thành',
    breaking: 'Đứt gãy',
    canvasWhisper: 'Kéo để xoay 360°, cuộn để thu phóng, bấm nguyên tử để xem chi tiết',
    progress: 'Tiến trình',
    playLabel: 'Chạy mô phỏng',
    pauseLabel: 'Tạm dừng',
    resetStart: 'Về chất đầu',
    energyHeading: 'Giản đồ thế năng',
    stageHeading: 'Trạng thái cấu trúc',
    telemetryHeading: 'Đo đạc hình học 3D',
    orbitalHeading: 'Orbital biên HOMO / LUMO',
    orbitalShown: 'Đang hiện',
    orbitalHidden: 'Đang ẩn',
    phasePos: 'Pha dương (+)',
    phaseNeg: 'Pha âm (−)',
    theoryHeading: 'Bản chất liên kết & giáo trình',
    mechanism2dHeading: 'Sơ đồ 2D mũi tên cong đồng bộ',
    whatIfHeading: 'Thử nghiệm cản trở lập thể (What-If)',
    whatIfSn2Subtitle: 'Đổi bậc cơ chất để xem vỏ Van der Waals chặn lối tấn công 180° và đẩy hàng rào Ea lên cao:',
    sn2Primary: 'Bậc 0 · CH₃Br',
    sn2Secondary: 'Bậc 2 · 2-Br-butane',
    sn2Tertiary: 'Bậc 3 · t-BuBr (Khóa)',
    sn2PrimaryNote: 'Ba nguyên tử H nhỏ để trống hoàn toàn mặt sau → phản ứng cực nhanh (tốc độ tương đối ~1000×).',
    sn2SecondaryNote: 'Một nhóm CH₃ và một nhóm C₂H₅ gây án ngữ vừa phải → vẫn nghịch đảo Walden sạch nhưng chậm hơn.',
    sn2TertiaryNote: 'Ba nhóm CH₃ bít kín toàn bộ hành lang 180° vào σ*(C–Br) → năng lượng hoạt hoá tăng vọt (Ea ≈ 185 kJ/mol), SN2 bị khóa hoàn toàn!',
    vseprTitle: 'Hình học phân tử VSEPR & Lai hoá',
    vseprSubtitle: 'Thêm hoặc bớt cặp electron tự do để quan sát trực tiếp lực đẩy ép góc liên kết và sự thay đổi độ phân cực phân tử.',
    bondingPairs: 'Cặp e liên kết (X)',
    lonePairs: 'Cặp e tự do (E)',
    presets: 'Phân tử kinh điển',
    showLonePairs: 'Thùy cặp e tự do',
    showDipole: 'Vector lưỡng cực',
    stericNumber: 'Số nhóm electron (SN)',
    hybridization: 'Lai hoá tâm',
    electronGeometry: 'Hình học cặp electron',
    molecularGeometry: 'Hình học phân tử',
    bondAngle: 'Góc liên kết',
    polarity: 'Độ phân cực',
    polar: 'Phân cực (μ > 0)',
    nonpolar: 'Không phân cực (μ = 0)',
    crystalsTitle: 'Cấu trúc ô mạng tinh thể 3D',
    crystalsSubtitle: 'Nổ tách lớp, cắt lát mặt phẳng và đếm hạt theo quy tắc chia đều (đỉnh × 1/8, cạnh × 1/4, mặt × 1/2, tâm × 1).',
    explodeLabel: 'Nổ tách lớp',
    sliceLabel: 'Cắt lát theo chiều cao',
    supercellLabel: 'Mở rộng 2×2×2',
    unitCellBox: 'Khung ô mạng',
    countingHeading: 'Đếm hạt theo phương pháp chia đều',
    coordinationNumber: 'Số phối trí (CN)',
    formulaUnits: 'Số đơn vị công thức (Z)',
    crystalNacl: 'NaCl (Muối ăn)',
    crystalCscl: 'CsCl (Lập phương đơn giản 8:8)',
    crystalDiamond: 'Kim cương (sp³)',
    crystalFcc: 'Cu (Lập phương tâm diện)'
  },
  en: {
    appSubtitle: '3D Molecular Structure & Reaction Studio',
    studioReactions: 'Reactions & Pathways',
    studioVsepr: 'Geometry & Inorganic',
    studioCrystals: 'Crystal Lattices',
    studioExplore: 'Molecules & Chirality',
    presentMode: 'Classroom',
    exitPresent: 'Exit Classroom',
    drawTool: 'Annotate',
    drawClear: 'Clear Ink',
    drawHint: 'Annotation mode active — sketch curved arrows or callouts directly over the 3D scene',
    drawCanvasLabel: '3D scene annotation canvas',
    drawClearedNotice: 'Annotations cleared after the 3D view changed',
    dragNucleophileCue: 'Drag the nucleophile toward C',
    sideViewAction: 'Side view',
    stericBlockedBadge: 'Sterically blocked',
    noSn2ActionNote: 'No SN2 substitution',
    recoilLabel: 'Recoil',
    tryAgainLabel: 'Try again',
    undoLabel: 'Undo',
    substrateLabel: 'Substrate',
    copyLessonLink: 'Share link',
    lessonLinkCopied: 'Lesson link copied',
    localFileNotShareable: 'Local files stay on your device — share the file directly instead',
    offlineReady: 'Ready offline',
    orbitals: 'Orbitals',
    vdwShell: 'vdW Shell',
    labels: 'Labels',
    guides: 'Guides',
    autoRotate: 'Spin',
    resetView: 'Reset',
    cameraDefault: 'Studio View',
    cameraNewman: 'Newman View',
    cameraOrbital: 'Orbital Plane',
    forming: 'Forming',
    breaking: 'Breaking',
    canvasWhisper: 'Drag to orbit 360°, scroll to zoom, click any atom to inspect live bond lengths',
    progress: 'Coordinate',
    playLabel: 'Play reaction',
    pauseLabel: 'Pause reaction',
    resetStart: 'Reset to reactants',
    energyHeading: 'Potential Energy Profile',
    stageHeading: 'Structural State',
    telemetryHeading: 'Live 3D Geometry',
    orbitalHeading: 'Frontier Orbitals (HOMO / LUMO)',
    orbitalShown: 'Visible',
    orbitalHidden: 'Hidden',
    phasePos: 'Positive phase (+)',
    phaseNeg: 'Negative phase (−)',
    theoryHeading: 'Bonding Principle & Reference',
    mechanism2dHeading: 'Synchronized 2D Curved-Arrow View',
    whatIfHeading: 'Steric What-If Sandbox',
    whatIfSn2Subtitle: 'Swap substrate substitution to see van der Waals steric blocking of the 180° backside trajectory and its impact on Ea:',
    sn2Primary: 'Methyl · CH₃Br',
    sn2Secondary: '2° · 2-Bromobutane',
    sn2Tertiary: '3° · t-BuBr (Blocked)',
    sn2PrimaryNote: 'Three small hydrogens leave the backside σ*(C–Br) lobe completely open — ultra-fast backside attack.',
    sn2SecondaryNote: 'Moderate steric crowding from methyl and ethyl allows clean Walden inversion with an 88 kJ/mol barrier.',
    sn2TertiaryNote: 'Three methyl groups completely wall off the 180° corridor (toggle vdW Shell!), driving Ea to ~185 kJ/mol and shutting down SN2.',
    vseprTitle: 'VSEPR Geometry & Orbital Hybridization',
    vseprSubtitle: 'Adjust bonding and lone electron pairs to see lone-pair repulsion compress bond angles and shift molecular polarity in real time.',
    bondingPairs: 'Bonding pairs (X)',
    lonePairs: 'Lone pairs (E)',
    presets: 'Classic Molecules',
    showLonePairs: 'Lone-pair lobes',
    showDipole: 'Dipole arrow',
    stericNumber: 'Steric number (SN)',
    hybridization: 'Hybridization',
    electronGeometry: 'Electron geometry',
    molecularGeometry: 'Molecular geometry',
    bondAngle: 'Bond angle',
    polarity: 'Polarity',
    polar: 'Polar (μ > 0)',
    nonpolar: 'Nonpolar (μ = 0)',
    crystalsTitle: '3D Crystal Unit Cell & Packing Lab',
    crystalsSubtitle: 'Explode layers, slice planes, and verify stoichiometry with the unit-cell sharing rule (corner 1/8, edge 1/4, face 1/2, body 1).',
    explodeLabel: 'Explode layers',
    sliceLabel: 'Height slice',
    supercellLabel: '2×2×2 Supercell',
    unitCellBox: 'Unit cell frame',
    countingHeading: 'Unit-Cell Sharing Count',
    coordinationNumber: 'Coordination number',
    formulaUnits: 'Formula units (Z)',
    crystalNacl: 'NaCl (Rock Salt)',
    crystalCscl: 'CsCl (Primitive Cubic 8:8)',
    crystalDiamond: 'Diamond (sp³)',
    crystalFcc: 'Cu (FCC Closest Packing)'
  }
};

export interface ReactionStageCopy {
  hybridization: string;
  stereochemistry: string;
  explanation: string;
}

export interface ReactionLocaleText {
  shortTitle: string;
  title: string;
  category: string;
  equation?: string;
  summary: string;
  keyInsight: string;
  stageNames: [string, string, string];
  stageDetails?: ReactionStageCopy[];
  orbitalDescriptions?: Record<string, string>;
  energyLabels?: {
    reactantLabel: string;
    tsLabel: string;
    productLabel: string;
  };
  reference?: {
    domain: string;
    principle: string;
    bondTheoryNote: string;
  };
}

export const REACTION_TRANSLATIONS: Record<string, Record<Locale, ReactionLocaleText>> = {
  'sn2-walden': {
    vi: {
      shortTitle: 'SN2',
      title: 'Thế nucleophile SN2 và nghịch đảo Walden',
      category: 'Thế nucleophile',
      summary: 'Tác nhân nucleophile HO⁻ tấn công từ phía sau (180°) vào orbital phản liên kết σ*(C–Br), đẩy 3 nhóm thế lật ngược qua trạng thái chuyển tiếp lưỡng tháp tam giác sp².',
      keyInsight: 'Tấn công phía sau (backside attack) là bắt buộc vì thùy lớn của orbital LUMO σ*(C–Br) nằm đối diện liên kết C–Br, không bị mặt nút triệt tiêu.',
      stageNames: ['Chất đầu', 'TS ‡', 'Sản phẩm']
    },
    en: {
      shortTitle: 'SN2',
      title: 'SN2 Substitution & Walden Inversion',
      category: 'Nucleophilic Substitution',
      summary: 'Hydroxide attacks 180° opposite the C–Br bond into the σ*(C–Br) antibonding lobe, inverting all three substituents through a planar sp² transition state.',
      keyInsight: 'Backside attack is dictated by orbital symmetry: the large backside lobe of LUMO σ*(C–Br) overlaps constructively with the nucleophile lone pair without hitting a node.',
      stageNames: ['Reactants', 'TS ‡', 'Products']
    }
  },
  'e2-antiperiplanar': {
    vi: {
      shortTitle: 'E2',
      title: 'Tách lưỡng phân tử E2 đồng phẳng đối song',
      category: 'Phản ứng tách',
      summary: 'Base rút proton Hβ đồng thời cặp electron σ(C–H) đổ trực tiếp vào orbital σ*(C–Br) nằm đối song 180°, tạo nối đôi C=C phẳng trong một giai đoạn.',
      keyInsight: 'Góc nhị diện 180° (anti-periplanar) giữ σ(C–H) song song tối đa với σ*(C–Br), chuyển mượt thành hai orbital 2p song song của liên kết π.',
      stageNames: ['Cấu dạng 180°', 'TS ‡', '(E)-alkene']
    },
    en: {
      shortTitle: 'E2',
      title: 'E2 Concerted Anti-Periplanar Elimination',
      category: 'Elimination',
      summary: 'Base abstracts β-H as σ(C–H) electrons flow directly into the 180° anti-periplanar σ*(C–Br) orbital, forming planar (E)-but-2-ene in one concerted step.',
      keyInsight: 'The 180° dihedral aligns σ(C–H) parallel to the backside lobe of σ*(C–Br), morphing smoothly into the parallel 2p orbitals of the new π bond.',
      stageNames: ['180° Conformer', 'TS ‡', '(E)-Alkene']
    }
  },
  'diels-alder-endo': {
    vi: {
      shortTitle: 'Diels–Alder',
      title: 'Cộng đóng vòng Diels–Alder [4+2] và hướng Endo',
      category: 'Phản ứng đồng bộ vòng',
      summary: 'Phản ứng cộng đóng vòng đồng bộ [4πs + 2πs]: tạo đồng thời hai liên kết σ mới với nhóm –CHO nép vào trong (endo) nhờ tương tác orbital thứ cấp.',
      keyInsight: 'Ở hướng endo, orbital π* của nhóm hút electron –CHO nằm ngay dưới C2–C3 của diene, tạo tương tác orbital thứ cấp đồng pha hạ năng lượng TS.',
      stageNames: ['Tiếp cận endo', 'TS vòng ‡', 'Vòng 6 cạnh']
    },
    en: {
      shortTitle: 'Diels–Alder',
      title: 'Diels–Alder [4+2] Cycloaddition & Endo Rule',
      category: 'Pericyclic Reaction',
      summary: 'Thermally allowed concerted [4πs + 2πs] cycloaddition forming two σ bonds simultaneously, favoring the endo orientation via secondary orbital overlap.',
      keyInsight: 'Tucking the electron-withdrawing –CHO group underneath C2–C3 creates constructive secondary orbital overlap that lowers the kinetic transition-state barrier.',
      stageNames: ['Endo Approach', 'Cyclic TS ‡', 'Cyclohexene']
    }
  },
  'carbonyl-burgi-dunitz': {
    vi: {
      shortTitle: 'Carbonyl 107°',
      title: 'Cộng nucleophile vào Carbonyl theo góc 107° và Felkin–Anh',
      category: 'Hoá học Carbonyl',
      summary: 'Nucleophile CH₃⁻ tiếp cận theo quỹ đạo Bürgi–Dunitz ~107° vào π*(C=O), lướt qua nhóm H nhỏ đối diện nhóm Cl để tạo đồng phân syn (2S,3S) theo mô hình Felkin–Anh.',
      keyInsight: 'Góc 107° vừa tối đa hóa xen phủ với thùy π* lớn trên carbon vừa tránh lực đẩy từ oxy; cộng CH₃⁻ vào (S)-2-chloropropanal tạo trực tiếp diastereomer chính syn (2S,3S).',
      stageNames: ['Felkin–Anh', 'TS 107° ‡', 'Alkoxide']
    },
    en: {
      shortTitle: 'Carbonyl 107°',
      title: 'Carbonyl Addition — 107° Bürgi–Dunitz & Felkin–Anh',
      category: 'Carbonyl Chemistry',
      summary: 'Methyl nucleophile (CH₃⁻) approaches at ~107° into π*(C=O), passing over the smallest α-H opposite perpendicular Cl to forge the major syn (2S,3S)-3-chlorobutan-2-olate diastereomer.',
      keyInsight: 'The 107° trajectory minimizes electrostatic repulsion from oxygen while maximizing π* overlap; adding CH₃⁻ creates a genuine new (2S) stereocenter and syn-Felkin–Anh diastereomer.',
      stageNames: ['Felkin–Anh', '107° TS ‡', 'Alkoxide']
    }
  },
  'aldol-zimmerman-traxler': {
    vi: {
      shortTitle: 'Aldol',
      title: 'Phản ứng Aldol qua trạng thái chuyển tiếp ghế Zimmerman–Traxler',
      category: 'Tạo liên kết C–C lập thể',
      summary: 'Ion Li⁺ tạo vòng càng phối trí với cả hai oxy, khóa enolate và aldehyde trong trạng thái chuyển tiếp vòng ghế 6 cạnh để truyền lập thể (Z) → syn.',
      keyInsight: 'Nhóm R của aldehyde ưu tiên vị trí xích đạo để giảm đẩy 1,3-diaxial, nên cấu hình (Z)/(E) của enolate định hướng mạnh đồng phân syn/anti.',
      stageNames: ['Phối trí Li⁺', 'Ghế ZT ‡', 'Li-Chelate']
    },
    en: {
      shortTitle: 'Aldol',
      title: 'Stereoselective Aldol — Zimmerman–Traxler Chair TS',
      category: 'Stereoselective C–C Bond',
      summary: 'Li⁺ chelates both oxygens into a 6-membered chair transition state, translating (Z)-enolate geometry into a syn-aldol lithium alkoxide chelate (followed by acidic workup).',
      keyInsight: 'Placing the aldehyde substituent equatorial minimizes 1,3-diaxial clash, favoring syn-aldol from (Z)-enolates and anti-aldol from (E)-enolates.',
      stageNames: ['Li⁺ Chelate', 'Chair TS ‡', 'Li-Chelate']
    }
  },
  'pt-square-planar': {
    vi: {
      shortTitle: 'Pt(II)',
      title: 'Thế phối tử Pt(II) & Hiệu ứng trans tổng hợp Cisplatin',
      category: 'Hoá Vô cơ · Phức chất',
      summary: 'Vì Cl⁻ có hiệu ứng trans mạnh hơn NH₃, phối tử NH₃ thứ hai tấn công liên hợp qua trạng thái 5 phối trí để thế chọn lọc Cl đối diện Cl, tạo đồng phân cis-[PtCl₂(NH₃)₂] (Cisplatin).',
      keyInsight: 'Phối tử đi vào, phối tử đi ra và phối tử đối diện (trans) cùng chia sẻ mặt phẳng xích đạo 120° trong trạng thái 5 phối trí — cơ sở trực quan của hiệu ứng trans.',
      stageNames: ['Vuông phẳng', '5 phối trí ‡', 'Cisplatin']
    },
    en: {
      shortTitle: 'Pt(II)',
      title: 'Pt(II) Associative Substitution & Trans Effect (Cisplatin)',
      category: 'Inorganic · Coordination',
      summary: 'Because Cl⁻ has a stronger trans effect than NH₃, incoming NH₃ selectively displaces a Cl trans to Cl via a 5-coordinate TBP transition state to form cis-[PtCl₂(NH₃)₂] (Cisplatin).',
      keyInsight: 'The entering, leaving, and trans ligands share the 120° equatorial plane of the 5-coordinate TBP transition state, directly explaining trans-effect regioselectivity.',
      stageNames: ['Square Planar', '5-Coord TS ‡', 'Cisplatin']
    }
  }
};
