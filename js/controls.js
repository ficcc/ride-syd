// Taking the controls: the city fills the screen, and dragging, pinching,
// tapping and the keyboard steer it. The page behind waits where it was.
import { hand } from './road.js';
import { city } from './city.js';
import { clamp } from './world.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const stage = $('stage');
const ride = $('ride');
const land = $('land');

const DEGREE = Math.PI / 180;
const [LOWEST, HIGHEST] = [9 * DEGREE, 82 * DEGREE];
const [NEAREST, FURTHEST] = [110, 7000]; // Metres.
const EDGE = 9000; // How far from the middle the view may go.
const TAP = 8; // Px a finger may move and still be tapping.
const KINDS = { train: ['Train', 'train'], metro: ['Metro', 'metro'], lr: ['Light rail', 'lightrail'], bus: ['Bus', 'bus'], ferry: ['Ferry', 'ferry'] };

const arrow = (turn) => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" ${turn}><path d="M6 6.5A8 8 0 1 1 4 12M6 2v5h5" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>`;
stage.insertAdjacentHTML('beforeend', `
  <p id="who" aria-live="polite"></p>
  <div id="tools">
    <div class="kinds" role="group" aria-label="Show">
      ${Object.entries(KINDS).map(([kind, [name, colour]]) => `<button class="${colour}" data-kind="${kind}" aria-pressed="true">${name}</button>`).join('')}
    </div>
    <div class="moves">
      <button class="button small" id="left" aria-label="Spin left">${arrow('')}</button>
      <button class="button small" id="right" aria-label="Spin right">${arrow('style="transform: scaleX(-1)"')}</button>
      <button class="button small" id="nearer" aria-label="Zoom in">+</button>
      <button class="button small" id="further" aria-label="Zoom out">−</button>
      <button class="button small" id="light"></button>
      <button class="button small" id="another">Follow another</button>
      <button class="button small main" id="done">Back to the page</button>
    </div>
  </div>`);
const who = $('who');
// Everything but the city, for as long as someone is driving it.
const behind = () => document.querySelectorAll('header, .hero, .route, .card, #ride + .stop, #watch, #credits, footer');

let place = 0; // How far through the last stop the page was, 0 to 1.
const room = () => ride.offsetHeight - stage.offsetHeight;

export function takeControls() {
  if (city.driving || !hand.cityReady) return;
  place = (scrollY - hand.top) / Math.max(1, ride.offsetHeight);
  city.aim = { x: 150, z: -350, az: city.view.az + 0.5, el: 40 * DEGREE, d: 1500, lens: 1 };
  city.driving = true;
  city.follow = null;
  city.wish = null;
  root.classList.add('driving');
  behind().forEach((part) => { part.inert = true; });
  lightButton();
  say();
  city.resize();
  $('done').focus({ preventScroll: true });
}

export function giveBack() {
  if (!city.driving) return;
  city.driving = false;
  city.follow = null;
  city.wish = null;
  root.classList.remove('driving');
  behind().forEach((part) => { part.inert = false; });
  // The road is drawn again first, in case the phone was turned.
  dispatchEvent(new Event('resize'));
  hand.jump(hand.top + place * ride.offsetHeight);
  city.resize();
  const take = $('take');
  take.focus({ preventScroll: true });
  const box = take.getBoundingClientRect();
  if (box.top < 0 || box.bottom > innerHeight) hand.jump(hand.top + room());
}
city.lost = () => {
  giveBack();
  // The button that starts it is about to go.
  if (document.activeElement === $('take')) document.querySelector('.card a').focus({ preventScroll: true });
};
root.classList.add('controls');

function say() {
  if (!city.follow) {
    who.textContent = 'Drag to spin. Pinch or scroll to zoom. Tap a vehicle to ride along.';
    return;
  }
  const { kind, label } = city.follow;
  const [name, colour] = KINDS[kind];
  const tag = document.createElement('span');
  tag.className = `route-tag ${colour}`;
  tag.textContent = label;
  who.replaceChildren(tag, ` Riding along with this ${name.toLowerCase()}. It’s an example, not a live one.`);
}

function rideAlong(vehicle) {
  city.follow = vehicle;
  if (vehicle) {
    vehicle.hop = 1;
    city.aim.d = vehicle.kind === 'ferry' ? 420 : 300;
    city.aim.el = 28 * DEGREE;
  }
  say();
}

