// Rut Breaker's program: 28 days in four phases, then a maintenance rotation.
//
// Every day has one order (the main move), a floor version (the smallest
// thing that still counts), a time box, a done line and a one-sentence why.
// Doing the order, doing the floor version, or skipping all count as showing
// up, and missed days are absorbed: the program waits where you left it.
//
// The approach is behavioural activation (act first, mood follows), with
// scaffolding for ADHD: orders rather than options, one next action, and the
// decisions designed out. Nothing in this file is personal. Names (a dog's,
// the person's, their meds) come from the encrypted vault at runtime and are
// filled into {placeholders} by fill().

export const PHASES = [
  { n: 1, name: "Floor", days: [1, 7],
    intro: "This week is about getting a floor under you. Small orders, real praise, nothing to catch up on." },
  { n: 2, name: "Rhythm", days: [8, 14],
    intro: "This week gives the days a shape: a wake-up anchor, a worry window, and something fun on the calendar." },
  { n: 3, name: "Momentum", days: [15, 21],
    intro: "Now we stack wins: finish small things, line up help, and put edges on the money worry." },
  { n: 4, name: "Own it", days: [22, 28],
    intro: "Last week: keep what worked, make the good stuff easier, and decide what's next." }
];

export const PROGRAM_DAYS = 28;

export const RULES = [
  "One order a day. Do it, do the floor version, or skip it. All three count as showing up.",
  "Missed days are absorbed. There is no catching up, ever. You pick up where you left off.",
  "Want more? Once today's order is done you can get ahead (tomorrow's order, once a day) or take on side quests.",
  "The floor is the daily basics. Tap what you did; what you didn't do doesn't count against you.",
  "Rough day? Hit Floor day and only three things matter.",
  "The big ones (your safety plan, your prescriber, finding a therapist) stay under Still open until they're done.",
  "This works alongside real care, not instead of it. If things get darker, the Rough moment button is always up top."
];

