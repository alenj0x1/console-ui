// The companion on the screen: where it stands, how it gets there and what it
// touches. Its body and its face are in character.js and face.js; what it
// does while nobody plays, in life.js.
import { Color, GLTFLoader, NeutralToneMapping, WebGLRenderer } from "./engine.js";
import { buildCharacter, buildScene, RATIO, surroundings } from "./character.js";
import { createLife } from "./life.js";

// The canvas, in home units (1/67.5 of the screen's height) and in parts of
// its own height: where the feet are, the box the character fills and how far
// its legs hang when it sits.
const HEIGHT = 27, FEET = 0.915, BODY = { width: 0.46, height: 0.64 }, SEAT = 0.125;
// Smaller when it doesn't fit, down to this.
const SMALLEST = 0.5, ON_CARDS = 0.6, IN_LIST = 0.6;
const FRAME_MS = 1000 / 60 - 2, ASLEEP_MS = 1000 / 20 - 2;
const LOOK_MS = 200;
const FALL_S = 0.36;
// When it slows the screen down: fewer pixels, then a still picture.
const LEVELS = [{ pixels: 1 }, { pixels: 0.6 }, { pixels: 1, still: true }];
const SLOW = 1.6, WATCH = 90;

// Jumps. The movement crouches, leaves the ground at `from` and lands at `to`
// (its seconds); in between, one gravity decides how long it flies and the
// movement stretches to it. `over`: how far it passes above the higher end.
// Lengths are parts of the canvas' height, per second.
const JUMPS = {
  leap: { act: "leap", from: 0.38, to: 1.04, over: 0.2, turns: 0 },
  flip: { act: "flip", from: 0.3, to: 0.95, over: 0.5, turns: 1 },
  backflip: { act: "flip", from: 0.3, to: 0.95, over: 0.6, turns: -1 },
};
const GRAVITY = 8.5, FASTEST = 3.4;
// The seconds at which a movement touches the screen, and how hard.
const TOUCHES = {
  knock: [[0.66, 0.6], [0.94, 0.6]],
  karate: [[0.81, 0.5], [1.21, 0.5], [1.94, 1]],
};
// The face of each movement, from the second it changes.
const LOOKS = {
  land: [[0, "fierce"], [1, "normal"]],
  glance: [[0, "look"]],
  jump: [[0, "tight"], [0.75, "happy"]],
  leap: [[0, "look"], [0.3, "fierce"], [0.62, "wow"], [0.98, "tight"], [1.3, "happy"]],
  celebrate: [[0.2, "grin"]],
  wave: [[0.2, "happy"], [1.7, "wink"]],
  flip: [[0, "fierce"], [0.35, "tight"], [1, "grin"]],
  karate: [[0, "fierce"], [0.7, "shout"], [0.96, "fierce"], [1.1, "shout"], [1.36, "fierce"], [1.8, "shout"], [2.2, "fierce"], [2.75, "sly"]],
  scout: [[0, "look"], [1.6, "curious"], [2.5, "wow"]],
  knock: [[0, "look"], [1.2, "curious"], [1.85, "wow"]],
  dance: [[0, "happy"], [3, "grin"], [5, "happy"], [7, "wink"]],
  sit: [[0, "normal"], [2, "look"], [4, "happy"], [6.5, "curious"], [8.5, "sleepy"]],
  sleep: [[0, "sleepy"], [2.5, "asleep"]],
};
// Standing still, one of these passes over its face now and then.
const MOODS = ["look", "curious", "sly", "happy", "wink", "fierce"];
// How long the movements that repeat go on.
const LASTS = { dance: 8, sit: 10 };

