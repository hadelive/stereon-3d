import React from 'react';
import { Locale } from '../i18n';

interface Mechanism2DCardProps {
  reactionId: string;
  locale: Locale;
  t: number;
  heading: string;
  sn2Labels?: { nu: string; nuLeftBond: string; lg: string };
  onAnimateTo: (targetT: number) => void;
}

/**
 * Alchemie-inspired interactive 2D curved-arrow card synchronized with 3D:
 * Clicking the curved arrows smoothly pushes electrons to the Transition State (50%)
 * or Product (100%) and back, letting learners trigger the reaction by hand.
 */
export const Mechanism2DCard: React.FC<Mechanism2DCardProps> = ({
  reactionId,
  locale,
  t,
  heading,
  sn2Labels,
  onAnimateTo
}) => {
  const nuFormula = sn2Labels?.nu ?? 'HO⁻';
  const nuBound = sn2Labels?.nuLeftBond ?? 'HO';
  const lgSym = sn2Labels?.lg ?? 'Br';
  const arrowOpacity = Math.max(0.32, 1 - Math.abs(t - 0.35) * 1.4);
  const prodOpacity = t > 0.65 ? 1 : 0.45;
  const reactOpacity = t < 0.45 ? 1 : 0.55;
  const baseId = reactionId.startsWith('sn2-walden') ? 'sn2-walden' : reactionId;

  const handlePushClick = () => {
    if (t < 0.38) onAnimateTo(0.5);
    else if (t < 0.88) onAnimateTo(1);
    else onAnimateTo(0);
  };

  const actionLabel =
    t < 0.38
      ? locale === 'vi'
        ? 'Bấm đẩy electron → TS ‡'
        : 'Click to push e⁻ → TS ‡'
      : t < 0.88
        ? locale === 'vi'
          ? 'Bấm hoàn tất → Sản phẩm'
          : 'Click to finish → Product'
        : locale === 'vi'
          ? 'Bấm đặt lại → Chất đầu'
          : 'Click to reset → Reactants';

  return (
    <section className="monograph-section">
      <div className="section-head-row">
        <h2 className="section-heading">{heading}</h2>
        <button type="button" className="text-trigger" onClick={handlePushClick}>
          {actionLabel}
        </button>
      </div>

      <button
        type="button"
        className="mech2d-interactive-btn"
        onClick={handlePushClick}
        aria-label={actionLabel}
      >
        <svg className="mech2d-svg" viewBox="0 0 360 112" aria-hidden="true">
          <defs>
            <marker
              id="curved-arrow-head"
              viewBox="0 0 8 8"
              refX="6"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 1 1 L 7 4 L 1 7 z" className="mech2d-arrow-head" />
            </marker>
          </defs>

          {baseId === 'sn2-walden' && (
            <g>
              <g style={{ opacity: reactOpacity }}>
                <text x="18" y="62" className="mech2d-atom mech2d-accent">{nuFormula}</text>
                <text x="96" y="62" className="mech2d-atom">C</text>
                <line x1="108" y1="57" x2="136" y2="57" className="mech2d-bond" />
                <text x="140" y="62" className="mech2d-atom">{lgSym}</text>
                <line x1="100" y1="48" x2="100" y2="26" className="mech2d-bond" />
                <text x="96" y="21" className="mech2d-sub">R₁</text>
                <line x1="94" y1="67" x2="80" y2="85" className="mech2d-wedge" />
                <text x="68" y="96" className="mech2d-sub">R₂</text>
                <line x1="105" y1="67" x2="118" y2="85" className="mech2d-dash" />
                <text x="115" y="96" className="mech2d-sub">R₃</text>
              </g>
              <g style={{ opacity: arrowOpacity }}>
                <path d="M 48 48 Q 70 28 92 50" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
                <path d="M 122 52 Q 134 36 146 47" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
              </g>
              <text x="176" y="62" className="mech2d-yield">→</text>
              <g style={{ opacity: prodOpacity }}>
                <text x="206" y="62" className="mech2d-atom mech2d-accent">{nuBound}</text>
                <line x1="230" y1="57" x2="254" y2="57" className="mech2d-bond" />
                <text x="258" y="62" className="mech2d-atom">C</text>
                <line x1="262" y1="48" x2="262" y2="26" className="mech2d-bond" />
                <text x="258" y="21" className="mech2d-sub">R₁</text>
                <line x1="268" y1="67" x2="282" y2="85" className="mech2d-wedge" />
                <text x="280" y="96" className="mech2d-sub">R₂</text>
                <line x1="258" y1="67" x2="246" y2="85" className="mech2d-dash" />
                <text x="236" y="96" className="mech2d-sub">R₃</text>
                <text x="306" y="62" className="mech2d-sub">+ {lgSym}⁻</text>
              </g>
            </g>
          )}

          {baseId === 'e2-antiperiplanar' && (
            <g>
              <g style={{ opacity: reactOpacity }}>
                <text x="18" y="24" className="mech2d-atom mech2d-accent">HO⁻</text>
                <text x="68" y="24" className="mech2d-atom">H</text>
                <line x1="73" y1="29" x2="73" y2="50" className="mech2d-bond" />
                <text x="68" y="64" className="mech2d-atom">C</text>
                <line x1="80" y1="59" x2="122" y2="59" className="mech2d-bond" />
                <text x="126" y="64" className="mech2d-atom">C</text>
                <line x1="131" y1="69" x2="131" y2="88" className="mech2d-bond" />
                <text x="125" y="102" className="mech2d-atom">Br</text>
              </g>
              <g style={{ opacity: arrowOpacity }}>
                <path d="M 42 18 Q 54 8 64 16" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
                <path d="M 76 39 Q 98 38 102 54" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
                <path d="M 135 76 Q 148 80 144 92" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
              </g>
              <text x="172" y="64" className="mech2d-yield">→</text>
              <g style={{ opacity: prodOpacity }}>
                <text x="206" y="42" className="mech2d-sub">Me</text>
                <line x1="226" y1="45" x2="238" y2="55" className="mech2d-bond" />
                <text x="240" y="64" className="mech2d-atom">C</text>
                <line x1="252" y1="57" x2="286" y2="57" className="mech2d-bond" />
                <line x1="252" y1="62" x2="286" y2="62" className="mech2d-bond" />
                <text x="290" y="64" className="mech2d-atom">C</text>
                <line x1="302" y1="67" x2="314" y2="78" className="mech2d-bond" />
                <text x="316" y="86" className="mech2d-sub">Me</text>
                <text x="234" y="104" className="mech2d-sub">(E)-but-2-ene</text>
              </g>
            </g>
          )}

          {baseId === 'diels-alder-endo' && (
            <g>
              <g style={{ opacity: reactOpacity }}>
                <polyline points="86,28 54,38 54,74 86,84" fill="none" className="mech2d-bond" />
                <line x1="84" y1="34" x2="58" y2="42" className="mech2d-bond" />
                <line x1="84" y1="78" x2="58" y2="70" className="mech2d-bond" />
                <line x1="122" y1="36" x2="122" y2="76" className="mech2d-bond" />
                <line x1="127" y1="36" x2="127" y2="76" className="mech2d-bond" />
                <text x="132" y="84" className="mech2d-sub">CHO</text>
              </g>
              <g style={{ opacity: arrowOpacity }}>
                <path d="M 74 30 Q 102 18 118 34" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
                <path d="M 118 68 Q 104 88 89 84" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
                <path d="M 60 72 Q 44 56 52 44" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
              </g>
              <text x="174" y="62" className="mech2d-yield">→</text>
              <g style={{ opacity: prodOpacity }}>
                <polygon points="244,32 276,44 276,72 244,84 216,72 216,44" fill="none" className="mech2d-bond" />
                <line x1="222" y1="47" x2="222" y2="69" className="mech2d-bond" />
                <line x1="276" y1="72" x2="296" y2="84" className="mech2d-wedge" />
                <text x="298" y="92" className="mech2d-sub">CHO (endo)</text>
              </g>
            </g>
          )}

          {baseId === 'carbonyl-burgi-dunitz' && (
            <g>
              <g style={{ opacity: reactOpacity }}>
                <text x="48" y="24" className="mech2d-atom mech2d-accent">H⁻</text>
                <text x="80" y="68" className="mech2d-atom">C</text>
                <line x1="92" y1="60" x2="128" y2="60" className="mech2d-bond" />
                <line x1="92" y1="65" x2="128" y2="65" className="mech2d-bond" />
                <text x="132" y="68" className="mech2d-atom">O</text>
                <text x="34" y="88" className="mech2d-sub">R*(Cl)</text>
                <line x1="66" y1="80" x2="78" y2="70" className="mech2d-bond" />
                <text x="92" y="42" className="mech2d-sub">107°</text>
              </g>
              <g style={{ opacity: arrowOpacity }}>
                <path d="M 56 30 Q 64 46 78 56" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
                <path d="M 110 56 Q 124 40 136 52" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
              </g>
              <text x="174" y="66" className="mech2d-yield">→</text>
              <g style={{ opacity: prodOpacity }}>
                <text x="242" y="68" className="mech2d-atom">C</text>
                <line x1="246" y1="54" x2="246" y2="30" className="mech2d-bond" />
                <text x="242" y="25" className="mech2d-atom mech2d-accent">H</text>
                <line x1="254" y1="64" x2="288" y2="74" className="mech2d-bond" />
                <text x="292" y="80" className="mech2d-atom">O⁻</text>
                <text x="202" y="92" className="mech2d-sub">Felkin–Anh (sp³)</text>
              </g>
            </g>
          )}

          {baseId === 'aldol-zimmerman-traxler' && (
            <g>
              <g style={{ opacity: reactOpacity }}>
                <text x="72" y="24" className="mech2d-atom">Li⁺</text>
                <text x="34" y="48" className="mech2d-atom">O</text>
                <text x="114" y="48" className="mech2d-atom">O</text>
                <line x1="46" y1="38" x2="68" y2="24" className="mech2d-dash" />
                <line x1="110" y1="38" x2="90" y2="24" className="mech2d-dash" />
                <text x="38" y="86" className="mech2d-atom">C=C</text>
                <text x="110" y="86" className="mech2d-atom">C</text>
                <line x1="40" y1="53" x2="40" y2="72" className="mech2d-bond" />
                <line x1="116" y1="53" x2="116" y2="72" className="mech2d-bond" />
                <line x1="120" y1="53" x2="120" y2="72" className="mech2d-bond" />
              </g>
              <g style={{ opacity: arrowOpacity }}>
                <path d="M 70 84 Q 90 98 106 84" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
                <path d="M 124 66 Q 134 56 126 48" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
              </g>
              <text x="166" y="64" className="mech2d-yield">→</text>
              <g style={{ opacity: prodOpacity }}>
                <polyline points="204,70 236,52 268,70 300,52" fill="none" className="mech2d-bond" />
                <line x1="236" y1="52" x2="236" y2="28" className="mech2d-wedge" />
                <text x="226" y="22" className="mech2d-sub">CH₃</text>
                <line x1="268" y1="70" x2="268" y2="42" className="mech2d-wedge" />
                <text x="260" y="36" className="mech2d-sub">OH</text>
                <text x="220" y="96" className="mech2d-sub">syn-Aldol</text>
              </g>
            </g>
          )}
          {baseId === 'pt-square-planar' && (
            <g>
              <g style={{ opacity: reactOpacity }}>
                <text x="64" y="20" className="mech2d-atom mech2d-accent">NH₃</text>
                <text x="72" y="64" className="mech2d-atom">Pt</text>
                <line x1="40" y1="59" x2="68" y2="59" className="mech2d-bond" />
                <text x="22" y="63" className="mech2d-sub">Cl</text>
                <line x1="90" y1="59" x2="118" y2="59" className="mech2d-bond" />
                <text x="122" y="63" className="mech2d-sub">Cl</text>
                <line x1="78" y1="68" x2="64" y2="86" className="mech2d-wedge" />
                <text x="50" y="96" className="mech2d-sub">Cl</text>
                <line x1="82" y1="48" x2="96" y2="34" className="mech2d-dash" />
                <text x="98" y="34" className="mech2d-sub">Cl</text>
              </g>
              <g style={{ opacity: arrowOpacity }}>
                <path d="M 76 26 Q 74 38 78 48" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
                <path d="M 104 54 Q 116 40 128 50" className="mech2d-curved" markerEnd="url(#curved-arrow-head)" />
              </g>
              <text x="164" y="64" className="mech2d-yield">→</text>
              <g style={{ opacity: prodOpacity }}>
                <text x="234" y="64" className="mech2d-atom">Pt</text>
                <line x1="202" y1="59" x2="230" y2="59" className="mech2d-bond" />
                <text x="186" y="63" className="mech2d-sub">Cl</text>
                <line x1="252" y1="59" x2="280" y2="59" className="mech2d-bond" />
                <text x="284" y="63" className="mech2d-atom mech2d-accent">NH₃</text>
                <line x1="240" y1="68" x2="226" y2="86" className="mech2d-wedge" />
                <text x="212" y="96" className="mech2d-sub">Cl</text>
                <line x1="244" y1="48" x2="258" y2="34" className="mech2d-dash" />
                <text x="260" y="34" className="mech2d-sub">Cl</text>
                <text x="318" y="63" className="mech2d-sub">+ Cl⁻</text>
              </g>
            </g>
          )}
        </svg>
      </button>
    </section>
  );
};
