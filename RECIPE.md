## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Start or play again | `Enter`, `Space` or click | Tap |
| Move | `W` `A` `S` `D`, arrow keys, or hold the mouse button and drag | Drag anywhere |
| Attack | Automatic | Automatic |
| Choose an upgrade | `1` `2` `3`, or `↑` `↓` (`W` `S`) and `Enter` or `Space`, or click | Tap |
| Pause | `P`, `Esc` or click `[II]` | Tap `[II]` |
| Resume | `P`, `Esc` or click RESUME | Tap RESUME |
| Use the pause menu | `↑` `↓` (`W` `S`) and `Enter` or `Space`, or click | Tap |
| Sound on or off | `M`, or SOUND in the pause menu | SOUND in the pause menu |
| Back to the title | QUIT TO TITLE in the pause menu | QUIT TO TITLE in the pause menu |

## Tools

Claude Code (Opus 5.5 and Fable 5.2, high effort), Playwright

## Prompt

Make a survivor-like for the browser where everything on screen is a text character. The player is an `@` on an endless dark floor and the horde is a crowd of letters. It should feel like a terminal window that has come alive and is slowly filling up.

- Attacks fire on their own. The player only moves: slip through gaps, collect gems, survive five minutes.
- Each level pauses the game and offers three random upgrades from a small set of weapons and passives, each with five levels.
- Every enemy asks for a different dodge: slow zombies, fast wobbling bats, quick tough ghosts, slow dangerous brutes, and witches that keep their distance, flash, and throw a slow hex.
- Elites have a health bar and drop a chest with a free upgrade.
- Spawns speed up steadily. On top of that come announced events: a ring of bats every minute, elites, and a last-minute swarm.
- More enemies appear in the direction the player is moving, so running in a straight line doesn't win.
- Keep the best run on the device.

Use one canvas, one monospace font and generated sounds, no asset files. Change the number of columns and rows to fit the window instead of shrinking the letters, so an upright phone stays readable. Support keyboard, mouse and touch, with dragging anywhere as the stick.

## Tips

- **Drawing:** menus and the HUD go through `put` into a character grid that `flush` draws. The world is drawn in `drawWorld` with `glyph` at real positions. When the world used the grid too, the whole screen jumped a cell at a time.
- **Window:** `fitCanvas` changes `COLS`, `ROWS`, `W` and `H`, so never assume a screen size. World units are fixed by `CW` and `CH`.
- **Menus:** `layoutChoices` and `layoutPause` place the rows and also answer where a tap landed. Change both through them.
- **Spawning:** `spawnEnemy` starts enemies just outside the nearest screen edge. With a circle around the player, a tall phone got its side enemies much too late.
- **Balance:** `ENEMY` has the stats, `pickType` the mix over time, and `events` in `newGame` the timed events. Weapons and passives are in `WEAPONS` and `PASSIVES`.
- **Accidental taps:** `PICK_LOCK` and `INPUT_LOCK` ignore input for a moment on the upgrade and end screens, so the finger that was steering doesn't choose for you.
- **Dropped:** a fixed screen scaled to fit, a separate menu font, damage numbers on every enemy, and a dash button, which would have needed a second finger.
- **To try next:** weapons that change form at the top level, a second kind of elite, and a seeded daily run.
