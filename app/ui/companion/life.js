// What the companion does by itself while nobody touches the controller. No
// drawing in here: it only decides, so it can be tested on its own.

export const AWAY_S = 9; // quiet this long, it starts to play
export const SLEEP_S = 180; // and this long, it sits down and falls asleep
// With music it dances sooner, between everything else it does, and stays up.
export const MUSIC_AWAY_S = 2;
export const MUSIC_SLEEP_S = 900;

// How likely each thing is. `if` asks for what it needs around it.
export const PLAY = [
  { do: "hop", weight: 5, if: (c) => c.spots > 0 },
  { do: "flip", weight: 5, if: (c) => c.spots > 0 },
  { do: "backflip", weight: 2 },
  { do: "karate", weight: 3 },
  { do: "scout", weight: 2 },
  { do: "knock", weight: 2, if: (c) => c.card },
  { do: "sit", weight: 1.6, if: (c) => c.card },
  { do: "wave", weight: 1 },
];
const TRAVEL = ["hop", "flip"];

export function createLife(random = Math.random) {
  let quiet = 0, rest = 0, last = [];
  const done = (what, pause) => {
    last = [...last, what].slice(-2);
    rest = pause;
    return what;
  };

  return {
    // Someone is there again. True when it was playing or asleep.
    touch() {
      const was = quiet >= AWAY_S;
      quiet = 0;
      last = [];
      return was;
    },
    away: () => quiet >= AWAY_S,
    // `around`: { free: nothing going on, spots: other places it can stand
    // on, card: it stands on one, music: something plays }. Returns what to
    // do now, or null.
    next(dt, around) {
      quiet += dt;
      if (quiet < (around.music ? MUSIC_AWAY_S : AWAY_S) || !around.free) return null;
      if (quiet >= (around.music ? MUSIC_SLEEP_S : SLEEP_S)) return "sleep";
      if (around.music && (quiet < AWAY_S || last.at(-1) !== "dance")) return done("dance", 0.3);
      rest -= dt;
      if (rest > 0) return null;
      // Never the same twice in a row, nor three trips one after another.
      const tired = last.length === 2 && last.every((d) => TRAVEL.includes(d));
      const list = PLAY.filter((p) => (!p.if || p.if(around)) && p.do !== last.at(-1) && !(tired && TRAVEL.includes(p.do)));
      let pick = random() * list.reduce((sum, p) => sum + p.weight, 0);
      const chosen = (list.find((p) => (pick -= p.weight) <= 0) ?? list.at(-1)).do;
      return done(chosen, 0.8 + random() * 2.2);
    },
  };
}
