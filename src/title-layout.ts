import { CAP, LETTERS } from './title-shapes';

/** Where the title stands: `cap` and `top` (its middle) in halves of the screen height, `bottom` from 0 to 1 down the screen. */
export function titleLayout(aspect: number) {
  const portrait = aspect < 1, gap = 0.085;
  let total = gap * 4;
  for (const ch of 'ABYSS') total += LETTERS[ch].w / CAP;
  // Cap height as a share of half the screen height, limited by the width.
  const cap = Math.min(portrait ? 0.62 : 0.68, ((portrait ? 1.80 : 1.56) * aspect) / total), top = portrait ? 0.52 : 0.47;
  return { gap, total, cap, top, bottom: (1 - top + cap / 2) / 2 };
}
