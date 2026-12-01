import { performance } from 'node:perf_hooks';

// Quick physics/CFL/throughput/anisotropy probe for a unified 2D heterogeneous
// anisotropic Kirchhoff + 8-neighbor harmonic-mean tension + bed-spring PDE.
const GRID = 48;
const CELLS = GRID * GRID;
const RATE = 7500; // 125 substeps per 60 Hz tick, Nyquist = 3750 Hz

function createField(setupFn) {
  const B = new Float32Array(CELLS);      // bending stiffness
  const Tx = new Float32Array(CELLS);     // xx tension
  const Ty = new Float32Array(CELLS);     // yy tension
  const Txy = new Float32Array(CELLS);    // xy shear tension
  const bed = new Float32Array(CELLS);    // substrate bed spring
  const rho = new Float32Array(CELLS);    // areal mass density
  const damp = new Float32Array(CELLS);   // damping per physics step
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const idx = y * GRID + x;
      const nx = x / (GRID - 1);
      const ny = y / (GRID - 1);
      const p = setupFn(nx, ny, x, y);
      B[idx] = p.B;
      Tx[idx] = p.Tx;
      Ty[idx] = p.Ty;
      Txy[idx] = p.Txy;
      bed[idx] = p.bed;
      rho[idx] = p.rho;
      damp[idx] = p.damp;
    }
  }
  return { B, Tx, Ty, Txy, bed, rho, damp };
}

function buildBonds(field) {
  // 4 precomputed symmetric neighbor bonds per node (right, down, down-right, down-left)
  // Storing only half-edges avoids double-computing harmonic means, OR store 4 forward bonds?
  // For ultra-fast cache-friendly stepping, precompute 4 axial + 4 diagonal bond arrays per node!
  // Neighbor offsets: 0:+1(E), 1:-1(W), 2:+GRID(S), 3:-GRID(N), 4:+GRID+1(SE), 5:-GRID-1(NW), 6:+GRID-1(SW), 7:-GRID+1(NE)
  const kE = new Float32Array(CELLS);
  const kS = new Float32Array(CELLS);
  const kSE = new Float32Array(CELLS);
  const kSW = new Float32Array(CELLS);

  const dirT = (idx, ex, ey) => field.Tx[idx] * ex * ex + 2 * field.Txy[idx] * ex * ey + field.Ty[idx] * ey * ey;
  const harm = (a, b) => (a > 0 && b > 0) ? (2 * a * b) / (a + b) : 0;
  const invSq2 = Math.SQRT1_2;

  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const i = y * GRID + x;
      if (x + 1 < GRID) {
        kE[i] = (2 / 3) * harm(dirT(i, 1, 0), dirT(i + 1, 1, 0));
      }
      if (y + 1 < GRID) {
        kS[i] = (2 / 3) * harm(dirT(i, 0, 1), dirT(i + GRID, 0, 1));
      }
      if (x + 1 < GRID && y + 1 < GRID) {
        kSE[i] = (1 / 6) * harm(dirT(i, invSq2, invSq2), dirT(i + GRID + 1, invSq2, invSq2));
      }
      if (x - 1 >= 0 && y + 1 < GRID) {
        kSW[i] = (1 / 6) * harm(dirT(i, -invSq2, invSq2), dirT(i + GRID - 1, -invSq2, invSq2));
      }
    }
  }
  return { kE, kS, kSE, kSW };
}

