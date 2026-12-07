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
