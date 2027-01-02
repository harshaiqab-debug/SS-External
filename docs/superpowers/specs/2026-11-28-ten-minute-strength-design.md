# 10-Minute Strength — Design

Date: 2026-11-28
Status: Approved by owner (2026-11-28)

## Intent and the why

A personal phone app that gives the owner one short strength workout a day
(usually 10 minutes, never more than 15) using only the equipment in their
home gym, with an animation for every exercise and a simple log of what's
been done.

**The why, in the owner's words:** "I keep skipping workouts because I don't
know what to do." The core problem is decision friction, not motivation or
data. Every design choice should remove a decision from the moment between
"I'm in the gym" and "I'm exercising."

The owner is a **beginner** ("not done much training before"). Start light
and simple; increase difficulty gradually.

## Goals

1. **Zero decisions to start.** Open the app → today's workout is already
   chosen → one Start button → guided, one exercise at a time, auto-advancing.
2. **See how to do each move.** Every exercise has a looping animation plus
   2–3 short form cues.
3. **10 minutes, 15 max.** Session length is a hard constraint on the
   generator, including rests and transitions.
4. **Gradual, automatic progression** suitable for a beginner, without
   increasing weight (dumbbells are fixed).
5. **Effortless logging.** Finishing a session logs it. Optional one-tap
   feedback per exercise: "too easy" / "just right" / "too hard".
6. **Works offline in the gym** on a phone, installable to the home screen.

## Non-goals

- No routine builder, exercise picker, or plan customisation in v1 (that
  re-introduces the decision the app exists to remove).
- No accounts, cloud sync, social features, or multi-user support.
- No Apple Health / Google Fit integration.
- No nutrition, cardio, weight-tracking, or calorie features.
- No music playback (the owner has a music station; the app should coexist
  with it).

## Anti-goals (would be a failure even if it "works")

- Opening the app presents choices before the workout can start.
- A session regularly runs past 15 minutes.
- Coming back after missed days produces a session that feels harder.
- Logging takes more than a tap or two.
- A beginner is given a move they can't safely do in week 1.

## Constraints

**Equipment (exactly this, nothing else):**
- Adjustable bench — flat, incline, (and usable for decline push-ups / feet-up
  work)
