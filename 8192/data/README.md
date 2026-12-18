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
