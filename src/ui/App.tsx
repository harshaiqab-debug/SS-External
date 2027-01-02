import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { generateWorkout } from '../domain/generator';
import { burnedOn, isTracked, type WatchDays } from '../domain/burned';
import { estimateKcal } from '../domain/calories';
import { markGone, withMeals } from '../domain/devices';
import { addDays } from '../domain/stats';
import { encodeWorkoutFit, fitFileName } from '../domain/fit';
import { shareOrDownload } from '../platform/share';
import { currentWeight, removeWeighIn, setWeighIn } from '../domain/weight';
import { canExtend, withExtension } from '../domain/extend';
import { easeAfterGap, daysBetween, GAP_DAYS } from '../domain/progression';
import { applyResults, movedUp } from '../domain/session';
import { isDoneToday, lastCompleted, localDate, nextDayType, varietyFor } from '../domain/rotation';
import type { PlayerState } from '../domain/player';
import type { AppState, Feedback, ProgressState, SessionLog, Workout } from '../domain/types';
import { unlockAudio } from '../platform/audio';
import { isStandalone, shouldShowInstallHint } from '../platform/install';
import { keepAwake } from '../platform/wakeLock';
import { startUpdateChecks, useUpdateAvailable } from '../platform/updates';
import { loadState, requestPersistence, saveState } from '../storage/store';
import { targetsFor } from '../domain/food';
import { Food } from '../food/Food';
import { useFoodSync } from '../food/useFoodSync';
import type { Meal } from '../domain/meal';
import { Done } from './Done';
import { areasOn, scoreOf, type OverallInput } from '../domain/overall';
import { Overall } from './Overall';
import { Dashboard } from './Dashboard';
import { Notices } from './Notices';
import { Player } from './Player';
import { Settings } from './Settings';
import { TabBar, type Tab } from './TabBar';
import { TodayCard } from './TodayCard';
import { useDeviceSync } from './useDeviceSync';
import { useGarminSync } from './useGarminSync';
import { WorkoutTab } from './WorkoutTab';
import './styles.css';

// Beta, kept apart from the rest of the app: loaded only when opened, with its own storage.
const Evaluation = lazy(() => import('../evaluation/Evaluation'));

type Screen =
  | { name: Tab }
  | {
      name: 'player';
      workout: Workout;
      intros: Set<string>;
      startedAt: number;
      /** snapshots from Start: the session is re-applied from these each time it is logged */
      progressAtStart: ProgressState;
      introsSeenAtStart: Record<string, number>;
    }
  | { name: 'done'; result: PlayerState; logId: string; progressBefore: ProgressState; seconds: number; kcal: number }
  | { name: 'evaluation' }
  | { name: 'overall' };

interface AppProps {
  storage?: Storage;
  now?: () => Date;
}

const NO_MEALS: Meal[] = [];

/** Once per gap, step every exercise back after more than GAP_DAYS off. */
function easeIfLongGap(s: AppState, today: string): AppState {
  const last = lastCompleted(s.history);
  if (!last || s.gapEasedAfter === last.date || daysBetween(last.date, today) <= GAP_DAYS) return s;
  return { ...s, progress: easeAfterGap(s.progress, last.date, today), gapEasedAfter: last.date };
}

function initialState(storage: Storage, today: string): AppState {
  const loaded = loadState(storage);
  const s = easeIfLongGap(loaded, today);
  if (s !== loaded) saveState(s, storage);
  return s;
}


const newId = () =>
  typeof globalThis.crypto?.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;

