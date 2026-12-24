// The companion's scene: a small 3D character that stands on the home
// screen's cards, takes the accent colour and wears one of two finishes. It
// looks at what you choose, jumps, celebrates a new colour and hops to
// another card when it would cover something. Loaded by ../companion.js.
import {
  AnimationMixer, Color, DataTexture, DirectionalLight, GLTFLoader, LinearFilter, LinearMipmapLinearFilter, LoopOnce,
  MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, PMREMGenerator, RepeatWrapping, RoomEnvironment, Scene, WebGLRenderer,
} from "./engine.js";

// The pieces that take the accent, by name: lights (the exact colour) and
// solid pieces (lit like the rest).
const LIGHTS = /^(ring|eye[RL]|happy[RL]|cup-?light)/;
const SOLIDS = /^(band-?pad|knee[RL]|shoe[RL])/;
// The model comes with the knit's materials; vinyl changes these.
const VINYL = { roughness: 0.47, clearcoat: 0.1, clearcoatRoughness: 0.28, sheen: 0 };
const VINYL_HANDS = { ...VINYL, roughness: 0.55 };
const RUBBER = { roughness: 0.62, clearcoat: 0, sheen: 0 };
// The canvas, in home units (1/67.5 of the screen's height) and in parts of
// its own height: where the feet are and the box the character fills.
const HEIGHT = 27, RATIO = 0.8, FEET = 0.915, BODY = { width: 0.46, height: 0.64 };
// Smaller when it doesn't fit, down to this.
const SMALLEST = 0.5;
const FRAME_MS = 1000 / 60 - 2;
const LOOK_MS = 200;
const FALL_S = 0.36, WAVE_AFTER_S = 14;
// When it slows the screen down: fewer pixels, then a still picture.
const LEVELS = [{ pixels: 1 }, { pixels: 0.6 }, { pixels: 1, still: true }];
const SLOW = 1.6, WATCH = 90;

const calm = matchMedia("(prefers-reduced-motion: reduce)");

// One knitted stitch (a V) that repeats: its height, or the shade between
// threads.
function stitch(shaded) {
  const n = 128, data = new Uint8Array(n * n * 4), a = Math.atan2(1.25, 0.27), cos = Math.cos(a), sin = Math.sin(a);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = Math.abs((i + 0.5) / n - 0.5);
      let h = 0;
      for (const k of [-1, 0, 1]) {
        const t = (j + 0.5) / n + k, px = x - (0.1 + 0.27 * t), py = t - 0.5;
        const along = px * cos + py * sin, across = -px * sin + py * cos;
        const r = 1 - (across / 0.2) ** 2 - (along / 0.78) ** 4;
        if (r > 0) h = Math.max(h, Math.sqrt(r) * (0.93 + 0.07 * Math.sin((along * 3 + across * 2.2) * 2 * Math.PI)));
      }
      const v = Math.round(255 * (shaded ? 0.62 + 0.38 * h : h));
      data.set([v, v, v, 255], (j * n + i) * 4);
    }
  }
  const t = new DataTexture(data, n, n);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(1, -1); // glTF counts rows from the top
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function buildScene(gl) {
  const scene = new Scene();
  const half = 2, far = half / Math.tan((8.5 * Math.PI) / 180);
  const camera = new PerspectiveCamera(17, RATIO, 1, 40);
  camera.position.set(0, 1.66 + 0.035 * far, far);
  camera.lookAt(0, 1.66, 0);
  const room = new PMREMGenerator(gl);
  scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.38;
  room.dispose();
  const lights = [
    [[-4.6, 6.2, 5.4], 2.3, "#fff9f1"],
    [[6.5, 3, 4.8], 0.55, "#f0f6ff"],
    [[3.8, 5.4, -5.2], 2.4, "#fffcf6"],
    [[-5.6, 3.2, -3.4], 1.1, "#f7faff"],
  ];
  for (const [at, power, colour] of lights) {
    const l = new DirectionalLight(colour, power);
    l.position.set(...at);
    scene.add(l);
  }
  return { scene, camera };
}

