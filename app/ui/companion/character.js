// The companion itself: its light, its two finishes, its face and its named
// movements. Where it stands and what it does are in stage.js.
import {
  AnimationMixer, Color, DataTexture, DirectionalLight, Group, LinearFilter, LinearMipmapLinearFilter, LoopOnce,
  MeshBasicMaterial, PerspectiveCamera, PMREMGenerator, RepeatWrapping, RoomEnvironment, Scene,
} from "./engine.js";
import { buildFace } from "./face.js";

// The canvas is as wide as this part of its height.
export const RATIO = 0.8;
// It turns over around its middle.
const MIDDLE = 1.25;
// Movements that repeat until another one starts.
const LOOPS = ["idle", "dance", "sit", "sleep"];
// The pieces that take the accent, by name: lights (the exact colour) and
// solid pieces (lit like the rest).
const LIGHTS = /^(ring|cup-?light)/;
const SOLIDS = /^(band-?pad|knee[RL]|shoe[RL])/;
// The face draws its own eyes.
const DRAWN = /^(eye|happy)[RL]/;
// The model comes with the knit's materials; vinyl changes these.
const VINYL = { roughness: 0.47, clearcoat: 0.1, clearcoatRoughness: 0.28, sheen: 0 };
const VINYL_HANDS = { ...VINYL, roughness: 0.55 };
const RUBBER = { roughness: 0.62, clearcoat: 0, sheen: 0 };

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

// What the body reflects. It is drawn on the graphics card, so it is made again
// when the card loses it.
export function surroundings(gl) {
  const room = new PMREMGenerator(gl);
  const { texture } = room.fromScene(new RoomEnvironment(), 0.04);
  room.dispose();
  return texture;
}

export function buildScene(gl) {
  const scene = new Scene();
  const half = 2, far = half / Math.tan((8.5 * Math.PI) / 180);
  const camera = new PerspectiveCamera(17, RATIO, 1, 40);
  camera.position.set(0, 1.66 + 0.035 * far, far);
  camera.lookAt(0, 1.66, 0);
  scene.environment = surroundings(gl);
  scene.environmentIntensity = 0.38;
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
export function buildCharacter(gltf) {
  const relief = stitch(false), threads = stitch(true);
  const parts = [], lights = [], solids = [];
  gltf.scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false;
    const name = [mesh.name, mesh.parent?.name ?? ""].map((n) => n.replace(/^pilot-?/, "")).find(Boolean) ?? "";
    if (DRAWN.test(name)) {
      mesh.visible = false;
      return;
    }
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
    // Sharp reflections on the visor would cover the face.
    if (/^visor/.test(name)) Object.assign(knit, { roughness: 0.42, clearcoatRoughness: 0.5, specularIntensity: 0.45 });
    parts.push({ mesh, vinyl, knit });
  });
  const mixer = new AnimationMixer(gltf.scene), actions = {};
  for (const clip of gltf.animations) {
    const a = (actions[clip.name] = mixer.clipAction(clip));
    if (LOOPS.includes(clip.name)) continue;
    a.setLoop(LoopOnce);
    a.clampWhenFinished = true;
  }
  // `turner` turns the whole body over in the air, around its middle.
  const turner = new Group();
  turner.position.y = MIDDLE;
  turner.rotation.order = "YXZ";
  gltf.scene.position.y = -MIDDLE;
  turner.add(gltf.scene);
  const face = buildFace(gltf.scene, turner);
  lights.push(face.light);
  const deep = new Color();
  return {
    root: turner,
    parts,
    mixer,
    actions,
    face,
    // Taller and thinner, or shorter and wider, from the feet.
    stretch(y) {
      const wide = 1 / Math.sqrt(y);
      turner.scale.set(wide, y, wide);
      turner.position.y = MIDDLE * y;
    },
    paint(colour) {
      // A very light accent would blend with the light legs.
      const light = 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
      deep.copy(colour).multiplyScalar(light > 0.6 ? 0.28 : 1);
      lights.forEach((m) => m.color.copy(colour));
      solids.forEach((m) => m.color.copy(deep));
    },
  };
}
