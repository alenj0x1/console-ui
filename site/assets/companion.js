// The companion around the page: several of them float across the hero, behind
// its text, and one stands on a card in some sections, busy with what the
// section is about. It is the app's own model (site/app/companion); the things
// it holds are in assets/companion, each with its movement.
//
// There is one model and one WebGL canvas: every companion on screen is posed,
// painted and drawn in its own tile, and copied to its place in the page.
const APP = "../app/companion/";
const [{ AnimationMixer, Color, GLTFLoader, NeutralToneMapping, WebGLRenderer }, { buildCharacter, buildScene, RATIO, surroundings }] = await Promise.all([
  import(`${APP}engine.js`), import(`${APP}character.js`),
]);

const root = document.documentElement;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const load = (path) => new GLTFLoader().loadAsync(new URL(path, import.meta.url).href);
// In parts of a tile's height: where the feet are, and how much lower it goes
// to sit on an edge.
const FEET = 0.915, SEAT = 0.125;
// Width of a tile, in parts of its height, for the ones in the sections: room
// for an arm and what it holds. And the empty edge around every tile, so no
// companion shows a line of the one beside it.
const WIDE = 1.2, GAP = 4;

// ---------- the ones in the hero ----------
// Each crosses at its own height and distance, stays a while at each side and
// comes back in from the other one. `y`: its middle, in parts of the first
// screen (`small`: on a phone); `at`: how far along it is when the page opens;
// `way`: to the right or to the left; `size`: in parts of the biggest; `spin`:
// turns per second; `with`: what it holds; `passes`: it never lingers.
const CREW = [
  { colour: "#4c8dff", finish: "vinyl", y: 0.4, small: 0.11, at: 0.17, way: 1, size: 1, spin: 0.012, yaw: 0.5 },
  { colour: "#f0a83a", finish: "knit", y: 0.35, small: 0.1, at: 0.24, way: -1, size: 0.92, spin: -0.011, yaw: -0.5, with: "pad" },
  { colour: "#e8709f", finish: "vinyl", y: 0.76, small: 0.55, at: 0.3, way: 1, size: 0.78, spin: 0.016, yaw: 0.7 },
  { colour: "#3fb68b", finish: "knit", y: 0.72, small: 0.6, at: 0.13, way: -1, size: 0.82, spin: -0.015, yaw: -0.6 },
  { colour: "#9b87f5", finish: "knit", y: 0.14, small: 0.12, at: 0.46, way: -1, size: 0.6, spin: 0.02, yaw: 0.4, passes: true },
  { colour: "#ece8df", finish: "vinyl", y: 0.64, small: 0.3, at: 0.6, way: 1, size: 0.58, spin: -0.022, yaw: -0.8, passes: true },
];
const TRIP_S = 84;
const FACES = ["happy", "normal", "wow", "wink", "look", "grin"];
// How much of them is left behind the title and behind the small text, so both
// stay easy to read.
const BEHIND = { dark: [0.25, 0.11], light: [0.11, 0.09] };

// ---------- the ones in the sections ----------
const FACE_OF = { pad: "fierce", popcorn: "happy", package: "happy", shield: "fierce", roller: "grin", wrench: "normal", keys: "look", cursor: "normal" };

const canvas = document.createElement("canvas");
const gl = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
gl.toneMapping = NeutralToneMapping;
gl.setScissorTest(true);
const { scene, camera } = buildScene(gl);
canvas.addEventListener("webglcontextrestored", () => {
  scene.environment = surroundings(gl);
  wake();
});
const who = buildCharacter(await load(`${APP}pilot.glb`));
scene.add(who.root);
const body = who.root.children[0];

// Something to hold: its model, moved by the same animation as the body.
const props = {};
function prop(name) {
  return (props[name] ??= load(`companion/${name}.glb`).then((gltf) => {
    const paints = [], mixer = new AnimationMixer(gltf.scene), clip = gltf.animations[0];
    gltf.scene.visible = false;
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      if (!/-accent/.test(o.name) && !/-accent/.test(o.parent.name)) return;
      o.material = o.material.clone();
      o.material.vertexColors = false;
      paints.push(o.material);
    });
    body.add(gltf.scene);
    const held = mixer.clipAction(clip).play();
    return { scene: gltf.scene, mixer, held, paints, action: who.mixer.clipAction(clip, body), length: clip.duration };
  }));
}

