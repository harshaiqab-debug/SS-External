# Garmin Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Export any logged workout as a Garmin Strength Training `.FIT` file via the iPhone Share sheet (download elsewhere).
**Architecture:** A small in-app FIT writer (`src/domain/fit.ts`, no Garmin code shipped); Garmin's `@garmin/fitsdk` is a **devDependency used only in tests** to decode and verify output (licence §2c forbids redistributing the SDK). UI helper `src/platform/share.ts`.
**Spec:** `docs/superpowers/specs/2026-11-28-garmin-export-design.md`

## Global Constraints
- FIT: protocol 2.0 header (14 bytes, ".FIT", CRC), little-endian, CRC-16 per FIT spec; FIT epoch = Unix − 631065600 s.
- Messages: file_id(0) type 4/manufacturer 255; event(21) timer start/stop_all; set(225) duration(ms), repetitions, weight(×16, 7.5 kg when dumbbells), set_type 1 active / 0 rest, start_time, category; lap(19); session(18) sport 10, sub_sport 20, total_elapsed/timer_time (ms), total_calories; activity(34) num_sessions 1, event 26, event_type 1.
- Total duration = `logSeconds(log)`; kcal = `logKcal(log, weight)`; set times spread proportionally to estimated work/rest.
- Skipped exercises (setsDone 0) omitted; extra rounds included.

## Review Focus
1. Old logs without duration → 600 s, still valid file. → test `old log exports 10 minutes`.
2. A workout with every exercise skipped → valid file with no set messages. → test `all-skipped workout is still a valid file`.
3. Per-side exercises → reps per side recorded once per side? → recorded as one set with reps per side ×2. → test `per-side sets double the reps`.
4. Unknown ladder in history → skipped, no crash. → test `unknown ladder is skipped`.
5. Share sheet unavailable / cancelled → falls back to download, no error shown on cancel. → test in Task 2.

### Task 1: FIT writer + workout → FIT
**Produces:** `encodeWorkoutFit(log: SessionLog, opts?: { weightKg?: number }): Uint8Array`, `fitFileName(log): string`, `GARMIN_CATEGORY: Record<string, number>` (variation id → exercise_category).
- [ ] Failing tests `tests/domain/fit.test.ts` (decode with `@garmin/fitsdk` Decoder): integrity OK; session sport `training`, subSport `strengthTraining`, totalElapsedTime = duration, totalCalories = kcal, startTime = startedAt; active set count = Σ setsDone of exported exercises; reps and 7.5 kg weight on dumbbell moves, no weight on bodyweight; category names (`pushUp`, `squat`, `row`, `curl`, `plank`); plus Review Focus 1–4; file name.
- [ ] Implement; PASS; commit `feat: Garmin FIT export encoder`.

### Task 2: Export buttons
**Produces:** `shareOrDownload(bytes: Uint8Array, fileName: string): Promise<'shared' | 'downloaded' | 'cancelled'>` in `src/platform/share.ts`.
- [ ] Failing tests: uses `navigator.share` with a File when `canShare({files})`; AbortError → 'cancelled'; no share → anchor download. UI: Done screen and each Dashboard workout have "Export to Garmin"; clicking calls share with a `.fit` file named per `fitFileName`.
- [ ] Implement; PASS; screenshots; commit `feat: Export to Garmin buttons`.
