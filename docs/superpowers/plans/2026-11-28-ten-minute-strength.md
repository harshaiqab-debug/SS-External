# 10-Minute Strength Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable iPhone web app that hands a beginner one guided ~10-minute strength workout a day for their home gym, with an animated figure per exercise, automatic progression and a one-tap log.

**Architecture:** Pure TypeScript domain core (exercise library, rotation, progression, workout generator, player state machine) with no DOM dependencies and full unit tests. A thin React UI renders screens and an SVG figure rig animated from per-exercise key poses. All state lives in `localStorage`; the app is a PWA built by Vite and deployed to GitHub Pages by GitHub Actions.

**Tech Stack:** Vite 5, React 18, TypeScript 5 (strict), Vitest 2 + @testing-library/react + jsdom, vite-plugin-pwa (Workbox), Playwright (pre-installed; launch `chromium` with no options) for one smoke test.

**Spec:** `docs/superpowers/specs/2026-11-28-ten-minute-strength-design.md`

## Global Constraints

- Equipment is exactly: adjustable bench (flat/incline), 2 × dumbbells fixed at **7.5 kg**, a chair, a carpet (floor). No exercise may need anything else.
- Session estimated duration **≤ 15 minutes (900 s)** always; target ~10 min.
- Opening the app presents no choices before Start: Home shows today's generated workout and one Start button.
- Missed days never make the next session harder; gap **> 5 calendar days** → resume one step easier on every exercise.
- Beginner phase: **2 rounds**, ~**8 reps**, longer rests, easiest variations only; exercise intro (animation + 2–3 cues) shown the first **3** times an exercise appears.
- Step up an exercise after **2** consecutive completions with no "too hard"; "too easy" steps up immediately; "too hard" steps back one.
- Rotation Push → Pull → Legs → Core; next day = the one after the last *completed* session.
- No accounts, backend, routine builder, Health integration or weight logging.
- Vite `base` is `/SS-External/`; manifest `start_url` and `scope` are `/SS-External/`.
- iPhone: Wake Lock with fallback; one-time "Share → Add to Home Screen" hint when in Safari and not standalone; audio/speech unlocked by the Start tap; JSON export/import is required; call `navigator.storage.persist()` when available.
- Audio cues: short beeps + optional spoken cues (music plays from a separate device).

## Review Focus

1. **App killed mid-workout (iOS suspends PWAs):** reopening must not log a partial session or advance the rotation; Home shows the same day's workout again. → test in Task 2 (`rotation ignores incomplete sessions`) and Task 9 (`unfinished workout is not saved`).
2. **Opening the app again after finishing today:** Home must show "Done for today" with tomorrow's day type, not silently regenerate and push another session. → test in Task 9 (`home shows done state after today's session`).
3. **Importing a bad or foreign JSON file:** must be rejected with a message and leave existing data untouched. → test in Task 5 (`import rejects invalid file without changing data`).
4. **Feedback at the ends of a ladder:** "too easy" at the top step and "too hard" at step 0 must clamp, never crash or produce undefined. → test in Task 3 (`clamps at ladder ends`).
5. **Speech or audio unavailable (no voices, iOS not unlocked):** the workout still runs with visual cues; no exception. → test in Task 8 (`cues are silent no-ops without speechSynthesis/AudioContext`).

---

## File Structure

```
package.json, tsconfig.json, vite.config.ts, index.html, playwright.config.ts
public/icons/icon-192.png, icon-512.png, apple-touch-icon.png
src/main.tsx                    – React entry
src/domain/types.ts             – all shared domain types
src/domain/library.ts           – exercise variations + progression ladders + day slots (data)
src/domain/rotation.ts          – nextDayType, isDoneToday
src/domain/progression.ts       – applyFeedback, recordCompletion, easeAfterGap
src/domain/generator.ts         – generateWorkout, estimateSeconds
src/domain/player.ts            – workout player state machine (pure reducer)
src/storage/store.ts            – load/save AppState, export/import JSON
src/animation/rig.ts            – Pose type, interpolatePose, poseToSegments
src/animation/poses.ts          – key poses per variation id
src/animation/Figure.tsx        – SVG figure + props, looping tween
src/platform/audio.ts           – unlockAudio, beep, speak
src/platform/wakeLock.ts        – keepAwake / release with fallback
src/platform/install.ts         – shouldShowInstallHint
src/ui/App.tsx, Home.tsx, Player.tsx, Done.tsx, History.tsx, Settings.tsx, styles.css
tests/**/*.test.ts(x)           – Vitest, mirrors src/
e2e/smoke.spec.ts               – Playwright smoke
.github/workflows/deploy.yml    – build + test + deploy to Pages
```

---

### Task 1: Scaffold, domain types and exercise library

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/ui/App.tsx` (placeholder "10-Minute Strength"), `src/domain/types.ts`, `src/domain/library.ts`
- Test: `tests/domain/library.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export type DayType = 'push' | 'pull' | 'legs' | 'core';
  export type Equipment = 'bench-flat' | 'bench-incline' | 'dumbbells' | 'chair' | 'floor';
  export type Tempo = 'normal' | 'slow';           // slow = 3 s lowering
  export type Target = { kind: 'reps'; reps: number } | { kind: 'time'; seconds: number };
  export interface Variation { id: string; name: string; equipment: Equipment[]; perSide: boolean; cues: string[]; }
  export interface LadderStep { variationId: string; target: Target; tempo: Tempo; }
  export interface Ladder { id: string; dayTypes: DayType[]; steps: LadderStep[]; }  // steps[0] easiest
  export interface DaySlots { dayType: DayType; slots: string[][]; } // each slot = interchangeable ladder ids, rotated for variety
  ```
