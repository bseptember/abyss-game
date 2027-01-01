# Result (ABYSS-FIT-0101)

**Nothing is broken, cut off or out of reach any more on the ten sizes I walked, also with text doubled.** At normal text size the game looks the same, apart from the mends listed in `FINDINGS.md`.

## What changed

- When a screen's pieces no longer fit (large text, tiny phone), it becomes a page that scrolls. "Descend again" always stays in sight. A screen that fits stays as it was.
- The game now follows the text size set in the browser.
- Small phones, upright and sideways: words and buttons no longer lie on each other or fall off.
- Keyboard and remote: every button, level and Top 10 row can be reached, and the focus always shows.

Speed, rules, scoring, steering and the tunnel are not touched. One key does something new: if you go to the pause button with Tab during play, OK now presses it. Before, it did nothing.

## Tests

| | Before | After |
|---|---|---|
| `npm test` | 18 of 18 | 18 of 18 |
| `npm run typecheck`, `npm run build` | pass | pass |
| `node tests/fit.browser.mjs` (new) | 910 faults in 261 checks | 0 faults in 374 checks |

The new test grew while I worked, so the two counts are not from exactly the same version. Most of the 910 come from doubled text. It takes about half a minute and is run by hand (how: top of the file), because `package.json` may not change.

## A person must decide

1. **Keep "Steer to the open side" on the screen until the first gate is passed?** Now it goes after 5.2 seconds and the first gate comes at 6.3. This is the smallest help for a new player, one number in `showTutorial`.
2. **Is it right that doing nothing ends the first run at 6.3 seconds?** It happened in 397 of 400 runs.
3. Smaller: the start button does nothing until the game has loaded, and pinch to zoom is switched off.

## Good to know

- On very small screens the biggest headings grow less than double, or they would not fit.
- On a screen only 220 px high with doubled text, you scroll to reach "Play" after choosing a level.
- Very old browsers ignore the new size limits and use the plain sizes, as before.

## Could not do

- Unpacking the live version beside mine was refused, so I could not run the finished test on it. I did not work around it.
- No real phone, TV, old browser or graphics card was tried. TV was tested as arrow keys and OK in Chromium.

Pictures: `before/` and `after/`, one sheet per size (`-100` normal text, `-200` doubled). `before/` has no 667 x 375; I added that size later.