const spin = (turn) => { city.aim.az += turn; };
const tilt = (turn) => { city.aim.el = clamp(city.aim.el + turn, LOWEST, HIGHEST); };
const zoom = (times) => { city.aim.d = clamp(city.aim.d * times, NEAREST, FURTHEST); };
/** Slides the ground under the visitor's fingers. */
function slide(dx, dy) {
  if (city.follow) rideAlong(null);
  const { aim, view } = city;
  const metres = (aim.d * 1.1) / stage.clientHeight;
  const [cos, sin] = [Math.cos(view.az), Math.sin(view.az)];
  aim.x = clamp(aim.x - (dx * cos + dy * sin) * metres, -EDGE, EDGE);
  aim.z = clamp(aim.z - (dy * cos - dx * sin) * metres, -EDGE, EDGE);
}

// Buttons

const isNight = () => (city.wish ?? city.night) > 0.5;
function lightButton() {
  const next = isNight() ? 'Day' : 'Night';
  $('light').textContent = next;
  $('light').ariaLabel = `Switch to ${next.toLowerCase()}`;
}
$('take').addEventListener('click', takeControls);
$('done').addEventListener('click', giveBack);
$('left').addEventListener('click', () => spin(-0.6));
$('right').addEventListener('click', () => spin(0.6));
$('nearer').addEventListener('click', () => zoom(0.6));
$('further').addEventListener('click', () => zoom(1.6));
$('light').addEventListener('click', () => {
  city.wish = isNight() ? 0 : 1;
  lightButton();
});
$('another').addEventListener('click', () => {
  const others = city.fleet.filter((v) => v !== city.follow && city.shown[v.kind] && Math.hypot(...city.place(v)) < 4200);
  if (others.length) rideAlong(others[Math.floor(Math.random() * others.length)]);
});
stage.querySelector('.kinds').addEventListener('click', ({ target }) => {
  const { kind } = target.dataset;
  if (!kind) return;
  city.shown[kind] = !city.shown[kind];
  target.ariaPressed = String(city.shown[kind]);
  if (city.follow?.kind === kind && !city.shown[kind]) rideAlong(null);
});

// Mouse and fingers

const fingers = new Map();
let moved = 0;
let gap = 0;

land.addEventListener('pointerdown', (event) => {
  if (!city.driving) return;
  land.setPointerCapture(event.pointerId);
  if (fingers.size === 0) moved = 0;
  fingers.set(event.pointerId, [event.clientX, event.clientY]);
  gap = 0;
});
land.addEventListener('pointermove', (event) => {
  if (!city.driving) return;
  const was = fingers.get(event.pointerId);
  if (!was) {
    land.classList.toggle('over', Boolean(city.hit(event.clientX, event.clientY)));
    return;
  }
  const [dx, dy] = [event.clientX - was[0], event.clientY - was[1]];
  moved += Math.abs(dx) + Math.abs(dy);
  fingers.set(event.pointerId, [event.clientX, event.clientY]);
  if (fingers.size === 2) {
    const [a, b] = [...fingers.values()];
    const now = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (gap && now) zoom(gap / now);
    gap = now;
    if (!city.follow) slide(dx / 2, dy / 2);
  } else if (fingers.size === 1) {
    if (event.buttons === 2 || event.shiftKey) slide(dx, dy);
    else {
      spin(-dx * 0.006);
      tilt(dy * 0.004);
    }
  }
});
function lift(event) {
  if (!fingers.delete(event.pointerId)) return;
  gap = 0;
  if (event.type !== 'pointerup' || moved >= TAP || fingers.size) return;
  const vehicle = city.driving && city.hit(event.clientX, event.clientY);
  if (vehicle) rideAlong(vehicle);
}
land.addEventListener('pointerup', lift);
land.addEventListener('pointercancel', lift);
land.addEventListener('contextmenu', (event) => { if (city.driving) event.preventDefault(); });
land.addEventListener('wheel', (event) => {
  if (!city.driving) return;
  event.preventDefault();
  // Browsers report a pinch on a trackpad as a small turn of the wheel with Ctrl held.
  zoom(Math.exp(event.ctrlKey ? clamp(event.deltaY, -25, 25) * 0.01 : event.deltaY * 0.0012));
}, { passive: false });

// Keyboard

const KEYS = {
  Escape: giveBack,
  ArrowLeft: () => spin(-0.2),
  ArrowRight: () => spin(0.2),
  ArrowUp: () => tilt(0.08),
  ArrowDown: () => tilt(-0.08),
  '+': () => zoom(0.8),
  '=': () => zoom(0.8),
  '-': () => zoom(1.25),
};
addEventListener('keydown', (event) => {
  const act = KEYS[event.key];
  // Ctrl and plus is the browser's own zoom.
  if (!city.driving || !act || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  act();
});
