// Petting: the pointer wiggled quickly back and forth over the crab.
function petDetector({ reversals = 4, within = 800, travel = 4 } = {}) {
  let last = null;
  let heading = 0;
  let turns = [];
  // Feed pointer positions; true while they count as petting.
  return (x, now) => {
    if (last === null || now - last.now > within) { last = { x, now }; heading = 0; turns = []; return false; }
    const moved = x - last.x;
    if (Math.abs(moved) >= travel) {
      const direction = Math.sign(moved);
      if (heading && direction !== heading) turns.push(now);
      heading = direction;
      last = { x, now };
    }
    turns = turns.filter((t) => now - t <= within);
    return turns.length >= reversals;
  };
}
