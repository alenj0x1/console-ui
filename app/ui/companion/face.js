// The companion's face: the eyes and the mouth its visor shows, drawn as
// shapes that turn into one another. Every shape is the same number of pairs
// of points, one on each edge, so any of them blends into any other.
import { BufferAttribute, BufferGeometry, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from "./engine.js";

const PAIRS = 28;
// How fast a shape becomes the next one, and how a blink goes.
const BLEND = 20, BLINK_S = 0.16;
// In front of the visor, and the mouth under the eyes.
const LIFT = 0.03, MOUTH = { y: -0.135, z: 0.012 };

const steps = Array.from({ length: PAIRS }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / (PAIRS - 1)));
const shape = (pair) => new Float32Array(steps.flatMap(pair));

// A bar with round ends: its two edges go from one height to another.
function bar(left, right, top, bottom, { round = 0.018, slant = 0 } = {}) {
  return shape((u) => {
    const x = left + (right - left) * u, d = Math.min(x - left, right - x);
    const cut = d < round ? round - Math.sqrt(round ** 2 - (round - d) ** 2) : 0;
    return [x + slant * u, top[0] + (top[1] - top[0]) * u - cut, x - slant * u, bottom[0] + (bottom[1] - bottom[0]) * u + cut];
  });
}
// A line of light along a path (-1 to 1).
function line(path, thick) {
  return shape((u) => {
    const s = u * 2 - 1, [x, y] = path(s), [a, b] = path(s - 0.01), [c, d] = path(s + 0.01);
    const long = Math.hypot(c - a, d - b) || 1, end = Math.min(1, (1 - Math.abs(s)) * 6);
    const w = thick * Math.sqrt(1 - (1 - end) ** 2);
    return [x - ((d - b) / long) * w, y + ((c - a) / long) * w, x + ((d - b) / long) * w, y - ((c - a) / long) * w];
  });
}
const disc = (rx, ry = rx) => shape((u) => {
  const c = u * 2 - 1, h = Math.sqrt(1 - c * c) * ry;
  return [c * rx, h, c * rx, -h];
});

// The eye on the right; the other one is its mirror. Outside is to the right.
const EYES = {
  normal: bar(-0.092, 0.094, [0.012, 0.068], [-0.06, -0.048], { slant: 0.014 }),
  fierce: bar(-0.098, 0.098, [-0.018, 0.074], [-0.058, 0.0], { slant: 0.012 }),
  look: bar(-0.092, 0.096, [0.026, 0.034], [-0.03, -0.03]),
  open: bar(-0.076, 0.08, [0.06, 0.076], [-0.066, -0.06], { round: 0.05 }),
  low: bar(-0.088, 0.09, [-0.006, 0.012], [-0.056, -0.05]),
  round: disc(0.074),
  glad: line((s) => [s * 0.09, 0.052 - 0.078 * s * s], 0.021),
  shut: line((s) => [s * 0.088, -0.034 + 0.03 * s * s], 0.013),
  tight: line((s) => [-0.05 + 0.108 * Math.abs(s), 0.058 * s], 0.02),
};
const MOUTHS = {
  none: disc(0.0001),
  smile: line((s) => [s * 0.066, -0.022 + 0.036 * s * s], 0.01),
  smirk: line((s) => [0.012 + s * 0.05, -0.004 + 0.016 * s + 0.012 * s * s], 0.01),
  flat: line((s) => [s * 0.036, 0], 0.009),
  grin: shape((u) => [(u * 2 - 1) * 0.078, 0.012, (u * 2 - 1) * 0.074, 0.01 - 0.052 * Math.sqrt(1 - (u * 2 - 1) ** 2)]),
  shout: bar(-0.048, 0.048, [0.03, 0.03], [-0.042, -0.042], { round: 0.022 }),
  oh: disc(0.024, 0.03),
};
// Each face: the right eye, the left eye and the mouth.
export const FACES = {
  normal: ["normal", "normal", "none"],
  fierce: ["fierce", "fierce", "none"],
  shout: ["fierce", "fierce", "shout"],
  tight: ["tight", "tight", "flat"],
  look: ["look", "look", "none"],
  curious: ["open", "low", "none"],
  wow: ["round", "round", "oh"],
  happy: ["glad", "glad", "smile"],
  grin: ["glad", "glad", "grin"],
  wink: ["normal", "glad", "smirk"],
  sly: ["low", "low", "smirk"],
  sleepy: ["low", "low", "flat"],
  asleep: ["shut", "shut", "none"],
};
const mirrored = (points) => points.map((v, i) => (i % 2 ? v : -v));

