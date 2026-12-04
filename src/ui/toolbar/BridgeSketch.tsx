import type { ReactElement } from 'react';
import type { BridgeStyle } from '../../game/data/bridges';

const W = 120;
const H = 64;
const WATER = 50;
const DECK = 38;
const INK = '#3a3128';

/** Side view of a bridge model for its card in the road menu. */
export function BridgeSketch({ style }: { style: BridgeStyle }) {
  const parts: ReactElement[] = [];
  const line = (key: string, d: string, w = 1, c = INK) => parts.push(<path key={key} d={d} stroke={c} strokeWidth={w} fill="none" strokeLinecap="round" />);
  const fill = (key: string, d: string, c: string) => parts.push(<path key={key} d={d} fill={c} stroke={INK} strokeWidth={0.8} strokeLinejoin="round" />);
  // Deck from bank to bank.
  const deck = () => fill('deck', `M4 ${DECK} H116 V${DECK + 3} H4 Z`, '#8c8a84');
  switch (style) {
    case 'beam':
      for (const x of [30, 60, 90]) fill(`p${x}`, `M${x - 2.5} ${DECK + 3} H${x + 2.5} V${WATER + 4} H${x - 2.5} Z M${x - 5} ${DECK + 3} H${x + 5} V${DECK + 6} H${x - 5} Z`, '#b9b4a8');
      deck();
      break;
    case 'stone_arch': {
      let d = `M4 ${DECK - 2} H116 V${WATER + 4} H4 Z`;
      fill('wall', d, '#c9b48e');
      d = '';
      for (const c of [22, 47, 72, 97]) d += `M${c - 10} ${WATER + 4} V${DECK + 9} A10 10 0 0 1 ${c + 10} ${DECK + 9} V${WATER + 4} Z `;
      fill('arches', d, '#9fc3cf');
      line('parapet', `M4 ${DECK - 2} H116`, 1.4);
      break;
    }
    case 'steel_arch':
      deck();
      line('arch', `M14 ${DECK + 3} Q60 -6 106 ${DECK + 3}`, 2.4, '#6f7c86');
      line('arch2', `M20 ${DECK + 3} Q60 4 100 ${DECK + 3}`, 1.2, '#6f7c86');
      for (let x = 28; x <= 92; x += 8) {
        const t = (x - 14) / 92;
        const y = (1 - t) * (1 - t) * (DECK + 3) + 2 * (1 - t) * t * -6 + t * t * (DECK + 3);
        line(`h${x}`, `M${x} ${y + 2} V${DECK}`, 0.6);
      }
      fill('pyl', `M4 ${DECK - 14} H14 V${WATER + 4} H4 Z M106 ${DECK - 14} H116 V${WATER + 4} H106 Z`, '#cdbb96');
      break;
    case 'brooklyn': {
      line('cable', `M4 ${DECK - 2} Q18 ${DECK - 6} 30 10 Q60 ${DECK - 6} 90 10 Q102 ${DECK - 6} 116 ${DECK - 2}`, 1.3);
      for (let x = 36; x <= 84; x += 6) {
        const t = (x - 30) / 60;
        line(`h${x}`, `M${x} ${(1 - t) * (1 - t) * 10 + 2 * (1 - t) * t * (DECK - 6) + t * t * 10} V${DECK}`, 0.5);
      }
      line('st1', `M30 12 L48 ${DECK} M30 12 L42 ${DECK} M90 12 L72 ${DECK} M90 12 L78 ${DECK}`, 0.5);
      deck();
      for (const x of [30, 90]) fill(`t${x}`, `M${x - 6} 8 H${x + 6} V${WATER + 4} H${x - 6} Z`, '#cdb58c');
      for (const x of [30, 90]) fill(`g${x}`, `M${x - 4.5} ${DECK} V22 Q${x - 2.5} 16 ${x - 0.8} 22 V${DECK} Z M${x + 0.8} ${DECK} V22 Q${x + 2.5} 16 ${x + 4.5} 22 V${DECK} Z`, '#9fc3cf');
      break;
    }
    case 'bosphorus': {
      line('cable', `M4 ${DECK - 1} Q16 ${DECK - 8} 24 6 Q60 ${DECK - 2} 96 6 Q104 ${DECK - 8} 116 ${DECK - 1}`, 1.1);
      for (let x = 30; x <= 90; x += 5) {
        const t = (x - 24) / 72;
        const y = (1 - t) * (1 - t) * 6 + 2 * (1 - t) * t * (DECK - 2) + t * t * 6;
        line(`h${x}`, `M${x} ${y} L${x + ((x / 5) % 2 ? 2.5 : -2.5)} ${DECK}`, 0.5);
      }
      deck();
      for (const x of [24, 96]) fill(`t${x}`, `M${x - 2} 4 H${x + 2} V${WATER + 4} H${x - 2} Z`, '#d9dcdc');
      for (const x of [24, 96]) line(`c${x}`, `M${x - 2} 14 H${x + 2} M${x - 2} 26 H${x + 2}`, 0.7);
      break;
    }
    case 'cable_stayed':
      for (const x of [36, 84]) {
        for (let k = 1; k <= 5; k++) {
          line(`s${x}${k}`, `M${x} ${8 + k * 1.5} L${x - k * 5.5} ${DECK}`, 0.5);
          line(`r${x}${k}`, `M${x} ${8 + k * 1.5} L${x + k * 5.5} ${DECK}`, 0.5);
        }
      }
      deck();
      for (const x of [36, 84]) fill(`t${x}`, `M${x - 0.8} 4 L${x + 0.8} 4 L${x + 5} ${WATER + 4} L${x + 2} ${WATER + 4} L${x} ${DECK - 6} L${x - 2} ${WATER + 4} L${x - 5} ${WATER + 4} Z`, '#d8d4cb');
      break;
  }
  return (
    <svg className="road-sketch" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden>
      <rect x={0} y={WATER} width={W} height={H - WATER} fill="#7fb2c4" />
      <path d={`M0 ${DECK} H6 L12 ${H} H0 Z M${W} ${DECK} H${W - 6} L${W - 12} ${H} H${W} Z`} fill="#a9b77e" stroke={INK} strokeWidth={0.8} />
      {parts}
    </svg>
  );
}
