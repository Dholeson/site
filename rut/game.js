// The game layer: skills that level up, finds that drop, themes that unlock.
// Everything is derived from the log (each entry carries a skill and an XP
// amount), so it merges between devices for free and can't drift. XP only
// ever goes up: no streaks, no decay, nothing lost for a missed day.
// No DOM here: the tests import it.

export const SKILLS = [
  { id: "upkeep", name: "Upkeep", icon: "🧺", about: "Meds, food, water, showers, a clear space." },
  { id: "roam", name: "Roam", icon: "🐾", about: "Walks, daylight, getting your heart up." },
  { id: "pack", name: "Pack", icon: "🐺", about: "Pings, voice, game nights, your dog, being known." },
  { id: "craft", name: "Craft", icon: "🛠️", about: "Finishing things. Building. Making." },
  { id: "joy", name: "Joy", icon: "🎮", about: "Sparks, play, things to look forward to." },
  { id: "rhythm", name: "Rhythm", icon: "🌙", about: "Quick checks, your wake-up anchor, closing the day." },
  { id: "nerve", name: "Nerve", icon: "🔥", about: "The hard asks, worries handled, rough moments ridden out." }
];

export const SKILL = Object.fromEntries(SKILLS.map(s => [s.id, s]));

// What each kind of order trains, unless the card names its own skill.
export const KIND_SKILL = {
  care: "nerve", outside: "roam", body: "roam", people: "pack", mastery: "craft",
  pleasure: "joy", rhythm: "rhythm", mind: "nerve", review: "nerve"
};

export const FLOOR_SKILL = { meds: "upkeep", food: "upkeep", out: "roam", water: "upkeep", body: "upkeep", ping: "pack", anchor: "rhythm" };

export const XP = {
  floor: { meds: 10, food: 10, out: 15, water: 5, body: 10, ping: 15, anchor: 15 },
  order: 60, floorVersion: 35, bigOne: 250, extra: 30, side: 40,
  check: 80, quick: 10, close: 20, first: 15, spark: 15,
  park: 5, worryDone: 15, step: 25, reset: 25, compassion: 20
};

// XP needed to reach a level. Early levels come fast on purpose.
export function xpForLevel(level) {
  return level <= 1 ? 0 : Math.floor(30 * Math.pow(level - 1, 1.85));
}

export function levelFor(xp) {
  let l = 1;
  while (xpForLevel(l + 1) <= xp) l++;
  return l;
}

export function levels(state) {
  const xp = Object.fromEntries(SKILLS.map(s => [s.id, 0]));
  for (const e of Object.values(state.log || {})) {
    if (!e || e.del || !e.xp || !(e.sk in xp)) continue;
    xp[e.sk] += e.xp;
  }
  const skills = {};
  let total = 0;
  for (const s of SKILLS) {
    const level = levelFor(xp[s.id]);
    const from = xpForLevel(level), to = xpForLevel(level + 1);
    skills[s.id] = { xp: xp[s.id], level, from, to, pct: Math.min(1, (xp[s.id] - from) / (to - from)) };
    total += level;
  }
  return { skills, total, xp: Object.values(xp).reduce((a, b) => a + b, 0) };
}

// ---------- finds ----------

export const RARITIES = [
  { id: "common", label: "Common", weight: 60 },
  { id: "uncommon", label: "Uncommon", weight: 28 },
  { id: "rare", label: "Rare", weight: 10 },
  { id: "legendary", label: "Legendary", weight: 2 }
];
const RANK = { common: 0, uncommon: 1, rare: 2, legendary: 3 };

