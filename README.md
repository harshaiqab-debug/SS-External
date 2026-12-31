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
4. **Back up now and then.** Your workouts are stored only on the phone, and
   iPhone can clear website data. Use **Settings → Export backup**, and
   **Import backup** to restore.

## Exercise evaluation (beta)

Open **Exercise evaluation** at the bottom of Home, pick an exercise, and choose or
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
