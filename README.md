# ASCII Horde

A small survivor-like for the browser, drawn entirely with ASCII characters. Your attacks fire on their own; all you do is move. Slip between zombies, bats, ghosts and hex-throwing witches, pick up the gems they drop, choose an upgrade every level, and last five minutes. It plays by touch on a phone or with a keyboard, in a window of any shape.

```
   z     w        &
       ##o#
  w   #   #   % Y
      o @ #  ~~~~~~   Z
      #   #
       #o##     {M}
   z        &      $
```

## How to play

| Input | What it does |
|---|---|
| Drag anywhere, or WASD / arrow keys | Move |
| Tap an upgrade, or `1` `2` `3`, or arrows + Enter | Choose an upgrade when you level up |
| `[II]` in the top right corner, or `P` / Esc | Pause (resume, sound on or off, quit to title) |
| `M` | Sound on or off |
| Tap, click, Enter or Space | Start and retry |

| Symbol | Meaning |
|---|---|
| `@` | You |
| `z` `w` `&` `Z` | Zombie, bat (fast), ghost, brute |
| `Y` and `%` | Witch and the hex it throws. It keeps its distance and turns white just before throwing |
| `{M}` | Elite, at 2:30, 4:30 and 4:45. It drops a chest |
| `*` | Experience gem (blue, then green, then red) |
| `+` `$` | Health, and a chest: one free upgrade and some health |

Weapons (up to Lv5 each): `~` Whip (the one you start with), `/` Magic Bolt, `>` Knife, `o` Orbit, `#` Shockwave. Passives: `V` Vigor, `S` Swift, `M` Might, `H` Haste, `U` Magnet, `G` Regen.

Enemies grow tougher, faster and more numerous with time. A ring of bats closes in at each full minute, and the last minute starts with the biggest one. Your best time, kills and wins are kept in the browser's `localStorage`.

## Run it locally

Open `game/index.html` in a browser, or serve the folder:

```
cd game
python3 -m http.server 8000 --bind 127.0.0.1
```

## Files

| Path | What it is |
|---|---|
| `game/` | The game: `index.html`, `game.js` (rules and drawing) and `sound.js` (sound effects made with WebAudio). No build step, no assets, no outside requests |
| `media/cover.png` | The cover image, 1280×720 |
| `RECIPE.md` | How the game was made |

## Forkomos

This game is made for [Forkomos](http://heeon-macbookair.tail19d071.ts.net:3100/), a place to publish browser games made with AI tools, play them, and fork them. Its layout follows the [Forkomos starter template](https://github.com/HeewonChae/forkomos-starter), and the [creator docs](http://heeon-macbookair.tail19d071.ts.net:3100/docs) explain how to publish your own.

Released under the GPL-3.0 license (see `LICENSE`).
