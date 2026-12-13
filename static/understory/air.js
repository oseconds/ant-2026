// The support is excited only by the colony. First scatter the direct
// signal with all-pass sections, then send it through eight unequal paths.
export const RATE = 24000;
const pole = hz => 1 - Math.exp(-2 * Math.PI * hz / RATE);

function diffuser(size) {
  const z = new Float64Array(size);
  let i = 0;
  return input => {
    const y = z[i] - 0.61 * input;
    z[i] = input + 0.61 * y;
    if (++i === size) i = 0;
    return y;
  };
}

export class Air {
  constructor(seconds) {
    const lengths = [1061, 1237, 1423, 1583, 1847, 2017, 2293, 2477];
    this.lines = lengths.map(t => new Float64Array(t));
    this.keep = lengths.map(t => Math.pow(0.001, t / RATE / seconds));
    this.at = new Int32Array(8);
    this.tone = new Float64Array(8);
    this.dc = new Float64Array(8);
    this.ll = diffuser(151);
    this.lr = diffuser(397);
    this.rl = diffuser(199);
    this.rr = diffuser(331);
    this.warm = pole(3800);
    this.low = pole(26);
  }

  mix(left, right, wet) {
    const { lines, keep, at, tone, dc } = this;
    for (let i = 0; i < left.length; i++) {
      const l = this.lr(this.ll(left[i])), r = this.rr(this.rl(right[i]));
      let sum = 0;
      for (let j = 0; j < 8; j++) {
        tone[j] += this.warm * (lines[j][at[j]] - tone[j]);
        dc[j] += this.low * (tone[j] - dc[j]);
        sum += tone[j] - dc[j];
      }
      for (let j = 0; j < 8; j++) {
        const send = (j & 1 ? l : r) * (j & 2 ? 0.5 : -0.5);
        lines[j][at[j]] = send + keep[j] * (sum * 0.25 - tone[j] + dc[j]);
        if (++at[j] === lines[j].length) at[j] = 0;
      }
      left[i] = left[i] + wet * (tone[0] + tone[2] - tone[4] - tone[6]);
      right[i] = right[i] + wet * (tone[1] + tone[3] - tone[5] - tone[7]);
    }
  }
}
