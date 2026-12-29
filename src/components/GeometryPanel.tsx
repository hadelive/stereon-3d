import React from 'react';
import { ChevronDown } from 'lucide-react';
import { ReactionMechanism, Vec3 } from '../chemistry/types';
import { angleDeg, dihedralDeg, distance3 } from '../chemistry/math';
import { Locale, ReactionLocaleText, UiStrings } from '../i18n';

interface GeometryPanelProps {
  reaction: ReactionMechanism;
  localized: ReactionLocaleText;
  locale: Locale;
  strings: UiStrings;
  t: number;
  showOrbitals: boolean;
}

export const GeometryPanel: React.FC<GeometryPanelProps> = ({
  reaction,
  localized,
  locale,
  strings,
  t,
  showOrbitals
}) => {
  const posMap = new Map<string, Vec3>();
  for (const atom of reaction.atoms) {
    posMap.set(atom.id, atom.pos(t));
  }

  const measure = (kind: 'distance' | 'angle' | 'dihedral', ids: string[]): string => {
    const pts = ids.map((id) => posMap.get(id)).filter((p): p is Vec3 => Boolean(p));
    if (kind === 'distance' && pts.length === 2) {
      return distance3(pts[0], pts[1]).toFixed(2);
    }
    if (kind === 'angle' && pts.length === 3) {
      return angleDeg(pts[0], pts[1], pts[2]).toFixed(1);
    }
    if (kind === 'dihedral' && pts.length === 4) {
      return dihedralDeg(pts[0], pts[1], pts[2], pts[3]).toFixed(1);
    }
    return '—';
  };

  let activeIdx = 0;
  let bestDist = Infinity;
  reaction.stages.forEach((s, idx) => {
    const d = Math.abs(s.t - t);
    if (d < bestDist) {
      bestDist = d;
      activeIdx = idx;
    }
  });
  const activeStage = reaction.stages[activeIdx];
  const stageCopy = localized.stageDetails?.[activeIdx];
  const stageHybridization = stageCopy?.hybridization ?? activeStage.hybridization;
  const stageStereochemistry = stageCopy?.stereochemistry ?? activeStage.stereochemistry;
  const stageExplanation = stageCopy?.explanation ?? activeStage.explanation;
  const refDomain = localized.reference?.domain ?? reaction.reference.domain;
  const refPrinciple = localized.reference?.principle ?? reaction.reference.principle;
  const refNote = localized.reference?.bondTheoryNote ?? reaction.reference.bondTheoryNote;
  const readouts = reaction.readouts.slice(0, 4);

  return (
    <>
      <section className="monograph-section">
        <div className="section-head-row">
          <h2 className="section-heading">{strings.telemetryHeading}</h2>
          <span className="stage-indicator">
            {localized.stageNames[activeIdx] ?? activeStage.shortName}
          </span>
        </div>

        <div className={`compact-stats ${readouts.length === 4 ? 'compact-stats--quad' : ''}`}>
          {readouts.map((r) => (
            <div key={r.id} className="compact-stat" title={r.highlightNote}>
              <span className="compact-stat-key">{r.shortLabel ?? r.label}</span>
              <span className="compact-stat-val">
                {measure(r.kind, r.atomIds)}
                <span className="telemetry-unit">{r.unit}</span>
              </span>
            </div>
          ))}
        </div>

        <p className="body-copy-sm">
          <strong className="inline-strong">{stageHybridization}</strong>
          {' — '}
          {stageStereochemistry}
        </p>

        {reaction.provenance && !reaction.energy.qualitative && (
          <div className="provenance-row">
            <span className="provenance-tag">
              {locale === 'vi' ? reaction.provenance.labelVi : reaction.provenance.labelEn}
            </span>
          </div>
        )}
      </section>

      <details className="details-disclosure principles-disclosure">
        <summary className="details-summary">
          <span>
            {locale === 'vi'
              ? 'Giải thích nguyên lý & orbital chi tiết'
              : 'Orbital & bonding principles'}
          </span>
          <ChevronDown size={15} className="details-chevron" aria-hidden="true" />
        </summary>

        <div className="details-content">
          <p className="body-copy-sm">{localized.keyInsight}</p>
          <p className="body-copy-sm">{stageExplanation}</p>

          {reaction.orbitals.length > 0 && (
            <>
              <div className="phase-key">
                <span className="phase-pair">
                  <span className="phase-circle phase-circle--pos" aria-hidden="true" />
                  {strings.phasePos}
                </span>
                <span className="phase-pair">
                  <span className="phase-circle phase-circle--neg" aria-hidden="true" />
                  {strings.phaseNeg}
                </span>
                <span className="muted-note">
                  ({showOrbitals ? strings.orbitalShown : strings.orbitalHidden})
                </span>
              </div>

              <div className="orbital-notes">
                {reaction.orbitals.map((orb) => (
                  <div key={orb.id} className="orbital-entry">
                    <div className="orbital-name">{orb.label}</div>
                    <p className="body-copy-sm">
                      {localized.orbitalDescriptions?.[orb.id] ?? orb.description}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="citation">
            <span className="citation-book">{refDomain}</span>
            <span className="citation-chapter">{refPrinciple}</span>
            <p className="body-copy-sm">{refNote}</p>
          </div>
        </div>
      </details>
    </>
  );
};
