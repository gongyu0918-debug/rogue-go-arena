let _ctx: AudioContext | null = null;
let _noiseBuffer: AudioBuffer | null = null;

function ensureAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (_ctx) {
    if (_ctx.state === "suspended") {
      void _ctx.resume();
    }
    return _ctx;
  }
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  try {
    _ctx = new AudioCtor();
    return _ctx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (_noiseBuffer && _noiseBuffer.sampleRate === ctx.sampleRate) {
    return _noiseBuffer;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.032));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    const env = 1 - i / length;
    data[i] = (Math.random() * 2 - 1) * env;
  }
  _noiseBuffer = buffer;
  return buffer;
}

function triggerCaptureAccent(ctx: AudioContext, at: number, jitter: number): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(4400 * jitter, at);
  bp.Q.setValueAtTime(2.6, at);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.18, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + 0.014);
  src.connect(bp);
  bp.connect(gain);
  gain.connect(ctx.destination);
  src.start(at);
  src.stop(at + 0.016);

  const tap = ctx.createOscillator();
  const tapGain = ctx.createGain();
  tap.type = "sine";
  tap.frequency.setValueAtTime(2650 * jitter, at);
  tap.frequency.exponentialRampToValueAtTime(1650 * jitter, at + 0.018);
  tapGain.gain.setValueAtTime(0.09, at);
  tapGain.gain.exponentialRampToValueAtTime(0.001, at + 0.019);
  tap.connect(tapGain);
  tapGain.connect(ctx.destination);
  tap.start(at);
  tap.stop(at + 0.02);
}

export function playCaptureClink(): void {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const jitter = 0.96 + Math.random() * 0.08;
  triggerCaptureAccent(ctx, ctx.currentTime + 0.02, jitter);
}

export function playStoneSound(capture = false, isWhite = false): void {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const jitter = 0.97 + Math.random() * 0.06;
  const bright = isWhite ? 1.07 : 1.0;

  // 1. Sharp clack transient ("啪") from stone impact
  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = getNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(3550 * bright * jitter, now);
  bp.Q.setValueAtTime(2.0, now);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.setValueAtTime(1750, now);
  const clackGain = ctx.createGain();
  clackGain.gain.setValueAtTime(0.56, now);
  clackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.015);
  noiseSrc.connect(bp);
  bp.connect(hp);
  hp.connect(clackGain);
  clackGain.connect(ctx.destination);
  noiseSrc.start(now);
  noiseSrc.stop(now + 0.018);

  // 2. Crisp shell / slate overtone pings
  const ping1 = ctx.createOscillator();
  const ping1Gain = ctx.createGain();
  ping1.type = "sine";
  ping1.frequency.setValueAtTime(1980 * bright * jitter, now);
  ping1.frequency.exponentialRampToValueAtTime(1360 * bright * jitter, now + 0.025);
  ping1Gain.gain.setValueAtTime(0.15, now);
  ping1Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.027);
  ping1.connect(ping1Gain);
  ping1Gain.connect(ctx.destination);
  ping1.start(now);
  ping1.stop(now + 0.029);

  const ping2 = ctx.createOscillator();
  const ping2Gain = ctx.createGain();
  ping2.type = "sine";
  ping2.frequency.setValueAtTime(3950 * bright * jitter, now);
  ping2.frequency.exponentialRampToValueAtTime(2750 * bright * jitter, now + 0.017);
  ping2Gain.gain.setValueAtTime(0.08, now);
  ping2Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
  ping2.connect(ping2Gain);
  ping2Gain.connect(ctx.destination);
  ping2.start(now);
  ping2.stop(now + 0.02);

  // 3. Tight dry Kaya wood body knock (no muddy sub-bass)
  const wood = ctx.createOscillator();
  const woodGain = ctx.createGain();
  wood.type = "triangle";
  wood.frequency.setValueAtTime(430 * jitter, now);
  wood.frequency.exponentialRampToValueAtTime(170 * jitter, now + 0.044);
  woodGain.gain.setValueAtTime(0.2, now);
  woodGain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
  wood.connect(woodGain);
  woodGain.connect(ctx.destination);
  wood.start(now);
  wood.stop(now + 0.05);

  if (capture) {
    triggerCaptureAccent(ctx, now + 0.036, jitter);
  }
}

export function playGameOverSound(outcome: "victory" | "defeat" | "draw"): void {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  if (outcome === "victory") {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const at = now + idx * 0.085;
      const dur = idx === notes.length - 1 ? 0.55 : 0.28;
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      harm.type = "triangle";
      osc.frequency.setValueAtTime(freq, at);
      harm.frequency.setValueAtTime(freq * 2, at);
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.linearRampToValueAtTime(idx === notes.length - 1 ? 0.11 : 0.085, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
      const harmGain = ctx.createGain();
      harmGain.gain.setValueAtTime(0.22, at);
      osc.connect(gain);
      harm.connect(harmGain);
      harmGain.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      harm.start(at);
      osc.stop(at + dur + 0.02);
      harm.stop(at + dur + 0.02);
    });
    return;
  }

  if (outcome === "defeat") {
    const notes = [440.0, 349.23, 329.63];
    notes.forEach((freq, idx) => {
      const at = now + idx * 0.14;
      const dur = idx === notes.length - 1 ? 0.6 : 0.32;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, at);
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(1100, at);
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.linearRampToValueAtTime(0.08, at + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + dur + 0.02);
    });
    return;
  }

  // Balanced open-fifth chime for draw
  [587.33, 880.0].forEach((freq) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.55);
  });
}
