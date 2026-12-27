// The last stop: the page's road runs on into a 3D Sydney. Until it has loaded,
// and wherever 3D does not work, the page's own road or a picture stands in.
import { calm, dark, flap, paused, phone, saving } from './start.js';
import { hand } from './road.js';
import { TILT } from './route.js';
import { buildWorld, clamp, ease, fetchPacked, mix, routesOf } from './world.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const ride = $('ride');
const stage = $('stage');
const DEGREE = Math.PI / 180;

stage.insertAdjacentHTML('afterbegin', `
  <canvas id="land" role="img" aria-label="A toy model of Sydney, with trains, metro, light rail, buses and ferries moving through it. With the controls, arrow keys spin and tilt it, plus and minus zoom, and Escape goes back to the page."></canvas><canvas id="labels" aria-hidden="true"></canvas>
  <p class="note">Getting the city ready</p>
  <p class="next sign" aria-hidden="true"><span class="tag">333</span> <span class="flap"></span></p>
  <button class="button small" id="hold">Pause</button>`);
const land = $('land');
const labels = $('labels');
const pen = labels.getContext('2d');
const nextStop = stage.querySelector('.next .flap');

paused.listen((on) => { $('hold').textContent = on ? 'Play' : 'Pause'; });
$('hold').addEventListener('click', () => paused.set(!paused.on));

// The ride: from the one straight stretch of the 333 that is long enough to
// line up with the page, on Oxford Street, to Circular Quay.
const JOIN = 7740; // Metres along the route.
const QUAY = 10040;
const HARBOUR = { x: 150, z: -350, az: -12 * DEGREE };
const BUS_LENGTH = 12; // Metres.
const TOY = 2.9; // Vehicles are drawn this many times larger than life.
const OUTLINE = 0.21; // Metres: the bus's dark edge in the page's picture.
const NARROW = 0.4 * DEGREE; // The lens at the join: so long that the city is as flat as the page.

const COLOURS = { train: '#F6891F', metro: '#168388', lr: '#EE343F', bus: '#00B5EF', ferry: '#5AB031' };
const WHITE_ON = ['metro', 'lr'];
const SPEED = { bus: 15, train: 34, lr: 13, metro: 36, ferry: 17 }; // Metres a second.
// Route, kind, how many, which way, which of the route's lines, and where they start.
const SERVICES = [
  ['333', 'bus', 5, 1, 0, 0], ['333', 'bus', 5, 1, 1, 0.3], ['343', 'bus', 4, 1, 0, 0], ['343', 'bus', 3, -1, 0, 0.4],
  ['304', 'bus', 4, 1, 0, 0], ['304', 'bus', 4, 1, 1, 0.2], ['L2', 'lr', 3, 1, 0, 0], ['L2', 'lr', 3, -1, 0, 0.3],
  ['L3', 'lr', 3, 1, 0, 0.6], ['L1', 'lr', 2, 1, 0, 0], ['T1', 'train', 5, 1, 0, 0], ['T1b', 'train', 4, 1, 0, 0],
  ['T2', 'train', 3, 1, 0, 0], ['T8', 'train', 3, 1, 0, 0], ['T4', 'train', 3, 1, 0, 0], ['M1', 'metro', 5, 1, 0, 0],
  ['M1', 'metro', 4, -1, 0, 0.2], ['F1', 'ferry', 3, 1, 0, 0.15], ['F1', 'ferry', 2, -1, 0, 0.6], ['F2', 'ferry', 2, 1, 0, 0],
  ['F4', 'ferry', 2, 1, 0, 0], ['F9', 'ferry', 3, 1, 0, 0], ['F6', 'ferry', 2, 1, 0, 0], ['F5', 'ferry', 2, 1, 0, 0],
];

