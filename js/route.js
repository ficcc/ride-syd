// The arithmetic of the road: where it goes, and where the bus is on it for any
// scroll position. Nothing here touches the page, so it can be tested alone.
// All numbers are in px, measured from the top of the main part of the page.

/** The bus is drawn from 50 degrees up, on the page and in the city. */
export const TILT = (50 * Math.PI) / 180;
/** In its picture the bus sits a little lower than the middle. */
const LOWER = (1.2 / 12) * Math.cos(TILT);
const FRAMES = 64;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const mix = (from, to, share) => from + (to - from) * share;

/**
 * A road from under the board (`start`), past each section (`tops`), and one
 * screen into the city, where it runs straight down the centre.
 */
export function layRoad({ start, tops, city, stageHeight, left, right, centre, phone, busSize }) {
  let x = left;
  let path = `M${left} ${start - busSize * 1.1}`;
  // Down the lane, round a bend, across, and round another.
  function changeTo(lane, by) {
    if (lane === x) return;
    const way = Math.sign(lane - x);
    const r = Math.min(phone ? 56 : 126, Math.abs(lane - x) / 2);
    const top = by - 2 * r;
    path += ` L${x} ${top} A${r} ${r} 0 0 ${way > 0 ? 0 : 1} ${x + way * r} ${top + r}`
      + ` L${lane - way * r} ${top + r} A${r} ${r} 0 0 ${way > 0 ? 1 : 0} ${lane} ${by}`;
    x = lane;
  }
  const stops = tops.map((top, i) => {
    changeTo(phone || i % 2 ? left : right, top - 44);
    return { x, y: top + (phone ? 34 : 78) };
  });
  changeTo(centre, city - (phone ? 24 : 34));
  path += ` L${centre} ${city + stageHeight}`;
  return { path, stops };
}

/**
 * Where the bus should be, and when: at the start, at each stop, and in the
 * middle of the city's first view. `s` is how far along the road, `y` the scroll
 * position it belongs to, and `wait` how much scrolling it stands still for,
 * each side. `offset` is the header's height, and `total` the road's length.
 */
export function timetable({ start, stops, city, stageHeight, screen, offset, phone, busSize, lengthAt, total }) {
  const eye = screen * (phone ? 0.4 : 0.46);
  const table = stops.map((stop) => ({
    s: lengthAt(stop.y), y: stop.y + offset - eye, wait: screen * 0.12,
  }));
  const first = start + (phone ? 62 : 112);
  const room = Math.max(1, table[0].y - table[0].wait);
  const middle = city + stageHeight / 2 - busSize * LOWER;
  return [
    { s: lengthAt(first), y: 0, wait: Math.min(room * 0.6, Math.max(screen * 0.03, first + offset - screen * 0.8)) },
    ...table,
    { s: total - (city + stageHeight - middle), y: city + offset, wait: 0 },
  ];
}

/**
 * Where the bus is for a scroll position: how far along the road, on which leg,
 * and what share of that leg is done. With `calm` it only ever stands at a stop.
 */
export function whereIs(table, scroll, calm) {
  const last = table.length - 2;
  let leg = 0;
  while (leg < last && scroll > table[leg + 1].y - table[leg + 1].wait) leg += 1;
  const [from, to] = [table[leg], table[leg + 1]];
  const leaves = from.y + from.wait;
  const along = clamp((scroll - leaves) / Math.max(1, to.y - to.wait - leaves), 0, 1);
  if (calm) {
    const next = along >= 0.5 && leg < last ? 1 : 0;
    return { s: table[leg + next].s, leg: leg + next, along: 0 };
  }
  // Into the city it sets off gently and arrives at full speed.
  const share = leg === last
    ? along * (0.4 + along * (1.2 - 0.6 * along))
    : 0.25 * along + 0.75 * along * along * (3 - 2 * along);
  return { s: mix(from.s, to.s, share), leg, along };
}

/** Which of the 64 pictures shows the bus facing this way on the screen. */
export function frameFor(dx, dy) {
  const turn = Math.atan2(-dy / Math.sin(TILT), dx) / (2 * Math.PI);
  return (Math.round(turn * FRAMES) + FRAMES) % FRAMES;
}