- Two dumbbells, **fixed at 7.5 kg each**
- A chair (fallback for bench-based moves such as dips and step-ups)
- A large carpet for floor work
- A music station (the app's audio should be short cues, not music)

**User:** beginner, no injuries reported (assume none). Training **daily**.

**Platform:** **iPhone** (Safari, installed to the home screen), used in the
gym, often offline. Single user, data stays on the device.

**Hosting:** **GitHub Pages** from the `harshaiqab-debug/SS-External` repo,
deployed by a GitHub Actions workflow. Pages serves under a sub-path
(`/SS-External/`), so the build's base path, manifest `start_url`/`scope`
and service worker scope must match it. Pages on a private repo needs a paid
GitHub plan; if the repo is private and Pages is unavailable, the owner must
make it public (owner's decision at deploy time). "Done" = a working Pages
URL the owner can open on their iPhone and add to the home screen.

**Music:** plays from the separate music station, not the phone, so the app's
beeps and spoken cues won't interrupt it.

**iOS specifics the build must handle:**
- Keep the screen awake during a session via the Screen Wake Lock API, with a
  fallback (e.g. a muted looping inline video) where it isn't supported.
- iOS has no install prompt: show a one-time "Share → Add to Home Screen"
  guide when running in Safari but not standalone.
- Audio/speech must be unlocked by the Start tap (iOS blocks audio until a
  user gesture); spoken cues via `speechSynthesis`, with beeps as a fallback.
- iOS may evict on-device storage, so **JSON export/import is required in
  v1**, and the app should request persistent storage where available.

## Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| App type | **Installable web app (PWA)** | Runs on any phone, offline, no store, no Mac/Xcode needed, buildable and testable from a cloud session. No Health integration; voice cues somewhat limited on iOS. | **Chosen** |
| | Native iPhone app (Swift) | Most polished, Health integration. Needs Xcode on the owner's Mac and a paid developer account (or weekly re-signing). Too much overhead for a personal app. | Rejected |
| Animations | **Own animated figures in code** (SVG figure tweening between key poses) | Free, offline, consistent style, can show the bench and dumbbells. Simpler than real video; each exercise is authored by hand (~25 is manageable). | **Chosen** |
| | Licensed exercise GIF/video library | More realistic. Usually paid/licence-restricted, needs internet, rarely matches this exact equipment. | Rejected |

The owner approved the recommendation: **PWA + own animated figures.**

## The design

### Main flow

```
Home ──► Start ──► [Exercise intro*] ──► Work ──► Rest ──► … ──► Done
                     * first few times only
```

**Home screen** — today's workout already generated:

```
┌─────────────────────────┐
│  Today · Push day       │
│  10 min · 5 exercises   │
│                         │
│  Incline push-ups  2×8  │
│  DB floor/bench press   │
│  ...                    │
│                         │
│      [   START   ]      │
│                         │
│  4 sessions this week   │
└─────────────────────────┘
```

**Workout player** — one exercise at a time, full screen: large looping
animation, exercise name, reps or countdown, set counter, form cues, Pause /
Skip. Auto-advances to rest, then to the next set or exercise. Short
audio beeps (and optional spoken "Next: goblet squat") between exercises,
plus a 3-2-1 countdown on timed holds, so the owner needn't look at the phone.
Screen should stay awake during a session.

**Rep-based sets:** the owner taps "Done" when the set is finished (the app
can't count reps). Timed sets (planks, holds) count down automatically.

**Done screen** — session automatically logged. Optional per-exercise
"too easy / just right / too hard" taps. Then back to Home.

**History** — a simple list/calendar of completed sessions. Read-only.

### Workout generation

- **Rotation:** Push → Pull → Legs → Core-and-full-body, repeating. Daily
  training is fine because each muscle group gets rest between its sessions.
  The next day in the rotation is always the one after the last *completed*
  session (skipped days don't advance or punish).
- **Session shape (default ~10 min):** 1 short warm-up move (~1 min), then
  4–5 exercises, 2 rounds in the beginner phase rising to 3, with rests.
  The generator computes estimated duration (work + rest + transitions) and
  must keep it ≤ 15 minutes, targeting ~10.
- **Variety:** within a day type, rotate between equivalent exercises so the
  same day isn't identical every week.

### Progression (fixed 7.5 kg, so no adding weight)

Each exercise belongs to a **progression ladder** of variations, and each
variation has a rep/time range. The app moves along these levers, one at a
time:

1. More reps (e.g. 8 → 10 → 12) or longer holds
2. More rounds (2 → 3)
3. Slower tempo (e.g. 3-second lowering)
4. Harder variation (e.g. incline push-up → push-up → decline push-up;
   squat → goblet squat → split squat → bench-supported split squat)
5. Single-side versions where applicable

**Rules:**
- Step up an exercise only after it has been completed 2–3 times with no
  "too hard".
- "Too hard" steps that exercise back one notch.
- "Too easy" can step up immediately.
- **Returning after a gap:** if more than ~5 days since last session, resume
  one step easier on each exercise; never harder.

### Beginner phase (first ~2 weeks)

- Only the easiest variations (incline push-ups, bodyweight squats, glute
  bridges, bent-over rows, short planks, etc.).
- 2 rounds, ~8 reps, longer rests.
- Each new exercise is preceded by its animation and 2–3 form cues the first
  few times it appears.

### Exercise library (starting set, ~20–25)

Proposed — the builder may adjust, keeping to the equipment list:

- **Push:** incline push-up, push-up, decline push-up, DB flat bench press,
  DB incline press, DB shoulder press (seated on bench), bench/chair dips
- **Pull:** bent-over DB row, one-arm DB row (bench),
  seated reverse fly, DB bicep curl, DB hammer curl
- **Legs:** bodyweight squat, goblet squat, split squat, rear-foot-elevated
  split squat, step-up (bench/chair), glute bridge, single-leg glute bridge,
  DB Romanian deadlift
- **Core:** plank, side plank, dead bug, bird dog, Russian twist, lying toe tap,
  reverse crunch, slow mountain climber (hands on the bench), suitcase march
  (one dumbbell). All but the last two on the carpet. No sit-ups or crunches that
  lift the head: they strain the neck.
- **Warm-up:** arm circles, bodyweight squats, cat-cow, march in place (or
  similar)

Each exercise record holds: id, name, day type(s), equipment used, ladder
position, rep or time target, per-side flag, 2–3 form cues, and animation
key-poses.

### Animations

- A single reusable SVG stick/figure rig (head, torso, upper/lower arms and
  legs) defined by joint angles.
- Each exercise is 2–4 key poses (e.g. top/bottom), tweened in a loop at a
  calm tempo.
- Props drawn in the same style: bench (flat/incline), dumbbells, chair,
  floor line.
- Side-on view by default; legible at phone size; works in light and dark.

### Data

All on-device (IndexedDB or localStorage), no backend:
- Settings (target session length, voice cues on/off)
- Per-exercise progression state
- Session history (date, day type, exercises, sets done, feedback)

Export/import of all data as a JSON file is part of v1 (see iOS specifics).

## Decided by the owner

- What it's for: daily ~10-minute strength sessions that remove the "what do
  I do?" decision.
- Equipment: adjustable incline bench, 2 × 7.5 kg dumbbells, chair, carpet.
- Beginner; start light and simple, increase gradually.
- Animations for each exercise; tracking of what was done.
- PWA + own animated figures.
- iPhone; hosted on GitHub Pages; music plays from a separate music station.

## Calls made by Claude (owner can override)

- Push / Pull / Legs / Core rotation; daily sessions.
- Progression via reps → rounds → tempo → harder variation.
- Missed days never make the next session harder.
- One-tap feedback instead of detailed logging; no weight logging (fixed).
- Short audio/voice cues to coexist with the owner's music.
- No customisation, accounts, or Health integration in v1.

## Left to the builder

- Frontend framework, build tooling, and test setup.
- Storage choice (IndexedDB vs localStorage).
- Exact animation rig implementation and tween approach.
- Exact exercise list within the equipment constraint, cue wording, rep
  ranges, and rest durations, provided session length and beginner rules hold.
- Visual design and styling.

## Addendum (2026-11-28, owner request during build)

1. **Clearer, more detailed figures.** Replace the thin stick figure with a solid
   figure: thick tapered limbs, chest, head with a facing dot, hands and feet,
   a floor shadow, and padded equipment. Highlight the working muscles in a
   separate colour and draw a two-way arrow showing the direction of the main
   movement. Must stay legible as a 64 px thumbnail.
2. **How to do each exercise.** Every exercise gets 3–4 numbered steps, the
   muscles it works, and one common mistake. Shown in full before a new move,
   and available during any set behind a "How to do it" control.
