"""Puts finished strength workouts from the private inbox into Garmin Connect.

Runs on the Mac every few minutes (see ../setup.sh). For each workout it finds the
strength session the watch recorded and fills in the exercises, reps and weights.
If the watch has synced and recorded no session, it uploads the workout as a new one, with the
heart rate the watch measured all day. Garmin passes new sessions on to Strava.
It also sends the app what the watch counted per day: calories, steps, sleep, heart rate, stress and fitness.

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
import struct
import subprocess
import sys
import tempfile
import termios
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

HOME = Path(os.environ.get("STRENGTH_GARMIN_HOME", Path.home() / "Library/Application Support/strength-garmin"))
WATCH_WAIT_S = 3 * 3600  # without any sign of the watch
SYNC_GRACE_S = 4 * 60  # a session can arrive a little after the day's heart rate
TWICE_CHECK_S = 3 * 24 * 3600
LEDGER_KEEP_S = 90 * 24 * 3600
MIN_OVERLAP = 0.5
MIN_REST_S = 10
DAYS_EVERY_S = 4 * 60  # every round: there is one every 5 minutes
DAYS_BACK = 42
STAND_BY_S = 290  # between rounds, stay ready for the app
LOOK_EVERY_S = 10
TODAY_EVERY_S = 60  # don't ask Garmin more often than this
DAYS_PER_ROUND = 10
HEALTH_EVERY_S = 3600
HEALTH_PER_ROUND = 7  # days; two questions to Garmin for each
VO2MAX_BACK = 180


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


# ---------- the app's .fit file (no network) ----------

FIT_EPOCH_S = 631_065_600  # 1989-12-31
FIT_LAP, FIT_SESSION, FIT_RECORD, FIT_SET = 19, 18, 20, 225


def fit_crc(data: bytes) -> int:
    crc = 0
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if crc & 1 else crc >> 1
    return crc


def add_heart_rate(fit: bytes, points: list[tuple[float, int]]) -> bytes:
    """The app's file with the heart rate (time, beats) put in between its sets. Only for files the app wrote."""
    if len(points) < 2:
        return fit
    beats = [bpm for _, bpm in points]
    summary = bytes([round(sum(beats) / len(beats)), max(beats)])
    left = [(int(t) - FIT_EPOCH_S, bpm) for t, bpm in sorted(points)]
    size, end = fit[0], fit[0] + struct.unpack_from("<I", fit, 4)[0]
    record = 15  # a message type number the app doesn't use
    out = bytearray([0x40 | record, 0, 0]) + struct.pack("<HB", FIT_RECORD, 2) + bytes([253, 4, 0x86, 3, 1, 0x02])
    kinds: dict[int, tuple[int, int, int | None]] = {}
    at = size
    while at < end:
        head = fit[at]
        local = head & 0x0F
        if head & 0xA0 or (head & 0x40 and fit[at + 2]):
            raise ValueError("not a file from the app")
        if head & 0x40:
            number, count = struct.unpack_from("<HB", fit, at + 3)
            fields = fit[at + 6 : at + 6 + 3 * count]
            length, when = 0, None
            for n in range(0, len(fields), 3):
                if fields[n] in (253, 254) and fields[n + 1] == 4:
                    when = length
                length += fields[n + 1]
            kinds[local] = (number, length, when)
            extra = {FIT_LAP: bytes([15, 1, 2, 16, 1, 2]), FIT_SESSION: bytes([16, 1, 2, 17, 1, 2])}.get(number, b"")
            out += fit[at : at + 5] + bytes([count + len(extra) // 3]) + fields + extra
            at += 6 + len(fields)
            continue
        number, length, when = kinds[local]
        body = fit[at + 1 : at + 1 + length]
        if when is not None and number != 0:
            now = struct.unpack_from("<I", body, when)[0]
            while left and left[0][0] <= now:
                out += bytes([record]) + struct.pack("<IB", *left.pop(0))
        out += bytes([head]) + body + (summary if number in (FIT_LAP, FIT_SESSION) else b"")
        at += 1 + length
    header = fit[:4] + struct.pack("<I", len(out)) + fit[8:12]
    if size == 14:
        header += struct.pack("<H", fit_crc(header))
    return header + bytes(out) + struct.pack("<H", fit_crc(header + bytes(out)))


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

    def heart_rate(self, begin: float, end: float) -> tuple[list[tuple[float, int]], float]:
        """What the watch measured during the workout (every 2 minutes), and how far its data goes."""
        days = sorted({datetime.fromtimestamp(t).strftime("%Y-%m-%d") for t in (begin, end)})
        values = [v for d in days for v in (self.garmin.get_heart_rates(d) or {}).get("heartRateValues") or [] if v[1]]
        points = [(v[0] / 1000, int(v[1])) for v in values]
        return [p for p in points if begin <= p[0] <= end], max((t for t, _ in points), default=0.0)

    def upload(self, workout: dict, beats: list[tuple[float, int]]) -> None:
        fit = base64.b64decode(workout["fit"])
        try:
            fit = add_heart_rate(fit, beats)
        except (ValueError, KeyError, IndexError, struct.error) as err:  # better without heart rate than not at all
            print(f"heart rate left out: {err}", file=sys.stderr)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / f"strength-{int(workout['startedAt'] / 1000)}.fit"
            path.write_bytes(fit)
            try:
                self.garmin.upload_activity(str(path))
            except Exception as err:
                if http_status(err) != 409:  # 409: Garmin already has this file
                    raise

    def ready(self, wid: str, begin: float, end: float) -> bool:
        """True once it's clear the watch recorded no session: it synced after the workout, or stayed silent for hours."""
        late = self.now >= end + WATCH_WAIT_S
        try:
            self.beats, until = self.heart_rate(begin, end)
        except Exception as err:
            if not late or type(err).__name__ == "GarminConnectAuthenticationError":
                raise
            self.beats, until = [], 0.0
        if until >= end and not self.ledger.get(wid, {}).get("synced"):
            self.record(wid, synced=self.now)
        synced = self.ledger.get(wid, {}).get("synced")
        return late or (synced is not None and self.now - synced >= SYNC_GRACE_S)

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
            elif self.ready(wid, workout["startedAt"] / 1000, end):
                self.upload(workout, self.beats)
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
            found = self.day_of(d.isoformat())
            if found:
                days[d.isoformat()] = found
            elif (today - d).days > 7:
                days[d.isoformat()] = {"active": None, "until": 0}  # no watch that day: don't ask again
        self.send_days(days)

    def day_of(self, day: str) -> dict | None:
        s = self.garmin.get_user_summary(day) or {}
        active, until = s.get("activeKilocalories"), s.get("wellnessEndTimeGmt")
        return {"active": round(active), "until": utc(until), **self.detail(day, s)} if active is not None and until else None

    def send_days(self, days: dict) -> None:
        self.record("_days", days=days)
        known = {d: v for d, v in days.items() if v["active"] is not None}
        if known != self.ledger["_days"].get("sent"):
            self.inbox.put_days({d: {**v, "until": round(v["until"] * 1000)} for d, v in known.items()})
            self.record("_days", sent=known)

    def stand_by(self, clock=time.time, sleep=time.sleep) -> None:
        """Until the next round: when the app is open, ask Garmin for today right away."""
        start = asked = self.now
        while clock() < start + STAND_BY_S:
            sleep(LOOK_EVERY_S)
            now = clock()
            if now - asked < TODAY_EVERY_S or now >= start + STAND_BY_S:
                continue
            ago = self.inbox.wanted()
            if ago is None or ago >= now - asked:
                continue
            asked = now
            today = datetime.fromtimestamp(now).date().isoformat()
            found = self.day_of(today)
            if found:
                self.send_days({**self.ledger.get("_days", {}).get("days", {}), today: found})

    def health_of(self, day: str) -> dict:
        """One day's health numbers; what the watch didn't measure is left out."""
        s = self.garmin.get_user_summary(day) or {}
        night = self.garmin.get_sleep_data(day) or {}
        sleep = night.get("dailySleepDTO") or {}
        hours = lambda key: round(sleep[key] / 3600, 2) if sleep.get(key) else None
        moderate, vigorous = s.get("moderateIntensityMinutes"), s.get("vigorousIntensityMinutes")
        stress = s.get("averageStressLevel")
        found = {
            "rest": s.get("restingHeartRate"),
            "stress": stress if stress is not None and stress >= 0 else None,  # negative: not measured
            "battery": s.get("bodyBatteryHighestValue"),
            "active": None if moderate is None and vigorous is None else (moderate or 0) + 2 * (vigorous or 0),
            "floors": None if s.get("floorsAscended") is None else round(s["floorsAscended"]),
            "sleep": hours("sleepTimeSeconds"),
            "deep": hours("deepSleepSeconds"),
            "rem": hours("remSleepSeconds"),
            "score": ((sleep.get("sleepScores") or {}).get("overall") or {}).get("value"),
            "hrv": night.get("avgOvernightHrv"),
            "breath": sleep.get("averageRespirationValue"),
            "spo2": sleep.get("averageSpO2Value") or sleep.get("avgSpO2"),
        }
        return {k: v for k, v in found.items() if v is not None}

    def health(self) -> None:
        """Send the health numbers: per day, plus VO2 max and fitness age. Older days are collected a few at a time."""
        seen = self.ledger.get("_health", {})
        today = datetime.fromtimestamp(self.now).date()
        dates = [(today - timedelta(days=n)).isoformat() for n in range(DAYS_BACK)]
        days = {d: seen["days"][d] for d in dates if d in seen.get("days", {})}
        missing = [d for d in dates if d not in days]
        hourly = self.now - seen.get("looked", 0) >= HEALTH_EVERY_S
        if not hourly and not missing:
            return
        general = seen.get("general", {})
        if hourly:
            self.record("_health", looked=self.now)
            # a watch that synced late can still change the last days
            late = [d for d in dates[:7] if d in dates[:3] or not days.get(d)]
            missing = late + [d for d in missing if d not in late]
            vo2max = {}
            for row in self.garmin.get_max_metrics_range((today - timedelta(days=VO2MAX_BACK)).isoformat(), dates[0]) or []:
                run = row.get("generic") or {}
                value = run.get("vo2MaxPreciseValue") or run.get("vo2MaxValue")
                if value and run.get("calendarDate"):
                    vo2max[run["calendarDate"]] = value
            age = self.garmin.get_fitnessage_data(dates[0]) or {}
            general = {**general, "vo2max": vo2max}
            if age.get("fitnessAge") and age.get("chronologicalAge"):
                for name, value in (("age", age["fitnessAge"]), ("younger", age["chronologicalAge"] - age["fitnessAge"])):
                    general[name] = {d: v for d, v in general.get(name, {}).items() if d in dates} | {dates[0]: round(value, 1)}
        for d in missing[:HEALTH_PER_ROUND]:
            days[d] = self.health_of(d)
        self.record("_health", days=days, general=general)
        out = {k: v for k, v in general.items() if v}
        for d in sorted(days):
            for name, value in days[d].items():
                out.setdefault(name, {})[d] = value
        if out != seen.get("sent"):
            self.inbox.put_health(out)
            self.record("_health", sent=out)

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
        for job in (self.days, self.health):
            try:
                job()
            except GarminConnectAuthenticationError as err:
                self.ask_signin(err)
                return 1
            except Exception as err:
                print(f"{job.__name__}: {type(err).__name__}: {err}", file=sys.stderr)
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

    def wanted(self) -> float | None:
        """Seconds since the app last asked for the days."""
        r = self.http.get(f"{self.url}/wanted", timeout=30)
        r.raise_for_status()
        ago = r.json()["ago"]
        return None if ago is None else ago / 1000

    def put_health(self, health: dict) -> None:
        r = self.http.put(f"{self.url}/health", json={"health": health}, timeout=30)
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
        current = Round(Inbox(config["url"], config["code"]), connect_garmin, ledger, time.time(), notify, save_ledger)
        failed = current.run()
        if failed:
            return failed  # the Mac starts the next round
        current.stand_by()
    except OSError as err:  # no network (requests' errors are OSErrors): the next round tries again
        print(f"inbox not reachable: {type(err).__name__}", file=sys.stderr)
        return 1
    except Exception as err:  # Garmin failed while standing by: the next round reports what is wrong
        print(f"standing by: {type(err).__name__}: {err}", file=sys.stderr)
        return 1
    # the next round, with this file as it is now: an update takes effect, and no gap opens after the Mac slept
    os.execv(sys.executable, [sys.executable, *sys.argv])


if __name__ == "__main__":
    sys.exit(main())
