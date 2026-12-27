// The page is the route: scrolling drives a toy bus along a road drawn behind
// the sections. The road is drawn again whenever the page changes shape.
import { calm, flap, phone } from './start.js';
import { TILT, frameFor, layRoad, timetable, whereIs } from './route.js';

const main = document.querySelector('main');
const route = document.querySelector('.route');
const ride = document.getElementById('ride');
const stage = document.getElementById('stage');
const sections = [...document.querySelectorAll('.route > .stop')];
const signs = sections.map((section) => section.querySelector('.sign .flap'));
const root = document.documentElement;

main.insertAdjacentHTML('afterbegin', `
  <svg id="road" aria-hidden="true"></svg>
  <div id="bus" aria-hidden="true"><div class="beam"></div><div class="body"></div><span class="tag">333</span></div>
  <i class="ruler"></i>`);
const svg = document.getElementById('road');
const bus = document.getElementById('bus');
const body = bus.querySelector('.body');
const beam = bus.querySelector('.beam');
// As tall as the screen with a phone's address bar showing, so hiding the bar moves nothing.
const ruler = main.querySelector('.ruler');

const STEP = 4;
const SMOOTH = 9; // How fast the bus catches up with the scroll, per second.
const PULL_OUT = 1.7; // Seconds.

const SIZES = {
  phone: { roadWidth: 36, busSize: 86, dash: { on: 14, off: 14, width: 3 } },
  middle: { roadWidth: 76, busSize: 176, dash: { on: 26, off: 24, width: 5 } },
  wide: { roadWidth: 92, busSize: 212, dash: { on: 26, off: 24, width: 5 } },
};

/** What the 3D city needs to take over exactly where the page leaves off. */
export const hand = {
  /** The smoothed scroll position that the page and the city both follow. */
  soft: scrollY,
  /** The scroll position where the city fills the screen. */
  top: Infinity,
  busSize: 0,
  roadWidth: 0,
  /** The dashes, and how far through one the middle of the city's first view is. */
  dash: { on: 1, off: 1, width: 1, at: 0 },
  /** How far along the road the bus goes for each px of scrolling, as it arrives. */
  speed: 1,
  cityReady: false,
  /** Whether the city's bus is the one showing. */
  over: false,
  jump(y) {
    scrollTo(0, y);
    hand.soft = scrollY;
  },
};

let points = []; // x, y, x, y... every STEP px along the road.
let table = [];
let shape = '';
let marks; // Scroll positions down the page that mean the same place at any width.
let lastWidth = 0;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const mix = (from, to, share) => from + (to - from) * share;

function boxIn(element) {
  const box = element.getBoundingClientRect();
  const origin = main.getBoundingClientRect();
  return { left: box.left - origin.left, right: box.right - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top };
}

/** The way on from the city: only planned until launch day, when the section loses the word "building". */
function wayAhead({ left, centre, roadWidth, dash }) {
  const next = ride.nextElementSibling;
  const from = boxIn(ride).bottom;
  const heading = boxIn(next.querySelector('h2')).top;
  const r = Math.min(phone.matches ? 56 : 110, (centre - left) / 2);
  const d = `M${centre} ${from} L${centre} ${from + 24} A${r} ${r} 0 0 1 ${centre - r} ${from + 24 + r} L${left + r} ${from + 24 + r}`
    + ` A${r} ${r} 0 0 0 ${left} ${from + 24 + 2 * r} L${left} ${heading + (phone.matches ? 90 : 120)}`;
  return next.classList.contains('building')
    ? `<path class="plan" d="${d}" stroke-width="${roadWidth + 6}" stroke-dasharray="18 14"/>
       <path class="bare" d="${d}" stroke-width="${roadWidth}"/>
       <path class="plan" d="${d}" stroke-width="3" stroke-dasharray="4 14"/>`
    : roadway(d, roadWidth, dash);
}