let settle;
/** The running city, for the controls and the tests. */
export const city = {
  /** Resolves to true once the city is showing, or false if it cannot. */
  ready: new Promise((done) => { settle = done; }),
  fleet: [],
  shown: { train: true, metro: true, lr: true, bus: true, ferry: true },
  /** Where the camera looks, from which way (az), how high (el) and how far (d); `lens` narrows it. */
  view: { ...HARBOUR, el: 42 * DEGREE, d: 1900, lens: 1 },
  /** Where the camera is heading while someone has the controls. */
  aim: null,
  driving: false,
  follow: null,
  /** How dark it is, 0 to 1, and what someone asked for, if they did. */
  night: 0,
  wish: null,
  place: () => [0, 0],
  hit: () => undefined,
  bus: () => ({ x: 0, y: 0, size: 0, shown: false }),
  resize() {},
  /** Called if the 3D stops working. */
  lost() {},
};

/** The page's colours as they are now, whatever the theme or contrast. */
function pageColours() {
  const probe = document.createElement('i');
  probe.style.forcedColorAdjust = 'none';
  root.append(probe);
  const colours = Object.fromEntries(['ground', 'tar', 'kerb', 'dash'].map((name) => {
    probe.style.color = `var(--${name})`;
    return [name, getComputedStyle(probe).color];
  }));
  probe.remove();
  return colours;
}

