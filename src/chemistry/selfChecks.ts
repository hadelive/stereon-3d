import type { Locale } from '../i18n';

export type SelfCheckTopic = 'reactions' | 'chirality' | 'field' | 'crystals';

export interface SelfCheckQuestion {
  id: string;
  topic: SelfCheckTopic;
  prompt: Record<Locale, string>;
  options: Array<{
    id: string;
    label: Record<Locale, string>;
  }>;
  correctId: string;
  explanation: Record<Locale, string>;
}

export const SELF_CHECK_QUESTIONS: readonly SelfCheckQuestion[] = [
  {
    id: 'rxn-sn2-tbu',
    topic: 'reactions',
    prompt: {
      vi: 'Khi đẩy tác nhân HO⁻ về phía mặt sau của tert-butyl bromide (t-BuBr) trong mô hình 3D, điều gì xảy ra và vì sao?',
      en: 'When pushing HO⁻ toward the backside of tert-butyl bromide (t-BuBr) in 3D, what happens and why?'
    },
    options: [
      {
        id: 'a',
        label: {
          vi: 'Tạo liên kết C–O chậm hơn nhưng vẫn đảo cấu hình',
          en: 'Forms C–O more slowly with Walden inversion'
        }
      },
      {
        id: 'b',
        label: {
          vi: 'Bị 3 nhóm –CH₃ che chắn không gian (vỏ vdW) khiến HO⁻ bật ngược lại, không xảy ra SN2',
          en: 'Three –CH₃ groups sterically block the backside trajectory, causing recoil with no SN2 reaction'
        }
      },
      {
        id: 'c',
        label: {
          vi: 'Tấn công từ mặt trước cùng phía với Br⁻',
          en: 'Attacks from the frontside syn to Br⁻'
        }
      }
    ],
    correctId: 'b',
    explanation: {
      vi: 'Cơ chất bậc 3 (t-BuBr) có ba nhóm methyl bao kín hướng tấn công 180° vào quỹ đạo σ*(C–Br), nên phản ứng SN2 thực tế bị chặn hoàn toàn (trong dung môi thực thường đi theo SN1 hoặc E2).',
      en: 'Tertiary t-BuBr sterically shields the 180° σ*(C–Br) backside approach with three methyl shells, blocking concerted SN2 (real conditions favor SN1/E2 instead).'
    }
  },
  {
    id: 'rxn-e2-dihedral',
    topic: 'reactions',
    prompt: {
      vi: 'Trong phản ứng tách E2 đồng bộ, góc nhị diện tối ưu giữa liên kết C–H bị tách và nhóm xuất C–Br là bao nhiêu?',
      en: 'In concerted E2 elimination, what is the optimal dihedral angle between the breaking C–H and C–Br bonds?'
    },
    options: [
      { id: 'a', label: { vi: '60° (gauche)', en: '60° (gauche)' } },
      { id: 'b', label: { vi: '90° (vuông góc)', en: '90° (perpendicular)' } },
      { id: 'c', label: { vi: '180° (anti-periplanar)', en: '180° (anti-periplanar)' } }
    ],
    correctId: 'c',
    explanation: {
      vi: 'Góc nhị diện 180° (anti-periplanar) đặt cặp electron liên kết σ(C–H) đồng phẳng đối xứng với thùy sau của σ*(C–Br), tối đa hoá xen phủ hình thành liên kết π.',
      en: 'An anti-periplanar 180° dihedral aligns the σ(C–H) bonding pair coplanar with the backside σ*(C–Br) lobe for optimal π-bond formation.'
    }
  },
  {
    id: 'chir-2016-eg',
    topic: 'chirality',
    prompt: {
      vi: 'Trong đề HSGQG 2016 (cặp đồng phân C₁₀H₁₄: E = tert-butylbenzene, G = sec-butylbenzene), nhận định nào đúng?',
      en: 'For the 2016 Olympiad C₁₀H₁₄ pair (E = tert-butylbenzene, G = sec-butylbenzene), which statement is correct?'
    },
    options: [
      {
        id: 'a',
        label: {
          vi: 'G có tâm bất đối (quang hoạt khi tinh khiết đối quang) và có H benzylic nên bị oxi hoá bởi KMnO₄/OH⁻',
          en: 'G has a stereocenter (optically active when enantiopure) and a benzylic H oxidized by alkaline KMnO₄'
        }
      },
      {
        id: 'b',
        label: {
          vi: 'Cả E và G đều quang hoạt vì đều mang vòng benzene',
          en: 'Both E and G are chiral because both contain a phenyl ring'
        }
      },
      {
        id: 'c',
        label: {
          vi: 'Ký hiệu R của G luôn tương ứng với góc quay cực dương (+)',
          en: 'The (R) descriptor of G always guarantees (+) optical rotation'
        }
      }
    ],
    correctId: 'a',
    explanation: {
      vi: 'E có 3 nhóm –CH₃ giống hệt nhau (không quang hoạt, không có H benzylic). G có 4 nhóm khác nhau (Ph > Et > Me > H) và có H benzylic; lưu ý ký hiệu CIP R/S không dự đoán dấu quay cực (+)/(−).',
      en: 'E carries three identical methyls (achiral, no benzylic H). G has four distinct groups (Ph > Et > Me > H) and a benzylic H; R/S descriptors never predict the experimental (+)/(−) optical sign.'
    }
  },
  {
    id: 'chir-meso-c2',
    topic: 'chirality',
    prompt: {
      vi: 'So sánh meso-(2R,3S)-2,3-dichlorobutane với (2R,3R)-2,3-dichlorobutane trên gương 3D: vì sao (2R,3R) vẫn quang hoạt dù có trục đối xứng quay C₂?',
      en: 'Comparing meso-(2R,3S) against (2R,3R)-2,3-dichlorobutane in the 3D mirror: why is (2R,3R) still chiral despite having a C₂ rotational axis?'
    },
    options: [
      {
        id: 'a',
        label: {
          vi: 'Vì chỉ phép đối xứng không chính (gương σ, tâm i, hoặc trục Sₙ) mới làm phân tử trùng ảnh gương; trục quay thực C₂ không làm mất tính quang hoạt',
          en: 'Only improper symmetry elements (σ, i, or Sₙ) superimpose a mirror image; a proper C₂ rotation alone never creates achirality'
        }
      },
      {
        id: 'b',
        label: {
          vi: 'Vì mọi phân tử có 2 tâm bất đối đều bắt buộc quang hoạt',
          en: 'Because any molecule with two stereocenters must be chiral'
        }
      }
    ],
    correctId: 'a',
    explanation: {
      vi: 'Trục quay thực C₂ có định thức det = +1 nên không biến phân tử thành ảnh gương (det = −1). Meso-(2R,3S) không quang hoạt nhờ tâm đối xứng i (cấu dạng anti) hoặc mặt phẳng σ (cấu dạng che khuất).',
      en: 'A proper C₂ rotation has det = +1 and cannot invert handedness. Meso-(2R,3S) is achiral thanks to its inversion center i (anti) or internal mirror plane σ (eclipsed).'
    }
  },
  {
    id: 'cft-fe-spin',
    topic: 'field',
    prompt: {
      vi: 'Khi thay toàn bộ 6 phối tử H₂O trong [Fe(H₂O)₆]²⁺ bằng CN⁻ tạo [Fe(CN)₆]⁴⁻, số electron độc thân (n) và từ tính thay đổi thế nào?',
      en: 'When replacing all six H₂O ligands in [Fe(H₂O)₆]²⁺ with CN⁻ to form [Fe(CN)₆]⁴⁻, how do unpaired electrons (n) and magnetism change?'
    },
    options: [
      {
        id: 'a',
        label: {
          vi: 'Từ n = 4 (spin cao, 4.90 BM) xuống n = 0 (spin thấp, nghịch từ)',
          en: 'From n = 4 (high spin, 4.90 BM) down to n = 0 (low spin, diamagnetic)'
        }
      },
      {
        id: 'b',
        label: {
          vi: 'Giữ nguyên n = 4 vì cùng là ion Fe²⁺ (d⁶)',
          en: 'Stays n = 4 because both contain Fe²⁺ (d⁶)'
        }
      },
      {
        id: 'c',
        label: {
          vi: 'Tăng lên n = 6 vì CN⁻ đẩy electron lên e_g',
          en: 'Increases to n = 6 as CN⁻ pushes electrons into e_g'
        }
      }
    ],
    correctId: 'a',
    explanation: {
      vi: 'CN⁻ là phối tử trường mạnh (Δₒ > P) ép toàn bộ 6 electron của Fe²⁺ ghép đôi vào t₂g⁶ e_g⁰ (n = 0, μₛ = 0 BM, CFSE = −2.4 Δₒ).',
      en: 'Strong-field CN⁻ makes Δₒ > P, pairing all six d-electrons in t₂g⁶ e_g⁰ (n = 0, μₛ = 0 BM, CFSE = −2.4 Δₒ).'
    }
  },
  {
    id: 'cft-td-invert',
    topic: 'field',
    prompt: {
      vi: 'Trong trường tứ diện T_d như [CoCl₄]²⁻ (d⁷), thứ tự năng lượng giữa bộ orbital e (d_{z²}, d_{x²−y²}) và t₂ (d_xy, d_xz, d_yz) là gì?',
      en: 'In a tetrahedral T_d complex such as [CoCl₄]²⁻ (d⁷), what is the energy ordering between the e and t₂ orbital sets?'
    },
    options: [
      {
        id: 'a',
        label: {
          vi: 'Giống bát diện: t₂ thấp hơn e',
          en: 'Same as octahedral: t₂ below e'
        }
      },
      {
        id: 'b',
        label: {
          vi: 'Đảo ngược bát diện: e (−0.6 Δₜ) thấp hơn t₂ (+0.4 Δₜ), và Δₜ ≈ (4/9) Δₒ nên hầu như luôn spin cao',
          en: 'Inverted relative to Oh: e (−0.6 Δₜ) lies below t₂ (+0.4 Δₜ), and Δₜ ≈ (4/9) Δₒ keeps it high spin'
        }
      }
    ],
    correctId: 'b',
    explanation: {
      vi: '4 phối tử tứ diện nằm tại 4 đỉnh luân phiên của hình lập phương, gần các thùy đường chéo t₂ hơn bộ trục e, nên t₂ bị đẩy lên cao hơn e và Δₜ nhỏ khiến phức tứ diện luôn spin cao (e⁴ t₂³, n = 3).',
      en: 'Four tetrahedral ligands sit at alternating cube corners closer to the diagonal t₂ lobes than the axial e lobes, inverting splitting with small Δₜ so [CoCl₄]²⁻ stays high spin (e⁴ t₂³, n = 3).'
    }
  },
  {
    id: 'crys-caf2-voids',
    topic: 'crystals',
    prompt: {
      vi: 'Trong ô cơ sở mạng Fluorite (CaF₂), các ion Ca²⁺ tạo khung FCC (4 ion/ô). Ion F⁻ chiếm bao nhiêu hốc tứ diện và tạo bao nhiêu liên kết Ca–F trong 1 ô cơ sở?',
      en: 'In the Fluorite (CaF₂) unit cell with Ca²⁺ on FCC sites (Z = 4), how many tetrahedral voids do F⁻ ions occupy and how many Ca–F edges lie inside one cell?'
    },
    options: [
      {
        id: 'a',
        label: {
          vi: '4 hốc tứ diện (một nửa), 16 liên kết như ZnS',
          en: '4 tetrahedral voids (half), 16 edges like ZnS'
        }
      },
      {
        id: 'b',
        label: {
          vi: 'Toàn bộ 8 hốc tứ diện, 32 liên kết Ca–F (phối trí Ca²⁺: 8, F⁻: 4)',
          en: 'All 8 tetrahedral voids, 32 Ca–F edges (coordination Ca²⁺: 8, F⁻: 4)'
        }
      }
    ],
    correctId: 'b',
    explanation: {
      vi: 'Khung FCC có 4 cation Ca²⁺ và đúng 8 hốc tứ diện bên trong. Lấp kín cả 8 hốc bằng F⁻ cho tỉ lệ 4 Ca²⁺ : 8 F⁻ = 4 CaF₂ và 8 × 4 = 32 cạnh gần nhất.',
      en: 'An FCC frame holds 4 Ca²⁺ ions and 8 interior tetrahedral holes. Filling all 8 with F⁻ gives 4 CaF₂ per cell and 8 × 4 = 32 nearest-neighbor Ca–F edges.'
    }
  },
  {
    id: 'crys-hcp-fcc',
    topic: 'crystals',
    prompt: {
      vi: 'So sánh mạng xếp chặt lục phương Mg (HCP, ABAB) và lập phương tâm diện Cu (FCC, ABCABC) ở mô hình cầu cứng lý tưởng:',
      en: 'Comparing ideal hexagonal close packing (HCP, ABAB) with face-centered cubic (FCC, ABCABC) hard spheres:'
    },
    options: [
      {
        id: 'a',
        label: {
          vi: 'Cả hai đều có CN = 12 và độ đặc khít cực đại giống hệt nhau π√2 / 6 = 74.05%',
          en: 'Both share CN = 12 and the exact same maximum packing efficiency π√2 / 6 = 74.05%'
        }
      },
      {
        id: 'b',
        label: {
          vi: 'FCC đặc khít hơn HCP vì đối xứng lập phương',
          en: 'FCC packs denser than HCP because of cubic symmetry'
        }
      }
    ],
    correctId: 'a',
    explanation: {
      vi: 'Cả ABAB (HCP, c/a lý tưởng = √(8/3) ≈ 1.633) và ABCABC (FCC) đều xếp chặt các lớp cầu lục giác theo cùng mật độ cực đại 74.05% và mỗi nguyên tử tiếp xúc đúng 12 lân cận gần nhất.',
      en: 'Both ABAB (ideal HCP, c/a = √(8/3) ≈ 1.633) and ABCABC (FCC) stack close-packed hexagonal planes at identical 74.05% density with periodic CN = 12.'
    }
  }
];

export function getQuestionsByTopic(topic: SelfCheckTopic): SelfCheckQuestion[] {
  return SELF_CHECK_QUESTIONS.filter((q) => q.topic === topic);
}