- Produces (`library.ts`): `VARIATIONS: Record<string, Variation>`, `LADDERS: Record<string, Ladder>`, `DAY_SLOTS: Record<DayType, DaySlots>`, `WARMUPS: Record<DayType, string>` (variation id, done as one 60 s timed block).

- [ ] **Step 1: Scaffold** — `npm create vite@5` equivalent by hand: React + TS, add `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `vite-plugin-pwa`. Scripts: `dev`, `build` (`tsc -b && vite build`), `test` (`vitest run`), `e2e` (`playwright test`). Set `base: '/SS-External/'` and Vitest `environment: 'jsdom'`.

- [ ] **Step 2: Write failing library tests**

```ts
const ALLOWED = new Set(['bench-flat','bench-incline','dumbbells','chair','floor']);
test('every variation uses only owned equipment', () => {
  for (const v of Object.values(VARIATIONS)) v.equipment.forEach(e => expect(ALLOWED.has(e)).toBe(true));
});
test('every variation has 2–3 cues', () => {
  for (const v of Object.values(VARIATIONS)) { expect(v.cues.length).toBeGreaterThanOrEqual(2); expect(v.cues.length).toBeLessThanOrEqual(3); }
});
test('ladder steps reference real variations and are non-empty', () => {
  for (const l of Object.values(LADDERS)) { expect(l.steps.length).toBeGreaterThan(0); l.steps.forEach(s => expect(VARIATIONS[s.variationId]).toBeDefined()); }
});
test('beginner first step is ~8 reps or ≤ 30 s', () => {
  for (const l of Object.values(LADDERS)) { const t = l.steps[0].target;
    t.kind === 'reps' ? expect(t.reps).toBeLessThanOrEqual(8) : expect(t.seconds).toBeLessThanOrEqual(30); }
});
test('each day type has ≥ 4 slots, every slot ladder exists and lists that day', () => {
  for (const d of ['push','pull','legs','core'] as const) {
    expect(DAY_SLOTS[d].slots.length).toBeGreaterThanOrEqual(4);
    DAY_SLOTS[d].slots.flat().forEach(id => expect(LADDERS[id].dayTypes).toContain(d));
  }
});
test('library has 20–30 variations', () => { const n = Object.keys(VARIATIONS).length; expect(n).toBeGreaterThanOrEqual(20); expect(n).toBeLessThanOrEqual(30); });
```

- [ ] **Step 3: Run** `npm test -- library` → FAIL (module missing).

- [ ] **Step 4: Author `library.ts`** from the spec's exercise list. Ladders, easiest first, e.g. `push-horizontal`: incline push-up 8/10/12 → push-up 6/8/10 → push-up slow 8 → decline push-up 6/8/10. `squat`: bodyweight squat 8/10/12 → goblet squat 8/10/12 → split squat 8/10 (perSide) → rear-foot-elevated split squat 8/10. `plank`: 20/30/40 s → side plank 20/30 s (perSide). Use chair as alternative equipment for dips and step-ups. Push slots include DB flat/incline press and seated shoulder press; pull slots include chest-supported row, one-arm row, incline reverse fly, curls; legs include RDL, glute bridge ladders, step-up; core includes dead bug, bird dog, Russian twist.

- [ ] **Step 5: Run** `npm test` → PASS; `npm run build` → succeeds.

- [ ] **Step 6: Commit** `feat: scaffold app and exercise library`

---

### Task 2: Rotation

**Files:** Create `src/domain/rotation.ts`; Test `tests/domain/rotation.test.ts`

**Interfaces:**
- Produces in `types.ts`: `export interface SessionLog { id: string; date: string /* local YYYY-MM-DD */; startedAt: number; dayType: DayType; completed: boolean; exercises: { ladderId: string; stepIndex: number; setsDone: number; feedback?: Feedback }[]; }` and `export type Feedback = 'too_easy' | 'just_right' | 'too_hard';`
- Produces: `nextDayType(history: SessionLog[]): DayType`, `isDoneToday(history: SessionLog[], today: string): boolean`, `localDate(d: Date): string`

- [ ] **Step 1: Failing tests**

```ts
test('empty history starts with push', () => expect(nextDayType([])).toBe('push'));
test('follows last completed session', () => expect(nextDayType([log('2026-11-01','push'), log('2026-11-02','pull')])).toBe('legs'));
test('core wraps to push', () => expect(nextDayType([log('2026-11-01','core')])).toBe('push'));
test('rotation ignores incomplete sessions', () => expect(nextDayType([log('2026-11-01','push'), log('2026-11-02','pull',false)])).toBe('pull'));
test('skipped days do not advance', () => expect(nextDayType([log('2026-10-01','legs')])).toBe('core'));
test('isDoneToday', () => { expect(isDoneToday([log('2026-11-28','push')],'2026-11-28')).toBe(true); expect(isDoneToday([log('2026-11-28','push',false)],'2026-11-28')).toBe(false); });
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Commit** `feat: day rotation`

