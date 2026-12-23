# ABYSS — Polish Notes

Running log of premium-feel polish passes. North star: *would a stranger feel this is a paid game after 30 seconds?*

---

## Levels and craft (23 Dec 2026)

- `src/rules.ts` gates, obstacles and hit tests (no drawing), `src/progress.ts` unlocks and saving, `src/themes.ts` how each level looks and sounds, `src/obstacles.ts` the four new shapes, `src/skins.ts` the craft.
- The Shaft plays by the same numbers and deals its gaps the same way. It costs the same draw calls.
- Every obstacle moves only while far off and is still for the last 0.35 s, so what is seen on arrival is what is tested.
- A new obstacle kind needs: a hit test and a placing rule in `rules.ts`, a shape in `obstacles.ts`, and it must pass `npm test`.

---

## Pass 3 (17 Dec 2026): the shaft

The look was redrawn from scratch. The rules, scoring, speeds, gaps and saved scores were not touched.

- **Idea:** one lamp, one rock shaft, and a light a very long way down. Everything is cold and near-black. Ember orange means "this kills you" and is used for nothing else.
- **Files:** `src/main.ts` rules, screens, input and loop. `src/world.ts` everything drawn. `src/shaders.ts` the light. `src/audio.ts` the sound. `tools/make-font.py` makes the stencil typeface and the solid title letters (our own drawing).
- **Why it is fast:** no see-through layers over the whole screen. All bulkheads are one draw call, with the opening cut in the vertex shader. Mist is worked out per vertex. Phones draw straight to the screen; computers add a bloom pass and drop it if frames get slow.
- **HUD:** change text only when the number changes, keep `contain` on the HUD boxes, and keep the depth count to about 8 updates a second. Page layout cost more than the 3D on the vivo.
- **Phones get a simple two-tap echo.** The long convolution echo cost about 5 fps on the vivo.
- **Lost graphics:** the loop draws nothing while paused, so a restored 3D context must redraw once (`renderStill`) or the pause menu sits on black.
- **Results on tall phones:** the camera backs up far enough to pass the last gate, so passed gates are switched off when the run ends.
- **Depth changes the rock:** new mist and stone at 500, 1000, 2000, 3500 and 5000 m (`STRATA` in `world.ts`).
- **Tall screens:** the camera sits further back and follows the craft, so it can no longer leave the sides of a phone.
- **Back** (phone, browser, remote): run, then pause, then title, then out.
- **Test hook:** `vite build --mode probe` puts the game on `window.__abyss` so a script can fly it. A normal build does not.

---

## Pass 1 — Feel, juice, drama, curve

Shipped, ranked by impact against the premium bar:

1. **Camera weight / banking** *(Feel #1)*
   - Camera now banks into steering and drifts slightly toward the ship (`camLeanX/Y`, `camRoll`), with parallax via `lookAt` at the tunnel axis and roll via a tilted `up` vector.
   - Purely cosmetic — collision is still angle-vs-gap on player position, so fairness is unchanged.
   - Disabled under `REDUCE_MOTION`.

2. **Death "shatter" sequence** *(Feel #1)*
   - **Fixed a jarring cut:** death used to hard-cut instantly to the calm ambient orbit (reset to `z≈0`) at the most dramatic moment. Now `deathAnim()` holds on the point of impact, punches the camera, and shatters the ship (swell + spin + fade) with a vignette blackout, then hands off to the ambient orbit *behind* the blurred game-over panel.
   - Matches the "SHATTERED" screen thematically.
   - Reduced-motion: fade only, no shake/scale.

3. **New-record celebration + best-on-start** *(Retention #7)*
   - Live **"NEW BEST"** callout + score turns gold the moment you pass your record mid-run (`score-best`).
   - Game-over shows a gold **NEW RECORD** banner + gold final score + triumphant arpeggio sting (`playNewBest`) + celebratory haptic.
   - Start screen shows **BEST n** as a return goal.

4. **Layered audio bed** *(Audio #4)*
   - Added an LFO-gated sub-bass **momentum pulse** (rate 1.6→5.5 Hz, depth swells with speed) and a faint high **shimmer** that fades in late — the mix physically tightens as you accelerate. Previously just two static drone sines.

5. **Near-miss reward** *(Tension #1/#7)*
   - Tight squeezes (closeness > 0.74) now fire a filtered **whoosh** (`playNearMiss`), a distinct haptic, and a "tunnel-vision" vignette + chroma pulse (`nearMissPulse`). Skill feels rewarded.

6. **Difficulty curve** *(Difficulty #3)*
   - `GATE_GAP_SHRINK` 0.005 → **0.010** and `SPEED_ACCEL` 0.45 → **0.7**. The old curve needed ~400 gates to reach the tightest gap and ~4 min to approach top speed, so runs never built real tension. Now roughly 2× faster ramp — still gentle in absolute terms; first gates remain wide. **These two constants are the main tension dials — tune here first.**

7. **Milestone depth callouts** *(Retention #7)*
   - Brief centered "500m / 1000m / …" pop (`DEPTH_MILESTONES`) with haptic; auto-hides, cleared on death/start.

### Verification
- `npm run build` passes; `tsc --noEmit` clean apart from pre-existing `three` type-declaration noise (project builds via `vite build`, no bundled `@types/three`).
- Loads with **zero console errors**; start → HUD, best-on-start, mute, pause, leaderboard paths verified in a headless browser.
- Full gameplay *feel* (banking, shatter, near-miss, curve) was **not** visually play-tested — the preview pane could not composite frames in this environment. Logic is build-verified and reviewed; the feel constants above are safe to nudge.

---

## Pass 2 — fairness, speed rush, calmer feedback

1. **Flowing gap path** *(Difficulty/Fairness #3)*
   - Gap angles were fully independent `random()*TAU`, so consecutive gaps could sit on opposite walls — an unreachable full-diameter crossing (~0.23s at top speed) = cheap death. Now `nextGapAngle()` steps the gap by a bounded random delta from the previous one, and the max step **tightens with speed** so the line stays reachable. Deaths now come from precision, not teleports. Pairs with pass-1's tighter gaps (tense *and* fair).

2. **Speed-reactive FOV** *(Feel #1)*
   - Camera FOV widens 75°→88° with speed for a visceral acceleration rush. Reset to 75° on start and in the ambient orbit. Disabled under `REDUCE_MOTION`.

3. **Calmer pass feedback** *(Audio/feel #4, safety)*
   - The per-gate pass flash was a full-screen green center strobe at ~4 Hz at top speed (annoying + mild photosensitivity risk). Replaced with a subtle transparent-center **edge glow**; the gate scale-flash + score pulse + SFX still carry the "pass" beat.

### Verification
- `npm run build` + `tsc --noEmit` clean (apart from pre-existing `three` type noise); loads error-free.
- Same caveat as pass 1: feel/fairness validated by logic + build, not a real-device play-test (preview couldn't composite here).

---

## Pass 3 — richer result screen

1. **Run stats on game-over** *(Retention #7 / perceived quality)*
   - Game-over now shows a clean **DEPTH** + **NEAR MISSES** stat row under the score (near-misses counted per run). Skillful play is now visible and chase-able; the result reads like a premium arcade summary instead of a bare number.
   - Verified in headless browser: renders correctly, gold record tint applies, no horizontal overflow at 1280×720 or 375×812.

---

## Pass 4 — polish & accessibility

1. **Audio suspends when tab hidden** *(UX/perf)*
   - `visibilitychange`→hidden now `ctx.suspend()`s the AudioContext (was left running, bleeding drone into the background + burning CPU); resumes on return. Mute state is preserved via master gain.

2. **Focus management on panels** *(Accessibility)*
   - Game-over focuses **DESCEND AGAIN**, pause focuses **RESUME**, via a short poll that waits out the panels' `visibility` fade-in transition. Space/Enter already worked globally, so this is a safe, additive a11y improvement (screen-reader landing + focus ring).
   - Build + typecheck clean, loads error-free. NOTE: focus landing could **not** be runtime-verified here — CSS transitions are frozen without a composited pane, so the reveal never completes in the headless preview. Logic is correct for a real browser and fails closed (gives up after ~640ms, never throws/steals focus).

---

## What still blocks "premium paid" quality
- **No real device play-test.** The feel/tuning changes (camera lean amounts, difficulty ramp, audio mix levels) should be validated on a real phone + desktop and nudged to taste.
- **Single game mode / no meta-progression.** Great arcade loop, but nothing to chase beyond high score (fits browser-game scope, but a daily-seed or streak could add returns).
- **Visual identity is strong but uniform.** Every run looks the same palette sweep; depth-based "biomes" (fog color / geometry shifts at milestones) would add awe and a sense of journey.
- **No ship personality.** The player is a plain icosahedron; a subtle procedural form/trail identity would raise perceived production value.

## Next best 5 improvements
> These need a human with eyes on a composited build — this session could not
> screenshot/validate rendering (preview pane wouldn't composite), so purely
> visual/tuning changes were deliberately left un-shipped rather than done blind.

1. **Play-test & tune on real devices** — verify and nudge `GATE_GAP_SHRINK`, `SPEED_ACCEL`, the camera-lean gains, FOV range (75→88), and audio bus levels to taste. All are single-constant dials.
2. **Visual identity / palette** *(highest visual lever)* — the `PALETTE` ramp (cyan→indigo→fuchsia→rose→amber) leans "generic glow". A cohesive cool→vivid abyssal ramp would sharpen identity. Safe to change: danger red / safe green are hardcoded, independent of `PALETTE`.
3. **Depth biomes** — shift fog tint / ring density / bloom at depth milestones so the descent visibly evolves (awe + progression, no assets).
4. **Ship + trail identity** — a more distinctive procedural silhouette + ribbon-style trail instead of point spray.
5. **Combo / flow meter** — reward consecutive near-misses with a building multiplier and rising audio layer (tension + mastery); keep the leaderboard score semantics intact.
