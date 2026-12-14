/**
 * The card's shield: one outline shared by the page (SVG) and the share image (canvas), so the
 * two never drift apart. Drawn in a 100 × 140 box (the card is 5:7): an arched top with
 * shoulders, straight sides and a chevron base.
 */

export const CARD_W = 100;
export const CARD_H = 140;

type Cmd = ['M' | 'L', number, number] | ['Q', number, number, number, number] | ['Z'];

const SHIELD: Cmd[] = [
  ['M', 50, 1.5],
  ['Q', 68, 1.5, 84, 6.5],
  ['L', 94.5, 9.8],
  ['Q', 98.5, 11, 98.5, 15.2],
  ['L', 98.5, 110.5],
  ['Q', 98.5, 116.2, 93.4, 118.8],
  ['L', 56.2, 136.4],
  ['Q', 50, 139.4, 43.8, 136.4],
  ['L', 6.6, 118.8],
  ['Q', 1.5, 116.2, 1.5, 110.5],
  ['L', 1.5, 15.2],
  ['Q', 1.5, 11, 5.5, 9.8],
  ['L', 16, 6.5],
  ['Q', 32, 1.5, 50, 1.5],
  ['Z'],
];

const r = (n: number) => Math.round(n * 1000) / 1000;

/** Scales a 100 × 140 point to a w × h box, shrunk about the centre by `inset`. */
function scaler(w: number, h: number, inset: number) {
  const sx = ((CARD_W - inset * 2) / CARD_W) * (w / CARD_W);
  const sy = ((CARD_H - inset * 2) / CARD_H) * (h / CARD_H);
  return {
    X: (x: number) => r((x - CARD_W / 2) * sx + w / 2),
    Y: (y: number) => r((y - CARD_H / 2) * sy + h / 2),
  };
}

function toPath(cmds: Cmd[], X: (n: number) => number, Y: (n: number) => number): string {
  return cmds
    .map((c) => {
      if (c[0] === 'Z') return 'Z';
      if (c[0] === 'Q') return `Q${X(c[1])} ${Y(c[2])} ${X(c[3])} ${Y(c[4])}`;
      return `${c[0]}${X(c[1])} ${Y(c[2])}`;
    })
    .join(' ');
}

/**
 * The outline as SVG path data, scaled to a w × h box. `inset` (in 100 × 140 units) shrinks it
 * about the centre, for the inner edge of the frame.
 */
export function shieldPath(w = CARD_W, h = CARD_H, inset = 0): string {
  const { X, Y } = scaler(w, h, inset);
  return toPath(SHIELD, X, Y);
}

/**
 * The panel behind the player: the shield's arched top and shoulders, shrunk by `inset`, cut
 * straight across at `bottom` with rounded corners of `radius`. `bottom` and `radius` are in
 * 100 × 140 units of the whole card; it must fall on the shield's straight sides.
 */
export function panelPath(w = CARD_W, h = CARD_H, inset = PANEL_INSET, bottom = 81, radius = 3): string {
  const { X, Y } = scaler(w, h, inset);
  const top = toPath(SHIELD.slice(0, 4), X, Y); // centre top round to the right side
  const left = toPath(SHIELD.slice(10, 14), X, Y); // left side up to the centre top
  const sx = w / CARD_W;
  const sy = h / CARD_H;
  const R = X(98.5);
  const L = X(1.5);
  const B = r(bottom * sy);
  const rx = r(radius * sx);
  const ry = r(radius * sy);
  return (
    `${top} L${R} ${r(B - ry)} Q${R} ${B} ${r(R - rx)} ${B} L${r(L + rx)} ${B} ` +
    `Q${L} ${B} ${L} ${r(B - ry)} ${left} Z`
  );
}

/** Width of the foil band around the card, in 100 × 140 units. */
export const FRAME_INSET = 1.6;

/**
 * Where the foil band's bevel turns, in 100 × 140 units: outside this line the band faces the
 * light, inside it falls away toward the card body. Page only; the share image draws a flat band.
 */
export const RIM_INSET = 0.75;

/** Inset of the panel behind the player: a slim gap inside the foil band. */
export const PANEL_INSET = 3.2;