---

### Task 3: Progression

**Files:** Create `src/domain/progression.ts`; Test `tests/domain/progression.test.ts`

**Interfaces:**
- Consumes: `LADDERS`, `Feedback`, `SessionLog`.
- Produces in `types.ts`: `export interface LadderProgress { stepIndex: number; cleanStreak: number; }` and `export type ProgressState = Record<string /* ladderId */, LadderProgress>;`
- Produces: `getProgress(state, ladderId): LadderProgress` (default `{stepIndex:0, cleanStreak:0}`), `recordCompletion(state, ladderId, feedback?: Feedback): ProgressState`, `easeAfterGap(state, lastDate: string | null, today: string): ProgressState`. All pure, return new objects.

Rules (copy exactly): `too_easy` → step +1, streak 0. `too_hard` → step −1, streak 0. otherwise streak +1; when streak reaches **2** → step +1, streak 0. Clamp to `[0, steps.length-1]`. `easeAfterGap`: if calendar days between `lastDate` and `today` **> 5**, every ladder step −1 (clamped), streaks 0; else unchanged.

- [ ] **Step 1: Failing tests**

```ts
test('two clean completions step up', () => { let s = {}; s = recordCompletion(s,'squat'); expect(getProgress(s,'squat').stepIndex).toBe(0); s = recordCompletion(s,'squat','just_right'); expect(getProgress(s,'squat').stepIndex).toBe(1); });
test('too easy steps up immediately', () => expect(getProgress(recordCompletion({},'squat','too_easy'),'squat').stepIndex).toBe(1));
test('too hard steps back and resets streak', () => { const s = recordCompletion({squat:{stepIndex:2,cleanStreak:1}},'squat','too_hard'); expect(getProgress(s,'squat')).toEqual({stepIndex:1,cleanStreak:0}); });
test('clamps at ladder ends', () => { const top = LADDERS.squat.steps.length-1;
  expect(getProgress(recordCompletion({squat:{stepIndex:top,cleanStreak:0}},'squat','too_easy'),'squat').stepIndex).toBe(top);
  expect(getProgress(recordCompletion({},'squat','too_hard'),'squat').stepIndex).toBe(0); });
test('gap of 6 days eases one step', () => expect(easeAfterGap({squat:{stepIndex:3,cleanStreak:1}},'2026-11-01','2026-11-07').squat).toEqual({stepIndex:2,cleanStreak:0}));
test('gap of 5 days unchanged', () => expect(easeAfterGap({squat:{stepIndex:3,cleanStreak:1}},'2026-11-01','2026-11-06').squat.stepIndex).toBe(3));
test('no last date unchanged', () => expect(easeAfterGap({squat:{stepIndex:3,cleanStreak:0}},null,'2026-11-06').squat.stepIndex).toBe(3));
```