// kind: what the day works on. action: a tool the order opens. carry: stays
// under "Still open" until done (doing the floor version or skipping doesn't
// close it).
export const DAYS = [
  // ---- Week 1: Floor ----
  { day: 1, kind: "care", action: "safety", carry: true,
    title: "Make the bad-day plan",
    order: "Open your safety plan. Read the draft top to bottom and change one line so it sounds like you. Then screenshot it.",
    time: "5 min",
    done: "One line changed, screenshot saved.",
    floor: "Just read it once, top to bottom.",
    why: "A plan written on a calmer day is there when a heavy day can't think straight. Safety planning is one of the best-supported tools there is for dark-thought days." },
  { day: 2, kind: "care", action: "prescriber", carry: true,
    title: "Tell your prescriber the truth",
    order: "Open your prescriber message. Fix anything that isn't true, then send it through the portal, by text, or read it out on the phone. Copy-paste is fine.",
    time: "5 min",
    done: "Sent.",
    floor: "Paste it into the portal as a draft. Sending can be tomorrow.",
    why: "Feeling worse while taking your meds as prescribed is exactly what a prescriber needs to hear: it usually means something should be adjusted. That's their job, so you don't have to white-knuckle it." },
  { day: 3, kind: "outside",
    title: "Walk with your brain fed",
    order: "Queue a podcast, audiobook or playlist before you leave. Then walk {dog} for 15 minutes.",
    orderNoDog: "Queue a podcast, audiobook or playlist before you leave. Then walk for 15 minutes.",
    time: "15 min",
    done: "Back inside, 15 minutes later.",
    floor: "5 minutes. End of the block and back.",
    why: "Walking is one of the best-supported exercises for depression, and daylight steadies your body clock. Your brain wants input outside the den, so bring the input with you." },
  { day: 4, kind: "body", skill: "upkeep",
    title: "Take the thinking out of eating",
    order: "Buy or order 3 things you can eat with zero cooking, protein if you can: yogurt, jerky, cheese sticks, shakes, frozen burritos. Then eat one.",
    time: "10 min",
    done: "Three no-think foods in the house, one eaten.",
    floor: "Eat one real thing right now.",
    why: "Stimulants mute hunger, and an empty tank makes mood and anxiety worse. Easy food within reach takes the decision out." },
  { day: 5, kind: "people",
    title: "One ping",
    order: "Send one low-stakes thing to one person: a meme, a 'gg', a reaction, a 'saw this and thought of you'.",
    time: "2 min",
    done: "Sent.",
    floor: "React to one message in a group chat.",
    why: "Depression shrinks your world. Tiny contact keeps the door open, and you don't owe anyone a conversation." },
  { day: 6, kind: "mastery", skill: "upkeep",
    title: "One clear surface",
    order: "Set a 10-minute timer. Clear one surface in your space: desk, nightstand, couch. Trash goes out when the timer ends.",
    time: "10 min",
    done: "One surface you can actually see.",
    floor: "One bag of trash out the door.",
    why: "A finished thing you can see is proof you can change your space. It's also one less thing your eyes snag on all day." },
  { day: 7, kind: "review", action: "checkin",
    title: "First weekly check-in",
    order: "Take the weekly check-in: two short standard questionnaires, about 3 minutes. Then look at the trend.",
    time: "3 min",
    done: "Check-in saved.",
    floor: "Just answer the first two questions honestly.",
    why: "Feelings lie about trends. Numbers make it obvious when something's working, or when it's time to tell your prescriber." },

  // ---- Week 2: Rhythm ----
  { day: 8, kind: "rhythm", action: "anchor",
    title: "Pick your wake-up anchor",
    order: "Look at your wake-up times from this week and pick an anchor: the time you'll be up most days, even after a bad night. Set an alarm for it.",
    time: "3 min",
    done: "Anchor picked, alarm set.",
    floor: "Set one alarm for tomorrow, near your usual time.",
    why: "A steady wake-up time is the strongest lever for a steadier body clock, and irregular sleep tracks with worse mood and anxiety. Start where you are, not where you wish you were." },
  { day: 9, kind: "mind", action: "worry",
    title: "Open the worry window",
    order: "Pick a 15-minute worry window for each evening. All day, when a worry starts looping, park it in Worries instead. At window time, go through the box.",
    time: "2 min now, 15 tonight",
    done: "Window set, at least one worry parked.",
    floor: "Park one worry. That's it.",
    why: "Putting worry off until a set time breaks the all-day loop for a lot of people. It's cheap to try, and you can drop it if it doesn't help you." },
  { day: 10, kind: "people",
    title: "Put a game night on the calendar",
    order: "Pick a day this week and ask your friends: 'anyone down for [game] on [day]?' Then put it in your calendar.",
    time: "5 min",
    done: "Asked, and it's on the calendar.",
    floor: "Say 'anyone on tonight?' in a chat.",
    why: "Fun and people are the first two things depression takes. Scheduled beats spontaneous, especially with ADHD." },
  { day: 11, kind: "body",
    title: "Get your heart up",
    order: "20 minutes that gets you breathing hard: a fast walk with {dog}, a strength circuit (squats, push-ups, plank), or three loud songs danced out in your room.",
    orderNoDog: "20 minutes that gets you breathing hard: a fast walk, a strength circuit (squats, push-ups, plank), or three loud songs danced out in your room.",
    time: "20 min",
    done: "Sweaty, or close.",
    floor: "5 minutes of anything that raises your heart rate.",
    why: "In a large 2024 review of exercise for depression, the benefit grew with intensity, and walking, strength training and dance all did well. It held up next to therapy and medication." },
  { day: 12, kind: "rhythm",
    title: "Keep the video, dim the night",
    order: "Keep falling asleep to something, but make it easier on your sleep: set a sleep timer, or switch to audio with the screen off or dimmed.",
    time: "2 min",
    done: "Timer or audio set for tonight.",
    floor: "Turn your screen brightness all the way down tonight.",
    why: "Meeting a habit where it is beats quitting it. Bright screens late push your body clock later. If sleep stays wrecked, ask your prescriber about the timing of your doses." },
  { day: 13, kind: "mind", action: "compassion",
    title: "Talk to yourself like you'd talk to {dog}",
    titleNoDog: "Talk to yourself like you'd talk to a friend",
    order: "When the 'failure' voice talks, write down what it said. Then write what you'd say to a friend, or to {dog}, who'd had your exact month.",
    orderNoDog: "When the 'failure' voice talks, write down what it said. Then write what you'd say to a friend who'd had your exact month.",
    time: "5 min",
    done: "Both versions written.",
    floor: "Say one kind, true sentence about yourself out loud.",
    why: "Self-compassion practice reliably lowers self-criticism. It isn't letting yourself off the hook. It's taking off weight you don't need to carry." },
  { day: 14, kind: "review", action: "checkin",
    title: "Check-in, and keep one thing",
    order: "Take the weekly check-in. Then name one thing from the last two weeks that's worth keeping.",
    time: "4 min",
    done: "Check-in saved, one keeper named.",
    floor: "Just the check-in.",
    why: "Two weeks of data shows a direction. Naming what helped makes it more likely you'll do it again." },

  // ---- Week 3: Momentum ----
  { day: 15, kind: "mastery",
    title: "Finish one small thing",
    order: "Pick something you can really finish in 25 minutes: one step on a project, one bug, one shelf. Write down what 'done' looks like first. Then go.",
    time: "25 min",
    done: "What you wrote down is true.",
    floor: "10 minutes on it, then stop proud.",
    why: "Finishing does more for mood than starting. Writing the done line first stops the task from growing while you're in it." },
  { day: 16, kind: "care", action: "therapist", carry: true,
    title: "Find a therapist: the shortlist",
    order: "Shortlist 3 therapists who list depression, anxiety or ADHD. Use your insurance's directory, Psychology Today's filters, or ask your prescriber for names.",
    time: "20 min",
    done: "Three names saved here.",
    floor: "Save one name.",
    why: "Therapy and medication together tend to beat either one alone. You have a prescriber, so this is the missing half." },
  { day: 17, kind: "mind", action: "runway",
    title: "Put edges on the money worry",
    order: "Write down two numbers: what you must pay each month, and what you have saved. The app shows your runway. Then write the first thing you'd do if your income stopped.",
    time: "15 min",
    done: "Runway number and first move written.",
    floor: "Just the must-pay number.",
    why: "Vague dread grows in the dark. A number and a first move turn it into a problem with edges, which is something you can actually work on." },
  { day: 18, kind: "people",
    title: "Voice, not text",
    order: "10 minutes of voice with a friend: a call, a voice channel, or game chat.",
    time: "10 min",
    done: "Heard a friend's voice and they heard yours.",
    floor: "Send one voice memo.",
    why: "A voice connects more than text does, even when nothing deep gets said." },
  { day: 19, kind: "outside",
    title: "Take your den outside",
    order: "20 minutes outside with input: a longer walk with {dog} and a podcast, or sit on the steps with music.",
    orderNoDog: "20 minutes outside with input: a longer walk with a podcast, or sit on the steps with music.",
    time: "20 min",
    done: "20 minutes of daylight.",
    floor: "5 minutes outside, close to your anchor time.",
    why: "More bright daylight goes with steadier sleep and lower depression scores. Bring the input so your brain isn't bored out there." },
  { day: 20, kind: "care", action: "therapist", carry: true,
    title: "Send the therapist emails",
    order: "Send the template message to your 3 names. Copy, paste, change the name.",
    time: "10 min",
    done: "Sent to all three.",
    floor: "Send one.",
    why: "Asking a few at once beats waiting on one. Most first contacts are a short call to see if it's a fit." },
  { day: 21, kind: "review", action: "checkin",
    title: "Week 3 check-in",
    order: "Take the weekly check-in and look at three weeks of trend.",
    time: "3 min",
    done: "Check-in saved.",
    floor: "Just the first two questions.",
    why: "If the line isn't moving, that's information for your prescriber, not a verdict on you." },

  // ---- Week 4: Own it ----
  { day: 22, kind: "review", action: "keepers",
    title: "Name what helped",
    order: "Mark up to 5 orders from this month that felt good or worth it. They become your rotation after day 28.",
    time: "5 min",
    done: "Keepers marked.",
    floor: "Mark one.",
    why: "You know better than any program what works for you. This turns that into the plan." },
  { day: 23, kind: "people",
    title: "Tell one person a little truth",
    order: "Tell one friend one honest sentence about how it's been. For example: 'Honestly, the last couple of months have been rough. Not looking for fixing, just wanted someone to know.'",
    time: "2 min",
    done: "Said it, to a person.",
    floor: "Say it out loud to {dog}. Practice counts.",
    floorNoDog: "Say it out loud to yourself. Practice counts.",
    why: "Being known is what makes support possible. You choose how much, and one sentence is enough." },
  { day: 24, kind: "pleasure",
    title: "Something to look forward to",
    order: "Put one thing 1 to 3 weeks out on the calendar: a launch night, a show, a day trip, a meetup.",
    time: "10 min",
    done: "It's on the calendar.",
    floor: "Put a placeholder on a date.",
    why: "Looking forward to something lifts your mood for weeks, not just on the day itself." },
  { day: 25, kind: "pleasure",
    title: "Build for fun, not for money",
    order: "45 minutes building something with zero stakes. Not for a shop, not for a deadline. Just for you.",
    time: "45 min",
    done: "Made something, or made progress on something.",
    floor: "15 minutes.",
    why: "Play is fuel, not a reward you have to earn first. It's also where good ideas come from." },
  { day: 26, kind: "rhythm", skill: "upkeep",
    title: "Make the floor easier",
    order: "Pick the floor item you skip most. Make it easier by moving something: pills next to your keyboard, leash by the door, water bottle on the desk, snacks at eye level.",
    orderNoDog: "Pick the floor item you skip most. Make it easier by moving something: pills next to your keyboard, shoes by the door, water bottle on the desk, snacks at eye level.",
    time: "10 min",
    done: "One thing moved to where you'll see it.",
    floor: "Move one object.",
    why: "With ADHD, changing what's in front of you beats trying harder. If you can see it, you'll do it." },
  { day: 27, kind: "care", action: "safety",
    title: "Update the bad-day plan",
    order: "Update your safety plan with what you learned this month: what helped, who showed up, what you'd add.",
    time: "10 min",
    done: "Plan updated.",
    floor: "Reread it.",
    why: "A plan that matches your life now works better than the one you wrote on day 1." },
  { day: 28, kind: "review", action: "checkin",
    title: "Day 28: look how far",
    order: "Take the check-in and compare it with where you started. Then choose what's next: run the 28 days again, or switch to your keeper rotation.",
    time: "5 min",
    done: "Check-in saved, next step chosen.",
    floor: "Just the check-in.",
    why: "Seeing the whole month at once is the honest picture: better, same or worse, it tells you and your prescriber what to do next." }
];

