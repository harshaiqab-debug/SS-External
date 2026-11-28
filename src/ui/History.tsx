import { LADDERS } from '../domain/library';
import type { SessionLog } from '../domain/types';
import { DAY_LABEL, prettyDate, variationName } from './format';

export function History({ history, onBack }: { history: SessionLog[]; onBack: () => void }) {
  const done = history
    .filter((h) => h.completed)
    .sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1));

  return (
    <div className="screen sub">
      <header className="sub-head">
        <button className="text-button" onClick={onBack}>
          Back
        </button>
        <h1 className="display small">History</h1>
      </header>
      {done.length === 0 ? (
        <p className="muted">No workouts yet. Your finished workouts will appear here.</p>
      ) : (
        <ul className="history">
          {done.map((h) => (
            <li key={h.id}>
              <div className="history-top">
                <span className="history-day">{DAY_LABEL[h.dayType]}</span>
                <span className="muted">{prettyDate(h.date)}</span>
              </div>
              <p className="history-moves">
                {h.exercises
                  .filter((e) => e.setsDone > 0)
                  .map((e) => {
                    const step = LADDERS[e.ladderId]?.steps[e.stepIndex];
                    return `${step ? variationName(step.variationId) : e.ladderId} ×${e.setsDone}`;
                  })
                  .join(', ') || 'All exercises skipped'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
