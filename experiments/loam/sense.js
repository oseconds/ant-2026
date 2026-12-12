// At t=209.45935 s a pulse sent by ant 7 reaches the abandoned root.
// The world processes it on tick 12568. Vary only this ant's sensitivity
// to that site while steering. Keep the pulse, the sound and foot contacts.
export function maskOneReturn(w, ticks) {
  const start = 12568;
  w.sense = (ant, site) => ant.id === 7 && site.id === 51 && w.tick >= start && w.tick < start + ticks
    ? 0 : site.tremor;
}