// Alternatives for "Swap this order", and the default rotation after day 28
// when no keepers are picked.
export const BANK = [
  { id: "walk-pod", kind: "outside", title: "Walk with input",
    order: "Queue a podcast or call a friend, then walk {dog} for 20 minutes.",
    orderNoDog: "Queue a podcast or call a friend, then walk for 20 minutes.",
    time: "20 min", done: "Walked.", floor: "5 minutes.",
    why: "Movement plus daylight plus input: three things your brain wants, in one trip." },
  { id: "strength", kind: "body", title: "Strength snack",
    order: "Three rounds: 10 squats, 10 push-ups (knees are fine), a 30-second plank.",
    time: "10 min", done: "Three rounds.", floor: "One round.",
    why: "Strength training is one of the best-supported exercises for low mood, and you need no gear." },
  { id: "dance", kind: "body", title: "Three loud songs",
    order: "Put on three songs you love, loud, and move to all of them. Nobody's watching.",
    time: "10 min", done: "Three songs, moved.", floor: "One song.",
    why: "Dance did surprisingly well in exercise research for depression. It's cardio that doesn't feel like it." },
  { id: "finish", kind: "mastery", title: "Finish one small thing",
    order: "Write what 'done' looks like, then give it 25 minutes.",
    time: "25 min", done: "Done line is true.", floor: "10 minutes.",
    why: "Finished things are mood fuel." },
  { id: "surface", kind: "mastery", skill: "upkeep", title: "One clear surface",
    order: "10-minute timer. Clear one surface. Trash out.",
    time: "10 min", done: "Surface visible.", floor: "Trash out.",
    why: "Small visible wins add up." },
  { id: "laundry", kind: "mastery", skill: "upkeep", title: "One load, all the way",
    order: "One load of laundry, from basket to put away.",
    time: "Spread out", done: "Put away.", floor: "Start the washer.",
    why: "Finishing the whole loop is the satisfying part." },
  { id: "ping", kind: "people", title: "One ping",
    order: "Send one low-stakes thing to one person.",
    time: "2 min", done: "Sent.", floor: "React to one message.",
    why: "Tiny contact keeps the door open." },
  { id: "voice", kind: "people", title: "Voice for 10",
    order: "10 minutes of voice with a friend: call, voice channel, or game chat.",
    time: "10 min", done: "Talked.", floor: "One voice memo.",
    why: "Voice connects more than text." },
  { id: "game", kind: "people", title: "Play with people",
    order: "Get in a game with friends tonight. Ask first, then show up.",
    time: "An evening", done: "Played with humans.", floor: "Ask who's on.",
    why: "Fun plus people is the combination depression takes first." },
  { id: "build", kind: "pleasure", title: "Build for fun",
    order: "30 minutes on something with zero stakes.",
    time: "30 min", done: "Built something.", floor: "10 minutes.",
    why: "Play is fuel." },
  { id: "album", kind: "pleasure", title: "One album, nothing else",
    order: "Listen to an album start to finish, doing nothing else but drawing or lying down.",
    time: "40 min", done: "Whole album.", floor: "Three tracks.",
    why: "Single-tasking something you enjoy rests your brain differently than scrolling does." },
  { id: "meal", kind: "body", skill: "upkeep", title: "One decent meal",
    order: "Make or order one real meal with a protein and something green-ish. Eat it sitting down.",
    time: "30 min", done: "Ate a real meal.", floor: "Eat one real thing.",
    why: "Fuel changes how heavy everything else feels." },
  { id: "kind", kind: "mind", title: "Rewrite the failure voice",
    order: "Write what the harsh voice says, then what you'd say to a friend in your spot.",
    time: "5 min", done: "Both written.", floor: "One kind, true sentence out loud.",
    why: "Self-compassion lowers self-criticism." , action: "compassion" },
  { id: "worrybox", kind: "mind", title: "Empty the worry box",
    order: "Open your worry window and go through every parked worry: next step, or let it go.",
    time: "15 min", done: "Box processed.", floor: "Process one.",
    why: "Worries with a next step stop looping.", action: "worry" },
  { id: "outside", kind: "outside", title: "Den, outside",
    order: "20 minutes outside with music or a podcast.",
    time: "20 min", done: "20 minutes of daylight.", floor: "5 minutes.",
    why: "Daylight steadies sleep and mood." },
  { id: "lookahead", kind: "pleasure", title: "Something to look forward to",
    order: "Put one fun thing on the calendar, 1 to 3 weeks out.",
    time: "10 min", done: "On the calendar.", floor: "Pick a date.",
    why: "Anticipation is a mood lift you get for weeks." }
];

