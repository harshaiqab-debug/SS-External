"""python -m unittest discover garmin-sync/helper   (needs garminconnect installed)"""

import base64
import struct
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

from garminconnect import GarminConnectAuthenticationError, GarminConnectConnectionError

import garmin_sync as g

# December 31: the watch was started 11 minutes after the app
START = 1798715437
WORKOUT = {
    "v": 1, "id": "w1", "startedAt": START * 1000, "durationSeconds": 1354, "fit": base64.b64encode(b"fit").decode(),
    "sets": [{"category": "SQUAT", "name": "AIR_SQUAT", "reps": 8, "seconds": 24}] * 5
    + [{"category": "DEADLIFT", "name": "ROMANIAN_DEADLIFT", "reps": 8, "weightKg": 7.5, "seconds": 24}] * 5,
}
WATCH = {"activityId": 7, "activityType": {"typeKey": "strength_training"}, "startTimeGMT": "2026-12-31 11:21:52", "duration": 750.34}
GUESS = [{"setType": "ACTIVE", "exercises": [{"category": "UNKNOWN", "probability": 99.6}]}]


APP_FIT = (Path(__file__).parent / "test_workout.fit").read_bytes()  # written by the app's src/domain/fit.ts


def http_error(status):
    err = GarminConnectConnectionError("boom")
    err.response = SimpleNamespace(status_code=status)
    return err


class FakeInbox:
    def __init__(self, *workouts):
        self.items = {w["id"]: w for w in workouts}
        self.told, self.days, self.healths = [], [], []

    def workouts(self):
        return list(self.items.values())

    def put_days(self, days):
        self.days.append(days)

    def put_health(self, health):
        self.healths.append(health)

    def put_status(self, wid, state, note):
        self.told.append((wid, state, note))
        if state != "waiting":
            self.items.pop(wid, None)


class FakeGarmin:
    def __init__(self, *activities, sets=GUESS, errors=()):
        self.activities, self.sets, self.errors = list(activities), sets, list(errors)
        self.written, self.uploads = [], 0
        self.asked, self.summaries = [], {}
        self.beats = []  # (time, beats)
        self.nights, self.nights_asked = {}, []

    def get_activities_by_date(self, *_):
        return self.activities

    def get_heart_rates(self, date):
        day = lambda t: datetime.fromtimestamp(t).strftime("%Y-%m-%d")
        return {"heartRateValues": [[t * 1000, bpm] for t, bpm in self.beats if day(t) == date] or None}

    def get_user_summary(self, date):
        self.asked.append(date)
        return self.summaries.get(date, {})

    def get_sleep_data(self, date):
        self.nights_asked.append(date)
        return self.nights.get(date, {"dailySleepDTO": {"sleepTimeSeconds": None}})

    def get_max_metrics_range(self, *_):
        return [{"generic": {"calendarDate": "2026-12-06", "vo2MaxPreciseValue": 43.5, "vo2MaxValue": 44.0}, "cycling": None}]

    def get_fitnessage_data(self, _):
        return {"chronologicalAge": 40, "fitnessAge": 36.04}

    def get_activity_exercise_sets(self, _):
        return {"exerciseSets": self.sets}

    def set_activity_exercise_sets(self, aid, payload):
        if self.errors:
            raise self.errors.pop(0)
        self.written.append((aid, payload["exerciseSets"]))

    def upload_activity(self, path):
        self.uploads += 1
        self.file = Path(path).read_bytes()
        if self.errors:
            raise self.errors.pop(0)


def play(inbox, garmin, ledger=None, now=START + 1500, notes=None):
    ledger = {} if ledger is None else ledger
    connect = garmin if callable(garmin) else lambda: garmin
    g.Round(inbox, connect, ledger, now, (notes if notes is not None else []).append).run()
    return ledger


def NO_HEALTH(now):
    """Nothing to ask about health for the next hours."""
    days = [datetime.fromtimestamp(now - n * 86400).strftime("%Y-%m-%d") for n in range(-1, g.DAYS_BACK + 1)]
    return {"looked": now + 86400, "days": {d: {} for d in days}}


