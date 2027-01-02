"""Puts finished strength workouts from the private inbox into Garmin Connect.

Runs on the Mac every few minutes (see ../setup.sh). For each workout it finds the
strength session the watch recorded and fills in the exercises, reps and weights.
If the watch recorded nothing within three hours, it uploads the workout as a new session.
It also sends the app the calories and steps the watch counted per day.

The Garmin sign-in lives only in this folder, in tokens/. It is separate from any other
Garmin tool on the Mac, because two programs sharing one sign-in log each other out.

    garmin_sync.py           one round (what the Mac runs by itself)
    garmin_sync.py login     sign in to Garmin
"""

from __future__ import annotations

import base64
import getpass
import json
import os
import subprocess
import sys
import tempfile
import termios
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

HOME = Path(os.environ.get("STRENGTH_GARMIN_HOME", Path.home() / "Library/Application Support/strength-garmin"))
WATCH_WAIT_S = 3 * 3600
TWICE_CHECK_S = 3 * 24 * 3600
LEDGER_KEEP_S = 90 * 24 * 3600
MIN_OVERLAP = 0.5
MIN_REST_S = 10
DAYS_EVERY_S = 4 * 60  # every round: the Mac starts one every 5 minutes
DAYS_BACK = 42
DAYS_PER_ROUND = 10


# ---------- matching and sets (no network) ----------


