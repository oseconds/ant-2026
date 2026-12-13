// Glass and pickup move together. The worlds never read the framing.
import { PATCH, START } from '../section/listen.js';

export const views = {
  forest: { start: 0, feedback: true },
  still: { start: START, region: PATCH, feedback: false },
  colony: { start: 200, region: [795, 238, 400, 240], feedback: true }
};