let playing = null;
function pose({ action, prop, time, face, finish, colour, turn }) {
  if (playing !== action) {
    playing?.stop();
    playing = action.play();
  }
  action.time = time % action.getClip().duration;
  who.mixer.update(0);
  for (const m of who.parts) m.mesh.material = m[finish];
  who.paint(colour);
  if (prop) {
    prop.scene.visible = true;
    prop.held.time = action.time;
    prop.mixer.update(0);
    prop.paints.forEach((m) => m.color.copy(colour));
  }
  who.root.rotation.set(...turn);
  who.face.show(face, 1e-9);
  who.face.update(0);
}

// Draws every companion on screen: first all of them in the shared canvas,
// side by side, and then each one in its place.
function draw(list) {
  const h = Math.ceil(Math.max(...list.map((c) => c.pixels))), w = Math.ceil(h * WIDE), across = Math.min(list.length, 4);
  const wide = (w + GAP) * across + GAP, high = (h + GAP) * Math.ceil(list.length / across) + GAP;
  if (canvas.width < wide || canvas.height < high) gl.setSize(Math.max(canvas.width, wide), Math.max(canvas.height, high), false);
  // This canvas is never shown, so nobody empties it: what was drawn before
  // would stay around the tiles.
  gl.setScissorTest(false);
  gl.clear();
  gl.setScissorTest(true);
  list.forEach((c, i) => {
    const x = GAP + (i % across) * (w + GAP), y = GAP + Math.floor(i / across) * (h + GAP), th = Math.round(c.pixels), tw = Math.round(th * c.ratio);
    if (camera.aspect !== c.ratio) {
      camera.aspect = c.ratio;
      camera.updateProjectionMatrix();
    }
    gl.setViewport(x, y, tw, th);
    gl.setScissor(x, y, tw, th);
    pose(c);
    gl.render(scene, camera);
    if (c.prop) c.prop.scene.visible = false;
    c.tile = [x, canvas.height - y - th, tw, th];
  });
  list.forEach((c) => c.paste(canvas, c.tile));
}

const density = () => Math.min(devicePixelRatio || 1, 2);
// Shut for a moment now and then.
const blinks = (time, seed) => !still.matches && (time + seed * 1.7) % (3.1 + seed * 0.37) < 0.11;

let heroSeen = false, ticking = 0, last = 0, clock = 0;