// {dog} is filled from the profile when shown.
export const LOOT = [
  { id: "ball", icon: "🎾", rarity: "common", name: "Slobbery tennis ball", flavor: "Technically {dog}'s. Possession is nine-tenths of the law." },
  { id: "bone", icon: "🦴", rarity: "common", name: "Chew bone", flavor: "There are three more buried somewhere. Probably the couch." },
  { id: "sock", icon: "🧦", rarity: "common", name: "Lone sock", flavor: "The dryer gives, the dryer takes." },
  { id: "bottle", icon: "🥤", rarity: "common", name: "Giant water bottle", flavor: "Hydration, but make it a personality." },
  { id: "snack", icon: "🍫", rarity: "common", name: "Emergency snack", flavor: "For the 'wait, did I eat today?' days." },
  { id: "candle", icon: "🕯️", rarity: "common", name: "Cozy candle", flavor: "Smells like a den that's been looked after." },
  { id: "plant", icon: "🪴", rarity: "common", name: "Desk plant", flavor: "Still alive. Like you. Good job, both of you." },
  { id: "cap", icon: "🧢", rarity: "common", name: "Lucky cap", flavor: "Worn backwards for +2 confidence." },
  { id: "phones", icon: "🎧", rarity: "common", name: "Good headphones", flavor: "Brain fed, walk achieved." },
  { id: "ramen", icon: "🍜", rarity: "common", name: "Instant ramen", flavor: "Technically a meal. Technically counts." },
  { id: "battery", icon: "🔋", rarity: "common", name: "Spare battery", flavor: "A little extra charge for later." },
  { id: "plush", icon: "🧸", rarity: "common", name: "Little plush", flavor: "Emotional support, stuffed." },
  { id: "mug", icon: "☕", rarity: "common", name: "Warm mug", flavor: "Both hands around it. That's the whole move." },
  { id: "puzzle", icon: "🧩", rarity: "common", name: "Puzzle piece", flavor: "Fits somewhere. Most things do, eventually." },
  { id: "leash", icon: "🦮", rarity: "common", name: "Trusty leash", flavor: "Hanging by the door, where it belongs." },
  { id: "sticky", icon: "🗒️", rarity: "common", name: "Sticky note", flavor: "It says 'you did a thing today'. It's right." },

  { id: "controller", icon: "🕹️", rarity: "uncommon", name: "Retro controller", flavor: "Fresh thermal paste. Smells like victory." },
  { id: "floppy", icon: "💾", rarity: "uncommon", name: "Floppy disk", flavor: "Contains exactly one good idea." },
  { id: "driver", icon: "🪛", rarity: "uncommon", name: "Precision screwdriver", flavor: "Every bench needs one that isn't stripped." },
  { id: "radio", icon: "📻", rarity: "uncommon", name: "Pocket radio", flavor: "Tuned to the station that plays only bangers." },
  { id: "compass", icon: "🧭", rarity: "uncommon", name: "Compass", flavor: "Points out the door. Every time." },
  { id: "kite", icon: "🪁", rarity: "uncommon", name: "Kite", flavor: "Needs wind, a field, and you outside." },
  { id: "d20", icon: "🎲", rarity: "uncommon", name: "Lucky d20", flavor: "Rolled a natural 20 on getting up." },
  { id: "map", icon: "🗺️", rarity: "uncommon", name: "Trail map", flavor: "A route you haven't walked yet." },
  { id: "camera", icon: "📸", rarity: "uncommon", name: "Disposable camera", flavor: "27 exposures. Spend one on {dog}." },
  { id: "ticket", icon: "🎟️", rarity: "uncommon", name: "Show ticket", flavor: "Something to look forward to, in paper form." },
  { id: "yarn", icon: "🧶", rarity: "uncommon", name: "Ball of yarn", flavor: "Untangled. Unlike some weeks." },
  { id: "cassette", icon: "📼", rarity: "uncommon", name: "Chiptune mixtape", flavor: "Side A: square waves. Side B: more square waves." },

  { id: "ribbon", icon: "🎀", rarity: "rare", name: "Blue ribbon", flavor: "First in class. The class was 'did the hard thing anyway'." },
  { id: "lantern", icon: "🏮", rarity: "rare", name: "Paper lantern", flavor: "For the dark-room days." },
  { id: "film", icon: "🎞️", rarity: "rare", name: "Roll of film", flavor: "24 exposures of a better week, developing." },
  { id: "scope", icon: "🔭", rarity: "rare", name: "Telescope", flavor: "For looking further ahead than tomorrow." },
  { id: "disco", icon: "🪩", rarity: "rare", name: "Disco ball", flavor: "For three-loud-songs emergencies." },
  { id: "potion", icon: "🧪", rarity: "rare", name: "Mystery potion", flavor: "Tastes like a good night's sleep." },
  { id: "guitar", icon: "🎸", rarity: "rare", name: "Beat-up guitar", flavor: "Three chords and the truth." },
  { id: "key", icon: "🗝️", rarity: "rare", name: "Old key", flavor: "Opens something. You'll know it when you see it." },

  { id: "rosette", icon: "🏆", rarity: "legendary", name: "Best in Show rosette", flavor: "Judged on gait, coat, and showing up." },
  { id: "sunrise", icon: "🌅", rarity: "legendary", name: "Sunrise postcard", flavor: "Proof there's an other side." },
  { id: "dragon", icon: "🐉", rarity: "legendary", name: "Tiny dragon", flavor: "Guards the den. Answers to nothing. Very good boy." },
  { id: "paw", icon: "🌟", rarity: "legendary", name: "Golden paw", flavor: "The rarest thing in the den. Like a really good day." }
];