export function App({ storage = localStorage, now = () => new Date() }: AppProps) {
  const [today, setToday] = useState(() => localDate(now()));
  const [state, setState] = useState<AppState>(() => initialState(storage, today));
  const [screen, setScreen] = useState<Screen>({ name: 'dashboard' });
  /** goes up with every tab tap, so tapping the open tab starts it afresh */
  const [visit, setVisit] = useState(0);
  const open = (name: Tab) => {
    setScreen({ name });
    setVisit((v) => v + 1);
  };
  // every screen opens at its top, not where the last one was scrolled to
  useLayoutEffect(() => {
    window.scrollTo?.(0, 0);
  }, [screen.name, visit]);
  const [extendToday, setExtendToday] = useState(false);
  const releaseWake = useRef<(() => void) | null>(null);
  const wakeToken = useRef(0);
  const nowRef = useRef(now);
  nowRef.current = now;

  // iOS often resumes a backgrounded PWA without reloading it: refresh "today" (and the gap check).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'hidden') return;
      const t = localDate(nowRef.current());
      setToday(t);
      setState((s) => easeIfLongGap(s, t));
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => saveState(state, storage), [state, storage]);
  const weightKg = currentWeight(state.weights, state.settings.weightKg);
  const [cantJoin, setCantJoin] = useState(false);
  const garmin = useGarminSync(storage, state.history, weightKg, screen.name === 'player', !state.sync && !cantJoin);

  const meals = state.food?.meals ?? NO_MEALS;
  const foodProfile = state.food?.profile ?? {};
  const burned = useCallback((d: string) => burnedOn(d, garmin.days, state.history, weightKg), [garmin.days, state.history, weightKg]);
  const foodTargets = useMemo(
    () =>
      targetsFor(state.food?.profile ?? {}, weightKg, state.food?.meals ?? [], state.weights ?? [], today, {
        tracked: isTracked(garmin.days, today),
        on: (d) => burned(d).kcal,
      }),
    [state.food, state.weights, weightKg, today, garmin.days, burned],
  );
  const burnedLately = useMemo(
    () => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((n) => addDays(today, -n)).map((d) => [d, burned(d).kcal])),
    [today, burned],
  );
  const setMeals = (change: (m: Meal[]) => Meal[]) =>
    setState((s) => withMeals(s, change, Date.now()));
  const foodSync = useFoodSync(
    storage,
    meals,
    { kcal: foodTargets.kcal, protein: foodTargets.protein, burned: burnedLately, notes: foodProfile.notes },
    setMeals,
    screen.name === 'food' || screen.name === 'dashboard' || screen.name === 'overall',
  );
  const deviceStatus = useDeviceSync({
    inbox: garmin.link && !garmin.link.alone ? garmin.link : null,
    state,
    setState,
    paused: screen.name === 'player' || screen.name === 'done',
    keepDeletedMeals: foodSync.connected,
    onWorkouts: (m) => garmin.sentElsewhere(m.state.history, m.workouts),
    onMeals: (m) => m.meals.forEach(foodSync.changed),
  });
  useEffect(() => setCantJoin(deviceStatus === 'old' || deviceStatus === 'code'), [deviceStatus]);
  const saveMeal = (m: Omit<Meal, 'updatedAt'>) => {
    const before = meals.find((x) => x.id === m.id);
    const meal: Meal = { ...m, updatedAt: Math.max(Date.now(), (before?.updatedAt ?? 0) + 1) };
    const others = (list: Meal[]) => list.filter((x) => x.id !== m.id);
    // a deleted meal stays, hidden, until Claude's side knows it is gone
    setMeals((list) => (meal.deleted && !foodSync.connected ? others(list) : [...others(list), meal]));
    foodSync.changed(meal);
  };
  const [updateAvailable, applyUpdate] = useUpdateAvailable();
  useEffect(() => {
    startUpdateChecks();
    void requestPersistence();
    return () => releaseWake.current?.();
  }, []);

  const completed = state.history.filter((h) => h.completed);
  const baseWorkout = useMemo(
    () =>
      generateWorkout({
        dayType: nextDayType(state.history),
        progress: state.progress,
        completedSessions: completed.length,
        variety: varietyFor(state.history, nextDayType(state.history)),
      }),
    [state.history, state.progress, completed.length],
  );
  const extendable = canExtend(baseWorkout, state.progress);
  const workout = extendToday && extendable ? withExtension(baseWorkout, state.progress) : baseWorkout;

  const stopWake = () => {
    wakeToken.current++;
    releaseWake.current?.();
    releaseWake.current = null;
  };

  const startWorkout = () => {
    unlockAudio();
    const token = ++wakeToken.current;
    void keepAwake().then((release) => {
      // the workout may have ended before the lock arrived
      if (token === wakeToken.current) releaseWake.current = release;
      else release();
    });
    const intros = new Set(
      [workout.warmupVariationId, ...workout.exercises.map((e) => e.variationId)].filter(
        (id) => id !== workout.warmupVariationId && (state.introsSeen[id] ?? 0) < 3,
      ),
    );
    session.current = null;
    setScreen({
      name: 'player',
      workout,
      intros,
      startedAt: now().getTime(),
      progressAtStart: state.progress,
      introsSeenAtStart: state.introsSeen,
    });
  };

  /** The session being logged: one log per workout, updated if Extend adds more. */
  const session = useRef<{ logId: string; result: PlayerState; seconds: number; kcal: number } | null>(null);

  /** Log the session the moment the last set ends, so it counts even if Save is never tapped. */
  const recordSession = (result: PlayerState) => {
    if (screen.name !== 'player') return;
    const { startedAt, progressAtStart, introsSeenAtStart } = screen;
    const w = result.workout;
    const seconds = Math.min(3600, Math.max(60, Math.round((now().getTime() - startedAt) / 1000)));
    const kcal = estimateKcal(seconds, weightKg);
    const introsSeen = { ...introsSeenAtStart };
    result.showIntroFor.forEach((id) => (introsSeen[id] = (introsSeen[id] ?? 0) + 1));
    const logId = session.current?.logId ?? newId();
    const log: SessionLog = {
      id: logId,
      date: localDate(new Date(startedAt)),
      startedAt,
      dayType: w.dayType,
      completed: true,
      durationSeconds: seconds,
      kcal,
      extended: !!w.extended,
      exercises: w.exercises.map((e, i) => ({
        ladderId: e.ladderId,
        stepIndex: e.stepIndex,
        setsDone: result.setsDone[i],
        ...(e.extra ? { extra: true } : {}),
      })),
    };
    const isUpdate = session.current !== null;
    session.current = { logId, result, seconds, kcal };
    setState((s) => ({
      ...s,
      progress: applyResults(progressAtStart, w, result.setsDone, []),
      introsSeen,
      history: isUpdate ? s.history.map((h) => (h.id === logId ? log : h)) : [...s.history, log],
    }));
  };

  const showDone = () => {
    if (screen.name !== 'player' || !session.current) return;
    const { logId, result, seconds, kcal } = session.current;
    setExtendToday(false);
    setScreen({ name: 'done', result, logId, progressBefore: screen.progressAtStart, seconds, kcal });
  };

  const exportLog = async (log: SessionLog): Promise<string> => {
    try {
      const r = await shareOrDownload(encodeWorkoutFit(log, { weightKg }), fitFileName(log));
      return r === 'cancelled'
        ? 'Export cancelled.'
        : r === 'failed'
          ? 'Couldn’t open the Share sheet. Try again.'
          : r === 'shared'
          ? 'Garmin file ready. AirDrop it to your Mac, then upload it to Garmin.'
          : 'Garmin file ready in your downloads. Upload it to Garmin Connect.';
    } catch {
      return 'Couldn’t create the Garmin file.';
    }
  };

  /** Save re-applies the session with the optional feedback. */
  const saveWorkout = (feedback: (Feedback | undefined)[]) => {
    if (screen.name !== 'done') return;
    const { result, logId, progressBefore } = screen;
    const w = result.workout;
    setState((s) => ({
      ...s,
      progress: applyResults(progressBefore, w, result.setsDone, feedback),
      history: s.history.map((h) =>
        h.id === logId
          ? { ...h, exercises: h.exercises.map((e, i) => (feedback[i] ? { ...e, feedback: feedback[i] } : e)) }
          : h,
      ),
    }));
    stopWake();
    setScreen({ name: 'dashboard' });
  };

  const overallInput = useMemo<OverallInput>(
    () => ({
      history: state.history,
      meals: state.food?.meals ?? [],
      weights: state.weights ?? [],
      heightCm: state.food?.profile.heightCm,
      health: garmin.health,
      today,
      targetKcal: foodTargets.kcal,
      targetProtein: foodTargets.protein,
      burnedKcal: (d) => burned(d).kcal,
    }),
    [state.history, state.food, state.weights, garmin.health, today, foodTargets, burned],
  );
  const areas = useMemo(() => areasOn(overallInput), [overallInput]);

  const doneToday = isDoneToday(state.history, today);
  const notices = (
    <Notices
      showInstallHint={shouldShowInstallHint({
        userAgent: navigator.userAgent,
        standalone: isStandalone(),
        dismissed: state.installHintDismissed,
      })}
      updateAvailable={updateAvailable}
      onUpdate={applyUpdate}
      onDismissInstallHint={() => setState((s) => ({ ...s, installHintDismissed: true }))}
    />
  );
  const withTabs = (tab: Tab, section: ReactNode) => (
    <div className="with-tabs">
      <Fragment key={`${tab}-${visit}`}>{section}</Fragment>
      <TabBar current={tab} onOpen={open} />
    </div>
  );

  switch (screen.name) {
    case 'player':
      return (
        <Player
          workout={screen.workout}
          intros={screen.intros}
          voice={state.settings.voice}
          progress={screen.progressAtStart}
          introsSeen={screen.introsSeenAtStart}
          onRecord={recordSession}
          onFinish={showDone}
          onQuit={() => {
            stopWake();
            setScreen({ name: 'workout' });
          }}
        />
      );
    case 'done':
      return (
        <Done
          result={screen.result}
          seconds={screen.seconds}
          kcal={screen.kcal}
          movedUpFor={(fb) => movedUp(screen.progressBefore, applyResults(screen.progressBefore, screen.result.workout, screen.result.setsDone, fb))}
          garminStatus={garmin.textFor(state.history.find((h) => h.id === screen.logId))}
          onSave={saveWorkout}
          onExport={() => {
            const log = state.history.find((h) => h.id === screen.logId);
            return log ? exportLog(log) : Promise.resolve('Couldn’t find this workout.');
          }}
        />
      );
    case 'dashboard':
      return withTabs(
        'dashboard',
        <Dashboard
          top={
            <>
              {notices}
              <TodayCard workout={workout} doneToday={doneToday} onStart={startWorkout} onOpen={() => open('workout')} />
            </>
          }
          areas={areas}
          score={scoreOf(areas)}
          onOverall={() => setScreen({ name: 'overall' })}
          history={state.history}
          today={today}
          weightKg={weightKg}
          weights={state.weights}
          meals={meals}
          burned={burned}
          targetKcal={foodTargets.kcal}
          onSaveWeight={(w) => setState((s) => ({ ...s, weights: setWeighIn(s.weights ?? [], w) }))}
          onRemoveWeight={(date) => setState((s) => markGone({ ...s, weights: removeWeighIn(s.weights ?? [], date) }, `w:${date}`, Date.now()))}
          garminStatus={garmin.textFor}
          onExport={exportLog}
        />,
      );
    case 'overall':
      return withTabs(
        'dashboard',
        <Overall
          input={overallInput}
          progress={state.progress}
          steps={Object.entries(garmin.days as WatchDays).flatMap(([date, d]) => (date < today && d.steps !== undefined ? [{ date, value: d.steps }] : []))}
          onBack={() => open('dashboard')}
          onFoodSetup={() => open('food')}
        />,
      );
    case 'settings':
      return withTabs(
        'settings',
        <Settings
          state={state}
          today={today}
          onChange={(next) => {
            // a backup was imported
            if (next.food !== state.food) foodSync.restart(next.food?.meals ?? []);
            const cleared = next.sync && state.settings.weightKg !== undefined && next.settings.weightKg === undefined;
            setState(cleared ? markGone(next, 'kg', Date.now()) : next);
          }}
          devices={{ on: !garmin.link?.alone, status: deviceStatus, set: (on) => garmin.setAlone(!on) }}
          garmin={{ connected: garmin.connected, badCode: garmin.badCode, connect: (t) => garmin.connect(t, now()), disconnect: garmin.disconnect }}
        />,
      );
    case 'food':
      return withTabs(
        'food',
        <Food
          meals={meals}
          profile={foodProfile}
          targets={foodTargets}
          burned={burned}
          today={today}
          weightKg={weightKg}
          sync={foodSync}
          onSaveMeal={saveMeal}
          onProfile={(profile) => setState((s) => ({ ...s, food: { meals: s.food?.meals ?? [], profile } }))}
        />,
      );
    case 'evaluation':
      return (
        <Suspense fallback={<div className="screen sub" />}>
          <Evaluation storage={storage} now={now} onBack={() => setScreen({ name: 'workout' })} />
        </Suspense>
      );
    case 'workout':
      return withTabs(
        'workout',
        <WorkoutTab
          workout={workout}
          extendable={extendable}
          extended={extendToday && extendable}
          onToggleExtend={() => setExtendToday((x) => !x)}
          doneToday={doneToday}
          recentCount={completed.filter((h) => daysBetween(h.date, today) < 7).length}
          notices={notices}
          onStart={startWorkout}
          onEvaluation={() => setScreen({ name: 'evaluation' })}
        />,
      );
  }
}
