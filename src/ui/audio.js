// Cannon boom, synthesized with Web Audio.
export const CANNON_GAP = 0.6;

// Start times for `count` booms: none before `now`, each 0.6 s after the one before (`last`).
export function cannonTimes(now, count, last = -Infinity) {
  const times = [];
  let prev = last;
  for (let i = 0; i < count; i++) {
    prev = Math.max(now, prev + CANNON_GAP);
    times.push(prev);
  }
  return times;
}

export function makeAudio(AudioCtx = globalThis.AudioContext ?? globalThis.webkitAudioContext) {
  let ctx = null;
  let last = -Infinity;
  const get = () => {
    if (!ctx && AudioCtx) {
      try {
        ctx = new AudioCtx();
      } catch {
        ctx = null;
      }
    }
    return ctx;
  };

  function boom(c, at) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, at);
    osc.frequency.exponentialRampToValueAtTime(35, at + 0.5);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.9, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
    osc.connect(gain).connect(c.destination);
    osc.start(at);
    osc.stop(at + 1.5);
    // A short noise burst for the crack.
    const len = Math.floor(c.sampleRate * 0.15);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = c.createBufferSource();
    const ng = c.createGain();
    ng.gain.value = 0.5;
    src.buffer = buf;
    src.connect(ng).connect(c.destination);
    src.start(at);
  }

  return {
    // Browsers keep the context suspended until a click or key press.
    resume() {
      const c = get();
      if (c && c.state === 'suspended') c.resume?.();
    },
    cannon() {
      const c = ctx; // never created before the first gesture
      if (!c || c.state !== 'running') return;
      const [at] = cannonTimes(c.currentTime, 1, last);
      last = at;
      boom(c, at);
    },
  };
}