export const LOOT_BY_ID = Object.fromEntries(LOOT.map(l => [l.id, l]));

// Side quests can roll finds this many times a day, so the collection lasts.
export const SIDE_FINDS_PER_DAY = 2;

// Bad-luck protection: this many finds without a legendary guarantees one.
export const PITY = 35;

export function findsSorted(state) {
  return Object.entries(state.loot || {})
    .filter(([, l]) => l && l.item && LOOT_BY_ID[l.item])
    .map(([id, l]) => ({ id, ...l }))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
}

export function collection(state) {
  const counts = {};
  for (const f of findsSorted(state)) counts[f.item] = (counts[f.item] || 0) + 1;
  return { counts, found: Object.keys(counts).length, total: LOOT.length };
}

export function sinceLegendary(state) {
  const finds = findsSorted(state);
  let n = 0;
  for (let i = finds.length - 1; i >= 0; i--) {
    if (LOOT_BY_ID[finds[i].item].rarity === "legendary") break;
    n++;
  }
  return n;
}

// Picks a find. `rand` returns [0, 1). minRarity raises the floor (big ones
// always drop rare or better). Prefers items not yet found, half the time.
export function rollFind(rand, { minRarity = "common", pity = 0 } = {}) {
  let rarity;
  if (pity >= PITY - 1) rarity = "legendary";
  else {
    const pool = RARITIES.filter(r => RANK[r.id] >= RANK[minRarity]);
    const total = pool.reduce((a, r) => a + r.weight, 0);
    let x = rand() * total;
    rarity = pool[pool.length - 1].id;
    for (const r of pool) { if (x < r.weight) { rarity = r.id; break; } x -= r.weight; }
  }
  const items = LOOT.filter(l => l.rarity === rarity);
  return items[Math.floor(rand() * items.length)];
}

// ---------- themes ----------

export const THEMES = [
  { id: "den", name: "Den", need: 0, blurb: "Warm dark. Home." },
  { id: "spitz", name: "Spitz", need: 15, blurb: "Red-gold coat, curled tail energy." },
  { id: "lighthouse", name: "Lighthouse", need: 25, blurb: "Deep sea blue and one warm lamp." },
  { id: "arcade", name: "Arcade", need: 40, blurb: "Neon, CRT glow, one more run." },
  { id: "forest", name: "Forest", need: 60, blurb: "Moss, pine, and fresh air." }
];

export function nextUnlock(total) {
  return THEMES.find(t => t.need > total) || null;
}

// The skill an order trains.
export function skillOfCard(card) {
  return card.skill || KIND_SKILL[card.kind] || "craft";
}