// Every mesh gets its material for each finish; those that take the accent
// are kept apart.
function buildCharacter(gltf) {
  const relief = stitch(false), threads = stitch(true);
  const parts = [], lights = [], solids = [];
  gltf.scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false;
    const name = [mesh.name, mesh.parent?.name ?? ""].map((n) => n.replace(/^pilot-?/, "")).find(Boolean) ?? "";
    if (LIGHTS.test(name)) {
      mesh.material = new MeshBasicMaterial({ toneMapped: false });
      lights.push(mesh.material);
      return;
    }
    const knit = mesh.material.clone();
    let vinyl = knit;
    if (/^(knit|felt)/.test(knit.name)) {
      vinyl = knit.clone();
      Object.assign(vinyl, /^(arm|leg|neck)/.test(name) ? RUBBER : /^(hand|thumb)/.test(name) ? VINYL_HANDS : VINYL);
    }
    if (/^knit/.test(knit.name)) Object.assign(knit, { bumpMap: relief, bumpScale: 1.1, map: threads, normalMap: null, sheen: 0.06 });
    else if (knit.sheen) knit.sheen = Math.min(knit.sheen, 0.15);
    if (SOLIDS.test(name)) {
      for (const m of new Set([vinyl, knit])) {
        m.vertexColors = false;
        solids.push(m);
      }
    }
    parts.push({ mesh, vinyl, knit });
  });
  const mixer = new AnimationMixer(gltf.scene), actions = {};
  for (const clip of gltf.animations) {
    const a = (actions[clip.name] = mixer.clipAction(clip));
    if (clip.name === "idle") continue;
    a.setLoop(LoopOnce);
    a.clampWhenFinished = true;
  }
  return { root: gltf.scene, parts, lights, solids, mixer, actions };
}

// How often the screen draws without the companion, in ms.
function screenPace() {
  return new Promise((done) => {
    const gaps = [];
    let last = 0;
    requestAnimationFrame(function step(at) {
      if (last) gaps.push(at - last);
      last = at;
      if (gaps.length < 20) return requestAnimationFrame(step);
      done(gaps.sort((a, b) => a - b)[5]);
    });
  });
}

const box = (e) => e.getBoundingClientRect();
// The box of what an element really holds, not of its whole line.
const ink = document.createRange();
function inkBox(e) {
  ink.selectNodeContents(e);
  return ink.getBoundingClientRect();
}
const crosses = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

// What it must not cover: the tabs, the information, the open panel, the
// music's cover and the lyrics.
function obstacles() {
  const all = [...document.querySelectorAll("#view .info > *, .topbar .tabs, .topbar-end, #player:not([hidden])")].map(inkBox);
  const panel = document.querySelector("#quick:not([hidden])");
  if (panel) all.push(box(panel));
  const shows = document.body.classList;
  if (shows.contains("lyrics-view")) all.push(box(document.getElementById("lyrics")));
  else if (shows.contains("music-stage")) all.push(box(document.getElementById("stage-cover")));
  return all.filter((r) => r.width > 0 && r.height > 0);
}

// The cards it can stand on: a row's, or the first line of a grid.
function cards(strip) {
  const edge = box(strip);
  const seen = [...strip.children].map((tile) => ({ tile, r: box(tile) }))
    .filter(({ r }) => r.width > 0 && r.left >= 0 && r.right <= innerWidth + 2 && r.top >= edge.top - 2);
  const first = Math.min(...seen.map(({ r }) => r.top));
  return strip.classList.contains("grid") ? seen.filter(({ r }) => r.top < first + r.height / 2) : seen;
}

export async function open(first) {
  const canvas = document.createElement("canvas");
  const holder = document.createElement("div");
  const shade = document.createElement("div");
  holder.className = "companion";
  holder.setAttribute("aria-hidden", "true");
  shade.className = "companion-shade";
  holder.append(shade, canvas);

  const gl = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  try {
    return await build(gl, holder, shade, first);
  } catch (e) {
    // A failed load leaves nothing on the graphics card.
    gl.dispose();
    gl.forceContextLoss();
    throw e;
  }
}

