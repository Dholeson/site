// Praise, by what was just done. Varied on purpose: the same phrase every time
// stops landing. pick() avoids the last several lines it gave. Warm and a bit
// dry, never syrupy, and always about something that actually happened.

const POOLS = {
  order: [
    "Done. That's the whole order. Good boy.",
    "Order complete. You said you'd do a thing, and then you did the thing.",
    "That's a real one. Logged.",
    "You did it on a day it was hard to do. That's the version that counts.",
    "Checked off. The rut just got an inch shallower.",
    "Very good boy. Genuinely.",
    "Look at that: a finished thing.",
    "Done is done. Nobody's grading style.",
    "That one took something. Noted, and respected.",
    "Hell yes.",
    "Small thing, real thing. Good.",
    "Order complete. Tail wag authorized.",
    "That's how it's done. Quietly, and actually.",
    "Another brick out of the wall.",
    "You showed up for yourself today. Good boy."
  ],
  bigOne: [
    "That was a big one. Genuinely proud of you.",
    "Boss down. That's the hard kind, and you did it anyway.",
    "That's the kind of thing that changes the next month. Very good boy.",
    "The hardest order on the board, handled. Take a second and let that land.",
    "You did the thing most people put off for months. Good boy."
  ],
  side: [
    "Side quest cleared. Nobody asked you to. You did it anyway.",
    "Bonus round: won.",
    "Overachiever, in the best way. Good boy.",
    "Extra credit, logged.",
    "You had more in the tank today. Look at that.",
    "Side quest done. The den approves."
  ],
  ahead: [
    "Getting ahead. Tomorrow-you owes you one.",
    "Two in one day. Who is this guy?",
    "Ahead of schedule. Very good boy."
  ],
  floorVersion: [
    "Floor version counts. Showing up counts.",
    "The small version is still the real version. Logged.",
    "You did the floor. That's the whole point of having one.",
    "Smaller, but done. That beats bigger and imaginary.",
    "Floor version, banked. Good boy."
  ],
  skip: [
    "Skipped, and that's allowed. Tomorrow picks up from here.",
    "Not today. Fine. No catch-up, no debt.",
    "Skipping on purpose is still a choice you made. See you tomorrow."
  ],
  meds: [
    "Meds in. Future you says thanks.",
    "Meds: done. That's the one that makes the rest easier.",
    "Brain chemistry: supported. Good boy.",
    "Took them. Simple, and it matters."
  ],
  food: [
    "Fed. Turns out the engine runs on fuel.",
    "You ate. That matters more than it feels like.",
    "Eating when you don't feel like it is a skill. You have it.",
    "Food in. Nice.",
    "Fuel logged. Everything gets a little lighter from here."
  ],
  out: [
    "{dog} got out, and so did you. Two good boys.",
    "Out and back. That's the hardest door in the house.",
    "Daylight acquired.",
    "Walk logged. {dog} approves, probably loudly.",
    "Outside happened. Your body clock noticed."
  ],
  outNoDog: [
    "Out and back. That's the hardest door in the house.",
    "Daylight acquired.",
    "Outside happened. Your body clock noticed."
  ],
  water: [
    "Hydrated. Elite behavior.",
    "Water: done. Easy win, banked.",
    "One glass. Your brain is mostly water. It says thanks."
  ],
  body: [
    "Clean-ish counts. Nice.",
    "Shower or close enough. Logged.",
    "Face and teeth: the minimum, done right.",
    "You took care of the body you live in. Good boy."
  ],
  ping: [
    "Pinged a human. That's connection, technically and actually.",
    "Message sent. You don't owe a conversation.",
    "Contact made. Your people are still there.",
    "One ping. Bigger than it looks."
  ],
  anchor: [
    "Up near your anchor. That's your body clock getting a handrail.",
    "Anchor hit. Good boy."
  ],
  worryParked: [
    "Parked. It'll keep until your window.",
    "Out of your head and into the box.",
    "Shelved. You don't have to hold it right now.",
    "Parked. Your brain can put that down."
  ],
  worryDone: [
    "Handled. It got a next step or it got let go. Both are wins.",
    "That worry has edges now.",
    "Box processed. Lighter.",
    "Good. A worry with a next step is just a task."
  ],
  checkin: [
    "Checked in. Data beats vibes.",
    "Thanks for being honest with the numbers.",
    "Logged. Now you've got a trend line instead of a guess."
  ],
  closeDay: [
    "Day closed. Look at that list.",
    "That's a day. Sleep is allowed now.",
    "Closed out. Tomorrow-you has a first move waiting.",
    "Good day's work, whatever size it was. Good boy."
  ],
  comeback: [
    "Welcome back. Nothing to catch up on.",
    "You came back. That's the move that matters most.",
    "Hey, you're here. We pick up right where you left off.",
    "Back again. No debt, no lecture. Let's go."
  ],
  floorDay: [
    "Floor day. Three things, and that's the whole job.",
    "Floor day. Only the basics count today, and they count fully."
  ],
  reset: [
    "You rode that out. That counts.",
    "Still here, a little steadier. Good.",
    "That took something. Well done."
  ],
  generic: [
    "Logged. Good boy.",
    "Nice.",
    "That counts.",
    "Done, and noted."
  ]
};

const recent = [];

export function pick(kind, profile = {}) {
  let pool = POOLS[kind] || POOLS.generic;
  if (kind === "out" && !profile.dog) pool = POOLS.outNoDog;
  const fresh = pool.filter(p => !recent.includes(p));
  const choices = fresh.length ? fresh : pool;
  const line = choices[Math.floor(Math.random() * choices.length)];
  recent.push(line);
  if (recent.length > 12) recent.shift();
  return line.replace(/\{dog\}/g, profile.dog || "The dog");
}

export const PRAISE_KINDS = Object.keys(POOLS);
