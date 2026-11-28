# Dashboard, Calories, Extend and Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a post-workout summary, Week/Month dashboard, calorie estimates, a +5-minute Extend option, and the owner's 60/30/10 colour theme to the live 10-Minute Strength app.

**Architecture:** New pure modules in `src/domain` (`calories.ts`, `extend.ts`, `stats.ts`) hold all maths and are unit-tested; the player reducer gains an `extend` event; UI adds `Dashboard.tsx` (replacing `History.tsx`) and a summary block on `Done.tsx`; the theme is a token swap in `src/ui/styles.css` + `src/animation/figure.css` plus the Manrope font.

**Tech Stack:** existing (React 18, Vite 5, TypeScript, Vitest, Playwright) + `@fontsource-variable/manrope@5.1.1`.

**Spec:** `docs/superpowers/specs/2026-11-28-dashboard-calories-extend-design.md` (mockup: `docs/superpowers/specs/assets/2026-11-28-dashboard-mockup.png`). Parent spec: `docs/superpowers/specs/2026-11-28-ten-minute-strength-design.md`.

## Global Constraints

- No session estimate above **900 s**, extended or not. Extend adds up to ~**300 s**; offered only if ≥ **120 s** fits.
- Extra-round entries (`extra: true`) never change progression and get no feedback row; they count for minutes, kcal and sets.
- kcal = **3.5** × weightKg × hours, rounded; default weight **75 kg**; weight field 30–250, step 0.5; kcal fixed on the log at finish; shown with "≈".
- Old logs without `durationSeconds` count as **600 s**.
- Weeks start **Monday**. Missed = past day, no completed workout, on/after first-ever logged workout. Today without a workout = upcoming.
- Day-type colours: push `#F6D125`, pull `#FFFFFF`, legs `#5A3E2B`, core `#1F2B4D`.
- Theme: denim gradient `#7395DA → #5E7FC6 → #4A68B0`; cards `rgba(255,255,255,.20)` border `rgba(255,255,255,.28)`; emphasis card `#1F2B4D`; text `#33241B`, secondary `#4C4A66`, carob `#5A3E2B`; accent `#F6D125`; font Manrope. Body text ≥ 4.5:1, big numerals ≥ 3:1; player numbers ≥ 72 px.
- All existing tests stay green; data stays on-device; works offline.

## Review Focus

1. **Extend at the end when the base workout already sits near 900 s:** the prompt must not appear (or must add only what fits); never > 900. → test in Task 2 (`extension never exceeds cap`) and Task 3 (`no prompt when nothing fits`).
2. **Week/month boundaries across DST and month ends** (e.g. week spanning Oct→Nov, 31-day months, Monday start): days must not be duplicated or skipped. → test in Task 5 (`week spanning a month boundary`, `March DST week has 7 days`).
3. **History with old logs (no duration/kcal) mixed with new ones:** totals use 600 s and current weight for the old ones, no NaN. → test in Task 5 (`old logs count as 10 minutes`).
4. **Extend with an exercise already in the workout (extra rounds) plus feedback taps:** must not double step-up or crash the feedback list. → test in Task 4 (`extra rounds do not change progression`).
5. **Invalid weight input (empty, 0, 999, text):** must not save garbage; calories fall back to 75 kg. → test in Task 1 (`invalid weight falls back to default`).

---

## File Structure

```
src/domain/types.ts        – modify: SessionLog.durationSeconds?/kcal?/extended?; PlannedExercise.extra?; SessionExerciseLog.extra?; Settings.weightKg?; Workout.extended?
src/domain/calories.ts     – create: MET, DEFAULT_WEIGHT_KG, effectiveWeight, estimateKcal, logSeconds, logKcal
src/domain/extend.ts       – create: extensionFor, canExtend, withExtension
src/domain/player.ts       – modify: 'extend' event
src/domain/stats.ts        – create: week/month summaries, streaks, progress
src/storage/store.ts       – modify: keep valid weightKg
src/ui/App.tsx             – modify: extend toggle state, finish logs duration/kcal/extended, extra-aware progression
src/ui/Home.tsx            – modify: +5 min toggle, "Dashboard" link
src/ui/Player.tsx          – modify: end prompt
src/ui/Done.tsx            – modify: summary block
src/ui/Dashboard.tsx       – create (replaces History.tsx); src/ui/History.tsx – delete
src/ui/Settings.tsx        – modify: body weight field
src/ui/styles.css, src/animation/figure.css – theme
tests/domain/{calories,extend,stats}.test.ts, tests/domain/player.test.ts, tests/storage/store.test.ts, tests/ui/{app,dashboard}.test.tsx
```

---

### Task 1: Calories and body weight

