# Overall progress

**Why.** The owner wants one place that answers "how is my health progressing?": workouts, strength, muscles,
food, weight, BMI and everything the Garmin watch measures, with an overall health score.

**What.** A score card on the Dashboard and a page behind it.

- Score: the last 7 days, 0 to 100. The average of four areas, each the average of its parts.
  - Training: days trained, muscles with 4 or more sets (from day 7), active minutes against 150.
  - Food: logged days near the calorie target (75 to 110%, so eating far too little doesn't count as good), protein.
  - Recovery: Garmin's sleep score, stress (25 or less is full points, 75 is none), highest Body Battery.
  - Body: BMI (10 points off per unit outside 18.5 to 25), fitness age (75 points at the real age, 2.5 a year).
- An area without data is left out, and the card says so. With fewer than two areas there is no score.
- The score's history starts after the first full week; earlier days jump too much to compare.
- Muscle growth can't be measured, so the page shows what it needs: sets, harder exercises, protein.

**Data path.** The Mac helper reads each day's summary and sleep, VO2 max and fitness age, and sends them to the
inbox under `/health`, apart from `/days`. The app keeps them with the Garmin link, not in the backup.

**Approaches.** A separate web page was ruled out: workouts and weight are only on the phone. Garmin's numbers go
through the existing helper, because the phone can't reach Garmin itself.

**Not included.** Body measurements, body fat, and a rating of VO2 max by age.
