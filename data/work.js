// Everything on the homepage index and every /work/<id> page comes from this
// file. After editing it, run `npm run build:pages`; `npm test` fails while
// the generated pages are out of date.
//
// Copy rules (test/house-style.test.js enforces the mechanical ones): no em
// dashes, plain sentence-case headings that say what was done, real numbers
// only, nothing invented. In body text, [label](url) makes a link.
//
// Fields
//   id, title, line     line is the one sentence on the homepage index
//   kind, year          shown on the project page
//   see                 { label, href }: where to see it, if anywhere (index + page)
//   access              short words for the index when there's no `see`
//   pitch               the page's opening paragraph
//   role, users, status facts box
//   links               extra links on the page, [{ label, href }]
//   image, imageAlt     optional lead screenshot (/assets/work/...)
//   shots               optional [{ src, w, h, alt, caption }]
//   problem             one paragraph
//   shipped             list
//   decisions           [{ title, body }]
//   sections            optional [{ heading, body: [paragraphs], code }]
//   outcome, next, note one paragraph each, optional
//   tags                what it's built with
//   aliases             old ids that still resolve (case-study links went out in applications)

export const profile = {
  // Shown as the page heading instead of the domain once set.
  name: null,
  domain: "dhole.dev",
  intro:
    "I'm a senior product manager. In my spare time I make software: a show calendar for a dog club, a cleanup tool for my Spotify library, Halo and League stats, a Minecraft launcher for friends, and some small things you can try right here in the browser. Each one has a page on what it's for and how it was built.",
  email: null,
  github: "https://github.com/Dholeson",
  linkedin: null,
  resume: null
};

