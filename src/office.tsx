import type { AgentColor, OfficeZone } from './model.ts';

// One simple figure per zone: seated at a desk, standing with a clipboard, or resting on a sofa.
export function Figure({ zone, color }: { zone: OfficeZone; color: AgentColor }) {
  return (
    <svg className="figure" data-color={color} viewBox="0 0 120 96" width="120" height="96" aria-hidden="true">
      {zone === 'desk' && <>
        <circle className="fig-head" cx="60" cy="24" r="12" />
        <path className="fig-body" d="M36 70c0-15 10-26 24-26s24 11 24 26z" />
        <rect className="prop-dark" x="45" y="50" width="30" height="20" rx="2.5" />
        <rect className="prop-wood" x="8" y="70" width="104" height="7" rx="2" />
        <rect className="prop-wood-dark" x="16" y="77" width="5" height="17" />
        <rect className="prop-wood-dark" x="99" y="77" width="5" height="17" />
      </>}
      {zone === 'review' && <>
        <circle className="fig-head" cx="60" cy="20" r="12" />
        <path className="fig-body" d="M40 94V58c0-12 9-20 20-20s20 8 20 20v36z" />
        <rect className="prop-paper" x="49" y="52" width="22" height="27" rx="2" />
        <rect className="prop-dark" x="55" y="49" width="10" height="5" rx="1.5" />
        <path className="prop-line" d="M54 61h12M54 67h12M54 73h7" />
      </>}
      {zone === 'lounge' && <>
        <rect className="prop-sofa-back" x="14" y="40" width="92" height="42" rx="10" />
        <circle className="fig-head" cx="60" cy="24" r="12" />
        <path className="fig-body" d="M38 82V62c0-12 10-20 22-20s22 8 22 20v20z" />
        <rect className="prop-sofa" x="8" y="68" width="104" height="20" rx="8" />
        <rect className="prop-wood-dark" x="18" y="88" width="6" height="6" />
        <rect className="prop-wood-dark" x="96" y="88" width="6" height="6" />
      </>}
    </svg>
  );
}
