import { useEffect, useReducer, useRef } from 'react';
import { Figure } from '../animation/Figure';
import { VARIATIONS } from '../domain/library';
import { cueFor, startPlayer, step, type PlayerState } from '../domain/player';
import type { Workout } from '../domain/types';
import { beep, speak } from '../platform/audio';
import { clock, targetText, variationName } from './format';

interface PlayerProps {
  workout: Workout;
  intros: Set<string>;
  voice: boolean;
  onFinish: (result: PlayerState) => void;
  onQuit: () => void;
}

export function Player({ workout, intros, voice, onFinish, onQuit }: PlayerProps) {
  const [s, dispatch] = useReducer(step, undefined, () => startPlayer(workout, intros));
  const prev = useRef(s);

  useEffect(() => {
    const id = setInterval(() => dispatch({ type: 'tick' }), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const cue = cueFor(prev.current, s);
    prev.current = s;
    if (cue.beep) beep(s.remaining !== null && s.remaining <= 3 && s.remaining > 0 ? 660 : 880);
    if (cue.say) speak(cue.say, voice);
    if (s.phase === 'done') onFinish(s);
  }, [s, voice, onFinish]);

  const ex = workout.exercises[s.exerciseIndex];
  const total = workout.exercises.length;

  const quit = () => {
    if (typeof confirm !== 'function' || confirm('End this workout? It will not be saved.')) onQuit();
  };

  const pauseButton = (
    <button className="secondary-button" onClick={() => dispatch({ type: s.paused ? 'resume' : 'pause' })}>
      {s.paused ? 'Resume' : 'Pause'}
    </button>
  );

  return (
    <div className={`screen player phase-${s.phase}`}>
      <header className="player-top">
        <ol className="progress" aria-label={`Exercise ${Math.min(s.exerciseIndex + 1, total)} of ${total}`}>
          {workout.exercises.map((e, i) => (
            <li
              key={e.ladderId}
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
          <Figure variationId={workout.warmupVariationId} playing={!s.paused} />
          <h2 className="stage-title">Warm-up</h2>
          <p className="stage-sub">{variationName(workout.warmupVariationId)}</p>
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
          <ul className="cues">
            {VARIATIONS[ex.variationId].cues.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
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
        <Figure variationId={next.variationId} playing={false} decorative />
      </div>
      <p>
        {sameAgain ? `Round ${s.round + 1} of ${ex.rounds}` : 'Up next'}
        <br />
        <strong>{variationName(next.variationId)}</strong>, {targetText(next)}
      </p>
    </div>
  );
}
