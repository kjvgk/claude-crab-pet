// The gradient that flows across the Claude Code logo while ultracode is on, as a stream.
// Recorded from Claude Code 2.1.358's own terminal animation: violet #AF87FF mixing towards white in
// steps 0..8, a 23-cell wave moving one cell to the left every 129.4 ms. One wave per logo row;
// test/fixtures/ultracode-recording.json is the recording.
const Stream = (() => {
  const WAVES = [
    [4, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 4, 7],
    [5, 3, 2, 3, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 7],
    [7, 6, 2, 2, 2, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2],
  ];
  const LENGTH = WAVES[0].length;
  const CYCLE_MS = 2976;
  const STEP_MS = CYCLE_MS / LENGTH;
  const CELL_W = 8;
  const CELL_H = 16; // terminal cells are about twice as tall as wide
  const COLS = 46;
  const SWAY = 6; // how far the current rises and falls

  const colour = (level) => `rgb(${175 + 8 * level} ${135 + 12 * level} 255)`;
  const level = (col, row, step) => WAVES[row][(col + step) % LENGTH];
  // Height of the current at a column, `turns` being the time in cycles. The crab rides the same curve.
  const height = (col, turns) => SWAY * Math.sin(2 * Math.PI * (col / LENGTH + turns));

  function draw(canvas, now) {
    const ratio = window.devicePixelRatio || 1;
    const width = COLS * CELL_W;
    const tall = WAVES.length * CELL_H + 2 * SWAY + 2;
    if (canvas.width !== Math.round(width * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(tall * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${tall}px`;
    }
    const g = canvas.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, width, tall);
    const step = Math.floor(now / STEP_MS);
    const turns = now / CYCLE_MS;
    for (let row = 0; row < WAVES.length; row++) {
      for (let col = 0; col < COLS; col++) {
        // Thin out at both ends, so it reads as water passing by rather than a bar.
        const edge = Math.min(1, (col + row) / 14, (COLS - col + (2 - row)) / 5);
        g.globalAlpha = Math.max(0, edge) * (row === 1 ? 1 : 0.82);
        g.fillStyle = colour(level(col, row, step));
        g.fillRect(col * CELL_W, SWAY + 1 + row * CELL_H + Math.round(height(col, turns) / 2) * 2, CELL_W + 0.5, CELL_H + 0.5);
      }
    }
    ripples(g, width, now, turns);
  }

  // Thin streaks of foam carried along the current, right to left, so the flow never seems to stop.
  const RIPPLES = [[20, 0.35, 26], [110, 1.3, 18], [190, 2.2, 30], [265, 0.8, 16], [330, 1.8, 22]]; // x, row, length
  function ripples(g, width, now, turns) {
    g.fillStyle = '#fff';
    for (const [start, row, length] of RIPPLES) {
      const x = (((start - now * 0.07) % width) + width) % width; // 70 px a second
      g.globalAlpha = 0.6 * Math.max(0, Math.min(1, x / 90, (width - x - length) / 40));
      g.fillRect(Math.round(x / 2) * 2, SWAY + 1 + Math.round((row * CELL_H + height(x / CELL_W, turns)) / 2) * 2, length, 2);
    }
    g.globalAlpha = 1;
  }

  // The same wave filling a button: the logo's three rows, stretched to the button's height.
  function fill(canvas, now) {
    const { clientWidth: width, clientHeight: tall } = canvas;
    if (!width) return; // hidden
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(tall * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(tall * ratio);
    }
    const g = canvas.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const step = Math.floor(now / STEP_MS);
    const rowHeight = tall / WAVES.length;
    for (let row = 0; row < WAVES.length; row++) {
      for (let col = 0; col * CELL_W < width; col++) {
        g.fillStyle = colour(level(col, row, step));
        g.fillRect(col * CELL_W, row * rowHeight, CELL_W + 0.5, rowHeight + 0.5);
      }
    }
  }

  // Where the crab floats: up and down with the current under it, with a slight tilt and drift.
  function ride(now) {
    const turns = now / CYCLE_MS;
    const col = COLS - 8; // the column under the crab
    const angle = 2 * Math.PI * (col / LENGTH + turns);
    return { x: 2 * Math.sin(angle), y: height(col, turns) * 0.8, tilt: -3 * Math.cos(angle) };
  }

  return { draw, fill, ride, WAVES, STEP_MS, CYCLE_MS, level, colour };
})();
