"""python -m unittest discover garmin-sync/helper   (needs garminconnect installed)"""

import base64
import unittest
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


def http_error(status):
    err = GarminConnectConnectionError("boom")
    err.response = SimpleNamespace(status_code=status)
    return err


class FakeInbox:
    def __init__(self, *workouts):
        self.items = {w["id"]: w for w in workouts}
        self.told = []

    def workouts(self):
        return list(self.items.values())

    def put_status(self, wid, state, note):
        self.told.append((wid, state, note))
        if state != "waiting":
            self.items.pop(wid, None)


class FakeGarmin:
    def __init__(self, *activities, sets=GUESS, errors=()):
        self.activities, self.sets, self.errors = list(activities), sets, list(errors)
        self.written, self.uploads = [], 0

    def get_activities_by_date(self, *_):
        return self.activities

    def get_activity_exercise_sets(self, _):
        return {"exerciseSets": self.sets}

    def set_activity_exercise_sets(self, aid, payload):
        if self.errors:
            raise self.errors.pop(0)
        self.written.append((aid, payload["exerciseSets"]))

    def upload_activity(self, _):
        self.uploads += 1
        if self.errors:
            raise self.errors.pop(0)


def play(inbox, garmin, ledger=None, now=START + 1500, notes=None):
    ledger = {} if ledger is None else ledger
    connect = garmin if callable(garmin) else lambda: garmin
    g.Round(inbox, connect, ledger, now, (notes if notes is not None else []).append).run()
    return ledger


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
        self.assertEqual(garmin.written[0][1][0]["exercises"], [{"category": "SQUAT", "name": None}])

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

    def test_nothing_waiting_means_garmin_is_not_contacted(self):
        def boom():
            raise AssertionError("contacted Garmin")

        play(FakeInbox(), boom)


if __name__ == "__main__":
    unittest.main()