function stepSolver(state, field, bonds, steps) {
  const { cur, prev, next, lap, moment } = state;
  const { B, bed, rho, damp } = field;
  const { kE, kS, kSE, kSW } = bonds;
  const W = GRID;
  let maxAbs = 0;
  let totalE = 0;

  for (let s = 0; s < steps; s++) {
    // 1. 4-neighbor Laplacian + bending moment M = B * L(u)
    for (let y = 0; y < W; y++) {
      const row = y * W;
      const hasN = y > 0;
      const hasS = y + 1 < W;
      for (let x = 0; x < W; x++) {
        const i = row + x;
        const uc = cur[i];
        let lu = -4 * uc;
        if (x > 0) lu += cur[i - 1];
        if (x + 1 < W) lu += cur[i + 1];
        if (hasN) lu += cur[i - W];
        if (hasS) lu += cur[i + W];
        lap[i] = lu;
        moment[i] = B[i] * lu;
      }
    }

    // 2. Self-adjoint force F = L_K(u) - L(B L u) - bed * u - damp * v
    for (let y = 0; y < W; y++) {
      const row = y * W;
      const hasN = y > 0;
      const hasS = y + 1 < W;
      for (let x = 0; x < W; x++) {
        const i = row + x;
        const uc = cur[i];
        const up = prev[i];
        const mc = moment[i];
        let lM = -4 * mc;
        let fTens = 0;

        if (x > 0) {
          lM += moment[i - 1];
          fTens += kE[i - 1] * (cur[i - 1] - uc);
        }
        if (x + 1 < W) {
          lM += moment[i + 1];
          fTens += kE[i] * (cur[i + 1] - uc);
        }
        if (hasN) {
          lM += moment[i - W];
          fTens += kS[i - W] * (cur[i - W] - uc);
          if (x > 0) fTens += kSE[i - W - 1] * (cur[i - W - 1] - uc);
          if (x + 1 < W) fTens += kSW[i - W + 1] * (cur[i - W + 1] - uc);
        }
        if (hasS) {
          lM += moment[i + W];
          fTens += kS[i] * (cur[i + W] - uc);
          if (x + 1 < W) fTens += kSE[i] * (cur[i + W + 1] - uc);
          if (x - 1 >= 0) fTens += kSW[i] * (cur[i + W - 1] - uc);
        }

        const force = fTens - lM - bed[i] * uc;
        const accel = force / rho[i];
        const uNext = 2 * uc - up + accel - damp[i] * (uc - up);
        next[i] = uNext;
        if (s === steps - 1) {
          const a = Math.abs(uNext);
          if (a > maxAbs) maxAbs = a;
          totalE += uNext * uNext + (uNext - uc) * (uNext - uc);
        }
      }
    }
    cur.set(prev); // wait: swap refs!
    // proper ring swap: prev <- cur, cur <- next
    const tmp = state.prev;
    state.prev = state.cur;
    state.cur = state.next;
    state.next = tmp;
    // keep local vars updated!
    return { maxAbs, totalE }; // wait: loop shouldn't return early!
  }
}

// Fix reference swap cleanly in standalone run
function runTest(label, setupFn, strikeX, strikeY, probePoints) {
  const field = createField(setupFn);
  const bonds = buildBonds(field);
  let cur = new Float32Array(CELLS);
  let prev = new Float32Array(CELLS);
  let next = new Float32Array(CELLS);
  const lap = new Float32Array(CELLS);
  const moment = new Float32Array(CELLS);

  // Strike Gaussian impulse
  const sx = strikeX * (GRID - 1), sy = strikeY * (GRID - 1);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const d2 = (x - sx) ** 2 + (y - sy) ** 2;
      if (d2 <= 9) {
        const w = Math.exp(-d2 / 1.5);
        prev[y * GRID + x] = -0.02 * w / Math.sqrt(field.rho[y * GRID + x]);
      }
    }
  }

  const steps = RATE; // 1.0 second!
  const W = GRID;
  const { B, bed, rho, damp } = field;
  const { kE, kS, kSE, kSW } = bonds;
  const traces = probePoints.map(() => new Float32Array(steps));
  const probeIndices = probePoints.map(([px, py]) => Math.round(py * (W - 1)) * W + Math.round(px * (W - 1)));

  const t0 = performance.now();
  let nonFinite = 0;
  let maxAbs = 0;

  for (let s = 0; s < steps; s++) {
    for (let y = 0; y < W; y++) {
      const row = y * W;
      const hasN = y > 0, hasS = y + 1 < W;
      for (let x = 0; x < W; x++) {
        const i = row + x;
        const uc = cur[i];
        let lu = -4 * uc;
        if (x > 0) lu += cur[i - 1];
        if (x + 1 < W) lu += cur[i + 1];
        if (hasN) lu += cur[i - W];
        if (hasS) lu += cur[i + W];
        lap[i] = lu;
        moment[i] = B[i] * lu;
      }
    }
    for (let y = 0; y < W; y++) {
      const row = y * W;
      const hasN = y > 0, hasS = y + 1 < W;
      for (let x = 0; x < W; x++) {
        const i = row + x;
        const uc = cur[i];
        const up = prev[i];
        const mc = moment[i];
        let lM = -4 * mc;
        let fTens = 0;
        if (x > 0) { lM += moment[i - 1]; fTens += kE[i - 1] * (cur[i - 1] - uc); }
        if (x + 1 < W) { lM += moment[i + 1]; fTens += kE[i] * (cur[i + 1] - uc); }
        if (hasN) {
          lM += moment[i - W]; fTens += kS[i - W] * (cur[i - W] - uc);
          if (x > 0) fTens += kSE[i - W - 1] * (cur[i - W - 1] - uc);
          if (x + 1 < W) fTens += kSW[i - W + 1] * (cur[i - W + 1] - uc);
        }
        if (hasS) {
          lM += moment[i + W]; fTens += kS[i] * (cur[i + W] - uc);
          if (x + 1 < W) fTens += kSE[i] * (cur[i + W + 1] - uc);
          if (x - 1 >= 0) fTens += kSW[i] * (cur[i + W - 1] - uc);
        }
        const uNext = 2 * uc - up + (fTens - lM - bed[i] * uc) / rho[i] - damp[i] * (uc - up);
        if (!Number.isFinite(uNext)) { nonFinite++; next[i] = 0; }
        else { next[i] = uNext; const a = Math.abs(uNext); if (a > maxAbs) maxAbs = a; }
      }
    }
    const tmp = prev; prev = cur; cur = next; next = tmp;
    for (let p = 0; p < probeIndices.length; p++) traces[p][s] = cur[probeIndices[p]];
  }
  const wallMs = performance.now() - t0;

  // Compute RMS, spectral centroid, and decay time T20 on probe 0
  const stats = traces.map((tr) => {
    let e = 0, earlyE = 0, lateE = 0, zc = 0;
    for (let i = 0; i < tr.length; i++) {
      const v = tr[i];
      e += v * v;
      if (i < RATE * 0.05) earlyE += v * v;
      if (i >= RATE * 0.20 && i < RATE * 0.40) lateE += v * v;
      if (i > 0 && ((tr[i] >= 0 && tr[i - 1] < 0) || (tr[i] < 0 && tr[i - 1] >= 0))) zc++;
    }
    return {
      rms: Number(Math.sqrt(e / tr.length).toExponential(3)),
      earlyRms: Number(Math.sqrt(earlyE / (RATE * 0.05)).toExponential(3)),
      lateRms: Number(Math.sqrt(lateE / (RATE * 0.20)).toExponential(3)),
      estHz: Number((zc * 0.5).toFixed(1))
    };
  });

  console.log(JSON.stringify({
    label,
    wallMs1Sec: Number(wallMs.toFixed(2)),
    realtimeMultiplier: Number((1000 / wallMs).toFixed(2)),
    nonFinite,
    maxAbs: Number(maxAbs.toFixed(5)),
    probes: stats
  }));
}

