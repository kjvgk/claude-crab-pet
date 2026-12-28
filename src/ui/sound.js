// Three short chimes, made on the spot. Off until switched on in the panel.
const Sound = (() => {
  const TUNES = { ask: [[660, 0], [880, 0.12]], done: [[523, 0], [659, 0.1], [784, 0.2]], error: [[330, 0], [247, 0.16]] };
  let audio;
  function play(name) {
    audio ??= new AudioContext();
    for (const [hz, at] of TUNES[name]) {
      const t = audio.currentTime + at;
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.type = 'triangle';
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      tone.connect(gain).connect(audio.destination);
      tone.start(t);
      tone.stop(t + 0.3);
    }
  }
  return { play };
})();
