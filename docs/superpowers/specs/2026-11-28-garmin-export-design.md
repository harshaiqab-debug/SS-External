# Garmin Export — Design (short)

Date: 2026-11-28 · Status: Approved by owner

**Intent.** Get each finished workout into Garmin Connect as a Strength Training
activity. The owner's Garmin MCP is local to their Mac, and the workout data lives
on their iPhone, so the bridge is a file: the app exports a `.FIT` activity; the
owner AirDrops it to the Mac and uploads it via their Garmin MCP or Garmin
Connect → Import Data.

**Approaches.** (1) Encode with Garmin's official FIT JavaScript SDK
(`@garmin/fitsdk`) — first choice, **changed during build**: its licence (§2c)
forbids distributing or publishing the SDK, and the app is a public website
whose bundle would contain it. (2) **Small in-app FIT writer built from the
published protocol (which the licence allows "in any software created by
Licensee"), with Garmin's SDK Decoder used only in tests to independently
verify every file** — chosen. (3) TCX/GPX — rejected: no strength sets in
Garmin. (4) Direct upload from the app/cloud — not possible (no API access;
the MCP is local).

**Design.**
- Button **Export to Garmin** on the Done screen and on each workout in the
  Dashboard list.
- iPhone: share the file through the Share sheet (`navigator.share({ files })`)
  → AirDrop / Save to Files. Elsewhere: normal download.
- File name `strength-YYYY-MM-DD-<daytype>.fit`.
- FIT content: `file_id` (type activity), `event` timer start/stop, `set`
  messages per performed set (exercise category/name mapped from each
  variation, repetitions or duration, weight 7.5 kg when dumbbells are used,
  active sets followed by rest sets), `lap`, `session` (sport training,
  sub-sport strength_training, total elapsed/timer time, total calories),
  `activity`.
- Timing: start = log `startedAt`; total = `durationSeconds` (old logs 600 s);
  per-set times are spread proportionally from each set's estimated work time
  across the total, because exact per-set times aren't recorded.

**Non-goals.** Automatic upload, heart rate, reading data back from Garmin.

**Calls made by Claude.** In-app FIT writer instead of shipping Garmin's SDK
(licence); exact Garmin exercise names where one exists (split squat and
step-up send the lunge category only); set times spread from estimates, with
sets stretched at most 1.5× and spare time going to rests; skipped exercises
omitted; extra rounds included as normal sets; per-side reps recorded as the
total of both sides.
