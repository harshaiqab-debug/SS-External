import { useState } from 'react';
import type { PlayerState } from '../domain/player';
import type { MovedUp } from '../domain/session';
import type { Feedback } from '../domain/types';
import { DAY_LABEL, targetText, variationName } from './format';

interface DoneProps {
  result: PlayerState;
  seconds: number;
  kcal: number;
  /** what moves up next time, given the current feedback taps */
  movedUpFor: (feedback: (Feedback | undefined)[]) => MovedUp[];
  onSave: (feedback: (Feedback | undefined)[]) => void;
  /** export this workout as a Garmin .fit file; resolves to a short status line */
  onExport: () => Promise<string>;
  /** how the automatic sending to Garmin is going; absent when it isn't set up */
  garminStatus?: string;
}

const OPTIONS: { value: Feedback; label: string }[] = [
  { value: 'too_easy', label: 'Too easy' },
  { value: 'just_right', label: 'Just right' },
  { value: 'too_hard', label: 'Too hard' },
];

export function Done({ result, seconds, kcal, movedUpFor, onSave, onExport, garminStatus }: DoneProps) {
  const workout = result.workout;
  const [feedback, setFeedback] = useState<(Feedback | undefined)[]>(() => workout.exercises.map(() => undefined));
  const doneIdx = workout.exercises.map((_, i) => i).filter((i) => result.setsDone[i] > 0 && !workout.exercises[i].extra);
  const sets = result.setsDone.reduce((a, b) => a + b, 0);
  const ups = movedUpFor(feedback);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const doExport = () => {
    if (exporting) return;
    setExporting(true);
    void onExport()
      .then(setExportStatus)
      .finally(() => setExporting(false));
  };

  return (
    <div className="screen done">
      <header className="home-head">
        <h1 className="display">Workout done</h1>
        <p className="lede">
          {DAY_LABEL[workout.dayType]}
          {workout.extended ? ', extended,' : ''} finished and saved.
        </p>
      </header>

      <div className="stats card">
        <div className="stat">
          <span className="stat-num">{Math.max(1, Math.round(seconds / 60))}</span>
          <span className="stat-unit">min</span>
        </div>
        <div className="stat">
          <span className="stat-num">≈ {kcal}</span>
          <span className="stat-unit">kcal</span>
        </div>
        <div className="stat">
          <span className="stat-num">{sets}</span>
          <span className="stat-unit">{sets === 1 ? 'set' : 'sets'}</span>
        </div>
      </div>

      {ups.length > 0 && (
        <section className="moved-up card" aria-label="Moved up for next time">
          <h2 className="card-label">Moved up for next time</h2>
          <ul>
            {ups.map((u) => (
              <li key={u.ladderId}>
                <span className="moved-name">{variationName(u.variationId)}</span>
                <span className="moved-target">{targetText(u)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="feedback-list">
        <p className="muted">How did each move feel? This is optional.</p>
        {doneIdx.length === 0 && <p className="muted">You skipped every exercise, so nothing will change for next time.</p>}
        {doneIdx.map((i) => {
          const e = workout.exercises[i];
          return (
            <fieldset key={`${e.ladderId}-${i}`} className="feedback-row">
              <legend>{variationName(e.variationId)}</legend>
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
        {garminStatus && (
          <p role="status" aria-label="Garmin" className="export-status">
            {garminStatus}
          </p>
        )}
        {exportStatus && (
          <p role="status" className="export-status">
            {exportStatus}
          </p>
        )}
        <button className="secondary-button" onClick={doExport} disabled={exporting}>
          Export to Garmin
        </button>
        <button className="primary-button" onClick={() => onSave(feedback)}>
          Save workout
        </button>
      </footer>
    </div>
  );
}
