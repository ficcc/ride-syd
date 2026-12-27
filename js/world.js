// Builds the 3D city from its two data files: the ground, the buildings, the
// road the bus arrives on, and the vehicles. city.js decides what they do.
// The map's x runs east and its z runs south, both in metres.

const GROUND = ['earth', 'park', 'sea', 'pier', 'case', 'minor', 'major', 'highway', 'rail'];
const DAY = {
  sky: '#E3E8EB', earth: '#F0F1ED', park: '#D6E4CC', sea: '#A9CBE0', pier: '#E6E4DC', case: '#CDD1D0',
  minor: '#FFFFFF', major: '#FFFFFF', highway: '#FFFFFF', rail: '#A3ABB2', building: '#FFFFFF',
};
const NIGHT = {
  sky: '#0B0E12', earth: '#171B20', park: '#18221F', sea: '#0C1A28', pier: '#22272D', case: '#0F1215',
  minor: '#2A3037', major: '#363D45', highway: '#434B55', rail: '#4A535D', building: '#434C58',
};
const OUTLINE = '#0B2233';
const UNITS = 3; // The file holds thirds of a metre.

export const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const mix = (from, to, share) => from + (to - from) * share;
export const ease = (share) => { const u = clamp(share); return u * u * (3 - 2 * u); };

/** Fetches one of the site's packed files: gzip of [length of the words][the words, as JSON][the numbers]. */
export async function fetchPacked(name) {
  const answer = await fetch(name);
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  let bytes = new Uint8Array(await answer.arrayBuffer());
  // Some servers unpack it on the way.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const unpacked = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(unpacked).arrayBuffer());
  }
  const end = 4 + new DataView(bytes.buffer).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(bytes.subarray(4, end))), body: bytes.slice(end) };
}

/** Numbers stored as the steps between them: low bytes, then high bytes. */
function unstep(body, [at, length]) {
  const numbers = new Int16Array(length / 2);
  let now = 0;
  for (let i = 0; i < numbers.length; i += 1) {
    const step = body[at + i] | (body[at + numbers.length + i] << 8);
    now += (step >>> 1) ^ -(step & 1);
    numbers[i] = now;
  }
  return numbers;
}

/** Which corners make each triangle, stored as how far back each one is; 0 is a new one. */
function corners(body, { i: count, idx: [start] }) {
  const list = new Uint32Array(count);
  let at = start;
  let next = 0;
  for (let i = 0; i < count; i += 1) {
    let back = 0;
    let shift = 0;
    let byte;
    do {
      byte = body[at];
      at += 1;
      back |= (byte & 127) << shift;
      shift += 7;
    } while (byte & 128);
    list[i] = next - back;
    if (back === 0) next += 1;
  }
  return list;
}