function patch(material, first) {
  const geometry = new BufferGeometry(), index = [];
  for (let i = 0; i < PAIRS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(PAIRS * 6), 3));
  geometry.setIndex(index);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return { mesh, now: Float32Array.from(first), goal: first };
}

// `body` is the model as it was made (its bones at rest), `holder` where the
// face is added.
export function buildFace(body, holder) {
  const light = new MeshBasicMaterial({ toneMapped: false, side: DoubleSide });
  const right = patch(light, EYES.normal), left = patch(light, mirrored(EYES.normal)), mouth = patch(light, MOUTHS.none);
  const patches = [right, left, mouth];
  patches.forEach((p) => holder.add(p.mesh));

  // The face goes with the head, and the eyes with the bones that aim them.
  holder.updateMatrixWorld(true);
  const bone = (name) => body.getObjectByName(name);
  const head = bone("head"), eyes = [bone("eyeR"), bone("eyeL")];
  const toBody = new Matrix4().copy(body.matrixWorld).invert();
  const at = (b) => new Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(toBody);
  const rest = new Matrix4().multiplyMatrices(toBody, head.matrixWorld).invert();
  const homes = eyes.map(at);
  const middle = homes[0].clone().add(homes[1]).multiplyScalar(0.5);
  const turn = new Matrix4(), back = new Matrix4(), aim = new Vector3(), shift = new Matrix4();

  let face = "normal", until = 0, blink = -1, next = 2, clock = 0;
  function wear(name) {
    const [r, l, m] = FACES[name];
    face = name;
    right.goal = EYES[r];
    left.goal = mirrored(EYES[l]);
    mouth.goal = MOUTHS[m];
  }

  return {
    light,
    name: () => face,
    // Changes to a face; `hold` seconds keep it over what the movement asks.
    show(name, hold = 0) {
      if (!hold && clock < until) return;
      if (hold) until = clock + hold;
      if (name !== face) wear(name);
    },
    // The next movement starts with its own face.
    release() {
      until = 0;
    },
    update(dt) {
      clock += dt;
      const k = dt ? 1 - Math.exp(-dt * BLEND) : 1;
      next -= dt;
      if (next <= 0) {
        blink = 0;
        next = 2 + Math.random() * 3.5;
      }
      if (blink >= 0 && (blink += dt) > BLINK_S) blink = -1;
      const lid = blink < 0 || face === "asleep" ? 1 : 1 - 0.92 * Math.sin((Math.PI * blink) / BLINK_S);

      holder.updateMatrixWorld(true);
      back.copy(holder.matrixWorld).invert();
      turn.multiplyMatrices(back, head.matrixWorld).multiply(rest);
      toBody.copy(turn).invert().multiply(back);
      patches.forEach((p, i) => {
        const home = homes[i] ?? middle, spot = p.mesh.geometry.attributes.position;
        // How far the bone moved the eye inside the face.
        aim.setFromMatrixPosition((eyes[i] ?? eyes[0]).matrixWorld).applyMatrix4(toBody).sub(homes[i] ?? homes[0]);
        if (i === 2) aim.multiplyScalar(0.5);
        shift.makeTranslation(home.x + aim.x, home.y + aim.y + (i === 2 ? MOUTH.y : 0), home.z + (i === 2 ? MOUTH.z : LIFT));
        p.mesh.matrix.multiplyMatrices(turn, shift);
        p.mesh.matrixWorldNeedsUpdate = true;
        for (let n = 0; n < p.now.length; n += 2) {
          p.now[n] += (p.goal[n] - p.now[n]) * k;
          p.now[n + 1] += (p.goal[n + 1] - p.now[n + 1]) * k;
          spot.array[(n / 2) * 3] = p.now[n];
          spot.array[(n / 2) * 3 + 1] = p.now[n + 1] * (i === 2 ? 1 : lid);
        }
        spot.needsUpdate = true;
      });
    },
  };
}
