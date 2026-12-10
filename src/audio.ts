// Web Audio で効果音をその場で合成する

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** 効果音と BGM は別々の音量つまみを通す（別々に消せるように） */
let sfxBus: GainNode | null = null;
let bgmBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let enabled = true;
let bgmOn = true;
let bgmTimer = 0;
let bgmStep = 0;

// ほのぼのした木琴風ループ（Cメジャー、0 は休符）
const BGM_MELODY = [
  523.25, 0, 659.25, 0, 783.99, 659.25, 587.33, 0, 440.0, 0, 523.25, 0, 659.25, 587.33, 523.25, 0,
  698.46, 0, 659.25, 587.33, 523.25, 0, 440.0, 0, 587.33, 0, 523.25, 440.0, 392.0, 0, 0, 0,
];
const BGM_BASS = [
  261.63, 0, 0, 0, 196.0, 0, 0, 0, 220.0, 0, 0, 0, 196.0, 0, 0, 0, 174.61, 0, 0, 0, 261.63, 0, 0, 0,
  146.83, 0, 0, 0, 196.0, 0, 0, 0,
];

function startBgm(): void {
  if (bgmTimer) return;
  bgmTimer = window.setInterval(() => {
    if (!bgmOn || !ctx || !bgmBus || ctx.state !== 'running' || document.hidden) return;
    const t = ctx.currentTime + 0.02;
    const mel = BGM_MELODY[bgmStep % BGM_MELODY.length];
    const bass = BGM_BASS[bgmStep % BGM_BASS.length];
    bgmStep = (bgmStep + 1) % BGM_MELODY.length;
    if (mel > 0) {
      tone('sine', mel, mel, t, 0.34, 0.045, 0.012, bgmBus);
      tone('triangle', mel * 2, mel * 2, t, 0.14, 0.012, 0.008, bgmBus);
    }
    if (bass > 0) {
      tone('triangle', bass, bass, t, 0.55, 0.032, 0.02, bgmBus);
    }
  }, 275);
}

export function initAudio(): void {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 6;
  master = ctx.createGain();
  master.gain.value = 0.8;
  master.connect(comp).connect(ctx.destination);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = enabled ? 1 : 0;
  sfxBus.connect(master);
  bgmBus = ctx.createGain();
  bgmBus.gain.value = bgmOn ? 1 : 0;
  bgmBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startBgm();
}

/** 効果音のオン・オフ */
export function setSound(on: boolean): void {
  enabled = on;
  if (sfxBus && ctx) sfxBus.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.02);
}

/** BGM のオン・オフ（消すと、鳴っている音もすっと消える） */
export function setBgm(on: boolean): void {
  bgmOn = on;
  if (bgmBus && ctx) bgmBus.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.05);
}

function ready(): AudioContext | null {
  return enabled && ctx && sfxBus ? ctx : null;
}

function tone(
  type: OscillatorType,
  f0: number,
  f1: number,
  t: number,
  dur: number,
  vol: number,
  attack = 0.004,
  bus: GainNode | null = sfxBus,
): void {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(t: number, dur: number, vol: number, type: BiquadFilterType, freq: number, q = 1) {
  const c = ctx!;
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(sfxBus!);
  s.start(t, Math.random() * 0.3);
  s.stop(t + dur + 0.02);
}

/** 食材が落ちたときの「ポコッ」 */
export function pop(pitch = 1, strength = 0.6): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  const p = pitch * (0.92 + Math.random() * 0.16);
  const v = 0.12 + strength * 0.35;
  tone('sine', 620 * p, 190 * p, t, 0.13, v);
  tone('triangle', 1250 * p, 500 * p, t, 0.05, v * 0.3);
  noise(t, 0.04, v * 0.25, 'bandpass', 2500 * p, 1.5);
}

/** 転がる「コロコロ」 */
export function roll(pitch = 1): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  tone('sine', 900 * pitch, 700 * pitch, t, 0.04, 0.06);
  noise(t, 0.025, 0.05, 'bandpass', 3000 * pitch, 3);
}

/** 「むぎゅ」（ごはんを動かしたときなど） */
export function squish(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  const p = 0.9 + Math.random() * 0.2;
  tone('sine', 260 * p, 150 * p, t, 0.16, 0.22, 0.02);
  tone('triangle', 520 * p, 300 * p, t, 0.1, 0.06, 0.02);
  noise(t, 0.12, 0.08, 'lowpass', 700);
}

/** フタの「パタン」。浮いたときは「ガタッ」 */
export function lid(floating: boolean): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  tone('sine', 180, 70, t, 0.22, 0.45, 0.003);
  noise(t, 0.08, 0.3, 'lowpass', 1200);
  if (floating) {
    tone('square', 140, 90, t + 0.12, 0.08, 0.12, 0.002);
    tone('square', 120, 80, t + 0.24, 0.08, 0.1, 0.002);
    noise(t + 0.12, 0.06, 0.2, 'bandpass', 900, 2);
  }
}

/** コンボ成立の「ピロリン」 */
export function combo(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  [784, 988, 1319].forEach((f, i) => tone('triangle', f, f, t + i * 0.07, 0.18, 0.16, 0.005));
}

/** シールを貼る「ペタッ」 */
export function stamp(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  noise(t, 0.05, 0.45, 'bandpass', 1400, 1.2);
  tone('sine', 420, 160, t, 0.09, 0.3, 0.002);
}

/** ソースを絞る「にゅるっ」 */
export function squeeze(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  tone('sine', 300, 200, t, 0.12, 0.12, 0.01);
  noise(t, 0.1, 0.06, 'lowpass', 600);
}

/** 薬味を振る「サッ」 */
export function shake(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  noise(t, 0.09, 0.18, 'highpass', 3500);
  noise(t + 0.05, 0.07, 0.1, 'bandpass', 5000, 1.5);
}

/** 回転の「カチッ」 */
export function click(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  tone('square', 1800, 1400, t, 0.03, 0.08, 0.001);
  noise(t, 0.02, 0.1, 'highpass', 4000);
}

export function select(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  tone('sine', 880, 880, t, 0.08, 0.15);
  tone('sine', 1320, 1320, t + 0.05, 0.1, 0.12);
}

export function undo(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  tone('sine', 700, 350, t, 0.16, 0.2);
}

export function whoosh(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  noise(t, 0.35, 0.25, 'bandpass', 900, 0.8);
  tone('sine', 500, 150, t, 0.3, 0.12);
}

export function shutter(): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime;
  noise(t, 0.06, 0.5, 'highpass', 2500);
  tone('square', 2400, 1800, t, 0.02, 0.1, 0.001);
  noise(t + 0.09, 0.08, 0.35, 'bandpass', 1800, 1);
}

/** 完成のファンファーレ。点数が高いほど華やかに */
export function fanfare(score: number): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + 0.05;
  const notes =
    score >= 80
      ? [523, 659, 784, 1047, 1319]
      : score >= 50
        ? [523, 659, 784, 1047]
        : [392, 494, 587];
  notes.forEach((f, i) => {
    tone('triangle', f, f, t + i * 0.11, 0.25, 0.22, 0.01);
    tone('sine', f * 2, f * 2, t + i * 0.11, 0.18, 0.06, 0.01);
  });
  const end = t + notes.length * 0.11;
  const chord = score >= 50 ? [523, 659, 784] : [392, 466, 587];
  for (const f of chord) tone('triangle', f, f, end, 0.8, 0.13, 0.02);
}