// The daily basics. `from` is the program day an item first appears; `needs`
// is a profile field the item depends on. On a Floor day only `core` items show.
export const FLOOR = [
  { id: "meds", label: "Meds", labelWith: "Meds ({meds})", needs: "meds", core: true, from: 1,
    tip: "With food if you can." },
  { id: "food", label: "Ate something real", core: true, from: 1,
    tip: "Eat by the clock, not by hunger. Stimulants hide it." },
  { id: "out", label: "{dog} out, you out", labelNoDog: "Out the door", core: true, from: 1,
    tip: "Daylight on your face. Queue a podcast first." },
  { id: "water", label: "Water", from: 1, tip: "One full glass." },
  { id: "body", label: "Shower, or face and teeth", from: 1, tip: "The short version still counts." },
  { id: "ping", label: "One ping to a human", from: 5, tip: "Contact, not conversation." },
  { id: "anchor", label: "Up within an hour of {anchor}", needs: "anchor", from: 8,
    tip: "Ticks itself when your wake-up time is close." }
];

// PHQ-9 and GAD-7 (Kroenke, Spitzer, Williams et al.): free to use, no
// permission required. The standard wording, over the last 2 weeks.
export const ANSWERS = ["Not at all", "Several days", "More than half the days", "Nearly every day"];

