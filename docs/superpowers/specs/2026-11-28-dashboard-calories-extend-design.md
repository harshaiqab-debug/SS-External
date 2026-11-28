# Dashboard, Calories and Extend — Design

Date: 2026-11-28
Status: Draft for approval
Builds on: `2026-11-28-ten-minute-strength-design.md` (the live app)

## Intent and the why

The owner now uses the app daily and wants to **see what they've done**:
right after each workout, across the week, and across the month, with an
**estimated calorie burn**. They also want an **Extend** option for days with
5 spare minutes. Garmin export (FIT file) is the next project and is out of
scope here, but the data captured here (actual duration, calories, sets) is what
that export will use.

## Goals

1. **Post-workout summary** on the Done screen: actual minutes, estimated kcal,
   sets completed, and any exercise that moved up a level for next time.
2. **History → Week tab**: Monday–Sunday strip showing done/missed/upcoming
   days (done days coloured by day type), totals (workouts, minutes, kcal),
   comparison with the previous week, and that week's workouts listed. Arrows
   to move between weeks.
3. **History → Month tab**: calendar grid with done days coloured by day type,
   totals (workouts, minutes, kcal), best streak in the month, and per-exercise
   progress for the month (level at first workout of the month → level at last).
   Arrows to move between months.
4. **Calories**: estimate per workout from body weight and actual duration;
   body weight is a Settings field (kg), default 75 kg until set.
5. **Extend +5 min**, offered in two places:
   - **Home**: a `+5 min` toggle next to the duration. On → the plan shows
     the extended workout (~15 min) before Start.
   - **End of workout**: after the last set, if the session wasn't already
     extended, ask "Got 5 more minutes?" with **Keep going** / **Finish**.

6. **New colour theme across the whole app**, owner-specified as a 60/30/10
   split, matched to the owner's sample dashboard (frosted cards on blue):
   - **60% cornflower denim**: background gradient `#7395DA → #5E7FC6 → #4A68B0`,
     frosted cards `rgba(255,255,255,.20)` with a `rgba(255,255,255,.28)`
     border, and deep denim `#1F2B4D` for one emphasis card.
   - **30% carob brown**: text and numbers `#33241B`, secondary text `#4C4A66`,
     bars and figure `#5A3E2B`.
   - **10% pineapple flash** `#F6D125`: primary buttons, today/current
     markers, gauges, rings, levels moved up, and working-muscle highlights.
   - Typeface: **Manrope** (heavy, rounded grotesk like the sample) replaces
     Barlow everywhere. Big numbers have a small unit beside them (e.g. "52 min").
   - The dashboard follows the approved mockup:
     `assets/2026-11-28-dashboard-mockup.png` (source `…-mockup.html`).
   - Body text must reach a 4.5:1 contrast ratio and big numbers 3:1 on the cards.
     The workout player's rep/timer numbers stay ≥ 72 px.
   - Dark mode: deeper denim background, cards stay frosted, text switches to
     near-white, and pineapple stays the same.

## Non-goals

- Garmin/FIT export, MCP server, cloud sync (separate projects).
- Heart-rate–based calories, food tracking, weight tracking over time.
- Charting libraries.

## Anti-goals

- A session ever estimated over **15 minutes** (900 s), extended or not.
- Extra rounds double-counting progression (stepping an exercise up twice in
  one session).
- Calories presented as precise; always shown as an estimate ("≈").
- Changing body weight rewriting past workouts' calories.
- Adding a decision before the workout for people who don't want one: the
  `+5 min` toggle is off by default and Start still works with one tap.

## Constraints

- Everything stays on-device (localStorage); works offline.
- The new theme (goal 6) replaces the chalk/slate/plate-yellow look; charts are
  hand-drawn SVG/CSS, legible in light and dark.
- Existing saved data must keep working (new log fields optional).

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **Compute dashboards on-device from history; store duration + kcal per log; hand-drawn charts** | No new dependencies, offline, matches design; small amount of date maths to write and test | **Chosen** |
| Chart library (e.g. Recharts) | Faster charts, but adds bundle size and a second visual language for a handful of simple shapes | Rejected |
| Server-side history | Enables other apps, but needs backend + login; that's the later MCP/sync project | Rejected for now |

Extend placement: owner chose **both** (Home toggle and end-of-workout prompt).

## The design

### Data additions (all optional, old logs still valid)

`SessionLog` gains:
- `durationSeconds` — wall-clock time from Start to the last set ending.
- `kcal` — estimate fixed at finish time.
- `extended` — true if Extend was used (either place).

`PlannedExercise` and `SessionExerciseLog` gain optional `extra: true` for
**extra-round** entries (see Extend content). `Settings` gains optional
`weightKg`.

