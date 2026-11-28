import { useState } from 'react';
import type { PlayerState } from '../domain/player';
import type { Feedback, Workout } from '../domain/types';
import { DAY_LABEL, variationName } from './format';

interface DoneProps {
  workout: Workout;
  result: PlayerState;
  onSave: (feedback: (Feedback | undefined)[]) => void;
}

const OPTIONS: { value: Feedback; label: string }[] = [
  { value: 'too_easy', label: 'Too easy' },
  { value: 'just_right', label: 'Just right' },
  { value: 'too_hard', label: 'Too hard' },
];

export function Done({ workout, result, onSave }: DoneProps) {
  const [feedback, setFeedback] = useState<(Feedback | undefined)[]>(() => workout.exercises.map(() => undefined));
  const doneIdx = workout.exercises.map((_, i) => i).filter((i) => result.setsDone[i] > 0);

  return (
    <div className="screen done">
      <header className="home-head">
        <h1 className="display">Workout done</h1>
        <p className="lede">{DAY_LABEL[workout.dayType]} finished and saved. How did each move feel? This is optional.</p>
      </header>

      <div className="feedback-list">
        {doneIdx.length === 0 && <p className="muted">You skipped every exercise, so nothing will change for next time.</p>}
        {doneIdx.map((i) => {
          const e = workout.exercises[i];
          const name = variationName(e.variationId);
          return (
            <fieldset key={e.ladderId} className="feedback-row">
              <legend>{name}</legend>
              <div className="segmented">
                {OPTIONS.map((o) => (
                  <label key={o.value} className={`seg seg-${o.value}`}>
                    <input
                      type="radio"
                      name={`fb-${i}`}
                      value={o.value}
                      checked={feedback[i] === o.value}
                      onChange={() => setFeedback((f) => f.map((x, j) => (j === i ? o.value : x)))}
                    />
                    <span>{o.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>

      <footer className="home-foot">
        <button className="primary-button" onClick={() => onSave(feedback)}>
          Save workout
        </button>
      </footer>
    </div>
  );
}