async function build(gl, holder, shade, first) {
  gl.toneMapping = NeutralToneMapping;
  const [pace, gltf] = await Promise.all([screenPace(), new GLTFLoader().loadAsync(new URL("pilot.glb", import.meta.url).href)]);
  const { scene, camera } = buildScene(gl);
  const who = buildCharacter(gltf);
  scene.add(who.root);
  // A finish is made ready in the background before it is worn: the first
  // drawing would stop the screen while the graphics card prepares it.
  const ready = {};
  function prepare(name) {
    return (ready[name] ??= (() => {
      const now = who.parts.map((p) => p.mesh.material);
      for (const p of who.parts) p.mesh.material = p[name];
      const done = gl.compileAsync(scene, camera);
      who.parts.forEach((p, i) => (p.mesh.material = now[i]));
      return done;
    })());
  }
  await prepare(first);
  document.body.append(holder);

  const colour = new Color(), goal = new Color(), deep = new Color();
  let running = 0, waiting = 0, drawn = 0, before = 0;
  let finish = "", asked = "", accent = "", preview = null;
  let act = who.actions.idle; // the gesture playing
  let spot = null, looked = -Infinity, place = null, slip = 0, hop = null, fall = -1, focused, quiet = 0;
  let size = "", dirty = true;
  let level = 0, gaps = [];

  const still = () => calm.matches || LEVELS[level].still;

  function wear(name) {
    finish = name;
    for (const p of who.parts) p.mesh.material = p[name];
    dirty = true;
  }
  function paint() {
    // A very light accent would blend with the light legs.
    const light = 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
    deep.copy(colour).multiplyScalar(light > 0.6 ? 0.28 : 1);
    who.lights.forEach((m) => m.color.copy(colour));
    who.solids.forEach((m) => m.color.copy(deep));
  }
  function play(name) {
    const next = who.actions[name];
    if (next === act) next.time = 0;
    else {
      next.reset().play();
      act.crossFadeTo(next, 0.18, false);
    }
    act = next;
    quiet = 0;
  }
  function pose(name) {
    who.mixer.stopAllAction();
    act = who.actions[name].reset().setEffectiveWeight(1).play();
  }
  who.mixer.addEventListener("finished", () => play("idle"));

  // The card (or the box in Ajustes) to stand on, the rightmost one where it
  // covers nothing, and its size there.
  function choose() {
    const unit = innerHeight / 67.5;
    if (preview) {
      const r = box(preview);
      return r.width ? { r, floor: r.top + r.height * 0.88, h: r.height * 1.05, tile: null, on: null } : null;
    }
    const taken = obstacles();
    const clear = (x, floor, h, also = []) => {
      const w = h * BODY.width;
      const body = { left: x - w / 2, right: x + w / 2, top: floor - h * BODY.height, bottom: floor - 1 };
      return ![...taken, ...also].some((t) => crosses(body, t));
    };
    const strip = document.querySelector("#view > .row, #view > .grid, #view > .list");
    if (!strip) return null;
    const names = strip.classList.contains("list");
    const on = strip.querySelector(".tile.on");
    const list = names ? [] : cards(strip).reverse();
    const tiles = names ? [box(strip)] : [...strip.children].map(box);
    const fit = parseFloat(document.getElementById("view").style.getPropertyValue("--fit")) || 1;
    for (let scale = 1; scale >= SMALLEST; scale -= 0.1) {
      const h = HEIGHT * unit * fit * scale;
      for (const { tile, r } of list) if (clear(r.left + r.width / 2, r.top, h)) return { tile, h, on };
      // No card is free: it stands on the edge of the screen, beside a list
      // of names or on the right.
      const x = (names ? tiles[0].left : innerWidth) - h * BODY.width * 0.8, floor = innerHeight - unit * 0.5;
      if (clear(x, floor, h, tiles)) return { r: { left: x, width: 0 }, floor, h, tile: null, on };
    }
    return null;
  }

  function resize(h) {
    const w = Math.round(h * RATIO), ratio = Math.min(devicePixelRatio, 2) * LEVELS[level].pixels;
    const next = `${w}x${h}@${ratio}`;
    if (next === size) return;
    size = next;
    gl.setPixelRatio(ratio);
    gl.setSize(w, h, false);
    holder.style.width = `${w}px`;
    holder.style.height = `${h}px`;
    dirty = true;
  }

  // The card takes the landing: a small bounce and a flash of its frame.
  function thump(tile) {
    const bounce = [0, 0.09, 0.2, 0.32, 0.46, 0.62, 0.8].map((t) => ({
      offset: t / 0.8,
      translate: `0 ${(t === 0 ? 0 : 7 * Math.exp(-6.5 * t) * Math.cos(14 * (t - 0.09))).toFixed(2)}px`,
    }));
    tile.animate(bounce, { duration: 800 });
    if (tile.classList.contains("on")) return;
    tile.animate([{ boxShadow: "0 0 0 var(--focus) var(--accent)" }, { boxShadow: "0 0 0 var(--focus) transparent" }], { duration: 700, easing: "ease-out" });
  }

  function hide() {
    holder.classList.remove("shown");
    place = hop = null;
    focused = undefined;
  }

  function frame(at) {
    const dt = Math.min(0.05, Math.max(0, (at - before) / 1000));
    before = at;
    if (at - looked >= LOOK_MS || (spot?.tile && !spot.tile.isConnected)) {
      spot = choose();
      looked = at;
    }
    if (!spot) return hide();
    const calmly = still();
    if (calmly) {
      hop = null;
      fall = -1;
    }
    if (!holder.classList.contains("shown")) {
      holder.classList.add("shown");
      if (!calmly) {
        fall = 0;
        pose("land");
      }
      quiet = 0;
    }
    const r = spot.tile ? box(spot.tile) : spot.r;
    const h = Math.round(spot.h);
    resize(h);
    let x = r.left + r.width / 2, y = spot.tile ? r.top : spot.floor;
    // Another card: it hops there; the same place under another card (the
    // row moved) only slides.
    let grown = 1;
    if (place && place.tile !== spot.tile && !calmly) {
      if (Math.abs(place.x - x) > h * 0.3 || Math.abs(place.y - y) > h * 0.3) {
        hop = { x: place.x, y: place.y, h: place.h, t: 0 };
        play("jump");
      } else slip += place.x - x;
    }
    if (hop) {
      hop.t += dt;
      const k = Math.min(1, Math.max(0, (hop.t - 0.3) / 0.52));
      x = hop.x + (x - hop.x) * k;
      y = hop.y + (y - hop.y) * k - h * 0.4 * k * (1 - k);
      grown = 1 + (hop.h / h - 1) * (1 - k);
      if (k === 1) hop = null;
    } else {
      slip *= calmly ? 0 : Math.exp(-dt * 12);
      x += slip;
    }
    place = { tile: spot.tile, x, y, h: h * grown };
    // It looks at the card you move to; the last one lifts it.
    if (!calmly && spot.on !== focused && focused && spot.on && act !== who.actions.celebrate && !hop) play(spot.on === spot.tile ? "jump" : "glance");
    focused = spot.on;
    let drop = 0;
    if (fall >= 0) {
      const was = fall;
      fall += dt;
      drop = -Math.max(0, 1 - (fall / FALL_S) ** 2.6) * (preview ? h : y + 40);
      if (was < FALL_S && fall >= FALL_S) {
        if (spot.tile) thump(spot.tile);
        fall = -1;
      }
    }
    holder.style.transform = `translate(${(x - (h * RATIO) / 2).toFixed(2)}px, ${(y + 1.5 - h * FEET + drop).toFixed(2)}px) scale(${grown.toFixed(3)})`;
    shade.style.opacity = fall >= 0 || hop ? 0 : 1;
    if (!colour.equals(goal)) {
      colour.lerp(goal, calmly ? 1 : 1 - Math.exp(-dt * 9));
      if (Math.abs(colour.r - goal.r) + Math.abs(colour.g - goal.g) + Math.abs(colour.b - goal.b) < 0.004) colour.copy(goal);
      paint();
      dirty = true;
    }
    if (!calmly) {
      quiet = act === who.actions.idle ? quiet + dt : 0;
      if (quiet > WAVE_AFTER_S) play("wave");
      who.mixer.update(dt);
      dirty = true;
    } else if (act !== who.actions.idle || who.mixer.time === 0) {
      pose("idle");
      who.mixer.update(0.01);
      dirty = true;
    }
    if (dirty) gl.render(scene, camera);
    dirty = false;
  }

  function watchPace(gap) {
    if (gap > 250) return; // the window was away
    gaps.push(gap);
    if (gaps.length < WATCH) return;
    const middle = gaps.sort((a, b) => a - b)[WATCH >> 1];
    gaps = [];
    if (middle > pace * SLOW && middle > 20 && level < LEVELS.length - 1) level += 1;
  }

  let last = 0;
  function loop(at) {
    if (still()) {
      frame(at);
      waiting = setTimeout(() => (running = requestAnimationFrame(loop)), LOOK_MS);
      return;
    }
    running = requestAnimationFrame(loop);
    if (last) watchPace(at - last);
    last = at;
    if (at - drawn < FRAME_MS) return;
    drawn = at;
    frame(at);
  }

  return {
    show(name, element) {
      const hex = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      const fresh = !running;
      if (preview !== element) {
        hide();
        preview = element;
      }
      if (!finish) wear((asked = name));
      if (name !== asked) {
        asked = name;
        prepare(name).then(() => {
          if (asked !== name || finish === name) return;
          wear(name);
          if (!still()) holder.classList.remove("shown"); // it lands again, in its new finish
        });
      }
      if (hex !== accent) {
        goal.set(hex);
        if (!accent || fresh) {
          colour.copy(goal);
          paint();
          dirty = true;
        } else if (!still() && holder.classList.contains("shown")) play("celebrate");
        accent = hex;
      }
      looked = -Infinity;
      if (!fresh) return;
      last = 0;
      gaps = [];
      before = performance.now();
      running = requestAnimationFrame(loop);
    },
    stop() {
      cancelAnimationFrame(running);
      clearTimeout(waiting);
      running = 0;
      hide();
    },
    close() {
      this.stop();
      holder.remove();
      scene.environment.dispose();
      who.root.traverse((m) => m.geometry?.dispose());
      gl.dispose();
      gl.forceContextLoss();
    },
    // For the checks: what it is doing now.
    state: () => ({ shown: holder.classList.contains("shown"), finish, level, pace, act: act.getClip().name, tile: spot?.tile ?? null, height: spot?.h ?? 0, still: still(), draws: gl.info.render.frame }),
  };
}
