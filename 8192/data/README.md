# 8192/data

Runtime data that editions read, outside every budget (RULES.md, "Data is
free, code is paid"). One folder per edition, named like the edition. Plain
JSON or text only; anything that runs is code and belongs in the edition or
the kit. Data here may change after an edition is sealed; the edition must
cope with it missing or failing to load.

- `001-spite/missions.json`: the mission pool for #001 Spite. Each entry is
  `{ id, p: "d"|"w" (daily/weekly), s: stat, n: target, c: coins, t: text }`,
  `#` in `t` becomes `n`. Stats: play, win, ko, fast, clutch, sent, lines,
  quads, b2b, combo. Ids must stay unique and never be reused.
- `002-familiar/items.json`: the shop for #002 Familiar. Each entry is
  `{ id, g: glyph, n: name, k: "food"|"toy"|"hat", v: how much it fills,
  p: price in coins }`. Ids must stay unique and never be reused.
- `<edition>/buddy.json`: how an edition feeds #002 Familiar. Any edition
  can have one, added at any time, even after it's sealed:
  `{ key, watch: [{ p, c, t }], items: [item] }`. `key` is the edition's
  localStorage save (JSON); `p` is a dotted path in it to a number or a list
  (a list counts by length). Each rise past the best the familiar has seen
  pays `c` coins per unit and makes it say `t` (`#` becomes the rise); on
  the edition's own page it also cheers live. `items` join the familiar's
  shop and hats; an item with `need: { p, has }` instead of a price is free
  once the save's list at `p` includes `has` (or its number reaches it), and
  shows `h` as a hint until then. The familiar only ever reads other saves.
- `001-spite/buddy.json`: Spite's rating and achievements, and five hats
  earned by Spite achievements.