// ---------- hero ----------
const hero = document.querySelector("[data-crew]");
const space = hero.getContext("2d");
const crew = CREW.map((c, i) => ({ ...c, ratio: RATIO, seed: i, colour: new Color(c.colour) }));
Promise.all(crew.map(async (c) => {
  const p = await prop(c.with ?? "float");
  Object.assign(c, { prop: p, action: p.action });
})).then(() => {
  wake();
});
let calm = null;
function measureHero() {
  const k = Math.min(density(), 1.5), w = hero.clientWidth, h = hero.clientHeight;
  if (hero.width !== Math.round(w * k) || hero.height !== Math.round(h * k)) Object.assign(hero, { width: Math.round(w * k), height: Math.round(h * k) });
  const at = hero.getBoundingClientRect(), text = hero.parentElement.querySelector(".hero-text").children;
  const boxes = [...text].slice(0, 4).map((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect();
  }).filter((r) => r.width);
  const around = (list) => {
    const left = Math.min(...list.map((r) => r.left)) - at.left, top = Math.min(...list.map((r) => r.top)) - at.top;
    return { left, top, width: Math.max(...list.map((r) => r.right)) - at.left - left, height: Math.max(...list.map((r) => r.bottom)) - at.top - top };
  };
  calm = { k, w, h, small: w < 700, left: around(boxes).left };
  drawVeil(around(boxes.slice(0, 1)), around(boxes.slice(1)));
}
// The text stays clear: what passes behind it is faint. The veil is the shape
// of the title and of the small text, with soft edges.
const veil = document.createElement("canvas");
function drawVeil(title, text) {
  const { k } = calm, [behindTitle, behindText] = BEHIND[root.dataset.mode] ?? BEHIND.dark, soft = 34;
  Object.assign(veil, { width: hero.width, height: hero.height });
  const to = veil.getContext("2d");
  const cover = (r, left) => {
    to.shadowColor = `rgba(0,0,0,${1 - left})`;
    to.shadowBlur = soft * k;
    to.shadowOffsetX = veil.width * 2; // only its shadow lands inside
    to.beginPath();
    to.roundRect((r.left - soft) * k - veil.width * 2, (r.top - soft * 0.8) * k, (r.width + soft * 2) * k, (r.height + soft * 1.6) * k, soft * k);
    to.fill();
  };
  cover(title, behindTitle);
  cover(text, behindText);
}
// Where it is along its trip (0 to 1), from one side to the other: it drifts
// in, lingers beside the text, passes behind it and lingers again.
const ease = (a, b, k) => a + (b - a) * k * k * (3 - 2 * k);
function along(p, out, side, w) {
  const slow = 26;
  if (p < 0.12) return ease(-out, side - slow, p / 0.12);
  if (p < 0.4) return side - slow + ((p - 0.12) / 0.28) * 2 * slow;
  if (p < 0.6) return ease(side + slow, w - side - slow, (p - 0.4) / 0.2);
  if (p < 0.88) return w - side - slow + ((p - 0.6) / 0.28) * 2 * slow;
  return ease(w - side + slow, w + out, (p - 0.88) / 0.12);
}
function floating(time) {
  const { k, w, small } = calm, tall = small ? 180 : Math.min(322, Math.max(225, w * 0.2), Math.max(180, innerHeight * 0.33));
  return crew.map((c) => {
    const p = (((c.at + time / TRIP_S) % 1) + 1) % 1, middle = Math.max(0, 1 - Math.abs(p - 0.5) / 0.14);
    // Farther away behind the text.
    const h = tall * c.size * (1 - 0.18 * middle * middle * (3 - 2 * middle));
    const side = small ? w * 0.2 : Math.max(h * 0.24, calm.left * 0.48);
    const run = c.passes ? p * (w + h * 0.9) - h * 0.45 : along(p, h * 0.45, side, w), x = c.way > 0 ? run : w - run;
    const y = (small ? c.small : c.y) * Math.min(Math.max(innerHeight - 64, small ? 780 : 640), calm.h) + Math.sin(time * 0.35 + c.seed * 2) * h * 0.05;
    c.pixels = h * k;
    c.time = time * 0.8 + c.seed * 1.3;
    c.face = blinks(time, c.seed) ? "asleep" : FACES[(c.seed + Math.floor((time + c.seed * 3) / 9)) % FACES.length];
    c.turn = [Math.sin(time * 0.21 + c.seed) * 0.3, c.yaw * Math.cos(time * 0.17 + c.seed * 1.1), (c.seed % 2 ? -0.35 : 0.3) + time * c.spin * 2 * Math.PI];
    c.paste = (from, [sx, sy, sw, sh]) => space.drawImage(from, sx, sy, sw, sh, (x - (h * RATIO) / 2) * k, (y - h * 0.6) * k, h * RATIO * k, h * k);
    return c;
  }).sort((a, b) => a.size - b.size);
}
function clearText() {
  space.globalCompositeOperation = "destination-out";
  space.drawImage(veil, 0, 0);
  space.globalCompositeOperation = "source-over";
}