- [ ] **Steps 2–5:** run → FAIL, implement (compute days from `YYYY-MM-DD` via UTC dates to avoid DST), run → PASS, commit `feat: progression rules`.

---

### Task 4: Workout generator

**Files:** Create `src/domain/generator.ts`; Test `tests/domain/generator.test.ts`

**Interfaces:**
- Consumes: `DAY_SLOTS`, `LADDERS`, `VARIATIONS`, `WARMUPS`, `ProgressState`, `getProgress`.
- Produces in `types.ts`: `export interface PlannedExercise { ladderId: string; stepIndex: number; variationId: string; target: Target; tempo: Tempo; perSide: boolean; rounds: number; restSeconds: number; }` and `export interface Workout { dayType: DayType; warmupVariationId: string; exercises: PlannedExercise[]; estimatedSeconds: number; }`
- Produces: `generateWorkout(input: { dayType: DayType; progress: ProgressState; completedSessions: number; variety: number }): Workout`, `estimateSeconds(w: Omit<Workout,'estimatedSeconds'>): number`, constants `BEGINNER_SESSIONS = 10`, `TARGET_SECONDS = 660`, `MAX_SECONDS = 900`.

Algorithm: beginner = `completedSessions < 10` → rounds 2, rest 45 s; else rounds 3, rest 30 s. For each slot in `DAY_SLOTS[dayType].slots`, pick `slot[variety % slot.length]`. Timing: warm-up 60 s; per exercise 10 s transition; per set work = reps × (3 s normal | 5 s slow) or seconds, ×2 if `perSide`; rest after every set except the last of the workout. Add exercises in slot order while total ≤ `TARGET_SECONDS`, minimum 3 exercises. If still > `MAX_SECONDS`, reduce rounds to 2, then drop the last exercise, until ≤ 900.

- [ ] **Step 1: Failing tests**

```ts
const days = ['push','pull','legs','core'] as const;
const topProgress = Object.fromEntries(Object.values(LADDERS).map(l => [l.id,{stepIndex:l.steps.length-1,cleanStreak:0}]));
test('beginner: 2 rounds, easiest steps', () => { const w = generateWorkout({dayType:'push',progress:{},completedSessions:0,variety:0});
  w.exercises.forEach(e => { expect(e.rounds).toBe(2); expect(e.stepIndex).toBe(0); }); });
test('never exceeds 15 minutes, at any level', () => { for (const d of days) for (const p of [{}, topProgress]) for (const c of [0, 50])
  expect(generateWorkout({dayType:d,progress:p,completedSessions:c,variety:1}).estimatedSeconds).toBeLessThanOrEqual(900); });
test('at least 3 exercises', () => { for (const d of days) expect(generateWorkout({dayType:d,progress:topProgress,completedSessions:50,variety:0}).exercises.length).toBeGreaterThanOrEqual(3); });
test('beginner session is roughly 10 minutes', () => { for (const d of days) { const s = generateWorkout({dayType:d,progress:{},completedSessions:0,variety:0}).estimatedSeconds; expect(s).toBeGreaterThanOrEqual(480); expect(s).toBeLessThanOrEqual(780); } });
test('variety changes the pick for multi-option slots', () => expect(generateWorkout({dayType:'pull',progress:{},completedSessions:0,variety:0}).exercises.map(e=>e.ladderId))
  .not.toEqual(generateWorkout({dayType:'pull',progress:{},completedSessions:0,variety:1}).exercises.map(e=>e.ladderId)));
```

- [ ] **Steps 2–5:** run → FAIL, implement, run → PASS (adjust library slot options if the variety test needs a multi-option pull slot), commit `feat: workout generator`.

---

### Task 5: Storage, export and import

**Files:** Create `src/storage/store.ts`; Test `tests/storage/store.test.ts`