**Interfaces — Produces** (`calories.ts`): `MET = 3.5`, `DEFAULT_WEIGHT_KG = 75`, `LEGACY_SECONDS = 600`, `effectiveWeight(w?: number): number` (valid 30–250 else 75), `estimateKcal(seconds: number, weightKg?: number): number`, `logSeconds(log: SessionLog): number`, `logKcal(log: SessionLog, weightKg?: number): number` (stored `kcal` if present else computed).

- [ ] **Step 1: Failing tests** `tests/domain/calories.test.ts`:
```ts
test('10 min at 75 kg ≈ 44 kcal', () => expect(estimateKcal(600, 75)).toBe(44));
test('invalid weight falls back to default', () => { for (const w of [undefined, 0, 999, NaN, 29]) expect(effectiveWeight(w as number)).toBe(75); expect(effectiveWeight(82.5)).toBe(82.5); });
test('old logs count as 10 minutes', () => expect(logSeconds({ ...log, durationSeconds: undefined })).toBe(600));
test('stored kcal wins over recomputation', () => expect(logKcal({ ...log, kcal: 51 }, 120)).toBe(51));
```
Store test: `import keeps a valid weightKg and drops an invalid one`.
- [ ] **Steps 2–4:** run → FAIL, implement (+ `store.ts` keeps `settings.weightKg` only if 30–250), run → PASS.
- [ ] **Step 5:** Settings: number input labelled "Body weight (kg)" (`inputMode="decimal"`, min 30 max 250 step 0.5), saves only valid values, note "Used only to estimate calories." UI test: typing `82` saves 82; typing `5` leaves it unset.
- [ ] **Step 6: Commit** `feat: calorie estimate and body weight setting`

### Task 2: Extension generator

**Interfaces — Consumes** `DAY_SLOTS`, `LADDERS`, `getProgress`, `estimateSeconds`, `MAX_SECONDS`. **Produces** (`extend.ts`): `EXTEND_TARGET_SECONDS = 300`, `EXTEND_MIN_SECONDS = 120`, `extensionFor(w: Workout, progress: ProgressState): PlannedExercise[]`, `canExtend(w, progress): boolean`, `withExtension(w, progress): Workout` (appends, sets `extended: true`, recomputes `estimatedSeconds`).

Algorithm: room = min(300, 900 − w.estimatedSeconds). Candidates in order: (1) every ladder in `DAY_SLOTS[w.dayType]` not in `w.exercises`, at its progress step, `rounds: 2`, rest as in `w`; (2) for the first two exercises of `w`, a copy with `rounds: 1, extra: true`. Add candidates in order while `estimateSeconds` of the extended workout − base ≤ room. `canExtend` = added seconds ≥ 120 and `!w.extended`.

- [ ] **Step 1: Failing tests:** `alternates come first on push day` (adds `db-incline-press` when base has `db-press`); `leg day gets extra rounds marked extra`; `extension never exceeds cap` (for all day types × progress {} and top × completedSessions 0/50: `withExtension(...).estimatedSeconds ≤ 900`); `adds at least 120 s when offered`; `cannot extend twice`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `feat: workout extension generator`.

### Task 3: Player extend + end prompt

**Interfaces — Produces** (`player.ts`): event `{ type: 'extend'; exercises: PlannedExercise[] }` — only in phase `done`: appends to `workout.exercises`, sets `workout.extended = true`, extends `setsDone` with zeros, goes to `rest` (rest of last exercise) then `enterExercise(old length)`.

- [ ] **Step 1: Failing tests:** reducer `extend from done continues with the new exercise after a rest`; `extend outside done is ignored`. UI (`tests/ui/app.test.tsx`): after skipping to the end of a fresh workout, "Got 5 more minutes?" is shown with **Keep going** / **Finish**; **Keep going** shows work/intro of the added exercise; **Finish** shows the Done screen; `no prompt when nothing fits` (start an already-extended workout via the Home toggle → no prompt).
- [ ] **Step 3:** Player: when `s.phase === 'done'` and `!workout.extended` and `canExtend(workout, progress)` → render the prompt instead of calling `onFinish`. Player gets a `progress` prop.
- [ ] **Steps 4–5:** PASS → commit `feat: extend at the end of a workout`.

### Task 4: Session logging, Done summary, Home toggle

**Interfaces — Consumes** Task 1–3. App: `finishWorkout` writes `durationSeconds = clamp(round((now − startedAt)/1000), 60, 3600)`, `kcal = estimateKcal(durationSeconds, weight)`, `extended`, per-exercise `extra`. `applyResults` skips `extra` entries. Home: `+5 min` toggle button (`aria-pressed`), disabled with title "No room to extend today" when `!canExtend`; when on, Home shows `withExtension(workout)`.

Done summary block: minutes (`Math.round(durationSeconds/60)`), "≈ N kcal", sets = sum of `setsDone`, "Moved up for next time" = ladders whose step in progress-after > progress-before, showing next step's `variationName` + `targetText`; recomputed when feedback changes. Feedback rows exclude `extra` entries.

