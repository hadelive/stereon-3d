import React from 'react';
import { X } from 'lucide-react';
import { ReactionMechanism } from '../chemistry/types';
import { getElementStyle } from '../chemistry/elements';
import { distance3 } from '../chemistry/math';
import { Locale } from '../i18n';

interface AtomInspectorChipProps {
  reaction: ReactionMechanism;
  atomId: string;
  locale: Locale;
  t: number;
  onClose: () => void;
}

export const AtomInspectorChip: React.FC<AtomInspectorChipProps> = ({
  reaction,
  atomId,
  locale,
  t,
  onClose
}) => {
  const atom = reaction.atoms.find((a) => a.id === atomId);
  if (!atom) return null;

  const style = getElementStyle(atom.element);
  const atomPos = atom.pos(t);
  const charge = atom.charge ? atom.charge(t) : null;

  const activeBonds = reaction.bonds
    .filter((b) => (b.from === atom.id || b.to === atom.id) && b.order(t) > 0.05)
    .map((b) => {
      const otherId = b.from === atom.id ? b.to : b.from;
      const other = reaction.atoms.find((a) => a.id === otherId);
      if (!other) return null;
      const dist = distance3(atomPos, other.pos(t));
      const ord = b.order(t);
      const bondDesc =
        ord < 0.88
          ? b.kind === 'breaking'
            ? locale === 'vi'
              ? 'đang đứt'
              : 'breaking'
            : b.kind === 'coordination'
              ? locale === 'vi'
                ? 'phối trí'
                : 'coordination'
              : locale === 'vi'
                ? 'đang tạo'
                : 'forming'
          : ord >= 2.5
            ? locale === 'vi'
              ? 'liên kết ba'
              : 'triple bond'
            : ord > 1.35
              ? locale === 'vi'
                ? 'liên kết đôi'
                : 'double bond'
              : locale === 'vi'
                ? 'liên kết đơn'
                : 'single bond';
      return {
        id: b.id,
        partner: other.label ?? other.element,
        dist: dist.toFixed(2),
        bondDesc
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <div
      className="atom-inspector"
      role="region"
      aria-label={locale === 'vi' ? 'Thông tin nguyên tử đang chọn' : 'Selected atom details'}
    >
      <div className="atom-inspector-head">
        <div className="atom-inspector-title">
          <span
            className="element-swatch"
            style={{ backgroundColor: style.hex }}
            aria-hidden="true"
          />
          <span className="atom-inspector-name">
            {locale === 'vi' ? style.vietnameseName : style.name} ({atom.label ?? atom.element}
            {charge ?? ''})
          </span>
        </div>
        <button
          type="button"
          className="inspector-close"
          aria-label={locale === 'vi' ? 'Đóng thông tin nguyên tử' : 'Close atom details'}
          onClick={onClose}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="atom-inspector-meta">
        <span>Z = {style.atomicNumber > 0 ? style.atomicNumber : '—'}</span>
        <span>
          r(vdW) = {style.vdwRadius !== null ? `${style.vdwRadius.toFixed(2)} Å` : '—'}
        </span>
      </div>
      {activeBonds.length > 0 && (
        <div className="atom-inspector-bonds">
          {activeBonds.map((b) => (
            <div key={b.id} className="inspector-bond-row">
              <span>
                {atom.element}–{b.partner} ({b.bondDesc})
              </span>
              <span className="mono-figure">{b.dist} Å</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
