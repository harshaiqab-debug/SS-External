# Same data on iPhone and Mac

**Why:** HVS opens the app on a MacBook and finds it empty, because everything lives in the iPhone's browser storage.

**Goal:** workouts, weigh-ins, meals, progress and targets are the same on every device connected to the private inbox.
Garmin numbers already come from the inbox. **Above all: the iPhone's data is never lost or replaced by an older copy.**

**Not included:** exercise evaluation results, the spoken cues setting, and the food code (each device keeps its own).

## Approaches
1. *Newest whole copy wins.* Simple, but an old Mac copy saved later would wipe the iPhone's workouts. Rejected.
2. *Compare with the last common copy.* Treats something missing as deleted, which is unsafe with Cloudflare KV, where a read can be a minute old. Rejected.
3. *Merge record by record* (chosen). Each record has a time, and only an explicit deletion removes one.

## Rules (`src/domain/devices.ts`)
- One document in the inbox: `{ units: { key: { t, v } } }`. No `v` means deleted.
- Missing is never deleted. A lost write heals, because each device sends again whatever the inbox lacks.
- Data from before the first sync gets time 2 on a phone and 1 elsewhere, so in a conflict the iPhone wins.
- Levels (progress) follow the later finished workout, then the later change. A Mac that eased its stale levels after a gap can't override the iPhone.
- An imported backup counts as old data: it adds what is missing and replaces nothing newer.
- Times and deletions are kept inside the app's state (`sync`), so they are saved together with the data. Backups leave them out.
- Nothing is taken in while a workout or its summary is open.

## Garmin
A workout that arrives from another device is marked as already sent, so only the device that recorded it sends it.
The inbox and the Mac helper also recognise a workout by its id.

## Privacy
The copy is plain data in HVS's own Cloudflare account, opened by the same setup code. Cloudflare could technically read it.
