import React from 'react';
import { X } from 'lucide-react';
import { ReactionMechanism } from '../chemistry/types';
import { ELEMENT_STYLES } from '../chemistry/elements';
import { distance3 } from '../chemistry/math';

interface AtomInspectorChipProps {
  reaction: ReactionMechanism;
  atomId: string;
  t: number;
  onClose: () => void;
}

export const AtomInspectorChip: React.FC<AtomInspectorChipProps> = ({
  reaction,
  atomId,
  t,
  onClose
}) => {
  const atom = reaction.atoms.find((a) => a.id === atomId);
  if (!atom) return null;

  const style = ELEMENT_STYLES[atom.element];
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
            ? 'đang đứt'
            : b.kind === 'coordination'
              ? 'phối trí'
              : 'đang tạo'
          : ord > 1.35
            ? 'liên kết đôi'
            : 'liên kết đơn';
      return {
        id: b.id,
        partner: other.label ?? other.element,
        dist: dist.toFixed(2),
        bondDesc
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <div className="atom-inspector" role="region" aria-label="Thông tin nguyên tử đang chọn">
      <div className="atom-inspector-head">
        <div className="atom-inspector-title">
          <span
            className="element-swatch"
            style={{ backgroundColor: style.hex }}
            aria-hidden="true"
          />
          <span className="atom-inspector-name">
            {style.vietnameseName} ({atom.label ?? atom.element}
            {charge ?? ''})
          </span>
        </div>
        <button
          type="button"
          className="inspector-close"
          aria-label="Đóng thông tin nguyên tử"
          onClick={onClose}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="atom-inspector-meta">
        <span>Z = {style.atomicNumber}</span>
        <span>r(vdW) = {style.vdwRadius.toFixed(2)} Å</span>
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