**Interfaces:**
- Produces in `types.ts`: `export interface Settings { voice: boolean; } export interface AppState { version: 1; history: SessionLog[]; progress: ProgressState; introsSeen: Record<string, number>; settings: Settings; installHintDismissed: boolean; }`
- Produces: `STORAGE_KEY = 'tms.state.v1'`, `defaultState(): AppState` (voice: true), `loadState(storage = localStorage): AppState`, `saveState(s: AppState, storage = localStorage): void`, `exportState(s: AppState): string` (pretty JSON), `importState(json: string): { ok: true; state: AppState } | { ok: false; error: string }`, `requestPersistence(): Promise<boolean>` (calls `navigator.storage?.persist?.()`, false if absent).

- [ ] **Step 1: Failing tests**

```ts
test('load returns defaults when empty or corrupt', () => { const m = memStorage(); expect(loadState(m)).toEqual(defaultState()); m.setItem(STORAGE_KEY,'{oops'); expect(loadState(m)).toEqual(defaultState()); });
test('save/load round-trip', () => { const m = memStorage(); const s = {...defaultState(), progress:{squat:{stepIndex:2,cleanStreak:1}}}; saveState(s,m); expect(loadState(m)).toEqual(s); });
test('export/import round-trip', () => { const s = defaultState(); const r = importState(exportState(s)); expect(r).toEqual({ok:true,state:s}); });
test('import rejects invalid file without changing data', () => { for (const bad of ['not json','{}','{"version":2,"history":[]}','[]']) expect(importState(bad).ok).toBe(false); });
```

- [ ] **Steps 2–5:** run → FAIL, implement (validate `version === 1`, `history` array, `progress` object; fill missing optional fields from defaults), run → PASS, commit `feat: local storage with export/import`.

---

### Task 6: Animated figure

**Files:** Create `src/animation/rig.ts`, `src/animation/poses.ts`, `src/animation/Figure.tsx`; Test `tests/animation/rig.test.ts`, `tests/animation/Figure.test.tsx`

**Interfaces:**
- Produces: `export interface Pose { hip: [number,number]; torso: number; neck: number; shoulderL: number; elbowL: number; shoulderR: number; elbowR: number; hipL: number; kneeL: number; hipR: number; kneeR: number; }` (angles in degrees, side view, hip position in a 200×200 viewBox); `interpolatePose(a: Pose, b: Pose, t: number): Pose`; `poseToSegments(p: Pose): { x1:number; y1:number; x2:number; y2:number; part: string }[]`; `POSES: Record<string /* variationId */, { keyPoses: Pose[]; props: Prop[]; secondsPerCycle: number }>` where `type Prop = 'bench-flat' | 'bench-incline' | 'dumbbell-hands' | 'chair' | 'floor'`; `<Figure variationId: string; playing: boolean; size?: number />`.

- [ ] **Step 1: Failing tests**

