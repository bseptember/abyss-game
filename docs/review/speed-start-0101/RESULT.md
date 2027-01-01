# Abyss: sooner to the first move

The pictures and the `speed/` measuring tools named below are not kept in this repo.

**An early tap on ENTER THE ABYSS now counts.** Before, it was lost and the player had to tap again. On a pretend slow phone the game now answers that player at about 1.6 s, not 3.3 s. The script is also smaller and has less to do. Look, rules, controls, sound and saved progress are the same.

## Numbers

Slow phone as in the job: 360 x 740, processor 4 times slower, slow 4G, empty cache. Middle value, lowest and highest in brackets. Old and new took turns.

| | Before | After |
|---|---|---|
| Tap at 0.9 s, again every 1.5 s, until the game answers (7 loads each) | 3.30 s (2.76 to 3.66) | 1.62 s (1.34 to 1.81) |
| Game listens to the button (9 loads each) | 1.66 s (1.38 to 1.81) | 1.33 s (1.26 to 1.52) |
| of that, work after the script has arrived | 0.51 s (0.28 to 0.65) | 0.27 s (0.24 to 0.43) |
| Weight | 154 kB | 137 kB |

The job's own tool, `speed/measure.mjs`, five loads, run twice for each build:

| | Before | After |
|---|---|---|
| Start button ("there") | 1.60 s and 1.56 s | 1.46 s and 1.51 s |
| Tap answered ("started") | 3.44 s and 3.89 s | 3.25 s and 3.90 s |
| First picture | 0.51 s and 0.52 s | 0.58 s and 0.50 s |

**This tool shows only a small gain for the button, and none I can prove for the tap.** It waits until the script has run before it taps, so it cannot see the early tap. After its tap, most of the time goes to drawing 3D without a graphics chip on this computer. A real phone has one.

My first "before" (button 3.1 s, tap 13 s) was taken while the computer was very busy with other jobs. I do not use it.

## What was changed, and why it cannot change play

1. **The early tap is remembered** (`index.html`, `src/main.ts`). A few lines in the page keep the last press on Enter the abyss, Levels or Skins. When the game is ready it presses that same button once, so everything after it is the ordinary path. If the player has gone to another app meanwhile, the tap is forgotten.
2. **Unused text is left out of the script** (`tools/slim-three.ts`, `vite.config.ts`). three.js brings the shader text of all its ready-made materials, 138 kB unpacked. Abyss has its own shaders and never uses it. The code of three.js is not touched.
3. **Less waiting while starting** (`src/main.ts`). The canvas gets its size once, before the first drawing. It used to be resized twice after it. The published game no longer asks each shader for its error text; test builds still do.

I also tried preparing all shaders at once. It gave no gain I could prove, so I took it out.

## Checks

- **Pictures:** seven moments, from the start screen to the result, with time and chance held still. At 360 x 740 six match dot for dot; in the result picture 6 of 1,065,600 dots differ by the smallest step. At 1366 x 768 all seven match. The other four levels, each with another craft and saved scores, also match. See `before/` and `after/`.
- **npm test:** 18 of 18 before, 22 of 22 after. The four new ones (`tests/slim-three.test.ts`) fail if a shader ever needs text that was left out.
- **New browser test** `tests/early-tap.browser.mjs`: 9 cases. The old build fails 5, the new one none.
- **Screen walk** `tests/fit.browser.mjs`: 374 checks. The first run had 1 fault (focus on the "no 3D" page) while other tests ran beside it; the second had 0. In 15 loads of each build that focus came after about 45 ms, old and new alike.
- Types and build pass. The build is still made for Chrome 64, as before.

## Please check on a real iPhone

Some iPhones only let sound begin inside a press. After a remembered tap the sound may therefore start at the next touch, which is the first steering drag. The code for this is in, but I could only try Chromium, where sound runs at once.

## Seen, not touched

- OK on a TV remote, or Enter, pressed before the script is there is still lost. Only taps and clicks are remembered. The same goes for an early tap on Sound.
- Someone who returns to another level than The Shaft waits for The Shaft's rock to be made first, then for their own.
- The ABYSS letters are cut out of flat shapes at every start. They could be made beforehand.
- No real phone, TV or Chrome 63 was tried.
