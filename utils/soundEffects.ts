// Shared Web Audio API sound synthesizer (singleton AudioContext to avoid leaks & browser context limits)

let sharedAudioCtx: AudioContext | null = null;

export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

function runWithRunningAudioContext(cb: (ctx: AudioContext) => void): void {
  const ctx = getSharedAudioContext();
  if (!ctx) return;
  if (ctx.state === 'running') {
    try {
      cb(ctx);
    } catch {
      // ignore Web Audio restrictions
    }
    return;
  }
  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') {
          try {
            cb(ctx);
          } catch {
            // ignore Web Audio restrictions
          }
        }
      })
      .catch(() => {});
  }
}

export function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'triangle',
  volume = 0.08,
  delaySec = 0
): void {
  runWithRunningAudioContext((ctx) => {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  });
}

export function playToneRamp(
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  type: OscillatorType = 'triangle',
  volume = 0.08,
  delaySec = 0
): void {
  runWithRunningAudioContext((ctx) => {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + durationSec);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  });
}

export function playTugSound(type: 'pull' | 'power' | 'wrong' | 'victory'): void {
  if (type === 'pull') {
    playToneRamp(220, 420, 0.14, 'triangle', 0.09, 0);
    playToneRamp(440, 580, 0.12, 'sine', 0.07, 0.08);
  } else if (type === 'power') {
    playToneRamp(280, 560, 0.12, 'triangle', 0.11, 0);
    playToneRamp(520, 780, 0.14, 'sine', 0.1, 0.09);
    playToneRamp(780, 1040, 0.18, 'sine', 0.09, 0.18);
  } else if (type === 'wrong') {
    playToneRamp(240, 140, 0.18, 'sawtooth', 0.06, 0);
  } else if (type === 'victory') {
    playToneRamp(523.25, 523.25, 0.13, 'triangle', 0.1, 0);
    playToneRamp(659.25, 659.25, 0.13, 'triangle', 0.1, 0.12);
    playToneRamp(783.99, 783.99, 0.15, 'triangle', 0.1, 0.24);
    playToneRamp(1046.5, 1046.5, 0.35, 'sine', 0.12, 0.38);
  }
}

export function playTorchFxSound(type: 'pass' | 'penalty' | 'explode'): void {
  if (type === 'pass') {
    playToneRamp(480, 880, 0.18, 'sine', 0.08, 0);
  } else if (type === 'penalty') {
    playToneRamp(210, 95, 0.24, 'sawtooth', 0.09, 0);
  } else if (type === 'explode') {
    playToneRamp(160, 38, 0.46, 'sawtooth', 0.16, 0);
  }
}

export function playTorchTickBeep(urgent: boolean, boom = false): void {
  if (boom) {
    playToneRamp(160, 42, 0.45, 'sawtooth', 0.18, 0);
  } else {
    playTone(urgent ? 920 : 620, 0.08, urgent ? 'triangle' : 'sine', urgent ? 0.08 : 0.04, 0);
  }
}

export function playNotificationChime(): void {
  const notes = [659.25, 880, 1046.5];
  notes.forEach((freq, idx) => {
    playTone(freq, 0.22, 'sine', 0.14, idx * 0.09);
  });
}

export function playWheelTickSequence(totalMs = 2900): void {
  const offsets = [
    60, 125, 195, 270, 350, 440, 540, 650, 775, 915, 1070, 1245, 1445, 1675, 1940, 2245, 2590,
  ];
  offsets.forEach((ms, i) => {
    if (ms < totalMs) {
      playTone(540 + (i % 2) * 120, 0.045, 'triangle', 0.06, ms / 1000);
    }
  });
}

export function playPickChime(slot: 1 | 2): void {
  if (slot === 1) {
    playTone(523.25, 0.14, 'sine', 0.1, 0);
    playTone(659.25, 0.22, 'sine', 0.11, 0.1);
  } else {
    playTone(587.33, 0.12, 'triangle', 0.1, 0);
    playTone(783.99, 0.15, 'triangle', 0.11, 0.09);
    playTone(1046.5, 0.28, 'sine', 0.12, 0.19);
  }
}

export function playCoronationFanfare(): void {
  const notes = [
    { f: 523.25, d: 0.16, t: 0.0 },
    { f: 659.25, d: 0.16, t: 0.14 },
    { f: 783.99, d: 0.18, t: 0.28 },
    { f: 1046.5, d: 0.45, t: 0.44 },
    { f: 783.99, d: 0.15, t: 0.88 },
    { f: 1046.5, d: 0.72, t: 1.04 },
  ];
  notes.forEach((n) => playTone(n.f, n.d, 'triangle', 0.12, n.t));
}
