# 10-Minute Strength

A phone web app that gives you one guided strength workout a day, about 10
minutes long, for a home gym with an adjustable bench, two 7.5 kg dumbbells, a
chair and a carpet. Open it, press **Start workout**, and follow the animated
figure. It picks the exercises, explains each move, and makes things a little
harder as you get stronger.

- Design: `docs/superpowers/specs/2026-11-28-ten-minute-strength-design.md`
- Build plan: `docs/superpowers/plans/2026-11-28-ten-minute-strength.md`

## Put it on your iPhone

1. **Turn on GitHub Pages (once).** In the repository on GitHub, go to
   **Settings → Pages** and set **Source** to **GitHub Actions**. Pages needs the
   repository to be public, or a paid GitHub plan for a private one.
2. **Publish.** Merge this work into `main`. The *Deploy to GitHub Pages*
   workflow runs the tests, builds the app and publishes it. You can also run
   it by hand from the **Actions** tab.
3. **Install.** On your iPhone, open
   `https://harshaiqab-debug.github.io/SS-External/` in **Safari**, tap
   **Share**, then **Add to Home Screen**. It now opens full screen and works
   without signal in the gym.
4. **Back up now and then.** Without a setup code, your workouts are stored only on the phone, and
   iPhone can clear website data. Use **Settings → Export backup**, and
   **Import backup** to restore.

## Exercise evaluation (beta)

Open **Exercise evaluation** at the bottom of **Workout**, pick an exercise, and choose or
film a clip from the side. It finds each rep, scores it out of 100 and shows
what to fix, with the coaching drawn on your own video. It covers the push-up,
bent-over row, goblet squat, dumbbell Romanian deadlift and plank.

- It never changes workouts, progress or backups. It has its own storage key.
- Videos stay on the phone. The body tracking (about 21 MB) downloads the first
  time a clip is checked, then works offline.
- The code is in `src/evaluation`; the limits for each check are in
  `src/evaluation/exercises.ts`.
- Tracking is Google's MediaPipe Pose Landmarker (Apache 2.0). Keep
  `@mediapipe/tasks-vision` pinned at 0.10.35: 1.5.0 reports usage to Google.

## Overall progress

The Dashboard shows a health score, and **See all my progress** opens the page
behind it: weight, BMI, strength, sets per muscle, a week-by-week table, and what
the Garmin watch measures (VO2 max, fitness age, heart rate, sleep, stress, Body
Battery and more, sent by the helper on the Mac).

- The score looks at the last 7 days. It is the average of four areas (training,
  food, recovery, body), and areas without data are left out. The app shows every
  part of it. The rules are in `src/domain/overall.ts`.
- It is the app's own sum, not a medical score. The app can't measure muscle
  growth, so it shows the sets, harder exercises and protein that growth needs.
- BMI needs a height, from **Food → Food setup**.

## Finished workouts to Garmin

After a workout the app sends it to a private inbox (a small Cloudflare Worker),
and a helper on the Mac fills the exercises into the strength session the watch
recorded. If the watch has synced and recorded no session, the helper uploads the
workout as a new one, with the watch's all-day heart rate (one value every 2
minutes). Without any sign of the watch, it does so after three hours.
**Export to Garmin** still works as a backup.

To get the exact exercises into Strava too, wear the watch but don't start a
strength session on it: Garmin passes a session from the watch to Strava at once,
with the watch's guesses, and never sends corrections.

- Set up or update on the Mac: `garmin-sync/setup.sh`, then paste the code it
  shows into **Settings → Garmin** in the app. `setup.sh signin` signs in to
  Garmin again, and `setup.sh remove` takes the helper off the Mac.
- The Garmin sign-in and the inbox code are stored on the Mac, in
  `~/Library/Application Support/strength-garmin`, and never in this repository.
- Garmin has no official way to add workouts, so this uses the unofficial
  `garminconnect` library and can stop working when Garmin changes something.
- Helper tests: `python -m unittest discover garmin-sync/helper` (needs
  `pip install garminconnect`).

## The same data on iPhone and Mac

Every device that has the setup code pasted in **Settings** shows the same workouts,
weigh-ins, meals, levels and targets. They pass through the same private inbox.

- To add a device: run `garmin-sync/setup.sh code` on the Mac, which copies the
  code, then open the app on that device and paste it in **Settings**.
- Records are merged one by one. Something missing on one device is never deleted on
  the others, and levels follow the latest workout. The rules are in
  `src/domain/devices.ts`.
- The copy is kept in your own Cloudflare account until it is replaced. Anyone with
  the setup code can open it, so treat the code like a password.
- Evaluation results and the spoken cues setting stay on each device. Turn sharing
  off for one device in **Settings**.

## Food

The **Food** section shows calories and protein for the day against a target,
and vitamins and minerals for the week. Meals come from a chat with Claude:
say what you ate or send a photo, and Claude saves its estimate through a
private connector (a small Cloudflare Worker). The app collects it from there.
Meals can also be typed in and corrected in the app.

- Set up or update on the Mac: `food-sync/setup.sh`. It walks through adding the
  connector to Claude, then gives a code to paste into **Food → Food setup**.
  `setup.sh newcode` replaces the code; the connector then has to be added again.
- The connector's address and the code open the food log, so treat them like a
  password. They are stored in `~/Library/Application Support/strength-food` on
  the Mac, and never in this repository.
- Calories burned by moving come on top of the target: what the watch counted
  (sent by the Garmin helper about every 5 minutes while the Mac is awake), plus
  workouts from the app that the watch hasn't sent yet.
- After changes here or in `garmin-sync`: `food-sync/setup.sh update` and
  `garmin-sync/setup.sh update`.
- All nutrition numbers are estimates. Targets are for adults only.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173/SS-External/
npm test           # unit and screen tests (Vitest)
npm run build
npm run e2e -- --trace off   # offline/installability smoke test (Playwright), after a build
```

Domain logic (exercise library, rotation, progression, workout generator,
player) lives in `src/domain` with no browser dependencies. The animated figure
is an SVG rig in `src/animation`: body shapes are in `anatomy.ts`, and each
exercise is a few key poses in `poses.ts`. The muscles it lights up are listed in
`src/domain/muscles.ts`, and the how-to text is in `src/domain/howto.ts`.
