# Garmin Export — Design (short)

Date: 2026-11-28 · Status: Approved by owner

**Intent.** Get each finished workout into Garmin Connect as a Strength Training
activity. The owner's Garmin MCP is local to their Mac, and the workout data lives
on their iPhone, so the bridge is a file: the app exports a `.FIT` activity; the
owner AirDrops it to the Mac and uploads it via their Garmin MCP or Garmin
Connect → Import Data.

**Approaches.** (1) **Garmin's official FIT JavaScript SDK (`@garmin/fitsdk`)
to encode, and its Decoder to verify in tests** — chosen: correct by
construction, verifiable here. (2) Hand-written FIT encoder — rejected: more
code to get wrong, no independent check. (3) TCX/GPX — rejected: no strength
sets in Garmin. (4) Direct upload to Garmin from the app/cloud — not possible
(no API access; MCP is local).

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

**Calls made by Claude.** The exercise-to-Garmin mapping; spreading set times
proportionally; export of skipped exercises omitted; extra rounds included as
normal sets.
