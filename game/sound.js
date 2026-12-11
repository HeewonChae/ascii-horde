"use strict";

// A tiny WebAudio synth. Every sound is an oscillator or a noise burst made here; nothing is loaded.
const Sound = (() => {
  const MUTE_KEY = "ascii-horde.muted";
  const MASTER_VOLUME = 0.5;
  let ac = null, master = null, noiseBuf = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === "1"; } catch { /* storage blocked */ }
  const lastAt = {};

  // Browsers only allow sound after a tap, click or key press, so this is called from input handlers.
  function unlock() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = muted ? 0 : MASTER_VOLUME;
      master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ac.state === "suspended") ac.resume().catch(() => {});
  }

  function envelope(vol, at, dur) {
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(master);
    return g;
  }

  function tone(freq, dur, { type = "square", vol = 0.1, to = 0, delay = 0 } = {}) {
    const at = ac.currentTime + delay;
    const osc = ac.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    osc.connect(envelope(vol, at, dur));
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  function noise(dur, vol, delay = 0) {
    const at = ac.currentTime + delay;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    src.connect(envelope(vol, at, dur));
    src.start(at);
    src.stop(at + dur + 0.02);
  }

  const arp = (notes, step, opt) => notes.forEach((f, i) => tone(f, step * 1.6, { ...opt, delay: i * step }));

  // name: [minimum seconds between two plays, how to play it]
  const SFX = {
    hit: [0.06, () => tone(190, 0.05, { vol: 0.04, to: 120 })],
    kill: [0.05, () => noise(0.06, 0.07)],
    gem: [0.04, () => tone(880, 0.07, { type: "sine", vol: 0.07, to: 1320 })],
    heal: [0, () => arp([523, 659, 784], 0.06, { type: "sine", vol: 0.1 })],
    whip: [0, () => noise(0.09, 0.035)],
    nova: [0, () => tone(95, 0.28, { type: "sine", vol: 0.16, to: 40 })],
    hurt: [0.25, () => tone(120, 0.14, { type: "sawtooth", vol: 0.1, to: 70 })],
    hex: [0.1, () => tone(420, 0.16, { type: "triangle", vol: 0.07, to: 200 })],
    level: [0, () => arp([523, 659, 784, 1047], 0.07, { vol: 0.08 })],
    pick: [0, () => tone(660, 0.09, { vol: 0.07, to: 990 })],
    ui: [0, () => tone(440, 0.04, { vol: 0.05 })],
    swarm: [0, () => arp([740, 554, 740, 554], 0.14, { vol: 0.08 })],
    elite: [0, () => { tone(82, 0.9, { type: "sawtooth", vol: 0.14, to: 48 }); noise(0.5, 0.06); }],
    chest: [0, () => arp([784, 988, 1175, 1568], 0.08, { type: "triangle", vol: 0.12 })],
    win: [0, () => arp([523, 659, 784, 1047, 784, 1047, 1319], 0.12, { vol: 0.09 })],
    lose: [0, () => arp([392, 330, 262, 196], 0.2, { type: "sawtooth", vol: 0.09 })],
  };

  function play(name) {
    if (!ac || muted || ac.state !== "running") return;
    const [gap, fn] = SFX[name];
    if (ac.currentTime - (lastAt[name] ?? -1) < gap) return;
    lastAt[name] = ac.currentTime;
    fn();
  }

  function toggle() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : MASTER_VOLUME;
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* storage blocked */ }
    return muted;
  }

  return { unlock, play, toggle, get muted() { return muted; } };
})();