// 1. Loose sand (unconsolidated)
runTest('loose-sand', () => ({ B: 0.0002, Tx: 0.002, Ty: 0.002, Txy: 0, bed: 0.003, rho: 1.0, damp: 0.030 }),
  0.5, 0.5, [[0.5, 0.5], [0.65, 0.5], [0.5, 0.65]]);

// 2. Anisotropic horizontal crystal corridor embedded in loose sand!
runTest('horizontal-crystal-corridor', (nx, ny) => {
  const inCorridor = Math.abs(ny - 0.5) < 0.08;
  if (!inCorridor) return { B: 0.0002, Tx: 0.002, Ty: 0.002, Txy: 0, bed: 0.003, rho: 1.0, damp: 0.030 };
  return { B: 0.022, Tx: 0.085, Ty: 0.015, Txy: 0, bed: 0.006, rho: 1.05, damp: 0.0012 };
}, 0.5, 0.5, [[0.5, 0.5], [0.72, 0.5], [0.5, 0.72]]); // probe along vs cross corridor!

// 3. Quenched brittle vs Annealed dense corridor
runTest('quenched-corridor', (nx, ny) => {
  const inCorridor = Math.abs(ny - 0.5) < 0.08;
  if (!inCorridor) return { B: 0.0002, Tx: 0.002, Ty: 0.002, Txy: 0, bed: 0.003, rho: 1.0, damp: 0.030 };
  return { B: 0.028, Tx: 0.095, Ty: 0.025, Txy: 0, bed: 0.012, rho: 0.95, damp: 0.0007 };
}, 0.5, 0.5, [[0.5, 0.5], [0.72, 0.5], [0.5, 0.72]]);

// 4. Diagonal 45-degree anisotropic corridor with central fracture gap!
runTest('diagonal-45-with-fracture', (nx, ny) => {
  const dPerp = Math.abs((nx - 0.5) - (ny - 0.5)) / Math.SQRT2;
  const inCorridor = dPerp < 0.08;
  const inCrack = Math.abs(nx - 0.62) < 0.025 && Math.abs(ny - 0.62) < 0.09;
  if (!inCorridor) return { B: 0.0002, Tx: 0.002, Ty: 0.002, Txy: 0, bed: 0.003, rho: 1.0, damp: 0.030 };
  if (inCrack) return { B: 0.0005, Tx: 0.003, Ty: 0.003, Txy: 0, bed: 0.002, rho: 1.0, damp: 0.040 };
  // 45-deg tensor: cos=sin=1/sqrt(2) -> Tx=Ty=(Tp+Tperp)/2, Txy=(Tp-Tperp)/2
  return { B: 0.022, Tx: 0.050, Ty: 0.050, Txy: 0.035, bed: 0.006, rho: 1.05, damp: 0.0012 };
}, 0.45, 0.45, [[0.45, 0.45], [0.56, 0.56], [0.72, 0.72]]); // before crack vs across crack!
