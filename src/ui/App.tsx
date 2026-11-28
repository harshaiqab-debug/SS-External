import { useEffect, useMemo, useRef, useState } from 'react';
import { generateWorkout } from '../domain/generator';
import { easeAfterGap, daysBetween, GAP_DAYS, recordCompletion } from '../domain/progression';
import { isDoneToday, lastCompleted, localDate, nextDayType } from '../domain/rotation';
import type { PlayerState } from '../domain/player';
import type { AppState, Feedback, SessionLog, Workout } from '../domain/types';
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
  | { name: 'done'; workout: Workout; intros: Set<string>; startedAt: number; result: PlayerState }
  | { name: 'history' }
  | { name: 'settings' };

interface AppProps {
  storage?: Storage;
  now?: () => Date;
}

/** Load state and, once per gap, step every exercise back after more than GAP_DAYS off. */
function initialState(storage: Storage, today: string): AppState {
  const s = loadState(storage);
  const last = lastCompleted(s.history);
  if (!last || s.gapEasedAfter === last.date || daysBetween(last.date, today) <= GAP_DAYS) return s;
  const eased = { ...s, progress: easeAfterGap(s.progress, last.date, today), gapEasedAfter: last.date };
  saveState(eased, storage);
  return eased;
}

const newId = () =>
  typeof globalThis.crypto?.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;

export function App({ storage = localStorage, now = () => new Date() }: AppProps) {
  const today = localDate(now());
  const [state, setState] = useState<AppState>(() => initialState(storage, today));
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const releaseWake = useRef<(() => void) | null>(null);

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
        variety: completed.length,
      }),
    [state.history, state.progress, completed.length],
  );

  const stopWake = () => {
    releaseWake.current?.();
    releaseWake.current = null;
  };

  const startWorkout = () => {
    unlockAudio();
    void keepAwake().then((release) => (releaseWake.current = release));
    const intros = new Set(
      [workout.warmupVariationId, ...workout.exercises.map((e) => e.variationId)].filter(
        (id) => id !== workout.warmupVariationId && (state.introsSeen[id] ?? 0) < 3,
      ),
    );
    setScreen({ name: 'player', workout, intros, startedAt: now().getTime() });
  };

  const saveWorkout = (feedback: (Feedback | undefined)[]) => {
    if (screen.name !== 'done') return;
    const { workout: w, result, intros, startedAt } = screen;
    let progress = state.progress;
    w.exercises.forEach((e, i) => {
      const sets = result.setsDone[i];
      if (sets >= e.rounds) progress = recordCompletion(progress, e.ladderId, feedback[i]);
      else if (sets > 0 && feedback[i] === 'too_hard') progress = recordCompletion(progress, e.ladderId, 'too_hard');
    });
    const introsSeen = { ...state.introsSeen };
    intros.forEach((id) => (introsSeen[id] = (introsSeen[id] ?? 0) + 1));
    const log: SessionLog = {
      id: newId(),
      date: localDate(now()),
      startedAt,
      dayType: w.dayType,
      completed: true,
      exercises: w.exercises.map((e, i) => ({
        ladderId: e.ladderId,
        stepIndex: e.stepIndex,
        setsDone: result.setsDone[i],
        ...(feedback[i] ? { feedback: feedback[i] } : {}),
      })),
    };
    setState((s) => ({ ...s, progress, introsSeen, history: [...s.history, log] }));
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
          onFinish={(result) => setScreen({ ...screen, name: 'done', result })}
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
