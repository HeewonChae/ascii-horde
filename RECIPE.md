## Tools

The first version was written with Claude Opus 5.5; the responsive screen, touch layout, sound, witches and chests were added with Claude Code with Claude Fable 5.2. Headless Chrome driven by Playwright was used to play-test it and to render the cover.

## Concept

A survivor-like boiled down to letters. You are an `@` on an endless dark floor, the horde is a crowd of `z`, `w`, `&` and `Z`, and every weapon is a punctuation mark. Attacks fire on their own, so the whole game is where you stand: thread the gaps, sweep up the gems, and choose one of three upgrades each level until the five-minute clock runs out.

The feeling it goes for is a terminal window that has come alive and is slowly filling up. There are no images and no sound files. Everything on screen is a character in one font, and every sound is a beep or a hiss made in code, so the game is two small scripts anyone can read.

## Ideas

Dodging is the only thing the player does, so what was added later all asks for a different kind of dodge. Zombies are slow walls, bats are fast and wobble, ghosts are quick and tough, brutes are slow and dangerous. Witches (`Y`) were added because everything else only walks at you: they hold at a distance, flash white, and throw a slow hex (`%`) at where you are standing, which you sidestep or block with the Orbit weapon. Elites now drop a chest (`$`) worth a free upgrade, so the most dangerous thing on screen is also worth walking toward.

Enemies appear more often in the direction you are moving. Without that, running in a straight line forever was the best strategy.

Dropped along the way:

- A fixed 768×660 screen scaled to fit. On an upright phone it became a thin strip with unreadable letters, so the grid now changes its number of columns and rows instead of shrinking.
- Keeping every enemy on a whole cell. It looks the most like a terminal, but slow enemies then move in visible hops and two enemies in one cell hide each other. Letters now overlap a little in a crowd instead.
- Menu text drawn in a separate UI font. It could not be wrapped to a narrow grid and it broke the look. All text now uses the same font and cell size as the world.
- Damage numbers on every enemy. With a few hundred enemies the screen turned into digits. Only elites show numbers; everything else flashes white and breaks into a few specks.
- A dash button. It would have been the one control that needs a second finger.

What could come next: weapons that change form at Lv5, a second kind of elite with its own attack, and a seeded daily run so two players can compare the same horde.

## Game flow

The title screen shows the best run and waits for a tap, a click or Enter. A run starts with the whip, which sweeps the side you are facing, and a few slow zombies. Gems dropped by enemies fill the level bar; each level pauses the game and offers three random upgrades from five weapons and six passives, each going up to Lv5.

Pressure comes from a steady ramp and from scripted beats. Spawns speed up every second, and enemies gain health and reach full speed by 4:00. Bats join at 0:30, ghosts at 1:30, witches at 1:45 (two at first, more as time passes) and brutes at 2:30. A ring of bats closes in at each full minute, an elite arrives at 2:30, and the last minute opens with the biggest swarm and ends with two more elites. A banner and a sound announce each beat, and an elite's health shows under the HUD.

The run ends when health reaches zero or the clock reaches 5:00, where everything left on screen bursts. The end screen shows time, kills and level and marks a new best. The best time, its kills and the number of wins are stored in `localStorage`.

## Implementation tips

- **The HUD is a character buffer, the world is not.** Menus and the HUD go through `put()` into a `COLS × ROWS` grid that `flush()` draws with one font, so they sit still on the grid. The world used to go through the same buffer, and then the whole screen jumped one cell at a time while you walked: 9 jumps a second sideways and 5 a second up and down, each a full letter wide or tall. Now `drawWorld()` draws every letter with `glyph()` at its real position, so the ground slides by two or three pixels a frame and enemies, gems and shots glide instead of hopping. To add something visible, give it a character and a colour and call `glyph(x, y, ch, col)` in `drawWorld()`.
- **Smooth, but still sharp.** `glyph()` rounds each letter to a whole device pixel, and the camera offset (`viewX`, `viewY`) is a whole number of pixels too. That keeps letters from shimmering as they move, makes the ground move as one piece, and puts `@` on exactly the same pixel every frame. The camera is locked to the player with no easing: easing only added lag. The ground specks stay on the world's own cells, and the loop draws one more row and column than fit so the edges never show a gap. The shockwave ring is the one thing still snapped to cells, because its points are closer together than a letter is tall.
- **The grid follows the window.** `fitCanvas()` picks a cell size from the window's area (clamped so letters stay readable on a phone), then fits as many whole cells as it can. `COLS`, `ROWS`, `W` and `H` change on every `resize`, so nothing may assume a screen size. A 375×667 phone gets about 36×34 cells and a 1280×800 window about 75×25. Menus are placed by `layoutChoices()` and `layoutPause()`, and the same functions answer where a tap landed, so drawing and hit-testing cannot drift apart.
- **World units are not cells.** Positions and speeds use units where a cell is 12×22 (`CW`, `CH`). Because cells are taller than wide, circles such as the orbit are squashed on the y axis to look round.
- **Spawning respects the window's shape.** `spawnEnemy()` puts an enemy just outside the nearest edge in its direction instead of on a circle around the view. With a circle, enemies from the sides of a tall phone screen arrived much later than those from above and below. Witches hover at a radius taken from the shorter side for the same reason.
- **Crowds stay cheap.** Enemies push each other apart through a hash grid of 16-unit buckets, so 400 of them do not need 160,000 distance checks. Uncollected gems are folded into one big gem past 500, and short-lived effects are capped.
- **Balance lives in a few places.** `ENEMY` holds the stats, `pickType()` the mix over time, `events` in `newGame()` the scripted beats, and the health formula sits in `spawnEnemy()`. A bot that only runs away from the nearest enemies and picks upgrades at random wins about half its runs; that was the target when witches were tuned.
- **Sound waits for input.** `sound.js` creates the `AudioContext` inside the first key or pointer handler, because browsers block sound before that. Each effect has a minimum gap, otherwise hundreds of hits in one frame turn into noise.
- **Input traps.** End screens ignore input for a moment so the finger that was steering does not skip them. The pause button's tap area is larger than its four characters. Losing focus pauses the game, and Esc is never the only way to do anything because it also leaves fullscreen.