export const PHQ9 = [
  "Little interest or pleasure in doing things",
  "Feeling down, depressed, or hopeless",
  "Trouble falling or staying asleep, or sleeping too much",
  "Feeling tired or having little energy",
  "Poor appetite or overeating",
  "Feeling bad about yourself, or that you are a failure or have let yourself or your family down",
  "Trouble concentrating on things, such as reading or watching TV",
  "Moving or speaking so slowly that other people could have noticed. Or the opposite: being so fidgety or restless that you've been moving around a lot more than usual",
  "Thoughts that you would be better off dead, or of hurting yourself in some way"
];

export const GAD7 = [
  "Feeling nervous, anxious, or on edge",
  "Not being able to stop or control worrying",
  "Worrying too much about different things",
  "Trouble relaxing",
  "Being so restless that it's hard to sit still",
  "Becoming easily annoyed or irritable",
  "Feeling afraid, as if something awful might happen"
];

export function phqBand(score) {
  if (score >= 20) return "severe";
  if (score >= 15) return "moderately severe";
  if (score >= 10) return "moderate";
  if (score >= 5) return "mild";
  return "minimal";
}

export function gadBand(score) {
  if (score >= 15) return "severe";
  if (score >= 10) return "moderate";
  if (score >= 5) return "mild";
  return "minimal";
}

