import type { Sound } from './practice';

// Soft stereo noise, generated in memory after a user gesture. No media
// requests or microphone input. A slow tide modulates the shore sound.
export function playAmbience(sound: Exclude<Sound, 'silent'>, volume: number, onError: () => void) {
  const ctx = new AudioContext();
  const shore = sound === 'shore';
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);
  const buffer = ctx.createBuffer(2, ctx.sampleRate * 8, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = shore ? 720 : 2400;
  filter.Q.value = -3;
  const swell = ctx.createGain();
  swell.gain.value = .64;
  const wave = ctx.createOscillator();
  wave.frequency.value = shore ? .113 : .19;
  const depth = ctx.createGain();
  depth.gain.value = shore ? .45 : .055;
  wave.connect(depth).connect(swell.gain);
  noise.connect(filter).connect(swell).connect(master);
  master.gain.setTargetAtTime(volume / 100 * (shore ? .44 : .22), ctx.currentTime, .25);
  wave.start();
  noise.start();
  let closed = false;
  function stop() {
    if (closed) return;
    closed = true;
    document.removeEventListener('visibilitychange', visibility);
    master.gain.setTargetAtTime(0, ctx.currentTime, .025);
    window.setTimeout(() => void ctx.close().catch(() => {}), 140);
  }
  function visibility() {
    const transition = document.hidden ? ctx.suspend() : ctx.resume();
    transition.catch(() => { if (!closed) { stop(); onError(); } });
  }
  document.addEventListener('visibilitychange', visibility);
  visibility();
  return stop;
}
