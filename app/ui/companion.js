// The companion of the home screen: decides when it is there and loads it
// (engine, model, scene: companion/) only then. Off, the page never asks for
// any of it; away from Inicio it stops at once and soon frees its memory.

const Companion = (() => {
  const RELEASE_MS = 20000;
  let stage = null, opening = false, failed = false, timer = 0;
  let wanted = null; // what the last sync asked for; null = not there

  function release() {
    clearTimeout(timer);
    timer = 0;
    stage?.close();
    stage = null;
  }

  async function open() {
    opening = true;
    try {
      const module = await import("./companion/stage.js");
      stage = await module.open(wanted?.finish ?? "vinyl");
    } catch (e) {
      failed = true; // tried again the next time Inicio opens
      console.error("companion", e);
    }
    opening = false;
    if (stage) sync(wanted);
  }

  // `next`: { finish: "vinyl" | "knit", preview: element or null, music:
  // something plays }, or null when it should not be there. `preview` is the
  // box in Ajustes it stands in.
  function sync(next) {
    const off = Prefs.get()?.companion === "none";
    wanted = off ? null : next;
    if (!wanted) {
      failed = false;
      stage?.stop();
      if (off) release();
      // Armed once: the page keeps redrawing while Inicio is closed.
      else if (stage && !timer) timer = setTimeout(release, RELEASE_MS);
      return;
    }
    clearTimeout(timer);
    timer = 0;
    if (stage) stage.show(wanted.finish, wanted.preview, wanted.music);
    else if (!opening && !failed) open();
  }

  // Someone pressed something: it stops playing by itself.
  const touch = () => stage?.touch();

  return { sync, touch };
})();