class Tests(unittest.TestCase):
    def test_fills_a_watch_session_that_started_late(self):
        inbox, garmin = FakeInbox(WORKOUT), FakeGarmin(WATCH)
        play(inbox, garmin)
        aid, sets = garmin.written[0]
        self.assertEqual(aid, 7)
        self.assertEqual([s["setType"] for s in sets], ["ACTIVE", "REST"] * 9 + ["ACTIVE"])
        self.assertAlmostEqual(sum(s["duration"] for s in sets), 750, delta=1)
        self.assertEqual(sets[-1]["weight"], 7500)
        self.assertEqual(inbox.told, [("w1", "done", "filled")])
        self.assertEqual(garmin.uploads, 0)

    def test_sets_shrink_into_a_very_short_session(self):
        sets = g.build_sets(WORKOUT, 120)
        self.assertLessEqual(sum(s["duration"] for s in sets), 121)
        self.assertTrue(all(s["duration"] >= 0 for s in sets))

    def test_does_not_touch_other_sessions(self):
        run = {**WATCH, "activityType": {"typeKey": "indoor_cardio"}}
        earlier = {**WATCH, "startTimeGMT": "2026-12-31 08:00:00"}
        inbox, garmin = FakeInbox(WORKOUT), FakeGarmin(run, earlier)
        play(inbox, garmin)
        self.assertEqual(garmin.written, [])
        self.assertEqual(inbox.told, [("w1", "waiting", "watch")])

    def test_keeps_exercises_already_entered(self):
        done = [{"setType": "ACTIVE", "exercises": [{"category": "SQUAT", "probability": 100.0}]}] * 2
        inbox, garmin = FakeInbox(WORKOUT), FakeGarmin(WATCH, sets=done)
        play(inbox, garmin)
        self.assertEqual(garmin.written, [])
        self.assertEqual(inbox.told, [("w1", "done", "filled")])

    def test_unknown_name_falls_back_to_the_category(self):
        inbox, garmin = FakeInbox(WORKOUT), FakeGarmin(WATCH, errors=[http_error(400)])
        play(inbox, garmin)
        self.assertEqual(garmin.written[0][1][0]["exercises"], [{"category": "SQUAT", "name": None, "probability": 100}])

    def test_waits_then_uploads_and_reports_a_late_watch_session(self):
        inbox, garmin, notes = FakeInbox(WORKOUT), FakeGarmin(), []
        ledger = play(inbox, garmin, notes=notes)
        play(inbox, garmin, ledger, START + 1800, notes)
        self.assertEqual(inbox.told, [("w1", "waiting", "watch")])  # said once
        after = START + 1354 + g.WATCH_WAIT_S
        play(inbox, garmin, ledger, after, notes)
        self.assertEqual((garmin.uploads, inbox.told[-1]), (1, ("w1", "done", "uploaded")))
        garmin.activities = [WATCH, {**WATCH, "activityId": 8, "startTimeGMT": "2026-12-31 11:10:37", "duration": 1354}]
        for hours in (2, 4):
            play(inbox, garmin, ledger, after + hours * 3600, notes)
        self.assertEqual(len(notes), 1)
        self.assertIn("twice", notes[0])

    def test_uploads_soon_after_a_sync_without_a_session(self):
        end = START + 1354
        inbox, garmin = FakeInbox({**WORKOUT, "fit": base64.b64encode(APP_FIT).decode()}), FakeGarmin()
        garmin.beats = [(START + 60, 90), (START + 180, 110)]
        ledger = play(inbox, garmin, now=end + 60)
        self.assertEqual(garmin.uploads, 0)  # the watch hasn't synced since the workout
        garmin.beats += [(START + 300, None), (end + 120, 70)]
        play(inbox, garmin, ledger, end + 360)
        self.assertEqual(garmin.uploads, 0)  # its session may still be on the way
        play(inbox, garmin, ledger, end + 660)
        self.assertEqual((garmin.uploads, inbox.told[-1]), (1, ("w1", "done", "uploaded")))
        self.assertEqual(len(garmin.file) - len(APP_FIT), 12 + 2 * 6 + 2 * (6 + 2))  # definition, two values, averages
        play(inbox, garmin, ledger, end + 960)
        self.assertEqual(garmin.uploads, 1)

    def test_a_session_from_the_watch_still_wins_after_a_sync(self):
        inbox, garmin = FakeInbox(WORKOUT), FakeGarmin()
        garmin.beats = [(START + 1400, 70)]
        ledger = play(inbox, garmin, now=START + 1500)
        garmin.activities = [WATCH]
        play(inbox, garmin, ledger, START + 1800)
        self.assertEqual((garmin.uploads, inbox.told[-1]), (0, ("w1", "done", "filled")))

    def test_heart_rate_goes_into_the_file(self):
        self.assertEqual(g.add_heart_rate(APP_FIT, [(START, 90)]), APP_FIT)
        out = g.add_heart_rate(APP_FIT, [(1798899819 + 120 * n, 80 + n) for n in range(12)])
        self.assertEqual(struct.unpack_from("<I", out, 4)[0], len(out) - out[0] - 2)
        self.assertEqual(g.fit_crc(out), 0)
        self.assertEqual(sum(out.count(bytes([0x0F]) + struct.pack("<IB", 1798899819 + 120 * n - g.FIT_EPOCH_S, 80 + n)) for n in range(12)), 12)
        with self.assertRaises(ValueError):
            g.add_heart_rate(APP_FIT[:14] + b"\xff" + APP_FIT[15:], [(START, 90), (START, 91)])

    def test_a_file_garmin_already_has_counts_as_uploaded(self):
        inbox, garmin = FakeInbox(WORKOUT), FakeGarmin(errors=[http_error(409)])
        play(inbox, garmin, now=START + 1354 + g.WATCH_WAIT_S)
        self.assertEqual(inbox.told, [("w1", "done", "uploaded")])

    def test_sign_in_needed(self):
        def refuse():
            raise GarminConnectAuthenticationError("no")

        inbox, notes = FakeInbox(WORKOUT), []
        ledger = play(inbox, refuse, notes=notes)
        play(inbox, refuse, ledger, notes=notes)
        self.assertEqual(inbox.told, [("w1", "waiting", "signin")])
        self.assertEqual(len(notes), 1)

    def test_garmin_down_retries_and_does_not_block_others(self):
        other = {**WORKOUT, "id": "w2", "startedAt": (START + 40000) * 1000}
        inbox, garmin = FakeInbox(WORKOUT, other), FakeGarmin(WATCH, errors=[http_error(500)])
        ledger = play(inbox, garmin)
        self.assertEqual(inbox.told, [("w1", "waiting", "garmin"), ("w2", "waiting", "watch")])
        play(inbox, garmin, ledger)
        self.assertEqual(inbox.told[-1], ("w1", "done", "filled"))

    def test_lost_answer_is_repeated_without_writing_twice(self):
        inbox, garmin = FakeInbox(WORKOUT), FakeGarmin(WATCH)
        ledger = {"w1": {"done": "filled", "at": START, "activity": 7}}
        play(inbox, garmin, ledger)
        self.assertEqual(garmin.written, [])
        self.assertEqual(inbox.told, [("w1", "done", "filled")])

    def test_sends_calories_per_day_and_asks_again_only_for_open_days(self):
        now = datetime(2027, 1, 1, 14, 0).timestamp()
        end = lambda day, hour: datetime(2027, 1, day, hour).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.0")
        garmin, inbox, ledger = FakeGarmin({**WATCH, "calories": 36.0}), FakeInbox(), {}
        garmin.summaries = {
            "2027-01-01": {"activeKilocalories": 1.0, "wellnessEndTimeGmt": end(1, 9)},
            "2026-12-31": {
                "activeKilocalories": 117.0, "wellnessEndTimeGmt": end(1, 0), "totalSteps": 7803,
                "includesActivityData": True, "restingCaloriesFromActivity": 17.0,
            },
        }
        ledger["_health"] = NO_HEALTH(now)
        play(inbox, garmin, ledger, now)
        self.assertEqual(len(garmin.asked), g.DAYS_PER_ROUND)
        self.assertEqual(inbox.days[0]["2026-12-31"], {"active": 117, "until": datetime(2027, 1, 1).timestamp() * 1000, "trained": 19, "steps": 7803})
        self.assertEqual(sorted(inbox.days[0]), ["2026-12-31", "2027-01-01"])
        play(inbox, garmin, ledger, now + 120)  # too soon
        self.assertEqual(len(garmin.asked), g.DAYS_PER_ROUND)
        garmin.asked.clear()
        play(inbox, garmin, ledger, now + 900)
        self.assertIn("2027-01-01", garmin.asked)
        self.assertNotIn("2026-12-31", garmin.asked)
        self.assertEqual(len(inbox.days), 1)  # nothing new, nothing sent
        garmin.summaries["2027-01-01"] = {"activeKilocalories": 80.0, "wellnessEndTimeGmt": end(1, 14)}
        play(inbox, garmin, ledger, now + 1800)
        self.assertEqual(inbox.days[1]["2027-01-01"]["active"], 80)
        for n in range(3, 16):
            play(inbox, garmin, ledger, now + 900 * n)
        garmin.asked.clear()
        play(inbox, garmin, ledger, now + 900 * 16)
        self.assertEqual(len(garmin.asked), 7)  # today and the recent days without data

    def test_garmin_is_left_alone_between_looks(self):
        def boom():
            raise AssertionError("contacted Garmin")

        play(FakeInbox(), boom, {"_days": {"looked": START + 1400}, "_health": NO_HEALTH(START + 1400)})

    def test_asks_garmin_right_away_while_the_app_is_open(self):
        now = [datetime(2027, 1, 2, 12).timestamp()]
        opened = now[0] + 100
        inbox, garmin = FakeInbox(), FakeGarmin()
        inbox.wanted = lambda: now[0] - opened if now[0] >= opened else None
        garmin.summaries["2027-01-02"] = {"activeKilocalories": 95, "wellnessEndTimeGmt": "2027-01-02T10:00:00.0", "totalSteps": 7280}
        old = {"2027-01-01": {"active": 80, "until": 1, "trained": 0, "steps": 1}}
        r = g.Round(inbox, lambda: garmin, {"_days": {"days": old, "sent": old}}, now[0])
        r.stand_by(lambda: now[0], lambda s: now.__setitem__(0, now[0] + s))
        self.assertEqual(garmin.asked, ["2027-01-02"])  # opened once: asked once
        self.assertEqual({d: v["steps"] for d, v in inbox.days[0].items()}, {"2027-01-01": 1, "2027-01-02": 7280})
        # stays open: once a minute, and nothing is sent while nothing changes
        inbox.wanted = lambda: 0
        r.now = now[0]
        r.stand_by(lambda: now[0], lambda s: now.__setitem__(0, now[0] + s))
        self.assertEqual((len(garmin.asked), len(inbox.days)), (5, 1))

    def test_sends_health_numbers_a_few_days_at_a_time(self):
        now = datetime(2027, 1, 1, 14, 0).timestamp()
        garmin, inbox = FakeGarmin(), FakeInbox()
        ledger = {"_days": {"looked": now + 86400}}
        garmin.summaries["2027-01-01"] = {
            "restingHeartRate": 50, "averageStressLevel": 30, "bodyBatteryHighestValue": 90,
            "moderateIntensityMinutes": 8, "vigorousIntensityMinutes": 5, "floorsAscended": 11.4,
        }
        garmin.summaries["2026-12-31"] = {"restingHeartRate": 51, "averageStressLevel": -1}
        garmin.nights["2027-01-01"] = {
            "avgOvernightHrv": 70.0,
            "dailySleepDTO": {
                "sleepTimeSeconds": 27000, "deepSleepSeconds": 3600, "remSleepSeconds": 5400,
                "averageRespirationValue": 14.0, "sleepScores": {"overall": {"value": 81}},
            },
        }
        play(inbox, garmin, ledger, now)
        self.assertEqual(len(garmin.nights_asked), g.HEALTH_PER_ROUND)
        day = "2027-01-01"
        self.assertEqual(inbox.healths[0], {
            "vo2max": {"2026-12-06": 43.5}, "age": {day: 36.0}, "younger": {day: 4.0},
            "rest": {"2026-12-31": 51, day: 50}, "stress": {day: 30}, "battery": {day: 90}, "active": {day: 18}, "floors": {day: 11},
            "sleep": {day: 7.5}, "deep": {day: 1.0}, "rem": {day: 1.5}, "score": {day: 81}, "hrv": {day: 70.0}, "breath": {day: 14.0},
        })
        for n in range(1, 8):
            play(inbox, garmin, ledger, now + 300 * n)
        self.assertEqual(len(set(garmin.nights_asked)), g.DAYS_BACK)
        self.assertEqual(len(garmin.nights_asked), g.DAYS_BACK)  # each once, then quiet until the next hour
        self.assertEqual(len(inbox.healths), 1)  # nothing new, nothing sent
        garmin.nights_asked.clear()
        play(inbox, garmin, ledger, now + 3700)
        self.assertEqual(garmin.nights_asked[:3], ["2027-01-01", "2026-12-31", "2026-12-30"])


if __name__ == "__main__":
    unittest.main()
