export type BusName = 'sfx' | 'ui' | 'ambience' | 'music';
export interface Mix { bus: Record<BusName, GainNode>; /** Send for sounds that should ring in the room the listener is in. */ room: GainNode; roomWet: GainNode; master: GainNode; tap: AnalyserNode }

/** Limiter curve: linear up to 0.7, then bends and never passes 0.98. Input beyond +-1 is clamped by the node itself. */
export function ceilingCurve(n = 2049): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 4 - 2, a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); }
  return c;
}
function impulse(ac: BaseAudioContext, sec: number): AudioBuffer {
  const n = Math.round(sec * ac.sampleRate), b = ac.createBuffer(2, n, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / n; lp += ((Math.random() * 2 - 1) - lp) * (0.75 - 0.6 * t); d[i] = i < 90 ? 0 : lp * (1 - t) ** 3 * 0.5; }
  }
  return b;
}
/** Buses, room reverb, compressor and a hard ceiling. Works on live and offline contexts alike. */
export function createMix(ac: BaseAudioContext): Mix {
  const gain = (v: number, to: AudioNode) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
  const tap = ac.createAnalyser(); tap.fftSize = 2048; tap.connect(ac.destination);
  const master = gain(0.8, tap);
  const ceiling = ac.createWaveShaper(); ceiling.curve = ceilingCurve(); ceiling.connect(master);
  // The shaper reads -1..1, and its curve spans -2..2, so halve on the way in.
  const half = gain(0.5, ceiling);
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
  comp.connect(half);
  const pre = gain(0.85, comp);
  const conv = ac.createConvolver(); conv.normalize = false; conv.buffer = impulse(ac, 0.7);
  const roomWet = gain(0, pre); conv.connect(roomWet);
  return { bus: { sfx: gain(0.9, pre), ui: gain(0.8, pre), ambience: gain(1, pre), music: gain(0.8, pre) }, room: gain(0.35, conv), roomWet, master, tap };
}