async function start() {
  const [T, map, models] = await Promise.all([
    import('./three.module.js'), fetchPacked('assets/city.bin'), fetchPacked('assets/vehicles.bin'),
  ]);
  T.ColorManagement.enabled = false; // Its colours are the page's, not a photograph's.
  const renderer = new T.WebGLRenderer({ canvas: land, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.LinearSRGBColorSpace;
  renderer.autoClear = false;

  const routes = routesOf(map);
  const street = routes['333'][0];
  const world = buildWorld(T, map, models, { route: street, from: JOIN - 740, zero: JOIN });
  const dress = () => world.wear(pageColours());
  dress();
  dark.addEventListener('change', dress);

  // The traffic

  const enough = (count) => (phone.matches ? Math.ceil(count / 2) : count);
  for (const [name, kind, count, way, line, first] of SERVICES) {
    const route = routes[name][line] ?? routes[name][0];
    for (let i = 0; i < enough(count); i += 1) {
      city.fleet.push({
        ...world.vehicle(kind), kind, route, way, label: name.replace('b', ''), from: route.length * ((i + 0.37 + first) / enough(count)), hop: 0,
      });
    }
  }
  const star = { ...world.vehicle('bus'), kind: 'bus', route: street, way: 1, label: '333', hop: 0, s: JOIN };
  let clock = 0;
  const along = (v) => {
    if (v === star) return star.s;
    const { length } = v.route;
    return (((v.from + SPEED[v.kind] * clock * v.way) % length) + length) % length;
  };
  city.place = (v) => v.route.at(along(v));
  /** Its middle and direction, from where its two ends are. */
  function pose(v, length) {
    const s = along(v);
    const [a, b] = [v.route.at(s - (v.way * length) / 2), v.route.at(s + (v.way * length) / 2)];
    return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, turn: -Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }

  // The camera

  // Which way the street runs, over 500 metres rather than at each corner.
  const headings = [];
  for (let s = 0; s <= street.length; s += 40) {
    const [a, b] = [street.at(s - 260), street.at(s + 260)];
    headings.push(unwrap(-Math.atan2(b[1] - a[1], b[0] - a[0]), headings.at(-1) ?? 0));
  }
  const heading = (s) => {
    const k = clamp(s / 40, 0, headings.length - 1.001);
    return mix(headings[Math.floor(k)], headings[Math.floor(k) + 1], k % 1);
  };
  const [before, after] = [street.at(JOIN - 200), street.at(JOIN + 200)];
  const joinHeading = unwrap(-Math.atan2(after[1] - before[1], after[0] - before[0]), heading(JOIN));

  const camera = new T.PerspectiveCamera();
  const point = new T.Vector3();
  let [width, height, sharpness] = [1, 1, 1];
  const lens = () => (width < height ? 50 : 38) * DEGREE;
  function look({ x, z, az, el, d, lens: narrow }, shiftX = 0, shiftY = 0) {
    // A long lens from far away shows the same thing the same size, only flatter.
    const far = d * narrow;
    camera.aspect = width / height;
    camera.fov = (2 * Math.atan(Math.tan(lens() / 2) / narrow)) / DEGREE;
    camera.near = Math.max(2, far * 0.02);
    camera.far = far + 40000;
    camera.position.set(x + Math.sin(az) * Math.cos(el) * far, Math.sin(el) * far, z + Math.cos(az) * Math.cos(el) * far);
    camera.lookAt(x, 0, z);
    if (shiftX || shiftY) camera.setViewOffset(width, height, shiftX * width, shiftY * height, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }
  const distanceTo = ([x, z]) => Math.hypot(x - camera.position.x, camera.position.y, z - camera.position.z);
  /** Px on the screen for a metre this far away. */
  const scaleAt = (distance) => height / (2 * Math.tan((camera.fov * DEGREE) / 2) * distance);
  const onScreen = (x, y, z) => {
    point.set(x, y, z).project(camera);
    return { x: ((point.x + 1) * width) / 2, y: ((1 - point.y) * height) / 2, seen: point.z < 1 && Math.abs(point.x) < 1.1 && Math.abs(point.y) < 1.1 };
  };

  city.resize = () => {
    width = stage.clientWidth;
    height = stage.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, phone.matches ? 1.6 : 2) * sharpness);
    renderer.setSize(width, height, false);
    labels.width = width * Math.min(devicePixelRatio, 2);
    labels.height = height * Math.min(devicePixelRatio, 2);
  };

  // The ride

  let arrive = 1; // Below 1 while the city catches up with a visitor who got here first.
  const scale = () => hand.busSize / (BUS_LENGTH * TOY); // Px per metre at the join.
  /** Everything about the ride that the scroll decides. */
  function whereTo() {
    if (calm) return { s: QUAY, share: 1, open: 1, colour: 1 };
    const room = ride.offsetHeight - stage.offsetHeight;
    const share = (Math.max(0, hand.soft - hand.top) / room) * ease(arrive);
    // It leaves the page at the speed it arrived, then picks up.
    const steady = clamp((hand.speed * room * 0.88) / (scale() * Math.sin(TILT) * (QUAY - JOIN)), 0.05, 1);
    const done = clamp(share / 0.88);
    return {
      s: mix(JOIN, QUAY, done * steady + (1 - steady) * ease(done)),
      share: clamp(share),
      open: ease(share / 0.2),
      colour: clamp((share - 0.015) / 0.2),
    };
  }

  function aimForRide({ s, share, open }) {
    const [x, z] = street.at(s);
    const lean = ease((share - 0.03) / 0.4);
    const end = ease((share - 0.62) / 0.3);
    const from = Math.PI / 2 + mix(joinHeading, heading(s), open) - 52 * DEGREE * lean;
    const close = height / (2 * Math.tan(lens() / 2) * scale());
    const tall = phone.matches && width < height;
    const wideOf = Math.log(mix(close, tall ? 247 : 215, open)) + Math.sin(Math.PI * clamp((share - 0.08) / 0.56)) * 0.62;
    Object.assign(city.view, {
      x: mix(x, HARBOUR.x, end),
      z: mix(z, HARBOUR.z, end),
      az: mix(from, unwrap(HARBOUR.az, from), end),
      el: mix(mix(TILT, 28 * DEGREE, lean), 42 * DEGREE, end),
      d: Math.exp(mix(wideOf, Math.log(tall ? 2185 : 1900), end)),
      lens: (Math.tan(lens() / 2) / Math.tan(NARROW / 2)) ** (1 - open),
    });
    // Room for the card at the end.
    look(city.view, tall ? 0 : -0.13 * end, tall ? 0.18 * end : 0);
  }

  function aimForDriver(seconds) {
    const { view, aim, follow } = city;
    if (follow) [aim.x, aim.z] = city.place(follow);
    const share = calm ? 1 : 1 - Math.exp(-seconds * 5);
    for (const name of ['x', 'z', 'az', 'el', 'd', 'lens']) view[name] = mix(view[name], aim[name], share);
    if (follow && Math.hypot(view.x - aim.x, view.z - aim.z) < 60) Object.assign(view, { x: aim.x, z: aim.z });
    look(view);
  }

  function matchRoad(share) {
    const { road } = world;
    const { on, off, width: dashWidth, at } = hand.dash;
    road.halfWidth.value = (hand.roadWidth / 2 + 3) / scale();
    road.width.value = hand.roadWidth;
    road.perMetre.value = scale() * Math.sin(TILT);
    road.dashOn.value = on;
    road.dashPeriod.value = on + off;
    road.dashWidth.value = dashWidth;
    road.dashAt.value = at + (on + off) * 200;
    road.seen.value = city.driving || calm ? 0 : 1 - ease((share - 0.5) / 0.2);
  }

  /** Buildings between the camera and the followed vehicle duck. */
  function duck(followed) {
    const { duckAt, duckSlope, duckWidth } = world.buildings;
    duckAt.value.set(99999, 99999, 1, 0);
    duckSlope.value = 9;
    duckWidth.value = 1;
    if (!followed || followed.kind === 'ferry' || city.view.d > 1100) return;
    const [x, z] = city.place(followed);
    const [dx, dz] = [camera.position.x - x, camera.position.z - z];
    const flat = Math.hypot(dx, dz) || 1;
    duckAt.value.set(x, z, dx / flat, dz / flat);
    duckSlope.value = (camera.position.y / flat) * 0.5;
    duckWidth.value = 130 + city.view.d * 0.1;
  }

  // The vehicles, and the tags beside them

  let tags = [];
  function drawTraffic({ open, colour }, followed, seconds) {
    const { d } = city.view;
    const grow = TOY * Math.max(1, d / 725) ** 0.8;
    const reach = Math.max(2600, d * 3.4);
    const joined = city.place(star);
    tags = [];
    for (const v of [...city.fleet, star]) {
      const isStar = v === star;
      const at = city.place(v);
      const distance = distanceTo(at);
      const wanted = isStar
        ? !city.driving && (hand.over || calm)
        : city.shown[v.kind] && colour >= 0.55 && (v === followed || distance <= reach)
          // Nothing drives through the 333 during the ride.
          && (city.driving || d >= 900 || Math.hypot(at[0] - joined[0], at[1] - joined[1]) >= 120);
      v.group.visible = wanted;
      if (!wanted) continue;

      const { L, W, H } = v.model;
      const { x, z, turn } = pose(v, L * Math.min(grow, 6));
      v.group.position.set(x, 0, z);
      v.group.rotation.y = turn;
      v.group.scale.setScalar(isStar ? grow : grow * ease((colour - 0.55) / 0.4));
      // At the join its shadow is the one in the page's picture.
      const flat = isStar ? open : 1;
      v.shadow.scale.set(L * mix(1.12, 1.04, flat), 1, W * mix(1.45, 1.1, flat));
      v.shadow.position.set(0.5 * flat, 0.12, 0.9 * flat);
      v.hop = Math.max(0, v.hop - seconds * 1.6);
      const moving = isStar ? clamp(Math.abs(scrollY - hand.soft) / 60) * open : Number(!paused.on);
      v.inner.position.y = v.kind === 'ferry'
        ? Math.sin(clock * 3 + v.from) * 0.18
        : Math.abs(Math.sin(v.hop * 9)) * v.hop * 3 + Math.abs(Math.sin(clock * 11)) * 0.1 * moving;
      const px = scaleAt(distance) * grow;
      const outline = Math.min((v === followed ? 4 : 2.8) / px, 0.55);
      v.outline.value = isStar ? mix(OUTLINE, outline, open) : outline;

      const spot = onScreen(x, H * 0.55 * grow, z);
      if (!spot.seen) continue;
      const size = isStar ? mix(17, 22, open) : v === followed ? 22 : clamp((1300 / distance) * 13, 12, 17);
      tags.push({ v, x: spot.x, y: spot.y, beside: Math.min(L * 0.36, 9) * px + 6, distance, reach: Math.max(24, L * 0.5 * px), size });
    }
  }

  function drawTags(open, followed) {
    const dots = labels.width / width;
    pen.setTransform(dots, 0, 0, dots, 0, 0);
    pen.clearRect(0, 0, width, height);
    // The followed one first, then the nearest; the rest only where there is room.
    tags.sort((a, b) => (b.v === followed) - (a.v === followed) || a.distance - b.distance);
    const drawn = [];
    for (const tag of tags) {
      if (!drawn.some((other) => Math.abs(other.x - tag.x) < 44 && Math.abs(other.y - tag.y) < 20)) drawn.push(tag);
    }
    for (const tag of drawn.reverse()) {
      const { v, size } = tag;
      pen.font = `800 ${size}px "Atkinson Hyperlegible Next", sans-serif`;
      const wide = pen.measureText(v.label).width + size;
      const tall = size * 1.45;
      let [x, y] = [tag.x + tag.beside, tag.y];
      pen.globalAlpha = 1;
      if (v === star && open < 1) {
        // It starts where the page's tag is, over the bus. Phones have none there, so it fades in.
        const bus = city.bus(true);
        x = mix(bus.x - wide / 2, x, open);
        y = mix(bus.y - hand.busSize * 0.565 + tall / 2, y, open);
        if (phone.matches) pen.globalAlpha = open;
      }
      tag.box = [x, y - tall / 2, wide, tall];
      pen.beginPath();
      pen.roundRect(...tag.box, tall / 2);
      pen.fillStyle = COLOURS[v.kind];
      pen.fill();
      pen.lineWidth = 2;
      pen.strokeStyle = '#FFFFFF';
      pen.stroke();
      pen.fillStyle = WHITE_ON.includes(v.kind) ? '#FFFFFF' : '#121417';
      pen.textBaseline = 'middle';
      pen.fillText(v.label, x + size / 2, y + 1);
    }
  }

  /** The vehicle at a point on the stage, by itself or by its tag. */
  city.hit = (x, y) => {
    const from = (tag) => Math.hypot(tag.x - x, tag.y - y);
    const within = ({ box }) => box && x > box[0] - 6 && x < box[0] + box[2] + 6 && y > box[1] - 8 && y < box[1] + box[3] + 8;
    return tags.filter((tag) => from(tag) < tag.reach || within(tag)).sort((a, b) => from(a) - from(b))[0]?.v;
  };

  /** Where the 3D bus is: on the screen, or with `onStage` within the stage. */
  city.bus = (onStage = false) => {
    const { x, z } = pose(star, star.model.L * TOY);
    const spot = onScreen(x, 0, z);
    const box = onStage ? { left: 0, top: 0 } : land.getBoundingClientRect();
    const grow = star.group.scale.x;
    return { x: spot.x + box.left, y: spot.y + box.top, size: scaleAt(distanceTo([x, z])) * grow * BUS_LENGTH, shown: star.group.visible };
  };

  // Each frame

  let [time, slow, sign] = [performance.now(), 0, ''];
  function draw(seconds) {
    const now = whereTo();
    star.s = now.s;
    if (city.driving) aimForDriver(seconds);
    else aimForRide(now);

    const want = city.wish ?? (city.driving ? city.night : dark.matches ? 1 : calm ? 0 : ease((now.s - 8000) / 1400));
    city.night = city.driving ? mix(city.night, want, calm ? 1 : 1 - Math.exp(-seconds * 4)) : want;
    const colour = city.driving ? 1 : now.colour;
    renderer.setClearColor(world.colour(city.night, colour), 1);
    const [x, z] = city.place(star);
    world.buildings.rise.value.set(x, z, colour >= 1 ? 1e6 : -60 + colour ** 1.6 * 2600);
    const high = camera.position.y / Math.sin(city.view.el);
    world.scene.fog.near = Math.max(1100, high * 1.1);
    world.scene.fog.far = Math.max(5200, high * 4);
    matchRoad(now.share);
    const followed = city.driving ? city.follow : star;
    duck(followed);
    drawTraffic({ ...now, colour }, followed, seconds);

    renderer.clear();
    renderer.render(world.scene, camera);
    renderer.clearDepth();
    renderer.render(world.traffic, camera);
    drawTags(now.open, followed);

    stage.classList.toggle('there', city.driving || calm || now.colour > 0.25);
    const stop = now.s < 7990 ? 'Oxford Street' : now.s < 8500 ? 'Museum' : 'Circular Quay';
    if (stop !== sign) flap(nextStop, sign = stop, 13);
  }

  /** Whether any of it is on the screen, or about to be. */
  const near = () => {
    if (city.driving) return true;
    const [top, screen] = [hand.top, innerHeight];
    return [scrollY, hand.soft].some((y) => y > top - screen * 1.3 && y < top + ride.offsetHeight + screen * 0.3);
  };

  let running = true;
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const seconds = Math.min(0.1, (now - time) / 1000);
    time = now;
    if (document.hidden || !near()) return;
    if (!paused.on) clock += seconds;
    arrive = Math.min(1, arrive + seconds / 1.5);
    // A phone that cannot keep up gets a softer picture, not a slower one.
    slow = seconds > 0.034 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 40 && sharpness > 0.5) {
      sharpness -= 0.2;
      slow = 0;
      city.resize();
    }
    draw(seconds);
  }

  land.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    running = false;
    city.lost();
    giveUp();
  });
  new ResizeObserver(() => { if (running) { city.resize(); draw(0); } }).observe(stage);
  city.resize();
  // One frame of everything before anyone sees it, so the first real one is quick.
  renderer.compile(world.scene, camera);
  renderer.compile(world.traffic, camera);
  draw(0);
  if (scrollY > hand.top) arrive = 0;
  draw(0);
  root.classList.add('city');
  hand.cityReady = true;
  requestAnimationFrame(frame);
  settle(true);
}

/** The angle nearest to another that points the same way, so nothing spins the long way round. */
function unwrap(angle, near) {
  return angle + Math.round((near - angle) / (2 * Math.PI)) * 2 * Math.PI;
}

/** No 3D here: a picture of the city takes its place, one screen tall. */
function giveUp() {
  const next = ride.nextElementSibling;
  const before = next.getBoundingClientRect().top;
  const inside = scrollY > hand.top;
  hand.cityReady = false;
  root.classList.remove('ride', 'city');
  // The page just got shorter: keep the visitor where they were.
  if (before < innerHeight) hand.jump(scrollY + next.getBoundingClientRect().top - before);
  else if (inside) hand.jump(hand.top);
  settle(false);
}

let begun = false;
function begin() {
  if (begun) return;
  begun = true;
  start().catch((why) => {
    console.warn('The 3D city could not start:', why.message);
    giveUp();
  });
}

if (!calm) root.classList.add('ride');
new IntersectionObserver((seen) => { if (seen.some((one) => one.isIntersecting)) begin(); }).observe(ride);
// The first screen comes first. People saving data only get the city if they come to it.
if (!saving) {
  const soon = () => setTimeout(begin, 700);
  if (document.readyState === 'complete') soon();
  else addEventListener('load', soon);
}