- [ ] **Step 1: Failing tests:** `finishing stores duration, kcal and extended`; `extra rounds do not change progression` (extended leg day, all sets done, "too easy" on first exercise → that ladder steps up exactly once); `done screen shows minutes, calories and sets`; `moved up shows the next level` (state with squat streak 1 → finish squat → shows "Goblet squat"… per ladder); `home +5 min toggle lengthens the plan` (list gains an exercise, duration text increases).
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `feat: workout summary, logging and +5 min toggle`.

### Task 5: Stats domain

**Interfaces — Produces** (`stats.ts`):
```ts
type DayStatus = 'done' | 'missed' | 'upcoming';
interface DayCell { date: string; status: DayStatus; dayType?: DayType; isToday: boolean; minutes: number }
interface Totals { workouts: number; minutes: number; kcal: number }
mondayOf(date: string): string; addDays(date: string, n: number): string;
weekSummary(history, weekStart: string, today: string, weightKg?): { days: DayCell[]; totals: Totals; previous: Totals }
monthSummary(history, year: number, month: number /*1-12*/, today: string, weightKg?): { cells: (DayCell | null)[] /*Monday-first grid padding*/; totals: Totals; bestStreak: number; progress: { ladderId: string; fromStep: number; toStep: number }[] }
currentStreak(history, today): number
```
Progress: per ladder, first and last `stepIndex` in the month's non-extra logs; include only `toStep > fromStep`, sorted by gain. A day with several workouts counts once in day cells (latest dayType) but all workouts in totals.

- [ ] **Step 1: Failing tests:** `week spanning a month boundary` (mondayOf('2026-11-01') = '2026-10-26', 7 consecutive dates); `March DST week has 7 days` (2026-03-23..29); `missed only after first workout`; `today without workout is upcoming`; `old logs count as 10 minutes` in totals; `previous week totals`; `month grid pads to Monday` (Nov 2026 starts Sunday → 6 leading nulls); `best streak within month`; `current streak counts back from today or yesterday`; `progress lists only gains`.
- [ ] **Steps 2–5:** FAIL → implement (date maths via UTC day numbers like `progression.daysBetween`) → PASS → commit `feat: week and month stats`.

### Task 6: Dashboard screen

Load the `dataviz` skill before writing chart code. **Files:** create `src/ui/Dashboard.tsx` (+ small chart components in the same file or `src/ui/charts.tsx`), delete `History.tsx`, Home link text "Dashboard".

Layout per mockup: brand row + Week/Month segmented control (buttons, `aria-pressed`); headline "N workouts." / "M minutes." (spelled-out numbers ≤ 20, digits above); range row with ‹ › buttons (`aria-label` "Previous week"/"Next week", next disabled at current period); cards: day tiles (week) or calendar grid (month) with legend; Calories (gauge vs best week/month so far); Streak (deep-denim card, rings); Minutes (bars per day, today pineapple; month: per week); Vs last week/month; Moved up (ladder bars). Below: workouts list (old History list). Empty period: "No workouts this week yet. Your first one will show up here."

- [ ] **Step 1: Failing tests** `tests/ui/dashboard.test.tsx`: shows week totals from seeded history; Month tab shows month totals and best streak; previous-week button shows the earlier week; empty week message.
- [ ] **Steps 2–5:** FAIL → implement → PASS; screenshot at iPhone 13 (light/dark) and compare against the mockup → commit `feat: week and month dashboard`.

### Task 7: Theme

- [ ] **Step 1:** `npm i @fontsource-variable/manrope@5.1.1`; replace Barlow imports/tokens; remove `@fontsource/barlow*`.
- [ ] **Step 2:** Re-token `styles.css` (light + both dark blocks) and `figure.css` to the Global Constraints values: body gradient; `.card` style for plan list, setting sections, feedback rows, how-to; primary buttons pineapple with carob text; secondary buttons frosted; rest phase uses deep-denim card background with pineapple countdown; figure ink carob `#33241B`, far limbs `#7A6A63`, muscles pineapple with carob outline for contrast, carpet carob, bench pad deep denim.
- [ ] **Step 3: Contrast test** `tests/ui/theme.test.ts`: parse the token values and assert WCAG ratios: text on card-over-denim ≥ 4.5, secondary ≥ 4.5, carob on pineapple ≥ 4.5 (use a composite of card over `#5E7FC6`).
- [ ] **Step 4:** Screenshots of Home, player (work/rest), Done, Dashboard, Settings in light and dark; fix anything unreadable.
- [ ] **Step 5: Commit** `feat: cornflower denim, carob and pineapple theme`

### Task 8: Verify and ship

- [ ] `npm test`, `npx tsc -b`, `npm run build`, `npx playwright test --trace off` all green.
- [ ] Commit; push branch. Merging to `main` (which publishes) happens when the owner confirms.