```ts
test('interpolate endpoints and midpoint', () => { expect(interpolatePose(A,B,0)).toEqual(A); expect(interpolatePose(A,B,1)).toEqual(B); expect(interpolatePose(A,B,0.5).kneeL).toBeCloseTo((A.kneeL+B.kneeL)/2); });
test('segments stay inside the viewBox for every key pose', () => { for (const {keyPoses} of Object.values(POSES)) keyPoses.forEach(p => poseToSegments(p).forEach(s => [s.x1,s.y1,s.x2,s.y2].forEach(v => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(200); }))); });
test('every variation and warm-up has ≥ 2 key poses', () => Object.keys(VARIATIONS).forEach(id => expect(POSES[id]?.keyPoses.length).toBeGreaterThanOrEqual(2)));
test('Figure renders an svg with a title naming the exercise', () => { render(<Figure variationId="goblet-squat" playing={false}/>); expect(screen.getByTitle(/goblet squat/i)).toBeInTheDocument(); });
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** rig (forward kinematics from hip), poses for every variation, `Figure` animating with `requestAnimationFrame` and eased ping-pong through key poses; colours via CSS variables for light/dark; respects `prefers-reduced-motion` by showing the first and last pose side by side. **Step 4: Run** → PASS. **Step 5: Visual check:** temporary `?gallery` route in `App.tsx` rendering every variation; screenshot with Playwright at deviceScaleFactor 1 and inspect that each pose reads as the named movement with the right prop. **Step 6: Commit** `feat: animated exercise figures`.

---

### Task 7: Player state machine

**Files:** Create `src/domain/player.ts`; Test `tests/domain/player.test.ts`

**Interfaces:**
- Consumes: `Workout`, `VARIATIONS`.
- Produces:
  ```ts
  export type Phase = 'intro' | 'warmup' | 'work' | 'rest' | 'done';
  export interface PlayerState { workout: Workout; phase: Phase; exerciseIndex: number; round: number /* 1-based */; side: 'left'|'right'|null; remaining: number | null /* seconds for timed phases */; paused: boolean; showIntroFor: Set<string>; }
  export type PlayerEvent = { type: 'tick' } | { type: 'setDone' } | { type: 'skip' } | { type: 'pause' } | { type: 'resume' } | { type: 'introDone' };
  export function startPlayer(w: Workout, showIntroFor: Set<string>): PlayerState;
  export function step(s: PlayerState, e: PlayerEvent): PlayerState;
  export function cueFor(prev: PlayerState, next: PlayerState): { beep: boolean; say?: string }; // beep on phase change and at 3,2,1 of timed phases; say "Next: <name>" entering an exercise's first set
  ```
Sequence: warmup (60 s timed) → for each exercise: intro (only if in `showIntroFor`, waits for `introDone`) → work → rest → work … (perSide reps: left then right within one set; perSide timed: two timed holds) → no rest after the final set → done. Rep work waits for `setDone`; timed work counts down on `tick` (1 s). `skip` jumps to the next exercise. `tick` ignored while paused.

- [ ] **Step 1: Failing tests**

```ts
test('starts in warmup with 60 s', () => expect(startPlayer(w,new Set())).toMatchObject({phase:'warmup',remaining:60}));
test('warmup ticks into first work set', () => expect(tickN(startPlayer(w,new Set()),60).phase).toBe('work'));
test('intro shown when requested', () => expect(tickN(startPlayer(w,new Set([w.exercises[0].variationId])),60).phase).toBe('intro'));
test('rep set → rest → next round', () => { let s = toFirstWork(); s = step(s,{type:'setDone'}); expect(s.phase).toBe('rest'); s = tickN(s, w.exercises[0].restSeconds); expect(s).toMatchObject({phase:'work',round:2}); });
test('paused ignores ticks', () => { const s = step(startPlayer(w,new Set()),{type:'pause'}); expect(step(s,{type:'tick'}).remaining).toBe(60); });
test('completing everything reaches done with no trailing rest', () => expect(runToEnd(w).phase).toBe('done'));
test('skip moves to next exercise', () => expect(step(toFirstWork(),{type:'skip'}).exerciseIndex).toBe(1));
test('per-side reps go left then right', () => { const s = toFirstWork(perSideWorkout); expect(s.side).toBe('left'); expect(step(s,{type:'setDone'}).side).toBe('right'); });
test('cue says next exercise name on entering first set', () => expect(cueFor(lastWarmupTick, firstWork).say).toMatch(/^Next: /));
```

- [ ] **Steps 2–5:** run → FAIL, implement, run → PASS, commit `feat: workout player state machine`.

---

### Task 8: Platform helpers (audio, wake lock, install hint)

**Files:** Create `src/platform/audio.ts`, `src/platform/wakeLock.ts`, `src/platform/install.ts`; Test `tests/platform/*.test.ts`

**Interfaces:**
- Produces: `unlockAudio(): void` (create/resume a shared `AudioContext` and speak an empty utterance; must be called from the Start tap), `beep(freq = 880, ms = 120): void`, `speak(text: string, enabled: boolean): void`; `keepAwake(): Promise<() => void>` (Wake Lock API, re-acquire on `visibilitychange`; fallback: muted, `playsinline`, looping tiny inline video element); `shouldShowInstallHint(env: { userAgent: string; standalone: boolean; dismissed: boolean }): boolean` (true only for iPhone/iPad Safari, not standalone, not dismissed).

- [ ] **Step 1: Failing tests**

```ts
test('cues are silent no-ops without speechSynthesis/AudioContext', () => { delete (window as any).speechSynthesis; delete (window as any).AudioContext; expect(() => { unlockAudio(); beep(); speak('Next: plank', true); }).not.toThrow(); });
test('speak does nothing when voice disabled', () => { const spy = mockSpeech(); speak('x', false); expect(spy).not.toHaveBeenCalled(); });
test('keepAwake falls back without wakeLock and release is callable', async () => { const release = await keepAwake(); expect(typeof release).toBe('function'); release(); });
test('install hint only for iOS Safari in browser', () => {
  expect(shouldShowInstallHint({userAgent: IPHONE_SAFARI, standalone:false, dismissed:false})).toBe(true);
  expect(shouldShowInstallHint({userAgent: IPHONE_SAFARI, standalone:true, dismissed:false})).toBe(false);
  expect(shouldShowInstallHint({userAgent: IPHONE_SAFARI, standalone:false, dismissed:true})).toBe(false);
  expect(shouldShowInstallHint({userAgent: DESKTOP_CHROME, standalone:false, dismissed:false})).toBe(false); });
```

- [ ] **Steps 2–5:** run → FAIL, implement, run → PASS, commit `feat: iOS audio, wake lock and install hint`.

---

### Task 9: Screens and app wiring

**Files:** Create `src/ui/App.tsx` (replace placeholder), `Home.tsx`, `Player.tsx`, `Done.tsx`, `History.tsx`, `Settings.tsx`, `styles.css`; Test `tests/ui/app.test.tsx`

**Interfaces:**
- Consumes everything above. `App` owns `AppState` (load on mount, `saveState` on every change, `requestPersistence()` once). On load: `today = localDate(new Date())`; apply `easeAfterGap` using last completed session date (and save). Today's workout = `generateWorkout({ dayType: nextDayType(history), progress, completedSessions, variety: completedSessions })`.
- **Home:** day type title, duration in minutes (`Math.round(estimatedSeconds/60)`), exercise list with targets, one **Start** button, sessions this week; if `isDoneToday` → "Done for today ✓" with "Tomorrow: <Day type>" and no Start. Small links to History and Settings (not before Start). Install hint banner if `shouldShowInstallHint`.
- **Start:** `unlockAudio()`, `keepAwake()`, intros = variations with `introsSeen[id] < 3`.
- **Player:** big `<Figure>`, name, target ("10 reps", "30 s", "each side", "slow: 3 s down"), round "2 / 3", cues during intro, countdown, Done-set / Pause / Skip buttons; 1 s interval dispatches `tick`; plays `cueFor` results.
- **Done:** per exercise three buttons too easy / just right / too hard (optional); Save writes a completed `SessionLog`, calls `recordCompletion` per exercise, increments `introsSeen`, releases wake lock, returns Home. Leaving mid-workout (back/close) writes nothing.
- **Settings:** voice on/off, Export (downloads `ten-minute-strength-YYYY-MM-DD.json`), Import (file input → `importState`; on error show message and keep data).
- **History:** completed sessions newest first: date, day type, exercises.

- [ ] **Step 0: Visual direction (owner asked for strong UI skills).** Invoke `frontend-design:frontend-design` before writing any screen and record the chosen direction (type, colour tokens on `:root` with a dark-mode set, spacing scale, one accent colour for the Start/Done actions) at the top of `styles.css`. Constraints for that pass: thumb-reachable primary action at the bottom of the screen, minimum 44 px tap targets, rep/time numbers readable from about 2 m away (≥ 48 px), the figure as the visual focus of the Player, no decorative clutter, `safe-area-inset` padding for iPhone notches.

- [ ] **Step 1: Failing tests** (fake timers, in-memory storage)

```ts
test('home shows today workout and a single Start', () => { renderApp(); expect(screen.getByRole('heading',{name:/push day/i})).toBeInTheDocument(); expect(screen.getAllByRole('button',{name:/start/i})).toHaveLength(1); });
test('full session saves log and advances rotation', async () => { renderApp(); await completeWorkout(); await user.click(screen.getByRole('button',{name:/save/i})); expect(screen.getByText(/done for today/i)).toBeInTheDocument(); expect(screen.getByText(/tomorrow: pull/i)).toBeInTheDocument(); expect(loadState(mem).history[0].completed).toBe(true); });
test('home shows done state after today\'s session', () => { renderApp(stateWithCompleted(today,'push')); expect(screen.queryByRole('button',{name:/start/i})).toBeNull(); });
test('unfinished workout is not saved', async () => { const {unmount} = renderApp(); await user.click(start()); unmount(); renderApp(); expect(loadState(mem).history).toHaveLength(0); expect(screen.getByRole('heading',{name:/push day/i})).toBeInTheDocument(); });
test('import error keeps existing data', async () => { renderApp(stateWithCompleted('2026-11-01','push')); await importFile('{}'); expect(screen.getByRole('alert')).toHaveTextContent(/couldn.t read/i); expect(loadState(mem).history).toHaveLength(1); });
```

- [ ] **Steps 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Phone check:** `npm run dev`, Playwright `devices['iPhone 13']`: screenshot Home, Player (work + rest), Done; check no horizontal scroll, Start reachable with a thumb, text legible; light and dark. If the UI Design Review plugin is installed, run its `ui-review` on these screenshots and fix the top issues with `ui-polish`; otherwise do the same critique by hand against the Step 0 constraints.
- [ ] **Step 6: Commit** `feat: home, player, done, history and settings screens`.

---

### Task 9b: Clearer figures and how-to guidance (owner request, see spec addendum)

**Files:** Create `src/domain/howto.ts`; Modify `src/animation/poses.ts`, `src/animation/Figure.tsx`, `src/animation/figure.css`, `src/ui/Player.tsx`, `src/ui/styles.css`; Test `tests/domain/howto.test.ts`, `tests/animation/rig.test.ts`, `tests/animation/Figure.test.tsx`, `tests/ui/app.test.tsx`

**Interfaces:**
- Produces: `HOWTO: Record<string, { muscles: string; steps: string[]; mistake: string }>` keyed by variation id; `ExerciseAnimation` gains `highlight: BodyPart[]` (`'torso' | 'upperArm' | 'forearm' | 'thigh' | 'shin'`) and `arrow?: JointName`.

- [ ] **Step 1: Failing tests** — every variation has a HOWTO with 3–4 steps, non-empty muscles and mistake; every animation has ≥ 1 valid highlight part and any arrow names a real joint; Figure renders `[data-highlight]`, `[data-part="footR"]` and, where defined, `[data-arrow]`; in the player, opening "How to do it" shows the steps, and the intro shows "Works:".
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; re-screenshot the gallery and iPhone screens.
- [ ] **Step 5: Commit** `feat: clearer figures and how-to guidance`


### Task 10: PWA, deploy and smoke test

**Files:** Modify `vite.config.ts` (VitePWA), Create `public/icons/*`, `.github/workflows/deploy.yml`, `playwright.config.ts`, `e2e/smoke.spec.ts`; Modify `index.html` (apple meta tags)

**Interfaces:** Consumes the built app.

- [ ] **Step 1:** VitePWA: `registerType: 'autoUpdate'`, precache all build assets, manifest `{ name: '10-Minute Strength', short_name: 'Strength', start_url: '/SS-External/', scope: '/SS-External/', display: 'standalone', background_color, theme_color, icons 192/512 }`. `index.html`: `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, `apple-touch-icon`, `viewport-fit=cover`. Generate simple icons (dumbbell glyph).
- [ ] **Step 2: Failing smoke test** `e2e/smoke.spec.ts` against `vite preview` at `/SS-External/`:

```ts
test('loads, starts and works offline', async ({ page, context }) => {
  await page.goto('/SS-External/'); await expect(page.getByRole('button',{name:/start/i})).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true); await page.reload();
  await expect(page.getByRole('button',{name:/start/i})).toBeVisible();
  await page.getByRole('button',{name:/start/i}).click(); await expect(page.getByText(/warm-up/i)).toBeVisible();
});
```

- [ ] **Step 3:** `npm run build && npm run e2e -- --trace off` → PASS.
- [ ] **Step 4: Workflow** `deploy.yml`: on push to `main` and `workflow_dispatch`; jobs: `npm ci`, `npm test`, `npm run build`, `actions/upload-pages-artifact` (`dist`), `actions/deploy-pages`; permissions `pages: write`, `id-token: write`.
- [ ] **Step 5: Commit** `feat: PWA manifest, offline support and Pages deploy`.
- [ ] **Step 6: Hand-off note for the owner** in `README.md`: enable Pages (Settings → Pages → Source: GitHub Actions; repo must be public or on a paid plan), merge to `main`, open `https://harshaiqab-debug.github.io/SS-External/` in Safari → Share → Add to Home Screen; use Settings → Export now and then.
