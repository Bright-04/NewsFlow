/**
 * Pictures printed in two inks. The category decides the inks and the way of drawing, and the words
 * of the headline decide everything else, so the same story always gets the same picture.
 */
import type { CategoryId } from './newsroom/categories';

type Ink = 'blue' | 'red' | 'yellow';
type Random = () => number;

const WIDTH = 160;
const HEIGHT = 100;

/** A small generator of numbers from 0 to 1 that starts from the words. */
function randomFrom(words: string): Random {
  let state = 2166136261;
  for (const letter of words) state = Math.imul(state ^ letter.codePointAt(0)!, 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const n = (value: number): string => String(Math.round(value * 10) / 10);
const circle = (x: number, y: number, r: number): string =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`;
const rect = (x: number, y: number, w: number, h: number): string =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/>`;
const ring = (x: number, y: number, rx: number, ry: number, width: number): string =>
  `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="none" stroke="currentColor" stroke-width="${n(width)}"/>`;
const count = (length: number): number[] => Array.from({ length }, (_, index) => index);

/** Each returns what is printed first and what is printed over it. */
const DRAW: Record<CategoryId, { inks: [Ink, Ink]; draw: (random: Random) => [string, string] }> = {
  // A globe, and its meridians slipping off it.
  world: {
    inks: ['yellow', 'blue'],
    draw(random) {
      const [x, y, r] = [50 + random() * 60, 42 + random() * 16, 34 + random() * 14];
      const slip = 6 + random() * 16;
      const lines = 3 + Math.floor(random() * 3);
      return [
        circle(x, y, r),
        count(lines)
          .map((i) => ring(x + slip, y, (r * (i + 0.6)) / lines, r, 3.4))
          .join('') + rect(x + slip - r, y - 1.7, r * 2, 3.4),
      ];
    },
  },
  // Seats around a chamber, some of them taken by the other side.
  politics: {
    inks: ['blue', 'red'],
    draw(random) {
      const [first, second]: [string[], string[]] = [[], []];
      const split = 0.3 + random() * 0.4;
      const tilt = (random() - 0.5) * 0.3;
      for (const row of count(5)) {
        const radius = 28 + row * 14;
        const seats = 7 + row * 3;
        for (const seat of count(seats)) {
          const angle = Math.PI * ((seat + 0.5) / seats) + tilt;
          const dot = circle(80 - Math.cos(angle) * radius, 96 - Math.sin(angle) * radius, 5.2);
          if (seat / seats < split + 0.08) first.push(dot);
          if (seat / seats > split - 0.08) second.push(dot);
        }
      }
      return [first.join(''), second.join('')];
    },
  },
  // Two sets of accounts that do not agree.
  economy: {
    inks: ['yellow', 'red'],
    draw(random) {
      const columns = 6 + Math.floor(random() * 4);
      const width = WIDTH / columns;
      const bars = (shift: number, share: number): string =>
        count(columns)
          .map((i) => {
            const height = 14 + random() * 74;
            return rect(i * width + shift, HEIGHT - height, width * share, height);
          })
          .join('');
      return [bars(0, 0.92), bars(width * 0.34, 0.42)];
    },
  },
  // Stacks of coins.
  finance: {
    inks: ['yellow', 'blue'],
    draw(random) {
      const stacks = (shift: number): string =>
        count(5)
          .flatMap((i) =>
            count(1 + Math.floor(random() * 6)).map((j) =>
              circle(18 + i * 31 + shift, 92 - j * 15, 13),
            ),
          )
          .join('');
      return [stacks(0), stacks(9)];
    },
  },
  // Cut paper: quarter circles and blocks on a grid.
  culture: {
    inks: ['red', 'yellow'],
    draw(random) {
      const tile = 40;
      const sheet = (chance: number): string =>
        count(4)
          .flatMap((i) =>
            count(3).map((j) => {
              const [x, y] = [i * tile, j * tile - 10];
              const pick = random();
              if (pick > chance) return '';
              if (pick < chance * 0.2) return rect(x, y, tile, tile);
              const turn = Math.floor(random() * 4) * 90;
              return `<path transform="rotate(${turn} ${x + 20} ${y + 20})" d="M${x} ${y}h40a40 40 0 0 1-40 40z"/>`;
            }),
          )
          .join('');
      return [sheet(0.75), sheet(0.55)];
    },
  },
  // Halftone dots with a wave passing through, and the thing that made it.
  science: {
    inks: ['blue', 'yellow'],
    draw(random) {
      const [x, y] = [30 + random() * 100, 20 + random() * 60];
      const length = 14 + random() * 14;
      const dots = count(14).flatMap((i) =>
        count(9).map((j) => {
          const [cx, cy] = [i * 12 + 2, j * 12 + 2];
          return circle(cx, cy, 3.2 + 2.6 * Math.cos(Math.hypot(cx - x, cy - y) / (length / 3)));
        }),
      );
      return [dots.join(''), circle(x, y, 20 + random() * 14)];
    },
  },
  // Lanes of a track, and a ball that crossed them.
  sport: {
    inks: ['red', 'blue'],
    draw(random) {
      const [x, y] = [random() > 0.5 ? 20 : 140, 90 + random() * 20];
      const lanes = count(4).map((i) => ring(x, y, 34 + i * 20, 34 + i * 20, 9));
      return [lanes.join(''), circle(WIDTH - x + (random() - 0.5) * 50, 24 + random() * 30, 21)];
    },
  },
};

/** The picture as SVG. It is decoration, so screen readers skip it. */
export function artwork(words: string, category: CategoryId): string {
  const { inks, draw } = DRAW[category];
  const [under, over] = draw(randomFrom(words));
  return (
    `<svg class="art" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">` +
    `<g class="ink ink-${inks[0]}">${under}</g><g class="ink ink-${inks[1]}">${over}</g></svg>`
  );
}