// Generic templates. A person's own versions live in their vault.
export const TEMPLATES = {
  prescriber:
    "Hi, checking in between appointments with an honest update. I'm doing worse than I was " +
    "[when / last visit]. [Mood, sleep, eating, energy: what's changed.] " +
    "[If it's true: I've had passing thoughts that I'd be better off dead. I'm not acting on them, but I want you to know.] " +
    "My doses have been [steady / inconsistent]. Can we get an appointment soon to talk about adjusting things? " +
    "I'd also like a referral for therapy. Thanks.",
  therapist:
    "Hi [name], I'm looking for a therapist for depression and anxiety, and I have ADHD. " +
    "Do you have openings for new clients, do you take [insurance], and do you offer telehealth? " +
    "Happy to do a short call to see if it's a fit. Thanks, [your name]"
};

export const SAFETY_SECTIONS = [
  { id: "warning", title: "My warning signs",
    hint: "Thoughts, moods, or situations that mean a bad stretch is starting." },
  { id: "coping", title: "Things I can do on my own",
    hint: "To take my mind off it without anyone else." },
  { id: "distract", title: "People and places that help me get out of my head",
    hint: "A game, a voice channel, a busy place." },
  { id: "people", title: "People I can ask for help",
    hint: "Name and number. At least two." },
  { id: "pros", title: "Professionals and crisis lines",
    hint: "Prescriber, therapist, and 988 (call or text, any hour)." },
  { id: "safer", title: "Making my space safer",
    hint: "What I'll put distance between me and if the thoughts get loud." },
  { id: "reason", title: "What's worth staying for",
    hint: "People, animals, things you still want to make or see." }
];

const pick = (card, field, profile) => {
  if (!profile.dog && card[field + "NoDog"]) return card[field + "NoDog"];
  return card[field];
};

// Fills {dog}, {name}, {meds}, {anchor} from the profile.
export function fill(text, profile = {}) {
  if (!text) return text;
  return String(text)
    .replace(/\{dog\}/g, profile.dog || "the dog")
    .replace(/\{name\}/g, profile.name || "you")
    .replace(/\{meds\}/g, profile.meds || "meds")
    .replace(/\{anchor\}/g, profile.anchor ? formatClock(profile.anchor) : "your anchor");
}

export function formatClock(hhmm) {
  if (!/^\d{2}:\d{2}$/.test(hhmm || "")) return hhmm || "";
  let [h, m] = hhmm.split(":").map(Number);
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return m ? `${h}:${String(m).padStart(2, "0")} ${ap}` : `${h} ${ap}`;
}

export function phaseFor(pday) {
  if (pday > PROGRAM_DAYS) return { n: 5, name: "Maintenance",
    intro: "You finished the 28 days. Now it's your rotation, the daily floor, and a check-in each week." };
  return PHASES.find(p => pday >= p.days[0] && pday <= p.days[1]);
}