// ---------- sections ----------
const pointer = { x: innerWidth / 2, y: 0 };
addEventListener("pointermove", (ev) => Object.assign(pointer, { x: ev.clientX, y: ev.clientY }), { passive: true });
const accent = () => new Color(root.dataset.accent || "#4c8dff");
let colour = accent();
const helpers = [...document.querySelectorAll("[data-companion]")].map((place, i) => {
  const el = Object.assign(document.createElement("canvas"), { className: "companion" });
  el.setAttribute("aria-hidden", "true");
  const name = place.dataset.companion;
  el.style.setProperty("--feet", name === "pad" || name === "keys" ? FEET - SEAT : FEET);
  place.prepend(el);
  return { el, name, place, ratio: WIDE, seed: i, to: el.getContext("2d"), yaw: 0, near: false, seen: false, finish: i % 2 ? "vinyl" : "knit" };
});
// The one on the keyboard presses eight keys in two seconds and looks up at
// what it wrote; the page shows each letter (site.js). While the visitor is
// the one typing, it watches.
const KEY_S = 0.25, KEYS = 8, WATCHES_AT = 2.8;
function types(c, dt) {
  const theirs = !!c.place.closest(".driving, .theirs, .over"), length = c.action.getClip().duration;
  if (theirs || still.matches) {
    if (theirs) c.key = null;
    c.at = WATCHES_AT;
  } else c.at = ((c.at ?? WATCHES_AT) + dt) % length;
  c.time = c.at;
  if (c.at > KEYS * KEY_S && c.at < 3.5 && c.face !== "asleep") c.face = "happy";
  if (theirs || still.matches) return;
  const key = c.at > length - KEY_S ? -1 : Math.min(KEYS - 1, Math.floor(c.at / KEY_S));
  if (key !== c.key) document.dispatchEvent(new CustomEvent("cui:key", { detail: (c.key = key) }));
}
function busy(time, dt) {
  const list = [];
  for (const c of helpers) {
    if (!c.seen || !c.prop) continue;
    const r = c.el.getBoundingClientRect(), k = density();
    const aim = still.matches ? 0 : Math.max(-0.5, Math.min(0.5, (pointer.x - r.left - r.width / 2) / innerWidth));
    c.yaw += (aim - c.yaw) * (1 - Math.exp(-dt * 4));
    c.pixels = Math.round(r.height * k);
    c.action = c.prop.action;
    c.time = time;
    c.colour = colour;
    c.face = blinks(time, c.seed) ? "asleep" : FACE_OF[c.name];
    if (c.name === "keys") types(c, dt);
    c.turn = [0, c.yaw, 0];
    c.paste = (from, [sx, sy, sw, sh]) => {
      if (c.el.width !== sw || c.el.height !== sh) Object.assign(c.el, { width: sw, height: sh });
      else c.to.clearRect(0, 0, sw, sh);
      c.to.drawImage(from, sx, sy, sw, sh, 0, 0, sw, sh);
    };
    list.push(c);
  }
  return list;
}

// ---------- the clock: it runs only while one of them is on screen ----------
function frame(now) {
  ticking = 0;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!still.matches) clock += dt;
  const floats = heroSeen && crew.every((c) => c.action);
  const list = [...(floats ? floating(clock) : []), ...busy(clock, dt)];
  if (!list.length) return;
  if (floats) space.clearRect(0, 0, hero.width, hero.height);
  draw(list);
  if (floats) {
    clearText();
    hero.classList.add("on");
  }
  if (!still.matches) wake();
}
function wake() {
  if (!ticking && !document.hidden) ticking = requestAnimationFrame(frame);
}
document.addEventListener("visibilitychange", wake);
still.addEventListener("change", wake);
document.addEventListener("cui:accent", () => {
  colour = accent();
  wake();
});
new ResizeObserver(() => {
  measureHero();
  wake();
}).observe(hero);
// The text changes with the language and its colour with the mode, and its
// font arrives later.
new MutationObserver(() => {
  measureHero();
  wake();
}).observe(root, { attributeFilter: ["data-lang", "data-mode"] });
document.fonts?.ready.then(measureHero);
measureHero();
new IntersectionObserver(([e]) => {
  heroSeen = e.isIntersecting;
  wake();
}).observe(hero);
const near = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    near.unobserve(e.target);
    const c = helpers.find((h) => h.el === e.target);
    prop(c.name).then((p) => {
      c.prop = p;
      wake();
    }).catch(() => c.el.remove());
  }
}, { rootMargin: "900px 0px" });
const onScreen = new IntersectionObserver((entries) => {
  for (const e of entries) helpers.find((h) => h.el === e.target).seen = e.isIntersecting;
  wake();
}, { rootMargin: "40px 0px" });
helpers.forEach((h) => {
  near.observe(h.el);
  onScreen.observe(h.el);
});