const roadway = (d, width, dash) => `
  <path class="kerb" d="${d}" stroke-width="${width + 6}"/>
  <path class="tar" d="${d}" stroke-width="${width}"/>
  <path class="dash" d="${d}" stroke-width="${dash.width}" stroke-dasharray="${dash.on} ${dash.off}"/>`;

function bay({ x, y }, roadWidth) {
  const [width, height] = [roadWidth * 0.74, phone.matches ? 96 : 176];
  const words = phone.matches ? '' : `<text x="${x}" y="${y + height / 2 + 20}">BUS STOP</text>`;
  return `<rect class="bay" x="${x - width / 2}" y="${y - height / 2}" width="${width}" height="${height}" rx="4" stroke-width="3"/>${words}`;
}

function draw() {
  if (root.classList.contains('driving')) return;
  const now = [main.offsetWidth, main.offsetHeight, main.offsetTop, ruler.offsetHeight, stage.offsetHeight, ride.offsetTop].join();
  if (now === shape) return;
  shape = now;

  const width = main.clientWidth;
  const small = phone.matches;
  const { roadWidth, busSize, dash } = SIZES[small ? 'phone' : width > 1180 ? 'wide' : 'middle'];
  // The lanes run down the edges of the column that holds the words.
  const column = boxIn(route);
  const inset = (small ? 16 : 24) + (small ? roadWidth / 2 + 3 : width > 1180 ? 74 : roadWidth / 2 + 7);
  const place = {
    start: boxIn(document.querySelector('.hero')).bottom,
    tops: sections.map((section) => boxIn(section).top),
    city: boxIn(ride).top,
    stageHeight: stage.offsetHeight,
    left: column.left + inset,
    right: column.right - inset,
    centre: width / 2,
    phone: small,
    busSize,
  };
  const { path, stops } = layRoad(place);
  // It runs on under the city, for anyone who gets there before the city does.
  const under = `${path} L${place.centre} ${boxIn(ride).bottom}`;
  bus.style.setProperty('--bus', `${busSize}px`);
  svg.setAttribute('viewBox', `0 0 ${width} ${main.offsetHeight}`);
  svg.innerHTML = `${roadway(under, roadWidth, dash)}
    ${stops.map((stop) => bay(stop, roadWidth)).join('')}
    <g id="ahead">${wayAhead({ ...place, roadWidth, dash })}</g>`;

  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  line.setAttribute('d', path);
  const total = line.getTotalLength();
  points = [];
  for (let s = 0; s <= total; s += STEP) {
    const { x, y } = line.getPointAtLength(s);
    points.push(x, y);
  }
  const lengthAt = (y) => {
    let i = 0;
    while (i < points.length / 2 - 1 && points[i * 2 + 1] < y) i += 1;
    return i * STEP;
  };
  table = timetable({ ...place, stops, screen: ruler.offsetHeight, offset: main.offsetTop, lengthAt, total });
  const [before, last] = table.slice(-2);
  Object.assign(hand, {
    top: last.y,
    busSize,
    roadWidth,
    dash: { ...dash, at: (total - place.stageHeight / 2) % (dash.on + dash.off) },
    speed: (last.s - before.s) / (last.y - before.y - before.wait),
  });
  keepPlace(width);
}

/** Turning a phone changes how long the page is: this keeps the visitor at the same part of it. */
function keepPlace(width) {
  const old = marks;
  marks = [...table.flatMap(({ y, wait }) => [Math.max(0, y - wait), y + wait]), hand.top + ride.offsetHeight - stage.offsetHeight, root.scrollHeight - innerHeight];
  if (old && width !== lastWidth) {
    const next = Math.max(1, old.findIndex((mark) => mark >= hand.soft));
    const share = clamp((hand.soft - old[next - 1]) / Math.max(1, old[next] - old[next - 1]), 0, 1);
    hand.jump(mix(marks[next - 1], marks[next], share));
  }
  lastWidth = width;
}