def utc(text: str) -> float:
    return datetime.strptime(text[:19].replace("T", " "), "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp()


def activity_span(activity: dict) -> tuple[float, float]:
    begin = utc(activity["startTimeGMT"])
    return begin, begin + float(activity.get("duration") or 0)


def overlap_share(workout: dict, activity: dict) -> float:
    """Shared time as a share of the shorter one, so a watch started late still matches."""
    a0 = workout["startedAt"] / 1000
    a1 = a0 + workout["durationSeconds"]
    b0, b1 = activity_span(activity)
    shorter = min(a1 - a0, b1 - b0)
    return max(0.0, min(a1, b1) - max(a0, b0)) / shorter if shorter > 0 else 0.0


def is_strength(activity: dict) -> bool:
    return (activity.get("activityType") or {}).get("typeKey") == "strength_training"


def matching(workout: dict, activities: list[dict], taken: set[int]) -> list[dict]:
    """Watch sessions of this workout, best first."""
    hits = [
        (overlap_share(workout, a), a) for a in activities if is_strength(a) and a["activityId"] not in taken
    ]
    return [a for share, a in sorted(hits, key=lambda h: -h[0]) if share >= MIN_OVERLAP]


def already_filled(exercise_sets: list[dict]) -> bool:
    """True when someone already entered the exercises. The watch's own guesses are never this certain."""
    active = [s for s in exercise_sets if s.get("setType") == "ACTIVE"]
    return len(active) >= 2 and all(
        s.get("exercises") and s["exercises"][0].get("category") != "UNKNOWN" and s["exercises"][0].get("probability") == 100
        for s in active
    )


def build_sets(workout: dict, activity_seconds: float, names: bool = True) -> list[dict]:
    """The workout's sets with rests between them, sized to fill the watch session."""
    sets = workout["sets"]
    work = sum(s["seconds"] for s in sets)
    rests = len(sets) - 1
    scale = min(1.0, max(0.0, activity_seconds - rests * MIN_REST_S) / work) if work else 1.0
    rest = max(0.0, activity_seconds - work * scale) / rests if rests else 0.0
    blank = {"startTime": None, "wktStepIndex": None, "messageIndex": None}
    out: list[dict] = []
    for i, s in enumerate(sets):
        if i:
            out.append({"exercises": [], "duration": round(rest, 1), "repetitionCount": None, "weight": None, "setType": "REST", **blank})
        kg = s.get("weightKg")
        out.append(
            {
                # 100 marks the exercise as entered by a person, not guessed by the watch
                "exercises": [{"category": s["category"], "name": s.get("name") if names else None, "probability": 100}],
                "duration": round(s["seconds"] * scale, 1),
                "repetitionCount": s.get("reps"),
                "weight": round(kg * 1000) if kg else None,  # Garmin stores grams
                "setType": "ACTIVE",
                **blank,
            }
        )
    return out


# ---------- one round ----------


class Round:
    """`garmin` is a function that signs in and returns a garminconnect client; it is called only when needed."""

    def __init__(self, inbox, garmin, ledger: dict, now: float, notify=lambda text: None, save=lambda ledger: None):
        self.inbox, self._connect, self.ledger, self.now, self.notify, self._save = inbox, garmin, ledger, now, notify, save
        self._client = None

    @property
    def garmin(self):
        if self._client is None:
            self._client = self._connect()
        return self._client

    def record(self, wid: str, **fields) -> None:
        self.ledger.setdefault(wid, {}).update(fields)
        self._save(self.ledger)

    def tell(self, wid: str, state: str, note: str | None = None) -> None:
        """Report to the app, only when something changed."""
        if self.ledger.get(wid, {}).get("told") != [state, note]:
            self.inbox.put_status(wid, state, note)
            self.record(wid, told=[state, note])

    def activities(self, workout: dict) -> list[dict]:
        day = datetime.fromtimestamp(workout["startedAt"] / 1000, timezone.utc)
        first, last = (day - timedelta(days=1)).strftime("%Y-%m-%d"), (day + timedelta(days=1)).strftime("%Y-%m-%d")
        return self.garmin.get_activities_by_date(first, last, "fitness_equipment")

    def fill(self, workout: dict, activity: dict) -> None:
        aid = activity["activityId"]
        if already_filled(self.garmin.get_activity_exercise_sets(aid).get("exerciseSets") or []):
            return
        seconds = float(activity.get("duration") or 0)
        try:
            self.garmin.set_activity_exercise_sets(aid, {"activityId": aid, "exerciseSets": build_sets(workout, seconds)})
        except Exception as err:
            if http_status(err) != 400:
                raise
            # Garmin no longer knows one of the exercise names: the category alone still counts
            self.garmin.set_activity_exercise_sets(aid, {"activityId": aid, "exerciseSets": build_sets(workout, seconds, names=False)})

    def upload(self, workout: dict) -> None:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / f"strength-{int(workout['startedAt'] / 1000)}.fit"
            path.write_bytes(base64.b64decode(workout["fit"]))
            try:
                self.garmin.upload_activity(str(path))
            except Exception as err:
                if http_status(err) != 409:  # 409: Garmin already has this file
                    raise

    def handle(self, workout: dict) -> None:
        wid = workout["id"]
        done = self.ledger.get(wid, {}).get("done")
        if not done:
            taken = {e["activity"] for e in self.ledger.values() if e.get("activity")}
            hits = matching(workout, self.activities(workout), taken)
            end = workout["startedAt"] / 1000 + workout["durationSeconds"]
            if hits:
                self.fill(workout, hits[0])
                done = "filled"
                self.record(wid, done=done, at=self.now, activity=hits[0]["activityId"])
            elif self.now >= end + WATCH_WAIT_S:
                self.upload(workout)
                done = "uploaded"
                self.record(wid, done=done, at=self.now, workout={k: workout[k] for k in ("startedAt", "durationSeconds")})
            else:
                self.tell(wid, "waiting", "watch")
                return
        self.tell(wid, "done", done)

    def check_twice(self) -> None:
        """After an upload, a late watch session means the workout is in Garmin twice. Say so once; delete nothing."""
        for wid, e in list(self.ledger.items()):
            # hourly is plenty
            if e.get("done") != "uploaded" or e.get("twice") or self.now - e["at"] > TWICE_CHECK_S or self.now - e.get("looked", 0) < 3600:
                continue
            self.record(wid, looked=self.now)
            if len(matching(e["workout"], self.activities(e["workout"]), set())) > 1:
                self.record(wid, twice=True)
                day = datetime.fromtimestamp(e["workout"]["startedAt"] / 1000).strftime("%B %-d")
                self.notify(f"Your {day} workout is in Garmin twice: your watch synced late. Delete the one you don't want.")

    def detail(self, day: str, summary: dict) -> dict:
        """Steps, and how much of the day's active calories came from recorded workouts."""
        trained = 0.0
        if summary.get("includesActivityData"):
            # an activity's calories include what the body would have used at rest
            total = sum(a.get("calories") or 0 for a in self.garmin.get_activities_by_date(day, day))
            trained = max(0.0, total - (summary.get("restingCaloriesFromActivity") or 0))
        return {"trained": round(trained), "steps": summary.get("totalSteps") or 0}

    def days(self) -> None:
        """Send the calories burned by moving, per day. Older days are collected a few at a time."""
        seen = self.ledger.get("_days", {})
        if self.now - seen.get("looked", 0) < DAYS_EVERY_S:
            return
        self.record("_days", looked=self.now)
        today = datetime.fromtimestamp(self.now).date()
        dates = [today - timedelta(days=n) for n in range(DAYS_BACK)]
        days = {d.isoformat(): seen["days"][d.isoformat()] for d in dates if d.isoformat() in seen.get("days", {})}

        def finished(d) -> bool:
            # a watch that wasn't synced can still send the last days later
            end = datetime.combine(d + timedelta(days=1), datetime.min.time()).timestamp()
            return d.isoformat() in days and (days[d.isoformat()]["until"] >= end or (today - d).days > 7)

        for d in [d for d in dates if not finished(d)][:DAYS_PER_ROUND]:
            s = self.garmin.get_user_summary(d.isoformat()) or {}
            active, until = s.get("activeKilocalories"), s.get("wellnessEndTimeGmt")
            if active is not None and until:
                days[d.isoformat()] = {"active": round(active), "until": utc(until), **self.detail(d.isoformat(), s)}
            elif (today - d).days > 7:
                days[d.isoformat()] = {"active": None, "until": 0}  # no watch that day: don't ask again
        self.record("_days", days=days)
        known = {d: v for d, v in days.items() if v["active"] is not None}
        if known != seen.get("sent"):
            self.inbox.put_days({d: {**v, "until": round(v["until"] * 1000)} for d, v in known.items()})
            self.record("_days", sent=known)

    def ask_signin(self, err: Exception) -> None:
        print(f"sign-in needed: {err}", file=sys.stderr)
        if self.now - self.ledger.get("_signin", {}).get("at", 0) > 24 * 3600:
            self.record("_signin", at=self.now)
            self.notify("Garmin needs you to sign in again. Run setup.sh signin on this Mac.")

    def run(self) -> int:
        """0 when all went well."""
        from garminconnect import GarminConnectAuthenticationError

        for wid in [w for w, e in self.ledger.items() if self.now - e.get("at", self.now) > LEDGER_KEEP_S]:
            del self.ledger[wid]
        failed = 0
        workouts = self.inbox.workouts()
        for workout in workouts:
            wid = workout["id"]
            try:
                if not workout["sets"]:
                    self.tell(wid, "failed")
                    continue
                self.handle(workout)
            except GarminConnectAuthenticationError as err:
                for w in workouts:
                    if not self.ledger.get(w["id"], {}).get("done"):
                        self.tell(w["id"], "waiting", "signin")
                self.ask_signin(err)
                return 1
            except Exception as err:  # one bad workout must not block the others
                print(f"{wid}: {type(err).__name__}: {err}", file=sys.stderr)
                failed = 1
                if not self.ledger.get(wid, {}).get("done"):
                    self.tell(wid, "waiting", "garmin")
        self.check_twice()
        try:
            self.days()
        except GarminConnectAuthenticationError as err:
            self.ask_signin(err)
            return 1
        except Exception as err:
            print(f"days: {type(err).__name__}: {err}", file=sys.stderr)
            failed = 1
        return failed


def http_status(err: Exception) -> int | None:
    for e in (err, err.__cause__):
        status = getattr(getattr(e, "response", None), "status_code", None)
        if status:
            return status
    return None


# ---------- the Mac ----------


class Inbox:
    def __init__(self, url: str, code: str):
        import requests

        self.url = url
        self.http = requests.Session()
        self.http.headers.update({"authorization": f"Bearer {code}", "user-agent": "strength-garmin-helper"})

    def workouts(self) -> list[dict]:
        r = self.http.get(f"{self.url}/workouts", timeout=30)
        r.raise_for_status()
        return r.json()["workouts"]

    def put_status(self, wid: str, state: str, note: str | None) -> None:
        r = self.http.put(f"{self.url}/status/{wid}", json={"state": state, "note": note}, timeout=30)
        r.raise_for_status()

    def put_days(self, days: dict) -> None:
        r = self.http.put(f"{self.url}/days", json={"days": days}, timeout=30)
        r.raise_for_status()


def connect_garmin():
    from garminconnect import Garmin, GarminConnectAuthenticationError

    tokens = HOME / "tokens"
    if not any(tokens.glob("*.json")):
        raise GarminConnectAuthenticationError("not signed in yet")
    client = Garmin()
    client.login(str(tokens))
    return client


def login() -> None:
    from garminconnect import Garmin

    tokens = HOME / "tokens"
    print("Sign in to Garmin. This is kept only on this Mac.")
    if sys.stdin.isatty():
        termios.tcflush(sys.stdin, termios.TCIFLUSH)  # forget keys pressed during the earlier steps
    email = password = ""
    while not email:
        email = input("Garmin email: ").strip()
    while not password:
        password = getpass.getpass("Garmin password (nothing shows as you type): ")
    client = Garmin(email, password, prompt_mfa=lambda: input("Code Garmin sent you: ").strip())
    client.login()
    client.client.dump(str(tokens))
    print("Signed in to Garmin.")


def notify(text: str) -> None:
    script = 'on run argv\ndisplay notification (item 1 of argv) with title "Strength to Garmin"\nend run'
    subprocess.run(["osascript", "-e", script, text], check=False, capture_output=True)


def save_ledger(ledger: dict) -> None:
    tmp = HOME / "ledger.json.tmp"
    tmp.write_text(json.dumps(ledger))
    tmp.replace(HOME / "ledger.json")


def main() -> int:
    if sys.argv[1:] == ["login"]:
        login()
        return 0
    config = json.loads((HOME / "config.json").read_text())
    ledger_file = HOME / "ledger.json"
    ledger = json.loads(ledger_file.read_text()) if ledger_file.exists() else {}
    try:
        return Round(Inbox(config["url"], config["code"]), connect_garmin, ledger, time.time(), notify, save_ledger).run()
    except OSError as err:  # no network (requests' errors are OSErrors): the next round tries again
        print(f"inbox not reachable: {type(err).__name__}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
