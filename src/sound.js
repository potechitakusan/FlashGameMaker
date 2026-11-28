// Every sound is synthesized here, so a game ships without audio files.
const storageKey = 'flashgamemaker:muted';
// [frequency Hz, start s, length s, waveform, peak gain]
const voices = {
  tap: [[620, 0, .05, 'triangle', .1]],
  start: [[523, 0, .09, 'triangle', .12], [784, .08, .16, 'triangle', .12]],
  move: [[300, 0, .025, 'square', .025]],
  turn: [[440, 0, .04, 'triangle', .07]],
  drop: [[170, 0, .09, 'triangle', .16]],
  bounce: [[392, 0, .04, 'square', .04]],
  hit: [[540, 0, .04, 'square', .05]],
  reveal: [[784, 0, .08, 'triangle', .12], [1175, .06, .15, 'triangle', .1]],
  good: [[659, 0, .09, 'triangle', .12], [988, .08, .18, 'triangle', .12]],
  bad: [[233, 0, .14, 'sawtooth', .07], [185, .1, .2, 'sawtooth', .07]],
  hurt: [[196, 0, .14, 'sawtooth', .09], [131, .08, .22, 'sawtooth', .09]],
  alert: [[330, 0, .12, 'square', .06], [330, .18, .12, 'square', .06], [440, .36, .24, 'square', .06]],
  win: [[523, 0, .12, 'triangle', .13], [659, .11, .12, 'triangle', .13], [784, .22, .12, 'triangle', .13],
    [1047, .33, .5, 'triangle', .14], [659, .33, .5, 'sine', .07], [784, .33, .5, 'sine', .07]],
  lose: [[392, 0, .16, 'triangle', .11], [330, .15, .16, 'triangle', .11], [262, .3, .4, 'triangle', .11]],
};

let context;
let muted = false;
try { muted = localStorage.getItem(storageKey) === '1'; } catch { /* Storage can be unavailable in private modes. */ }

export const isMuted = () => muted;

export function setMuted(value) {
  muted = value;
  try { localStorage.setItem(storageKey, value ? '1' : '0'); } catch { /* The choice then lasts for this visit. */ }
}

export function sfx(name, streak = 1) {
  if (muted || !globalThis.AudioContext) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    const now = context.currentTime;
    for (const [frequency, at, length, type, peak] of voices[name]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency * 2 ** (Math.min(12, Math.max(0, streak - 1)) / 12);
      gain.gain.setValueAtTime(0, now + at);
      gain.gain.linearRampToValueAtTime(peak, now + at + .008);
      gain.gain.exponentialRampToValueAtTime(.0001, now + at + length);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now + at);
      oscillator.stop(now + at + length + .03);
    }
  } catch { /* A game stays playable when audio cannot start. */ }
}
