// These are observations of a single seed of the simulation. The two cuts
// below are interventions made after watching, only in these recordings.
import { views } from '../../static/understory/windows.js';
const pair = { feedback: true, start: 248, duration: 24, region: [855, 253, 325, 195] };
const seed = { feedback: false, start: 98, duration: 8, region: [641, 0, 276, 165.6] };
export const takes = {
  moving: { start: 194, duration: 20, feedback: false, moving: true },
  crossing: { start: 992, duration: 72, feedback: true, moving: 'crossing' },
  still: { ...views.still, duration: 180 },
  colony: { ...views.colony, duration: 120 },
  pair,
  apart: { ...pair, omit: [36, 43, 252, 254.5] },
  relay: seed,
  quiet: { ...seed, omit: [17, 21, 101.9, 103.7] }
};

export function takeBed(Bed, { feedback, omit }) {
  const cut = omit && ((a, b, t) => t >= omit[2] && t < omit[3] &&
    Math.min(a.key, b.key) === omit[0] && Math.max(a.key, b.key) === omit[1]);
  return new Bed(2026, { feedback, cut });
}