function pointAt(s) {
  const k = clamp(s / STEP, 0, points.length / 2 - 1.001);
  const i = Math.floor(k);
  return [mix(points[i * 2], points[i * 2 + 2], k - i), mix(points[i * 2 + 1], points[i * 2 + 3], k - i)];
}

/** The sign at each stop counts the bus in. */
const told = [];
function tell(s) {
  signs.forEach((sign, i) => {
    const left = table[i + 1].s - s;
    const words = Math.abs(left) < 12 ? 'Now' : left < 0 ? 'Left' : `${Math.min(9, Math.ceil(left / 330))} min`;
    sections[i].classList.toggle('here', left < 260);
    if (told[i] === words) return;
    told[i] = words;
    flap(sign, words, 5);
  });
}

let settled = false; // Whether the browser has finished opening the page where it was left.
let out = calm ? 1 : 0; // How far the bus has pulled out from under the board.
let bounce = 0;
let was = 0;
let time = 0;

function drive(now) {
  requestAnimationFrame(drive);
  const seconds = Math.min(0.1, (now - time) / 1000);
  time = now;
  if (document.hidden) return;
  standBus(seconds);
}

/** Puts the bus where the scroll says it is by now. */
function standBus(seconds) {
  if (!table.length || root.classList.contains('driving')) return;
  const gap = scrollY - hand.soft;
  const jump = calm || !settled || Math.abs(gap) < 0.3 || Math.abs(gap) > innerHeight * 6;
  hand.soft = jump ? scrollY : hand.soft + gap * (1 - Math.exp(-seconds * SMOOTH));

  let { s, leg, along } = whereIs(table, hand.soft, calm);
  out = leg > 0 ? 1 : Math.min(1, out + seconds / PULL_OUT);
  if (out < 1) s = mix(hand.busSize * 0.5, s, 1 - (1 - out) ** 3);

  const leaving = leg === table.length - 2;
  const reach = hand.busSize * 0.22;
  const [x1, y1] = pointAt(s - reach);
  const [x2, y2] = pointAt(s + reach);
  // While the city fills the screen, the bus stays in the middle of it.
  const pinned = leaving ? clamp(scrollY - hand.top, 0, ride.offsetHeight - stage.offsetHeight) : 0;
  const speed = Math.abs(s - was);
  was = s;
  bounce = mix(bounce, clamp(speed / 6, 0, 1), 0.2);
  const shake = calm || bounce < 0.01 ? 0 : Math.sin(time * 0.045) * 1.6 * bounce * (leaving ? 1 - along : 1);
  const frame = frameFor(x2 - x1, y2 - y1);
  bus.style.transform = `translate(${((x1 + x2) / 2).toFixed(1)}px, ${((y1 + y2) / 2 + pinned + shake).toFixed(1)}px)`;
  body.style.backgroundPosition = `${((frame % 8) / 7) * 100}% ${(Math.floor(frame / 8) / 7) * 100}%`;
  beam.style.transform = `rotate(${Math.atan2(y2 - y1, x2 - x1)}rad)`;
  beam.style.opacity = leaving ? clamp((1 - along) * 4, 0, 1) : 1;
  // Over the city as it arrives. Where a picture stands in, it goes under that, with its road.
  bus.style.zIndex = leaving && root.classList.contains('ride') ? 3 : '';
  hand.over = !calm && hand.cityReady && hand.soft >= hand.top - 0.5;
  bus.style.visibility = hand.over ? 'hidden' : '';
  tell(s);
}

/** Draws the road again, and moves the bus along with it before anyone sees. */
const drawAgain = () => {
  draw();
  standBus(0);
};
drawAgain();
root.dataset.road = 'drawn'; // The page's first script waits for this.
new ResizeObserver(drawAgain).observe(main);
addEventListener('resize', drawAgain);
document.fonts.ready.then(() => {
  shape = '';
  drawAgain();
});
addEventListener('load', () => setTimeout(() => { settled = true; }, 300));
if (document.readyState === 'complete') settled = true;
requestAnimationFrame(drive);