/** A line through the streets that can say where any distance along it is. */
function routeOf(line) {
  const reached = [0];
  for (let i = 1; i < line.length; i += 1) {
    reached.push(reached[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  }
  const length = reached.at(-1);
  const at = (distance) => {
    const s = clamp(distance, 0, length);
    let [low, high] = [0, reached.length - 1];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (reached[middle] <= s) low = middle; else high = middle;
    }
    const share = (s - reached[low]) / ((reached[high] - reached[low]) || 1);
    return [mix(line[low][0], line[high][0], share), mix(line[low][1], line[high][1], share)];
  };
  return { length, at };
}

/** What the buildings do: duck out of the way, rise outwards from the bus, and light up after dark. */
const BUILDING = {
  vertexHead: `
    attribute vec2 middle;
    uniform vec4 duckAt;    // the followed vehicle, and the way to the camera
    uniform float duckSlope;
    uniform float duckWidth;
    uniform vec3 rise;      // where they rise from, and how far that has got
    varying vec3 inPlace;
    varying vec2 block;
    varying float away;`,
  vertexMove: `
    vec2 from = middle - duckAt.xy;
    float along = dot(from, duckAt.zw);
    float beside = abs(from.x * duckAt.w - from.y * duckAt.z);
    float most = max(5., (along - 45.) * duckSlope)
      + smoothstep(duckWidth * .55, duckWidth, beside) * 400. + smoothstep(-30., -90., along) * 400.;
    transformed.y = min(transformed.y, most) * smoothstep(0., 190., rise.z - distance(middle, rise.xy));
    inPlace = vec3(transformed.x - middle.x, transformed.y, transformed.z - middle.y);
    block = middle;`,
  fragmentHead: `
    uniform float night;
    uniform vec4 paper;     // the page's colour, and how much of the city's has come in
    varying vec3 inPlace;
    varying vec2 block;
    varying float away;`,
  fragmentColour: `
    if (night > .01) {
      vec3 face = normalize(cross(dFdx(inPlace), dFdy(inPlace)));
      if (abs(face.y) < .4 && inPlace.y > 2.) {
        vec2 side = normalize(vec2(-face.z, face.x));
        vec2 grid = vec2(dot(inPlace.xz, side) / 4.6, inPlace.y / 4.2), cell = floor(grid), at = fract(grid);
        float chance = fract(sin(dot(cell + floor(block), vec2(12.9898, 78.233))) * 43758.5453);
        float window = step(.2, at.x) * step(at.x, .8) * step(.28, at.y) * step(at.y, .8);
        // Far windows blur into a glow, so they do not sparkle.
        float lit = mix(window * step(.6, chance), .13, smoothstep(700., 2000., away));
        diffuseColor.rgb += vec3(.95, .86, .66) * lit * night * (.55 + .45 * fract(chance * 7.));
      }
    }
    diffuseColor.rgb = mix(paper.rgb, diffuseColor.rgb, paper.a);`,
};

const ROAD = {
  vertex: `
    attribute vec2 out2;
    attribute vec2 place;   // -1 or 1 for the side, and metres along
    uniform float halfWidth;
    varying vec2 at;
    void main() {
      at = place;
      gl_Position = projectionMatrix * modelViewMatrix
        * vec4(position.x + out2.x * place.x * halfWidth, 0., position.z + out2.y * place.x * halfWidth, 1.);
    }`,
  // Drawn in the page's own px, so it lies exactly under the page's road.
  fragment: `
    uniform float perMetre, width, dashAt, dashOn, dashPeriod, dashWidth, seen;
    uniform vec3 tar, kerb, dash;
    varying vec2 at;
    void main() {
      float across = abs(at.x) * (width * .5 + 3.), soft = max(fwidth(across), .001);
      vec3 colour = mix(tar, kerb, smoothstep(width * .5 - soft * .5, width * .5 + soft * .5, across));
      float along = mod(dashAt + at.y * perMetre, dashPeriod), softer = max(fwidth(at.y * perMetre), .001);
      float painted = smoothstep(-softer * .5, softer * .5, along)
        * (1. - smoothstep(dashOn - softer * .5, dashOn + softer * .5, along))
        * (1. - smoothstep(dashWidth * .5 - soft * .5, dashWidth * .5 + soft * .5, across));
      gl_FragColor = vec4(mix(colour, dash, painted), seen);
    }`,
};

/**
 * `T` is Three.js, `map` and `models` are the packed files, and `road` is the
 * route and the stretch of it that wears the page's road: { route, from, zero }.
 */
export function buildWorld(T, map, models, road) {
  const colours = (set) => Object.fromEntries(Object.entries(set).map(([name, value]) => [name, new T.Color(value)]));
  const [day, night] = [colours(DAY), colours(NIGHT)];
  const floats = (numbers, each) => new T.BufferAttribute(new Float32Array(numbers), each);
  const shape = (columns, index) => {
    const geometry = new T.BufferGeometry();
    for (const [name, [numbers, each]] of Object.entries(columns)) geometry.setAttribute(name, floats(numbers, each));
    if (index) geometry.setIndex(new T.BufferAttribute(new Uint32Array(index), 1));
    return geometry;
  };

  // The ground is painted in order, like paper on paper, then the buildings stand on it.
  const scene = new T.Scene();
  scene.fog = new T.Fog(0, 900, 5000);
  const paints = {};
  let order = 0;
  const add = (thing, to = scene) => {
    thing.renderOrder = order;
    thing.frustumCulled = false;
    order += 1;
    to.add(thing);
    return thing;
  };
  const lay = (geometry, name) => {
    paints[name] ??= new T.MeshBasicMaterial({ side: T.DoubleSide, depthTest: false, depthWrite: false });
    add(new T.Mesh(geometry, paints[name]));
  };
  lay(new T.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), 'sea');
  let streets;
  for (const name of GROUND) {
    const mesh = map.head.meshes[name];
    const [x, z] = mesh.cols.map((column) => unstep(map.body, column));
    const position = new Float32Array(mesh.v * 3);
    for (let i = 0; i < mesh.v; i += 1) {
      position[i * 3] = x[i] / UNITS;
      position[i * 3 + 2] = z[i] / UNITS;
    }
    if (name === 'major') streets = position;
    lay(shape({ position: [position, 3] }, corners(map.body, mesh)), name);
  }

  // The page's road, carried on through the real streets.
  const roadPaint = new T.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide,
    vertexShader: ROAD.vertex, fragmentShader: ROAD.fragment,
    uniforms: Object.fromEntries([
      ...['halfWidth', 'perMetre', 'width', 'dashAt', 'dashOn', 'dashPeriod', 'dashWidth', 'seen'].map((name) => [name, { value: 1 }]),
      ...['tar', 'kerb', 'dash'].map((name) => [name, { value: new T.Color() }]),
    ]),
  });
  {
    const [position, out2, place, index] = [[], [], [], []];
    for (let s = road.from, i = 0; s <= road.route.length; s += 6, i += 2) {
      const [x, z] = road.route.at(s);
      const [a, b] = [road.route.at(s - 9), road.route.at(s + 9)];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      for (const side of [-1, 1]) {
        position.push(x, 0, z);
        out2.push(-(b[1] - a[1]) / length, (b[0] - a[0]) / length);
        place.push(side, s - road.zero);
      }
      if (i) index.push(i - 2, i - 1, i, i - 1, i + 1, i);
    }
    add(new T.Mesh(shape({ position: [position, 3], out2: [out2, 2], place: [place, 2] }, index), roadPaint));
  }

  const buildings = {
    duckAt: { value: new T.Vector4(0, 0, 1, 0) }, duckSlope: { value: 9 }, duckWidth: { value: 1 },
    rise: { value: new T.Vector3(0, 0, 1e6) }, night: { value: 0 }, paper: { value: new T.Vector4(1, 1, 1, 1) },
  };
  {
    const mesh = map.head.meshes.b;
    const [x, y, z, shade, middleX, middleZ] = mesh.cols.map((column) => unstep(map.body, column));
    const [position, color, middle] = [3, 3, 2].map((each) => new Float32Array(mesh.v * each));
    for (let i = 0; i < mesh.v; i += 1) {
      position.set([x[i] / UNITS, y[i] / UNITS, z[i] / UNITS], i * 3);
      const light = shade[i] / 255;
      color.set([light * 0.985, light, light * 1.01], i * 3);
      middle.set([middleX[i] / UNITS, middleZ[i] / UNITS], i * 2);
    }
    paints.building = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
    paints.building.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, buildings);
      shader.vertexShader = `${BUILDING.vertexHead}\n${shader.vertexShader}`
        .replace('#include <begin_vertex>', `#include <begin_vertex>${BUILDING.vertexMove}`)
        .replace('#include <project_vertex>', '#include <project_vertex>\n away = -mvPosition.z;');
      shader.fragmentShader = `${BUILDING.fragmentHead}\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', `#include <color_fragment>${BUILDING.fragmentColour}`);
    };
    add(new T.Mesh(shape({ position: [position, 3], color: [color, 3], middle: [middle, 2] }, corners(map.body, mesh)), paints.building));
  }

  const lampPaint = new T.PointsMaterial({ color: '#DCE6EE', size: 4, sizeAttenuation: false, transparent: true, opacity: 0 });
  {
    const lamps = [];
    for (let i = 0; i < streets.length; i += 330) lamps.push(streets[i], 7, streets[i + 2]);
    add(new T.Points(shape({ position: [lamps, 3] }), lampPaint));
  }

  // The vehicles have a scene of their own, drawn over the city so none is ever hidden.
  const traffic = new T.Scene();
  const models3 = Object.fromEntries(Object.entries(models.head.kinds).map(([kind, { L, W, H, ...columns }]) => {
    const column = ([at, length]) => [new Float32Array(models.body.buffer, at, length / 4), 3];
    return [kind, {
      L, W, H,
      body: shape({ position: column(columns.pos), color: column(columns.col) }),
      hull: shape({ position: column(columns.hullPos), away: column(columns.hullDir) }),
      glass: shape({ position: column(columns.glassPos) }),
    }];
  }));
  const bodyPaint = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
  const glassPaint = new T.MeshBasicMaterial({
    color: models.head.glass, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
  });
  const shadowPaint = new T.MeshBasicMaterial({ color: OUTLINE, transparent: true, opacity: 0.28, depthWrite: false });
  const wakePaint = new T.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.6, depthWrite: false, side: T.DoubleSide });
  const flat = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const wakeShape = shape({
    position: [[-1, 1].flatMap((side) => [-8, 0.1, side * 2.8, -34, 0.1, side * 11, -34, 0.1, side * 8.6])
      .concat([-8, 0.1, -1.6, -8, 0.1, 1.6, -26, 0.1, 0]), 3],
  });
  function vehicle(kind) {
    const model = models3[kind];
    const [group, inner] = [new T.Group(), new T.Group()];
    const hullPaint = new T.ShaderMaterial({
      side: T.BackSide,
      uniforms: { thick: { value: 0.3 }, colour: { value: new T.Color(OUTLINE) } },
      vertexShader: `attribute vec3 away; uniform float thick;
        void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position + away * thick, 1.); }`,
      fragmentShader: 'uniform vec3 colour; void main() { gl_FragColor = vec4(colour, 1.); }',
    });
    const shadow = new T.Mesh(flat, shadowPaint);
    const parts = [
      [shadow, group, 899], [new T.Mesh(model.hull, hullPaint), inner, 901],
      [new T.Mesh(model.body, bodyPaint), inner, 902], [new T.Mesh(model.glass, glassPaint), inner, 903],
    ];
    if (kind === 'ferry') parts.push([new T.Mesh(wakeShape, wakePaint), group, 900]);
    for (const [part, holder, when] of parts) {
      part.renderOrder = when;
      part.frustumCulled = false;
      holder.add(part);
    }
    group.add(inner);
    traffic.add(group);
    return { group, inner, shadow, model, outline: hullPaint.uniforms.thick };
  }

  const tone = new T.Color();
  const paper = new T.Color();
  return {
    scene,
    traffic,
    vehicle,
    buildings,
    road: roadPaint.uniforms,
    /** The page's own colours, which the city starts from. */
    wear(page) {
      paper.set(page.ground);
      for (const name of ['tar', 'kerb', 'dash']) roadPaint.uniforms[name].value.set(page[name]);
    },
    /** How dark it is, and how much of the city's colour has come in, both 0 to 1. Returns the sky. */
    colour(dark, share) {
      const come = ease(share);
      for (const [name, paint] of Object.entries(paints)) {
        paint.color.lerpColors(day[name], night[name], dark);
        // Buildings fade by themselves, after their light and shade.
        if (name !== 'building') paint.color.lerpColors(paper, paint.color, come);
      }
      tone.lerpColors(day.sky, night.sky, dark).lerpColors(paper, tone, come);
      scene.fog.color.copy(tone);
      buildings.paper.value.set(paper.r, paper.g, paper.b, come);
      buildings.night.value = clamp(dark * 1.6 - 0.6) * ease(share * 2 - 1);
      lampPaint.opacity = dark * 0.7 * come;
      shadowPaint.opacity = mix(0.28, 0.5, dark);
      wakePaint.opacity = mix(0.6, 0.3, dark);
      return tone;
    },
  };
}

/** Every route in the file, by its name. */
export const routesOf = (map) =>
  Object.fromEntries(Object.entries(map.head.r).map(([name, lines]) => [name, lines.map(routeOf)]));