export const work = [
  {
    id: "fsca-show-finder",
    title: "FSCA Show Finder",
    line: "Every upcoming AKC dog show on one calendar and map, with the breed's ring times pulled out of the judging programs.",
    kind: "Volunteer work",
    year: 2026,
    see: { label: "Open it", href: "https://finnishspitzclub.github.io/fsca-events/" },
    links: [{ label: "On finnishspitz.org", href: "https://finnishspitz.org/events" }],
    pitch:
      "A calendar and map of upcoming AKC dog shows that tells you when a breed is actually in the ring. I built it as a volunteer for the Finnish Spitz Club of America.",
    role: "Volunteer for the Finnish Spitz Club of America. I owned the scope, the data quality and the rollout; AI coding agents wrote most of the code.",
    users: "Club members, exhibitors, and anyone who wants to see the breed in person.",
    status: "Live, refreshes itself twice a day",
    problem:
      "To see a Finnish Spitz in person, or to show one, you had to search AKC's event listings and then open each show's judging program, a PDF, to find out when the breed would be in the ring. That's a lot of digging before you even know when to turn up.",
    shipped: [
      "A calendar, map and grid of upcoming shows, with judges, fees, entry details and calendar export for each one.",
      "A day-of panel with the breed's ring, start time, judge, entry count and how many dogs are ahead.",
      "Printable ring cards, and a breed picker that works for any AKC breed.",
      "It refreshes twice a day and is embedded on the club's own website. Nobody has to maintain it."
    ],
    decisions: [
      {
        title: "Hiding a time that might be wrong",
        body: "Ring times come from PDFs laid out by eight different printers, so a parsing mistake was the biggest threat to anyone trusting the site. Each parser is checked against the index printed in the program itself (up to 524 of 524 entries matched), and a time that disagrees with that index is hidden instead of shown."
      },
      {
        title: "Loading breeds on demand",
        body: "Pre-loading every breed would have meant about 50 times more requests to AKC. I went with on-demand loading behind a 24-hour cache, and later roughly halved the server time per request to stay inside the free plan's limits."
      },
      {
        title: "Fixing the cause of one bad start time",
        body: "A user reported a show listed with the wrong 9 AM start. I had the underlying cause fixed and all 274 programs checked again, which corrected the times on 9 days of shows."
      }
    ],
    outcome: "Live on the club's website and refreshing itself twice a day.",
    tags: ["Python", "pdfplumber", "SQLite", "GitHub Actions", "Cloudflare Workers"]
  },

  {
    id: "discover-cleaner",
    aliases: ["spotify-discover-cleaner"],
    title: "Discover Cleaner",
    line: "Takes songs off a Spotify backlog playlist once they've been played, and turns my listening history since 2021 into reports.",
    kind: "Tools",
    year: 2026,
    see: { label: "Open the demo", href: "/projects/discover-cleaner-demo/" },
    links: [{ label: "Source on GitHub", href: "https://github.com/Dholeson/spotify-discover-cleaner" }],
    pitch:
      "A Spotify and Last.fm companion. It clears songs from a \"to listen\" playlist once you've heard them, so the backlog finally gets shorter, and it builds reports and artist pages out of your listening history.",
    role: "Solo: product design, direction and testing. AI coding agents wrote most of the code.",
    users: "Anyone whose save-for-later playlist only grows. Me first.",
    status: "Live demo, open source",
    image: "/assets/work/discover-cleaner/now.webp",
    imageW: 1440,
    imageH: 900,
    imageAlt: "The Now page: the song playing, a countdown to when it clears from the backlog, and Like, Keep and Clear now buttons.",
    problem:
      "My backlog playlist of Discover Weekly finds had reached 1,187 tracks. About 30 new songs arrive every week and nothing removed the ones I'd already heard, so the list only grew. An earlier version of this app was meant to fix that, and the rebuild started by working out why it hadn't.",
    shipped: [
      "A song leaves the backlog once it has really played. The app always shows what will happen to the song playing and when, and keep, clear now, like and undo are one tap away.",
      "Reports for any week, month, year or all time, and a page for every artist, from one ledger of 49,548 plays going back to 2021.",
      "A live demo of the real interface that runs in the browser, an offline mode, and a guided setup for your own Spotify developer app.",
      "444 automated tests. The source is on GitHub."
    ],
    decisions: [
      {
        title: "Auditing the old app before rebuilding it",
        body: "About 20 AI agents went through the existing app in parallel: some read the code, one analysed the data and one used it hands-on. Every bug they reported went to a separate agent whose job was to disprove it before anything was fixed; 171 held up and 5 didn't. The worst of them: the app could only see 500 of the 1,187 backlog tracks, so 58% could never be cleared; the Last.fm sync had quietly stopped in May; and the settings API sent secrets to the browser."
      },
      {
        title: "Making the numbers agree with Last.fm",
        body: "The audit found 29% of scrobbles filed under the wrong day (UTC instead of local time), and removals counted twice. Reports now read from one ledger that merges Last.fm scrobbles with the app's own plays and counts each listen once. Its April 2026 total is within 2 plays of Last.fm's own report for that month (661 against 659)."
      },
      {
        title: "Removing songs safely",
        body: "Deleting songs from someone's playlist is the one thing it can't get wrong. Nothing is removed until the app has read the whole playlist, a removal that fails is queued and retried, and any clear can be undone for 30 minutes, back in its original position. Tests run against a simulated Spotify, so a test can never touch a real playlist."
      },
      {
        title: "Working inside Spotify's 2026 rules",
        body: "Since February 2026 a Spotify developer app is limited to 5 users, its owner needs Premium, and wider access is kept for large businesses. That ruled out a hosted \"log in with Spotify\" site, so there are three ways in instead: the browser demo, an offline mode, and a setup guide for your own Spotify app."
      }
    ],
    shots: [
      { src: "/assets/work/discover-cleaner/now-phone.webp", w: 390, h: 844, alt: "The Now page on a phone, with the countdown and the player bar", caption: "The same Now page on a phone." },
      { src: "/assets/work/discover-cleaner/insights-report.webp", w: 1440, h: 900, alt: "A monthly Insights report: plays per day and the month's totals against the month before", caption: "A monthly report, compared with the month before." },
      { src: "/assets/work/discover-cleaner/artist.webp", w: 1440, h: 900, alt: "The artist page for Dance Gavin Dance: plays, rank, first and last listen, longest streak", caption: "An artist page: plays, rank, first and last listen, streaks." },
      { src: "/assets/work/discover-cleaner/library-backlog.webp", w: 1440, h: 900, alt: "The backlog list in Library, with the song playing now and its countdown", caption: "The backlog itself, with the song playing now at the top." }
    ],
    sections: [
      {
        heading: "Trying it",
        body: [
          "The [demo](/projects/discover-cleaner-demo/) is the real interface running in your browser on my own listening history, frozen on Oct 4, 2026. Spotify is simulated: let a backlog song play for 15 seconds, watch it clear, then undo it. Album covers load from Spotify's image server and everything else comes from this site.",
          "To run the whole app offline with a simulated Spotify you need Python 3.10 or newer and no Spotify account:"
        ],
        code: "git clone https://github.com/Dholeson/spotify-discover-cleaner.git\ncd spotify-discover-cleaner\nrun.bat --demo     # Windows\n./run.sh --demo    # macOS / Linux"
      },
      {
        heading: "Using it with your own Spotify",
        body: [
          "You need Premium on the account that creates the Spotify developer app (Spotify's rule), and the developer app itself, which is free and takes about five minutes; the app's Setup screen walks you through it. A Last.fm account is optional, but it's what fills the reports with your full history. Everything stays on your computer. The [setup guide](https://github.com/Dholeson/spotify-discover-cleaner#use-it-with-your-spotify) is on GitHub."
        ]
      }
    ],
    outcome: "Rebuilt and open source, with 444 automated tests. Anyone can try the real interface in a browser with no account.",
    note: "Not affiliated with or endorsed by Spotify. The demo's listening history is my own, frozen on Oct 4, 2026.",
    tags: ["Python", "Flask", "SQLite", "Vanilla JS", "Spotify API", "Last.fm API"]
  },

  {
    id: "lazy-sunday",
    title: "Lazy Sunday",
    line: "One-click modded Minecraft for my friends. Press Play on a web page and you're in the server, mods and all.",
    kind: "Tools",
    year: 2026,
    see: { label: "See the page", href: "/minecraft" },
    pitch:
      "Modded Minecraft for a group of friends, set up so that pressing Play on a web page drops you straight into the server with the right mods.",
    role: "Solo: design, direction, testing and hosting. AI coding agents wrote most of the code.",
    users: "My friends, including one who's new to Minecraft and happy to install an app but not much past that.",
    status: "Live",
    problem:
      "Modded Minecraft usually means installing a launcher and Java, keeping a mod list in sync by hand, and typing in a server address. Each of those can lose a new player before they ever join, and the friend I built it for is the least technical person in the group.",
    shipped: [
      "A one-time Windows installer. After that, pressing Play on the web page launches the game and joins the right server.",
      "The app, the launcher and that world's mods update themselves on every launch.",
      "A pack for Mac, Linux and Steam Deck players that keeps itself up to date too.",
      "On my side, one step builds every download and the web page's world cards, so adding a world is a single change."
    ],
    decisions: [
      {
        title: "Building for the least technical player",
        body: "The bar was no terminal and no manual updates, ever. The official launcher can't join a server directly, so the installer runs a hidden launcher of its own."
      },
      {
        title: "Installing without admin rights",
        body: "It installs without admin rights and never touches the player's normal Minecraft setup, so trying it costs nothing and uninstalling is clean."
      },
      {
        title: "Running it as its own service",
        body: "The /minecraft page runs separately from the rest of dhole.dev, so changing a world can't break anything else here."
      },
      {
        title: "Rehearsing on a test server",
        body: "Everything ran end to end on a separate test server first, and going live backs up the world before it changes anything."
      }
    ],
    outcome: "Live, after a full run-through on the test world.",
    next: "More worlds, and starting a world on demand when someone tries to join. Known gap: the installer isn't code-signed yet, so Windows shows a warning the first time it runs.",
    tags: ["C#", "PowerShell", "Cloudflare Workers", "Prism Launcher", "Modrinth"]
  },

  {
    id: "halo-debrief",
    title: "Debrief",
    line: "Halo Infinite stats for before and after you play: how you do on the map you're loading into, and what to work on.",
    kind: "Web apps",
    year: 2026,
    see: { label: "Open Debrief", href: "https://dholeson.github.io/halo-reporting/" },
    links: [{ label: "Source", href: "https://github.com/Dholeson/halo-reporting" }],
    pitch:
      "Halo Infinite stats arranged around when you'd look at them: just before a match, and after a session.",
    role: "Solo: product design, direction and testing. AI coding agents wrote most of the code.",
    users: "Halo players who want to get better, starting with me, plus anyone I scout or share a view with.",
    status: "Live, updates itself",
    problem:
      "Halo's own stats screens tell you what happened in one match. They don't tell you where you win, when you start tilting, or what to change on the map you're about to play.",
    shipped: [
      "A pre-match briefing: pick the map and mode and get a verdict, your numbers there against your usual, and a plan.",
      "A coach that ranks findings about you: win conditions, tilt, fatigue over a session, warm-up, time of day and map pool.",
      "Ranked history, matches grouped into play sessions, and a squad view of who you win with.",
      "Scouting: look up any player and get their newest 300 games in about three minutes."
    ],
    decisions: [
      {
        title: "Organised by when you'd open it",
        body: "The app is built around two moments, loading into a match (Briefing) and finishing a session (Debrief and Coach), instead of one long table of numbers."
      },
      {
        title: "Showing how sure each finding is",
        body: "Every coach finding comes with its evidence and a confidence level, so a pattern from five games doesn't look like one from five hundred."
      },
      {
        title: "A URL for every view",
        body: "Filters, presets and saved views live in the URL, so any view can be bookmarked or sent to a teammate."
      },
      {
        title: "No server to look after",
        body: "It runs entirely on GitHub's free tooling. GitHub's scheduler is unreliable, so an open page also checks for new games itself, more often if you've played recently."
      }
    ],
    outcome: "Live, and keeps itself current with no manual steps.",
    note: "Built under Microsoft's Game Content Usage Rules. Not affiliated with or endorsed by Microsoft.",
    tags: ["Python", "GitHub Actions", "GitHub Pages", "Vanilla JS"]
  },

  {
    id: "osrs-skills",
    title: "OSRS skills rebuild",
    line: "Twelve Old School RuneScape skills built on an open-source server emulator, for a private practice sandbox.",
    kind: "Games",
    year: 2026,
    access: "Private",
    pitch:
      "Twelve Old School RuneScape skills built on an open-source server emulator by AI coding agents working in parallel, with me as lead and tester.",
    role: "Lead: direction, playtesting and debugging. The code was written by AI coding agents working in parallel.",
    users: "Me. It's a private sandbox for practising boss fights and skilling.",
    status: "Paused at a milestone, 27 features verified",
    problem:
      "rsmod, the open-source OSRS server emulator, comes with the engine and none of the skills. A practice sandbox meant building all of that content, far more than one person could write by hand.",
    shipped: [
      "Twelve skills, from woodcutting and fishing up to the Draynor rooftop agility course.",
      "Equipment requirements, drop tables, NPC aggression, and test commands that set up any scenario in seconds.",
      "A way of running agents in parallel: each in its own workspace under a written protocol, with a live board tracking every feature from built to verified.",
      "A plugin that shows the current test steps inside the game, so sign-off happens where the feature lives."
    ],
    decisions: [
      {
        title: "Running the agents like a team",
        body: "Each agent worked in its own copy of the code under the same written rules, so they didn't overwrite each other, and a shared board showed where everything stood."
      },
      {
        title: "Signing off in the game",
        body: "A feature was done when I'd checked it in the game myself. 27 got there."
      },
      {
        title: "Finding bugs by playing",
        body: "Playing turned up what the automated checks missed: fishing methods that had never worked, an XP table copied from the wrong source (level 99 came out as 73), and a character standing six feet above a wall. I reported the symptoms and traced the causes with the agents."
      },
      {
        title: "One source for the numbers",
        body: "Success rates come from the community wiki's raw data, already in the format the engine uses, so there was no conversion step to get wrong."
      }
    ],
    outcome: "Paused after the Draynor rooftop milestone, with 27 features verified in the game.",
    next: "Scoped and not built: the world map, potions, ranged and magic NPCs, and special attacks.",
    note: "A private, local experiment. Nothing is hosted or distributed and nothing connects to official servers. Built on the open-source rsmod emulator. Old School RuneScape belongs to Jagex, and this project isn't affiliated with them.",
    tags: ["Kotlin", "rsmod", "RuneLite plugin"]
  },

  {
    id: "fsca-site",
    title: "finnishspitz.org",
    line: "Reworked the Finnish Spitz Club of America's website so it reads as the breed's official club.",
    kind: "Volunteer work",
    year: 2026,
    see: { label: "Visit the site", href: "https://finnishspitz.org" },
    pitch:
      "A restructure of the Finnish Spitz Club of America's website, so that it reads as the breed's official, educational voice.",
    role: "Volunteer: positioning, content, structure and email setup.",
    users: "People thinking about the breed, club members and the board.",
    status: "Live",
    problem:
      "The club's site undersold it. The navigation and About pages didn't hang together, and nothing on the home page said why this club is the place to learn about the breed.",
    shipped: [
      "New navigation and About pages, including checking the club's 501(c)(3) status and stating it correctly.",
      "A new opening for the home page, and a Board page.",
      "Role-based club email addresses."
    ],
    decisions: [
      {
        title: "Leading with what the club is",
        body: "The home page now presents the club as the breed's official, educational voice. That's the reason a newcomer should trust it over a search result."
      },
      {
        title: "Addresses that survive a board change",
        body: "Club roles got their own email addresses in place of personal ones, so messages reach the right person after a changeover."
      },
      {
        title: "Checking every form",
        body: "I went through every form and email route on the site and made 11 fixes. One of them: member survey responses had been going to the platform vendor's test address."
      }
    ],
    outcome: "Live on finnishspitz.org.",
    note: "Content and configuration in the club's website platform, with no custom code. The engineering side of my club work is the Show Finder.",
    tags: ["Clubistry CMS", "Information architecture", "Copywriting"]
  },

  {
    id: "leagueify",
    title: "Leagueify",
    line: "A practice tracker for ranked League of Legends that measures the thing you're working on across your matches.",
    kind: "Web apps",
    year: 2026,
    access: "Demo on request",
    pitch:
      "A practice tracker for ranked League of Legends: pick what you're working on, and see whether it's getting better over your matches.",
    role: "Solo: product design and direction. AI coding agents wrote most of the code.",
    users: "Ranked League players who want to improve on purpose, starting with me.",
    status: "Working, partway through a move to the cloud",
    problem:
      "Ranked League tells you whether you won. It doesn't tell you what to practise, or whether the thing you're practising is improving.",
    shipped: [
      "A campaign that tracks what you're working on and measures it across your matches.",
      "Match history from Riot's official API, plus live data from the game client while you play.",
      "A coach that turns your own match history into specific advice, using the Claude API."
    ],
    decisions: [
      {
        title: "Starting from a goal",
        body: "Getting better needs something to aim at and a way to measure it over time, so the app starts with the goal and the stats hang off it."
      },
      {
        title: "Moving to the cloud without a rewrite",
        body: "The move meant changing how everything is stored. I had the storage put behind a single adapter, so none of the app's roughly 55 endpoints had to change."
      },
      {
        title: "Checking that nothing was lost",
        body: "22 tests run the old and new storage side by side, and all 1,523 stored matches come back identical."
      }
    ],
    outcome: "Phase 1 of 5 of the cloud move is done and tested.",
    next: "Open question: the live in-game features can only run on the player's own PC, so the cloud version either needs a small local companion or ships without them.",
    tags: ["TypeScript", "React", "Riot API", "Claude API", "Cloudflare D1"]
  },

  {
    id: "darkroom",
    title: "Darkroom",
    line: "A short first-person story game about one night, a coastal town and a roll of film.",
    kind: "Games",
    year: 2026,
    access: "Windows build on request",
    pitch: "A short first-person story game about one night, a coastal town and a roll of film.",
    role: "Solo: direction, story and playtesting. AI coding agents wrote most of the code.",
    status: "In progress, playable start to finish",
    problem:
      "Make a small, atmospheric story game that holds together from title screen to end card, and keep its look intact while moving it from a browser prototype to a full game engine.",
    shipped: [
      "The whole night, playable from title to end card across 18 story beats.",
      "A first-person body: you see your character's hands instead of a floating camera.",
      "A Windows build that's produced and smoke-tested automatically."
    ],
    decisions: [
      {
        title: "A cheap prototype first",
        body: "It started as a quick browser prototype in three.js and then moved to the Godot engine, with the prototype kept as the reference for how it should look."
      },
      {
        title: "Matching the look by measurement",
        body: "The Godot version was matched to the prototype by comparing captures side by side. That caught problems nobody would spot by eye, like colours being quietly rounded off."
      },
      {
        title: "Playtest notes with the game state attached",
        body: "One key during a playtest saves a note with a screenshot and the exact game state, so every piece of feedback arrives with what's needed to act on it."
      },
      {
        title: "Testing the story like software",
        body: "Over 3,300 automated tests, plus an automated run through the whole night, so a change to one scene can't quietly break another."
      }
    ],
    outcome: "Playable start to finish and ready for playtesting.",
    next: "Playtesting, getting frame time under budget, and VR support.",
    tags: ["Godot 4", "three.js"]
  },

  {
    id: "shop",
    title: "The store",
    line: "Where I sell refurbished game consoles. Card checkout, and refurbished units pushed straight from my bench app with their real photos.",
    kind: "Web apps",
    year: 2026,
    see: { label: "store.dhole.dev", href: "https://store.dhole.dev" },
    links: [{ label: "Source", href: "https://github.com/Dholeson/site" }],
    pitch:
      "A storefront for the consoles I refurbish, with Stripe checkout, built so a buyer can't be overcharged and I can't be underpaid.",
    role: "Solo: design, direction and deployment. AI coding agents wrote most of the code.",
    users: "People buying tested secondhand consoles, and me as the seller who'd absorb any pricing mistake.",
    status: "Built, payments being connected",
    problem:
      "Take card payments without running a server of my own, and without the price ever being something a buyer could change.",
    shipped: [
      "A catalogue, product pages, a cart and Stripe checkout, on its own subdomain.",
      "Refurbished units arrive straight from my bench app with their real photos, and each one is held while a buyer is checking out.",
      "One catalogue file that both displays prices and charges them, so the two can't disagree.",
      "Automated tests on the money path, including one that proves a tampered price is ignored."
    ],
    decisions: [
      {
        title: "The browser never sends a price",
        body: "A buyer's browser sends only what they want and how many. The server looks up every price itself, so editing the page can change what you order but never what it costs."
      },
      {
        title: "Measurements in the listings",
        body: "Used-controller listings quote readings from my controller tester instead of \"works great\"."
      },
      {
        title: "Writing down the gap and launching anyway",
        body: "Hand-made items still keep their stock count in a file, so two people could buy the last one minutes apart. At this volume I wrote it down as a known risk with a planned fix and kept going."
      }
    ],
    outcome: "Built and tested. Card payments are being connected before launch.",
    next: "Connect payments, photograph the hand-made items (buyers of used hardware expect real photos), then automatic stock counts for those too.",
    tags: ["Cloudflare Pages", "D1", "R2", "Stripe Checkout"]
  },

  {
    id: "controller-tester",
    aliases: ["drift-tester"],
    title: "Controller tester",
    line: "Plug in a gamepad and run a guided test of every button, trigger and stick, with drift measured.",
    kind: "Tools",
    year: 2026,
    see: { label: "Use it", href: "/projects/controller-tester" },
    pitch: "Plug in a gamepad and check every input on it, with a measured number for how far its sticks wander when you let go.",
    role: "Solo: concept, direction and testing. AI coding agents wrote most of the code.",
    users: "Me as a seller, and buyers who want to know what they're getting.",
    status: "Live",
    problem:
      "Used controllers get sold as \"tested, works\" because someone pressed a few buttons and wiggled a stick. I wanted a check that covers every input, catches the faults a quick press misses, and gives me numbers I could put in a listing.",
    shipped: [
      "A drawing of the controller with every button where it sits, named the way its maker names it, for Xbox, PlayStation 3, 4 and 5 and Switch Pro pads.",
      "A guided test that asks for one input at a time and watches everything else meanwhile, then lists what passed and what didn't.",
      "Trigger readouts that record how far each trigger travelled, since a worn one often stops short of the end.",
      "A live view of both sticks, and a two-second rest test: let go of the sticks and it measures how far off centre they sit and how much they jitter, then compares that with a typical in-game dead zone.",
      "A rumble test that runs each motor on its own, where the browser allows it.",
      "A plain-text summary of the results to paste into a listing or a message."
    ],
    decisions: [
      {
        title: "Watch everything while testing one thing",
        body: "A press that also registers another button, or nudges a stick, points to a short or a worn ribbon cable. Checking each button on its own never shows that, so the guided test watches every other input while it waits."
      },
      {
        title: "Pick the controller type by hand",
        body: "Anything connected through XInput, or remapped by Steam, reports itself as an Xbox 360 pad. The page guesses the type from the name and lets you change it, and remembers the choice for that name."
      },
      {
        title: "The same test for every controller",
        body: "A measured resting offset is something a buyer can check, and every controller gets exactly the same test."
      },
      {
        title: "The home button doesn't count",
        body: "Windows, Steam and some browsers take the home button for themselves, so a page often never sees it. It's reported when it works but isn't needed for a pass."
      }
    ],
    outcome: "Every controller in the store is checked with it first.",
    note: "Needs a controller plugged in.",
    tags: ["Gamepad API", "SVG", "Canvas", "No dependencies"]
  },

  {
    id: "chiptune",
    title: "Chiptune sequencer",
    line: "A six-track step sequencer where every sound is generated live from basic waveforms.",
    kind: "Tools",
    year: 2026,
    see: { label: "Play it", href: "/projects/chiptune" },
    pitch: "A six-track step sequencer where every sound is a plain oscillator built at runtime, with no samples and no audio library.",
    role: "Solo: concept and direction. AI coding agents wrote most of the code.",
    status: "Live",
    problem: "Make retro-console-style music in the browser from nothing but basic sound waves.",
    shipped: ["A 16-step grid across six tracks, with adjustable tempo, waveform and volume."],
    decisions: [
      {
        title: "Scheduling on the audio clock",
        body: "Browser timers aren't precise enough for music, and a beat driven by one drifts audibly. Notes are scheduled ahead on the audio system's own clock instead, which is sample-accurate."
      }
    ],
    outcome: "Live and playable.",
    note: "Turn your sound on.",
    tags: ["Web Audio API", "No dependencies"]
  }
];

export function findWork(id) {
  return work.find(w => w.id === id || (w.aliases || []).includes(id)) || null;
}
