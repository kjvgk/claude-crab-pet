// The crab, drawn on a pixel grid: 1 unit = 1 pixel-art cell, body is 16 cells wide.
const SVG = 'http://www.w3.org/2000/svg';

// One path per colour, so no hairline seams show between cells while it squashes and tilts.
function pixels(cls, rects) {
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('class', cls);
  path.setAttribute('d', rects.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join(''));
  return path;
}

function group(cls, ...children) {
  const g = document.createElementNS(SVG, 'g');
  g.setAttribute('class', cls);
  g.append(...children);
  return g;
}

const HAT = [[8, -8, 7, 1], [6, -7, 11, 1], [5, -6, 13, 1], [3, -5, 15, 1], [2, -4, 14, 1], [1, -3, 15, 1]];
const FUR = [[-1, -2, 18, 2], [16, -5, 3, 3]];

function crabSvg() {
  // Eyes squeezed into > and <, one cell per step.
  const chevron = (x, dir) => [0, 1, 2, 1, 0].map((dx, i) => [x + dx * dir, 2 + i, 1, 1]);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '-4 -8 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(
    pixels('leg leg-a', [[0, 11, 2, 5], [10, 11, 2, 5]]),
    pixels('leg leg-b', [[4, 11, 2, 5], [14, 11, 2, 5]]),
    group('upper',
      pixels('body', [[0, 0, 16, 12], [-4, 4, 4, 4], [16, 4, 4, 4]]),
      pixels('eyes eyes-open', [[2, 2, 2, 2], [12, 2, 2, 2]]),
      pixels('eyes eyes-smile', [...chevron(2, 1), ...chevron(13, -1)]),
      group('santa', pixels('hat', HAT), pixels('fur', FUR))),
  );
  return svg;
}

// The little hat on the button that takes the santa hat off and puts it back.
function hatIcon() {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '-2 -10 23 12');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(pixels('hat', HAT), pixels('fur', FUR));
  return svg;
}