const calm = matchMedia("(prefers-reduced-motion: reduce)");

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
  const logo = e.querySelector("img.logo");
  if (logo) return logoBox(logo);
  ink.selectNodeContents(e);
  return ink.getBoundingClientRect();
}
// A game's logo comes with empty edges: what is drawn, in parts of its box, and
// `at`, where its highest letter is. By address; null while it is not known.
const logos = new Map();
function logoBox(img) {
  const r = box(img), src = img.currentSrc;
  if (src && !logos.has(src)) measureLogo(src);
  const drawn = logos.get(src);
  if (!drawn) return r;
  const left = r.left + r.width * drawn.left, top = r.top + r.height * drawn.top;
  const width = r.width * (drawn.right - drawn.left), height = r.height * (drawn.bottom - drawn.top);
  return { left, top, width, height, right: left + width, bottom: top + height, at: r.left + r.width * drawn.at };
}
async function measureLogo(src) {
  logos.set(src, null);
  const picture = new Image();
  picture.crossOrigin = "anonymous"; // its pixels can be read
  picture.src = src;
  try {
    await picture.decode();
    const w = 160, h = Math.max(1, Math.round((w * picture.naturalHeight) / picture.naturalWidth));
    const to = new OffscreenCanvas(w, h).getContext("2d");
    to.drawImage(picture, 0, 0, w, h);
    const { data } = to.getImageData(0, 0, w, h);
    const tops = Array(w).fill(h); // the first drawn row of each column
    let bottom = 0;
    for (let i = 0; i < w * h; i++) {
      if (data[i * 4 + 3] < 60) continue;
      const y = Math.floor(i / w);
      tops[i % w] = Math.min(tops[i % w], y);
      bottom = y + 1;
    }
    const top = Math.min(...tops);
    if (top === h) return;
    const left = tops.findIndex((y) => y < h), right = tops.findLastIndex((y) => y < h) + 1, middle = (left + right) / 2;
    const high = [...tops.keys()].filter((x) => tops[x] <= top + (bottom - top) * 0.08);
    const at = high.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a)) + 0.5;
    logos.set(src, { left: left / w, right: right / w, top: top / h, bottom: bottom / h, at: at / w });
  } catch {
    // Not read: its whole box counts, and nobody stands on it.
  }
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

  const life = createLife();
  const colour = new Color(), goal = new Color();
  let running = 0, waiting = 0, drawn = 0, before = 0;
  let finish = "", asked = "", accent = "", preview = null;
  let act = who.actions.idle, since = 0, mood = 4; // the movement playing, for how long, and until the next mood
  let spot = null, looked = -Infinity, place = null, slip = { x: 0, y: 0 }, hop = null, fall = -1, focused;
  let music = false;
  let strikes = 1; // the side its blows go to
  let away = null; // where it went by itself; null = its own place
  let size = "", dirty = true;
  let level = 0, gaps = [];

  const still = () => calm.matches || LEVELS[level].still;

  // A driver that restarts or a PC that wakes up can empty the graphics card.
  gl.domElement.addEventListener("webglcontextrestored", () => {
    scene.environment = surroundings(gl);
    dirty = true;
  });

  function wear(name) {
    finish = name;
    for (const p of who.parts) p.mesh.material = p[name];
    dirty = true;
  }
  function play(name) {
    const next = who.actions[name];
    if (next === act) next.time = 0;
    else {
      next.reset().play();
      act.crossFadeTo(next, LASTS[name] || name === "sleep" ? 0.35 : 0.18, false);
    }
    act = next;
    act.timeScale = 1;
    since = 0;
    who.face.release();
  }
  function pose(name) {
    who.mixer.stopAllAction();
    act = who.actions[name].reset().setEffectiveWeight(1).play();
    since = 0;
  }
  const doing = () => act.getClip().name;
  const looping = () => doing() !== "idle" && (doing() in LASTS || doing() === "sleep");
  who.mixer.addEventListener("finished", ({ action }) => action === act && play("idle"));

  // The card (or the box in Ajustes) to stand on, the rightmost one where it
  // covers nothing, and its size there. `free`: every place of the screen it
  // could be at.
  function choose() {
    const unit = innerHeight / 67.5;
    if (preview) {
      const r = box(preview);
      return r.width ? { r, floor: r.top + r.height * 0.88, h: r.height * 1.05, tile: null, on: null, free: [] } : null;
    }
    const taken = obstacles();
    const clear = (x, floor, h, also = []) => {
      const w = h * BODY.width;
      const body = { left: x - w / 2, right: x + w / 2, top: floor - h * BODY.height, bottom: floor - 1 };
      return body.top >= 0 && ![...taken, ...also].some((t) => crosses(body, t));
    };
    const strip = document.querySelector("#view > .row, #view > .grid, #view > .list");
    if (!strip) return null;
    const names = strip.classList.contains("list");
    const on = strip.querySelector(".tile.on");
    const list = names ? [] : cards(strip).reverse();
    const tiles = names ? [box(strip)] : [...strip.children].map(box);
    const fit = parseFloat(document.getElementById("view").style.getPropertyValue("--fit")) || 1;
    const onCard = (h) => {
      const free = list.find(({ r }) => clear(r.left + r.width / 2, r.top, h));
      return free && { tile: free.tile, h, on, free: perches(strip, clear, h) };
    };
    // Better on a card and smaller than away from them.
    for (let scale = 1; scale > ON_CARDS - 0.05; scale -= 0.1) {
      const there = onCard(HEIGHT * unit * fit * scale);
      if (there) return there;
    }
    for (let scale = 1; scale >= SMALLEST; scale -= 0.1) {
      const h = HEIGHT * unit * fit * scale;
      // No card is free: it stands on the edge of the screen, beside a list
      // of names or on the right.
      const x = (names ? tiles[0].left : innerWidth) - h * BODY.width * 0.8, floor = innerHeight - unit * 0.5;
      if (clear(x, floor, h, tiles)) return { r: { left: x, width: 0 }, floor, h, tile: null, on, free: perches(strip, clear, h) };
    }
    return null;
  }

  // Where it can go by itself: the cards that are free, the name of the game
  // (it stands on its letters) and, when the cards fill the screen, any card
  // of a grid or the empty end of the rows of a list, smaller.
  function perches(strip, clear, h) {
    const found = [], low = box(strip).bottom;
    const add = (tile, x, y, size, more) => clear(x, y, size, more?.names) && found.push({ tile, h: size, left: x, text: !!more?.text, dx: x - box(tile).left });
    const list = strip.classList.contains("list"), grid = strip.classList.contains("grid");
    const names = list ? [...strip.querySelectorAll(".name, .song")].map(inkBox) : [];
    for (const { tile, r } of list || grid ? [...strip.children].map((tile) => ({ tile, r: box(tile) })) : cards(strip)) {
      if (r.top < box(strip).top - 2 || r.top + r.height / 2 > Math.min(low, innerHeight)) continue;
      if (list) add(tile, r.right - h * IN_LIST * 0.4, r.top, h * IN_LIST, { names });
      else for (const size of [1, 0.8, ON_CARDS]) if (add(tile, r.left + r.width / 2, r.top, h * size)) break;
    }
    const name = document.querySelector("#view .info > *"), r = name && inkBox(name);
    const known = !name?.querySelector("img.logo") || r.at;
    if (r && known && r.width > h * BODY.width) add(name, r.at ?? r.left + r.width / 2, r.top, h, { text: true });
    return found;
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

  // What it stands on takes the blow: a small bounce and, a card, a flash of
  // its frame.
  function thump(tile, force = 1) {
    const bounce = [0, 0.09, 0.2, 0.32, 0.46, 0.62, 0.8].map((t) => ({
      offset: t / 0.8,
      translate: `0 ${(t === 0 ? 0 : force * 7 * Math.exp(-6.5 * t) * Math.cos(14 * (t - 0.09))).toFixed(2)}px`,
    }));
    tile.animate(bounce, { duration: 800 });
    if (!tile.classList.contains("tile") || tile.classList.contains("on")) return;
    tile.animate([{ boxShadow: "0 0 0 var(--focus) var(--accent)" }, { boxShadow: "0 0 0 var(--focus) transparent" }], { duration: 700, easing: "ease-out" });
  }
  // The card beside another one, on its right (1) or its left (-1), if it is
  // on the screen.
  function beside(tile, way) {
    const next = way > 0 ? tile.nextElementSibling : tile.previousElementSibling;
    if (!tile.classList.contains("tile") || !next?.classList.contains("tile")) return null;
    const r = box(next);
    return r.left >= 0 && r.right <= innerWidth && Math.abs(r.top - box(tile).top) < r.height / 2 ? next : null;
  }
  // The kick reaches the card beside it.
  function shove(tile) {
    const steps = [[0, 0], [14, 0.14], [-4, 0.45], [2, 0.7], [0, 1]];
    beside(tile, strikes)?.animate(steps.map(([x, offset]) => ({ translate: `${x * strikes}px`, offset, easing: "ease-out" })), { duration: 620 });
  }

  // From where it is to (x, y): it leaves with the speed that takes it just
  // over the higher end, higher when it goes far.
  // Without room above for a somersault, a plain jump.
  const room = (y, h) => Math.max(0, y - h * BODY.height);
  function leap(way, x, y, h) {
    const top = Math.min(place.y, y), ceiling = room(top, h);
    const jump = JUMPS[ceiling < JUMPS[way].over * h ? "leap" : way], g = GRAVITY * h, far = Math.abs(x - place.x);
    let over = jump.over * h, up, down;
    do {
      up = Math.sqrt((2 * (place.y - top + over)) / g);
      down = Math.sqrt((2 * (y - top + over)) / g);
      over += h * 0.1;
    } while (far / (up + down) > FASTEST * h && over < ceiling);
    hop = { ...jump, x: place.x, y: place.y, h: place.h, toX: x, toY: y, g, up, air: up + down, t: 0, drift: { x: 0, y: 0 }, away: Math.sign(x - place.x) * Math.min(1, far / h), off: place.tile };
    play(jump.act);
  }
  // Where it is `dt` later. Off the ground only gravity counts; if the card
  // it goes to moved, it drifts there.
  function fly(dt, x, y, h) {
    const clip = hop.to - hop.from, was = hop.t;
    act.timeScale = was >= hop.from && was < hop.from + hop.air ? clip / hop.air : 1;
    hop.t += dt;
    const t = Math.min(hop.air, Math.max(0, hop.t - hop.from)), k = t / hop.air, near = 1 - Math.exp(-dt * 10);
    hop.drift.x += (x - hop.toX - hop.drift.x) * near;
    hop.drift.y += (y - hop.toY - hop.drift.y) * near;
    hop.speed = hop.g * (t - hop.up); // downwards
    if (was < hop.from && hop.t >= hop.from && hop.off?.isConnected) thump(hop.off, 0.5); // it pushes off
    if (k === 1 && !hop.down) {
      hop.down = true;
      const force = Math.min(1.4, hop.speed / (h * 3));
      springs.v = -2.4 * force;
      slip = { x: hop.toX + hop.drift.x - x, y: hop.toY + hop.drift.y - y };
      if (place.tile) thump(place.tile, force);
    }
    if (hop.down) return { x, y, grown: 1 };
    return {
      x: hop.x + (hop.toX - hop.x) * k + hop.drift.x,
      y: hop.y - hop.g * hop.up * t + (hop.g * t * t) / 2 + hop.drift.y,
      grown: 1 + (hop.h / h - 1) * (1 - k),
    };
  }
  // How the body goes with the jump: it faces where it goes, leans into it,
  // turns over in a somersault, stretches with the speed and gives when it
  // lands.
  const springs = { s: 0, v: 0 };
  function bend(dt) {
    let over = 0, face = 0, lean = 0, stretch = 0;
    if (hop) {
      const k = Math.min(1, Math.max(0, (hop.t - hop.from) / hop.air)), after = Math.max(0, hop.t - hop.from - hop.air);
      const out = Math.min(1, hop.t / hop.from) * Math.max(0, 1 - after / 0.35), soft = out * out * (3 - 2 * out);
      face = (hop.turns ? hop.away * 1.1 || 0.5 : hop.away * 0.75) * soft;
      // Faster in the middle, when it is tucked.
      over = hop.turns * 2 * Math.PI * (k - (0.5 * Math.sin(2 * Math.PI * k)) / (2 * Math.PI));
      if (!hop.turns) lean = Math.abs(hop.away) * soft * (k < 1 ? 0.22 * Math.cos(Math.PI * k) : -0.06);
      if (k > 0 && k < 1) stretch = 0.05 * Math.min(1, Math.abs(hop.speed) / (hop.g * 0.3));
    }
    for (let i = 0; i < 4; i++) {
      springs.v += (-420 * springs.s - 22 * springs.v) * (dt / 4);
      springs.s += springs.v * (dt / 4);
    }
    // Its blows go to the right; to the left, it turns around first.
    const left = doing() === "karate" && strikes < 0 ? -1.9 * Math.min(1, since / 0.3) * Math.min(1, Math.max(0, (3.6 - since) / 0.5)) : 0;
    who.root.rotation.set(over + lean, face + left, 0);
    who.stretch(1 + stretch + springs.s);
  }

  // What it does by itself. Nothing here changes the screen for good.
  function live(dt) {
    const free = doing() === "idle" && !hop && fall < 0;
    const others = spot.free.filter((f) => f.tile !== place.tile);
    const pick = life.next(dt, { free, spots: others.length, card: !!place.tile?.classList.contains("tile"), music });
    if (!pick) return;
    if (pick === "hop" || pick === "flip") {
      const to = others[Math.floor(Math.random() * others.length)];
      away = { ...to, way: pick === "hop" ? "leap" : "flip" };
    } else if (pick === "backflip") {
      if (room(place.y, place.h) < JUMPS.backflip.over * place.h) play("wave");
      else leap("backflip", place.x, place.y, place.h);
    } else if (pick !== "sleep" || !preview) {
      if (pick === "karate") strikes = place.tile && !beside(place.tile, 1) && beside(place.tile, -1) ? -1 : 1;
      play(pick);
    }
  }
  function touch() {
    if (!life.touch() || !looping()) return;
    const asleep = doing() === "sleep";
    play("jump");
    if (asleep) who.face.show("wow", 0.9);
  }

  function hide() {
    holder.classList.remove("shown");
    place = hop = away = null;
    focused = undefined;
  }

  function frame(at) {
    const dt = Math.min(0.05, Math.max(0, (at - before) / 1000));
    before = at;
    if (at - looked >= LOOK_MS || [spot, away].some((s) => s?.tile && !s.tile.isConnected)) {
      spot = choose();
      looked = at;
    }
    if (!spot) return hide();
    if (away) {
      // Someone is back: it returns, once it lands. The page may draw the same
      // card again as another element.
      const stays = !still() && (life.away() || hop);
      const same = stays && (spot.free.find((f) => f.tile === away.tile) ??
        spot.free.find((f) => !away.tile.isConnected && !f.text === !away.text && Math.abs(f.left - away.left) < 4));
      away = same ? { ...same, way: away.way } : null;
    }
    const stand = away ?? spot;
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
    }
    const r = !stand.tile ? spot.r : stand.text ? inkBox(stand.tile) : box(stand.tile);
    const h = Math.round(stand.h);
    resize(h);
    let x = away && !away.text ? r.left + away.dx : (r.at ?? r.left + r.width / 2), y = stand.tile ? r.top : spot.floor;
    // Another card: it hops there; the same place under another card (the
    // row moved) only slides, and in the air it goes on to the new one.
    let grown = 1;
    if (place && place.tile !== stand.tile && !calmly) {
      const flying = hop && !hop.down && hop.t > hop.from;
      if (!flying && (Math.abs(place.x - x) > h * 0.3 || Math.abs(place.y - y) > h * 0.3)) leap(away?.way ?? "leap", x, y, h);
      else if (!hop) slip.x += place.x - x;
      place.tile = stand.tile;
    }
    if (hop) ({ x, y, grown } = fly(dt, x, y, h));
    const airborne = !!hop && !hop.down && hop.t > hop.from;
    if (!hop || hop.down) {
      const rest = calmly ? 0 : Math.exp(-dt * 12);
      slip = { x: slip.x * rest, y: slip.y * rest };
      x += slip.x;
      y += slip.y;
    }
    if (hop?.down && hop.t > hop.from + hop.air + 0.35) hop = null;
    place = { tile: stand.tile, x, y, h: h * grown };
    // It looks at the card you move to; the last one lifts it.
    if (!calmly && spot.on !== focused && focused && spot.on && doing() !== "celebrate" && !hop && !away) play(spot.on === spot.tile ? "jump" : "glance");
    focused = spot.on;
    let drop = 0;
    if (fall >= 0) {
      const was = fall;
      fall += dt;
      drop = -Math.max(0, 1 - (fall / FALL_S) ** 2.6) * (preview ? h : y + 40);
      if (was < FALL_S && fall >= FALL_S) {
        if (stand.tile) thump(stand.tile);
        fall = -1;
      }
    }
    const seat = ["sit", "sleep"].reduce((sum, n) => sum + (who.actions[n].isRunning() ? who.actions[n].getEffectiveWeight() : 0), 0);
    holder.style.transform = `translate(${(x - (h * RATIO) / 2).toFixed(2)}px, ${(y + 1.5 - h * (FEET - SEAT * seat) + drop).toFixed(2)}px) scale(${grown.toFixed(3)})`;
    shade.style.opacity = fall >= 0 || airborne ? 0 : Math.max(0, 1 - seat);
    if (!colour.equals(goal)) {
      colour.lerp(goal, calmly ? 1 : 1 - Math.exp(-dt * 9));
      if (Math.abs(colour.r - goal.r) + Math.abs(colour.g - goal.g) + Math.abs(colour.b - goal.b) < 0.004) colour.copy(goal);
      who.paint(colour);
      dirty = true;
    }
    if (!calmly) {
      live(dt);
      const name = doing(), was = since;
      since += dt * act.timeScale;
      who.mixer.update(dt);
      for (const [when, force] of TOUCHES[name] ?? []) {
        if (was >= when || since < when || !place.tile) continue;
        thump(place.tile, force);
        if (force === 1) shove(place.tile);
      }
      if (since > LASTS[name] || (name === "dance" && !music)) play("idle");
      if (name !== "idle") {
        mood = 1.5;
        who.face.show(LOOKS[name].findLast(([when]) => since >= when)?.[1] ?? "normal");
      } else if ((mood -= dt) < 0) {
        mood = 4 + Math.random() * 5;
        who.face.show(MOODS[Math.floor(Math.random() * MOODS.length)], 1.4);
      } else who.face.show("normal");
      who.face.update(dt);
      dirty = true;
    } else if (act !== who.actions.idle || who.mixer.time === 0) {
      pose("idle");
      who.mixer.update(0.01);
      who.face.show("normal", 1e-9);
      who.face.update(0);
      dirty = true;
    }
    bend(calmly ? 0 : dt);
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
    if (at - drawn < (doing() === "sleep" && since > 3 ? ASLEEP_MS : FRAME_MS)) return;
    drawn = at;
    frame(at);
  }

  return {
    show(name, element, playing) {
      music = playing;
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
          who.paint(colour);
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
    // Someone pressed something.
    touch,
    stop() {
      cancelAnimationFrame(running);
      clearTimeout(waiting);
      running = 0;
      life.touch();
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
    state: () => ({ shown: holder.classList.contains("shown"), finish, level, pace, act: doing(), face: who.face.name(), away: life.away(), hop: !!hop, tile: (away ?? spot)?.tile ?? null, height: spot?.h ?? 0, still: still(), draws: gl.info.render.frame }),
  };
}
