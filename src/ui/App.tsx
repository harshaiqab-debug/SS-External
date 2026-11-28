import { useEffect, useMemo, useRef, useState } from 'react';
import { generateWorkout } from '../domain/generator';
import { easeAfterGap, daysBetween, GAP_DAYS, recordCompletion } from '../domain/progression';
import { isDoneToday, lastCompleted, localDate, nextDayType, varietyFor } from '../domain/rotation';
import type { PlayerState } from '../domain/player';
import type { AppState, Feedback, ProgressState, SessionLog, Workout } from '../domain/types';
import { unlockAudio } from '../platform/audio';
import { isStandalone, shouldShowInstallHint } from '../platform/install';
import { keepAwake } from '../platform/wakeLock';
import { loadState, requestPersistence, saveState } from '../storage/store';
import { Done } from './Done';
import { History } from './History';
import { Home } from './Home';
import { Player } from './Player';
import { Settings } from './Settings';
import './styles.css';

type Screen =
  | { name: 'home' }
  | { name: 'player'; workout: Workout; intros: Set<string>; startedAt: number }
  | { name: 'done'; workout: Workout; result: PlayerState; logId: string; progressBefore: ProgressState }
  | { name: 'history' }
  | { name: 'settings' };

interface AppProps {
  storage?: Storage;
  now?: () => Date;
}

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

/** Apply each finished exercise (and any feedback) to progression. */
function applyResults(progress: ProgressState, w: Workout, setsDone: number[], feedback: (Feedback | undefined)[]): ProgressState {
  let out = progress;
  w.exercises.forEach((e, i) => {
    const sets = setsDone[i];
    if (sets >= e.rounds) out = recordCompletion(out, e.ladderId, feedback[i]);
    else if (sets > 0 && feedback[i] === 'too_hard') out = recordCompletion(out, e.ladderId, 'too_hard');
  });
  return out;
}

const newId = () =>
  typeof globalThis.crypto?.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;

export function App({ storage = localStorage, now = () => new Date() }: AppProps) {
  const [today, setToday] = useState(() => localDate(now()));
  const [state, setState] = useState<AppState>(() => initialState(storage, today));
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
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
  useEffect(() => {
    void requestPersistence();
    return () => releaseWake.current?.();
  }, []);

  const completed = state.history.filter((h) => h.completed);
  const workout = useMemo(
    () =>
      generateWorkout({
        dayType: nextDayType(state.history),
        progress: state.progress,
        completedSessions: completed.length,
        variety: varietyFor(state.history, nextDayType(state.history)),
      }),
    [state.history, state.progress, completed.length],
  );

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
    setScreen({ name: 'player', workout, intros, startedAt: now().getTime() });
  };

  /** Log the session the moment the last set ends, so it counts even if Save is never tapped. */
  const finishWorkout = (w: Workout, result: PlayerState, intros: Set<string>, startedAt: number) => {
    const progressBefore = state.progress;
    const introsSeen = { ...state.introsSeen };
    intros.forEach((id) => (introsSeen[id] = (introsSeen[id] ?? 0) + 1));
    const log: SessionLog = {
      id: newId(),
      date: localDate(new Date(startedAt)),
      startedAt,
      dayType: w.dayType,
      completed: true,
      exercises: w.exercises.map((e, i) => ({ ladderId: e.ladderId, stepIndex: e.stepIndex, setsDone: result.setsDone[i] })),
    };
    setState((s) => ({
      ...s,
      progress: applyResults(progressBefore, w, result.setsDone, []),
      introsSeen,
      history: [...s.history, log],
    }));
    setScreen({ name: 'done', workout: w, result, logId: log.id, progressBefore });
  };

  /** Save re-applies the session with the optional feedback. */
  const saveWorkout = (feedback: (Feedback | undefined)[]) => {
    if (screen.name !== 'done') return;
    const { workout: w, result, logId, progressBefore } = screen;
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
    setScreen({ name: 'home' });
  };

  switch (screen.name) {
    case 'player':
      return (
        <Player
          workout={screen.workout}
          intros={screen.intros}
          voice={state.settings.voice}
          progress={state.progress}
          onFinish={(result) => finishWorkout(screen.workout, result, screen.intros, screen.startedAt)}
          onQuit={() => {
            stopWake();
            setScreen({ name: 'home' });
          }}
        />
      );
    case 'done':
      return <Done workout={screen.workout} result={screen.result} onSave={saveWorkout} />;
    case 'history':
      return <History history={state.history} onBack={() => setScreen({ name: 'home' })} />;
    case 'settings':
      return (
        <Settings
          state={state}
          today={today}
          onChange={setState}
          onBack={() => setScreen({ name: 'home' })}
        />
      );
    default:
      return (
        <Home
          workout={workout}
          doneToday={isDoneToday(state.history, today)}
          recentCount={completed.filter((h) => daysBetween(h.date, today) < 7).length}
          showInstallHint={shouldShowInstallHint({
            userAgent: navigator.userAgent,
            standalone: isStandalone(),
            dismissed: state.installHintDismissed,
          })}
          onDismissInstallHint={() => setState((s) => ({ ...s, installHintDismissed: true }))}
          onStart={startWorkout}
          onHistory={() => setScreen({ name: 'history' })}
          onSettings={() => setScreen({ name: 'settings' })}
        />
      );
  }
}