// A person can have their own orders (profile.custom, from their vault),
// shaped like BANK entries. They show up in swaps and the rotation.
const customs = profile => (Array.isArray(profile.custom) ? profile.custom.filter(c => c && c.id && c.title && c.order) : []);
const findBank = (id, profile) => customs(profile).find(c => c.id === id) || BANK.find(b => b.id === id);

// Stable key for rating an order: "d3" for a program day, "b:walk-pod" for a
// bank or custom order.
export function cardKey(card) {
  return card.bankId ? `b:${card.bankId}` : `d${card.day}`;
}

const thumbsDown = (ratings, key) => ratings && ratings[key] && ratings[key].v < 0;

// The card for a program day, personalised. pday > 28 is maintenance: it
// rotates through the person's keepers, or their own orders plus the bank
// when there are none, skipping anything they rated down.
export function cardFor(pday, profile = {}, swapId = null, ratings = {}) {
  let base;
  if (swapId) base = findBank(swapId, profile);
  if (!base && pday <= PROGRAM_DAYS) base = DAYS[pday - 1];
  if (!base) {
    const keepers = (profile.keepers || [])
      .map(k => (typeof k === "number" ? DAYS[k - 1] : findBank(k, profile)))
      .filter(c => c && !c.carry && c.action !== "checkin");
    let pool = keepers.length ? keepers : [...customs(profile), ...BANK];
    const liked = pool.filter(c => !thumbsDown(ratings, c.id ? `b:${c.id}` : `d${c.day}`));
    if (liked.length) pool = liked;
    base = pool[(pday - PROGRAM_DAYS - 1) % pool.length];
  }
  const out = {};
  for (const f of ["title", "order", "time", "done", "floor", "why"]) {
    out[f] = fill(pick(base, f, profile), profile);
  }
  out.kind = base.kind;
  out.skill = base.skill || null;
  out.action = base.action || null;
  out.carry = !!base.carry && !swapId;
  out.day = base.day || null;
  out.bankId = base.id || null;
  return out;
}

// Side quests: optional extras once today's order is done. Picks n from the
// person's own orders and the bank (own ones favoured), spread over different
// kinds, never thumbs-down ones or ones in `exclude` (done today). Same seed,
// same picks, so the list doesn't reshuffle on every render.
export function sideQuests(profile = {}, ratings = {}, exclude = [], seed = 1, n = 3) {
  let x = (seed >>> 0) || 1;
  const rand = () => { x = (x + 0x6d2b79f5) >>> 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const own = new Set(customs(profile).map(c => c.id));
  const pool = [...customs(profile), ...BANK]
    .filter(b => !b.action && !exclude.includes(b.id) && !thumbsDown(ratings, `b:${b.id}`))
    .map(b => ({ b, r: rand() - (own.has(b.id) ? 0.35 : 0) }))
    .sort((a, b) => a.r - b.r)
    .map(o => o.b);
  const picked = [], kinds = new Set();
  for (const b of pool) { if (picked.length < n && !kinds.has(b.kind)) { picked.push(b); kinds.add(b.kind); } }
  for (const b of pool) { if (picked.length < n && !picked.includes(b)) picked.push(b); }
  return picked;
}

// Alternatives for "Swap this order": the person's own orders first, then the
// bank; same kind when there are any; never one they rated down.
export function swapsFor(card, avoid = [], profile = {}, ratings = {}) {
  const all = [...customs(profile), ...BANK]
    .filter(b => !avoid.includes(b.id) && !thumbsDown(ratings, `b:${b.id}`));
  const same = all.filter(b => b.kind === card.kind);
  return same.length >= 2 ? same : all;
}

export function floorFor(pday, profile = {}, floorDay = false) {
  return FLOOR
    .filter(f => pday >= f.from)
    .filter(f => !f.needs || profile[f.needs])
    .filter(f => !floorDay || f.core)
    .map(f => {
      let label = f.labelWith && f.needs && profile[f.needs] ? f.labelWith : f.label;
      if (!profile.dog && f.labelNoDog) label = f.labelNoDog;
      return { id: f.id, label: fill(label, profile), tip: fill(f.tip, profile), core: !!f.core };
    });
}
