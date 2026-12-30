import { useEffect, useReducer, useRef } from 'react';
import { BodyMap } from '../animation/BodyMap';
import { Figure, FigureSteps } from '../animation/Figure';
import { canExtend, extensionFor } from '../domain/extend';
import { HOWTO } from '../domain/howto';
import { MUSCLES } from '../domain/muscles';
import { cueFor, startPlayer, step, type PlayerState } from '../domain/player';
import type { ProgressState, Workout } from '../domain/types';
import { beep, speak } from '../platform/audio';
import { clock, targetText, variationName } from './format';

/** never replay more than 15 minutes of missed time */
const MAX_CATCH_UP_SECONDS = 900;

interface PlayerProps {
  workout: Workout;
  intros: Set<string>;
  voice: boolean;
  /** used to decide whether "5 more minutes" fits */
  progress: ProgressState;
  /** how often each move's intro has been shown, to decide intros for moves added by Extend */
  introsSeen: Record<string, number>;
  /** called each time the last set ends (also after an extension): log it right away */
  onRecord: (result: PlayerState) => void;
  /** go to the Done screen */
  onFinish: (result: PlayerState) => void;
  onQuit: () => void;
}

export function Player({ workout, intros, voice, progress, introsSeen, onRecord, onFinish, onQuit }: PlayerProps) {
  const [s, dispatch] = useReducer(step, undefined, () => startPlayer(workout, intros));
  const prev = useRef(s);
  const finished = useRef(false);
  const recordedAt = useRef(-1);
  const offerExtend = s.phase === 'done' && !s.workout.extended && canExtend(s.workout, progress);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scroller.current?.scrollTo?.({ top: 0 });
  }, [s.phase, s.exerciseIndex, s.round]);

  // Count real seconds, not interval callbacks: iOS stops timers while the phone is
  // locked or the app is in the background, so catch up from the clock instead.
  const lastTick = useRef(Date.now());
  useEffect(() => {
    const catchUp = () => {
      const now = Date.now();
      const elapsed = Math.floor((now - lastTick.current) / 1000);
      if (elapsed <= 0) return;
      lastTick.current += elapsed * 1000;
      for (let i = 0; i < Math.min(elapsed, MAX_CATCH_UP_SECONDS); i++) dispatch({ type: 'tick' });
    };
    const onVisible = () => {
      if (document.visibilityState !== 'hidden') catchUp();
    };
    const id = setInterval(catchUp, 250);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    const cue = cueFor(prev.current, s);
    prev.current = s;
    if (cue.beep) beep(s.remaining !== null && s.remaining <= 3 && s.remaining > 0 ? 660 : 880);
    if (cue.say) speak(cue.say, voice);
    if (s.phase === 'done' && recordedAt.current !== s.workout.exercises.length) {
      recordedAt.current = s.workout.exercises.length;
      onRecord(s);
    }
    if (s.phase === 'done' && !finished.current && !offerExtend) {
      finished.current = true;
      onFinish(s);
    }
  }, [s, voice, onRecord, onFinish, offerExtend]);

  const keepGoing = () => {
    const added = extensionFor(s.workout, progress);
    const newIntros = added
      .filter((e) => !e.extra)
      .map((e) => e.variationId)
      .filter((id) => !s.showIntroFor.has(id) && (introsSeen[id] ?? 0) < 3);
    dispatch({ type: 'extend', exercises: added, intros: newIntros });
  };
  const finishNow = () => {
    if (finished.current) return;
    finished.current = true;
    onFinish(s);
  };

  const ex = s.workout.exercises[s.exerciseIndex];
  const total = s.workout.exercises.length;

  const quit = () => {
    if (typeof confirm !== 'function' || confirm('End this workout? It will not be saved.')) onQuit();
  };

  const pauseButton = (
    <button className="secondary-button" onClick={() => dispatch({ type: s.paused ? 'resume' : 'pause' })}>
      {s.paused ? 'Resume' : 'Pause'}
    </button>
  );

  return (
    <div ref={scroller} className={`screen player phase-${s.phase}`}>
      <header className="player-top">
        <ol className="progress" aria-label={`Exercise ${Math.min(s.exerciseIndex + 1, total)} of ${total}`}>
          {s.workout.exercises.map((e, i) => (
            <li
              key={`${e.ladderId}-${i}`}
              className={
                s.phase !== 'warmup' && i < s.exerciseIndex ? 'done' : s.phase !== 'warmup' && i === s.exerciseIndex ? 'current' : ''
              }
            />
          ))}
        </ol>
        <button className="text-button" onClick={quit} aria-label="End workout">
          End
        </button>
      </header>

      {s.phase === 'warmup' && (
        <main className="stage">
          <Figure variationId={s.workout.warmupVariationId} playing={!s.paused} />
          <h2 className="stage-title">Warm-up</h2>
          <p className="stage-sub">{variationName(s.workout.warmupVariationId)}</p>
          <p className="big-number" aria-live="off">
            {clock(s.remaining ?? 0)}
          </p>
          <div className="actions">
            <button className="primary-button" onClick={() => dispatch({ type: 'skip' })}>
              Skip warm-up
            </button>
            {pauseButton}
          </div>
        </main>
      )}

      {s.phase === 'intro' && (
        <main className="stage">
          <Figure variationId={ex.variationId} playing />
          <h2 className="stage-title">{variationName(ex.variationId)}</h2>
          <p className="stage-sub">
            New move. {ex.rounds} rounds of {targetText(ex)}
            {ex.tempo === 'slow' ? ', 3 seconds on the way down' : ''}.
          </p>
          <HowToBody variationId={ex.variationId} />
          <div className="actions">
            <button className="primary-button" onClick={() => dispatch({ type: 'introDone' })}>
              Start exercise
            </button>
            <button className="secondary-button" onClick={() => dispatch({ type: 'skip' })}>
              Skip exercise
            </button>
          </div>
        </main>
      )}

      {s.phase === 'work' && (
        <main className="stage">
          <Figure variationId={ex.variationId} playing={!s.paused} />
          <h2 className="stage-title">{variationName(ex.variationId)}</h2>
          <p className="big-number">
            {ex.target.kind === 'reps' ? (
              <>
                {ex.target.reps}
                <span className="unit"> reps</span>
              </>
            ) : (
              clock(s.remaining ?? 0)
            )}
          </p>
          <p className="stage-sub">
            Round {s.round} of {ex.rounds}
            {s.side ? `, ${s.side} side` : ''}
            {ex.tempo === 'slow' ? ', 3 seconds down' : ''}
          </p>
          <details className="howto">
            <summary>How to do it</summary>
            <HowToBody variationId={ex.variationId} />
          </details>
          <div className="actions">
            {ex.target.kind === 'reps' ? (
              <button className="primary-button" onClick={() => dispatch({ type: 'setDone' })}>
                {s.side === 'left' ? 'Left side done' : 'Set done'}
              </button>
            ) : (
              pauseButton
            )}
            <button className="secondary-button" onClick={() => dispatch({ type: 'skip' })}>
              Skip exercise
            </button>
          </div>
        </main>
      )}

      {s.phase === 'done' && offerExtend && (
        <main className="stage extend-offer">
          <h2 className="stage-title">Got 5 more minutes?</h2>
          <p className="stage-sub">
            Keep going with{' '}
            {extensionFor(s.workout, progress)
              .map((e) => (e.extra ? `one more round of ${variationName(e.variationId)}` : variationName(e.variationId)))
              .filter((t, i, all) => all.indexOf(t) === i)
              .join(', ')}
            .
          </p>
          <div className="actions">
            <button className="primary-button" onClick={keepGoing}>
              Keep going
            </button>
            <button className="secondary-button" onClick={finishNow}>
              Finish
            </button>
          </div>
        </main>
      )}

      {s.phase === 'rest' && (
        <main className="stage rest">
          <h2 className="stage-title">Rest</h2>
          <p className="big-number">{clock(s.remaining ?? 0)}</p>
          <RestNext s={s} />
          <div className="actions">
            <button className="primary-button" onClick={() => dispatch({ type: 'setDone' })}>
              Skip rest
            </button>
            {pauseButton}
          </div>
        </main>
      )}
    </div>
  );
}

function RestNext({ s }: { s: PlayerState }) {
  const ex = s.workout.exercises[s.exerciseIndex];
  const sameAgain = s.round < ex.rounds;
  const next = sameAgain ? ex : s.workout.exercises[s.exerciseIndex + 1];
  if (!next) return null;
  return (
    <div className="up-next">
      <div className="up-next-thumb">
        <Figure variationId={next.variationId} playing decorative />
      </div>
      <p>
        {sameAgain ? `Round ${s.round + 1} of ${ex.rounds}` : 'Up next'}
        <br />
        <strong>{variationName(next.variationId)}</strong>, {targetText(next)}
      </p>
    </div>
  );
}

function HowToBody({ variationId }: { variationId: string }) {
  const h = HOWTO[variationId];
  if (!h) return null;
  return (
    <div className="howto-body">
      <FigureSteps variationId={variationId} />
      <div className="howto-worked">
        <p className="howto-muscles">
          <strong>Works:</strong> {h.muscles}
        </p>
        <BodyMap {...MUSCLES[variationId]} />
      </div>
      <ol className="howto-steps">
        {h.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="howto-mistake">
        <strong>Avoid:</strong> {h.mistake}
      </p>
    </div>
  );
}