Extra-round entries count toward minutes, kcal and the "sets" total, but get
no feedback row on the Done screen and are ignored for progression and
month progress. Done-screen feedback is keyed by exercise position, not
ladder id.

Old logs without `durationSeconds` count as **10 minutes** (the beginner
sessions were ~10 min) and their kcal is computed on the fly with the
current weight.

### Calories

`kcal = MET × weightKg × hours`, with **MET 3.5** (Compendium of Physical
Activities, resistance training, light–moderate effort), rounded to the nearest
whole number. 10 min at 75 kg ≈ 44 kcal. Shown as "≈ 44 kcal".

### Extend content (owner approved the rule)

Adds **up to about 300 s**, never taking the session above **900 s**. It adds
whatever fits; Extend is offered (Home toggle enabled, end prompt shown) only if
at least **120 s** fits. Content, in order, until the room is used:
1. The day's **alternate exercises**: ladders in that day's slots that aren't
   already in the workout (in practice the interchangeable partner, e.g. incline
   dumbbell press on a dumbbell-bench-press day, hammer curl on a curl day,
   dead bug on a bird-dog day), at the owner's current level, 2 rounds.
2. Then **one extra round** of the day's first two exercises, as
   `extra: true` entries. (Leg day has no alternates, so it always gets extra
   rounds.)

Extended exercises count for the dashboard and calories. New-slot exercises
progress normally. **Extra-round entries never change progression** (prevents
double step-ups).

At the end prompt, **Keep going** continues the same session (the extension is
appended to the player, rest first, then the new exercises); **Finish** goes to
the Done screen. The prompt appears only when the session wasn't extended and
an extension fits under 900 s.

### Done screen (post-workout dashboard)

```
Workout done
Push day, finished and saved

  11 min     ≈ 48 kcal     8 sets
  ───────────────────────────────
  Moved up for next time:
  Incline push-up → 10 reps

  How did each move feel? (optional)
  ...
              [ Save ]
```

"Moved up" compares progress before vs after this session. It updates live if a
feedback tap changes it.

### Dashboard: Week | Month tabs (replaces History)

Cards, as in the mockup: this week's day tiles, calories gauge, streak
(deep-denim card with rings), minutes per day (bars, today in pineapple),
change vs last week, and "moved up" ladder bars. The per-workout list stays
underneath. The Home link reads "Dashboard".


Week (Monday start):
```
[ Week | Month ]        ‹ 24–30 Nov ›
 M  T  W  T  F  S  S
 ●  ●  ○  ●  ●  ·  ·      ● done (day-type colour)  ○ missed  · upcoming
```
A day is **missed** if it is in the past, has no completed workout, and is on
or after the first workout ever logged (the plan is daily training). Today
without a workout yet is shown as upcoming, not missed.
```
 5 workouts   52 min   ≈ 240 kcal
 1 more than last week
 ── that week's workouts (existing list style) ──
```

Month:
```
[ Week | Month ]        ‹ November 2026 ›
 calendar grid, Monday first; done days filled in day-type colour, today outlined
 18 workouts   190 min   ≈ 880 kcal   best streak 6 days
 Progress this month
  Push-up        Incline push-up 8 → Push-up 6
  Goblet squat   Bodyweight squat 10 → Goblet squat 8
```

Day-type colours (from the mockup): push = pineapple, pull = white,
legs = carob `#5A3E2B`, core = deep denim `#1F2B4D`; missed = hatched outline. A legend is shown once under the strip/grid. The tab and arrows
are buttons with 48 px targets. Default view: Week, current week.

### Settings

New "Body weight" number field (kg, 30–250, step 0.5) with a one-line note:
"Used only to estimate calories."

## Decided by the owner

- Colour theme 60/30/10: cornflower denim / carob brown / pineapple flash, in
  the style of their sample dashboard; approved the dashboard mockup.
- A dashboard after each workout, plus week and month views.
- Estimated calories.
- Extend in both places (Home toggle and end prompt), about +5 min.
- Garmin export next, via a FIT file their local Garmin MCP (or Garmin Connect
  import) can take.

## Calls made by Claude (owner can override)

- MET 3.5; default weight 75 kg; kcal fixed per workout at finish.
- Weeks start Monday.
- Extend content rule (the day's alternate exercises first, then one extra
  round of the first two); adds whatever fits under 900 s; offered only if
  ≥ 120 s fits.
- "Missed" = past day with no workout, on or after the first logged workout.
- Extra rounds are logged with `extra`, count for time/kcal/sets, get no
  feedback row.
- Old logs count as 10 minutes.
- Extra rounds don't affect progression.
- End prompt only if not already extended and it fits under 900 s.
- No chart library.

## Left to the builder

- Exact day-type colours (contrast-checked), chart drawing details, copy for
  empty weeks/months, and the component split.
