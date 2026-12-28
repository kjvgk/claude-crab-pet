// Puts the crab on his stage and keeps track of where he is. The drawing itself is in art.js.
// The page sizes him: 120 px tall in his corner, 60 on the prompt box.

class Crab {
  constructor(host) {
    this.host = host;
    this.root = host.attachShadow({ mode: 'open' });
    this.shown = '';
  }

  // Draws a look. The same look is left alone, so its scene plays on; a new one walks on from where he stands.
  draw(look, { home, move, lights }) {
    const { mood, take, season, year, trait, n } = look;
    const counts = mood === 'sub' ? n.subs : mood === 'build' ? n.files : 0;
    const key = JSON.stringify([mood, take, season, year, trait, counts, home, move, lights]);
    if (key === this.shown) return;
    const from = this.shown ? this.position() : 1;
    this.shown = key;
    const art = Art.stageArt({ mood, take, season, year, trait, n, home, move, lights, from });
    this.root.innerHTML = `<style>:host{display:block}svg{overflow:visible;display:block}</style>${art}`;
    this.zone = this.root.querySelector('.st-zc');
  }

  // His box on the screen.
  box() { return this.zone.getBoundingClientRect(); }

  // 0 at the left end of the stage, 1 at home on the right.
  position() {
    const stage = this.host.getBoundingClientRect();
    const box = this.box();
    const scale = stage.height / Art.HEIGHT;
    const room = stage.width - Art.WIDTH * scale;
    return room > 1 ? Math.min(1, Math.max(0, (box.x - 8 * scale - stage.x) / room)) : 1;
  }

  // Eyes and a slight lean, from where the pointer is; null looks straight ahead.
  lookAt(point) {
    const { style } = this.host;
    if (!point) { for (const p of ['--ex', '--ey', '--shy']) style.removeProperty(p); return; }
    const box = this.box();
    const dx = point.x - (box.x + box.width / 2);
    const dy = point.y - (box.y + box.height / 2);
    const far = Math.hypot(dx, dy) || 1;
    const over = Math.abs(dx) < box.width / 2 && Math.abs(dy) < box.height / 2;
    style.setProperty('--ex', `${(1.5 * dx / Math.max(far, 40)).toFixed(2)}px`);
    style.setProperty('--ey', `${(1.2 * dy / Math.max(far, 40)).toFixed(2)}px`);
    style.setProperty('--shy', over || Math.abs(dx) > 110 ? '0px' : `${dx > 0 ? -3 : 3}px`);
  }
}

// The little hat on the button that takes the santa hat off and puts it back.
function hatIcon() {
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '-2 -10 23 12');
  svg.setAttribute('aria-hidden', 'true');
  for (const [cls, d] of [
    ['hat', 'M8-8h7v1h-7zM6-7h11v1h-11zM5-6h13v1h-13zM3-5h15v1h-15zM2-4h14v1h-14zM1-3h15v1h-15z'],
    ['fur', 'M-1-2h18v2h-18zM16-5h3v3h-3z'],
  ]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('class', cls);
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
