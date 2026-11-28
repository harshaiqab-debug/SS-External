import { Figure } from '../animation/Figure';
import type { Workout } from '../domain/types';
import { DAY_FOCUS, DAY_LABEL, targetText, variationName } from './format';

interface HomeProps {
  workout: Workout;
  extendable: boolean;
  extended: boolean;
  onToggleExtend: () => void;
  doneToday: boolean;
  recentCount: number;
  showInstallHint: boolean;
  updateAvailable: boolean;
  onUpdate: () => void;
  onDismissInstallHint: () => void;
  onStart: () => void;
  onDashboard: () => void;
  onSettings: () => void;
}

export function Home(p: HomeProps) {
  const { workout } = p;
  const minutes = Math.max(1, Math.round(workout.estimatedSeconds / 60));
  const rounds = workout.exercises[0]?.rounds ?? 2;

  return (
    <div className="screen home">
      <div className="home-top">
        <nav className="home-links">
          <button className="text-button" onClick={p.onDashboard}>
            Dashboard
          </button>
          <button className="text-button" onClick={p.onSettings}>
            Settings
          </button>
        </nav>
      </div>
      {p.updateAvailable && (
        <aside className="update-banner card" aria-live="polite">
          <p>A new version is ready.</p>
          <button className="primary-button small" onClick={p.onUpdate}>
            Update now
          </button>
        </aside>
      )}
      {p.showInstallHint && (
        <aside className="install-hint">
          <p>
            Install this app: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. It then opens full screen
            and works without signal in the gym.
          </p>
          <button className="text-button" onClick={p.onDismissInstallHint}>
            Got it
          </button>
        </aside>
      )}

      {p.doneToday ? (
        <header className="home-head">
          <h1 className="display">Done for today</h1>
          <p className="lede">Tomorrow: {DAY_LABEL[workout.dayType]}</p>
          <p className="muted">Rest up. Your next workout will be ready here tomorrow.</p>
        </header>
      ) : (
        <>
          <header className="home-head">
            <h1 className="display">{DAY_LABEL[workout.dayType]}</h1>
            <p className="lede">
              {DAY_FOCUS[workout.dayType]}. About {minutes} minutes, {rounds} rounds of each.
            </p>
            <button
              className={`chip${p.extended ? ' on' : ''}`}
              aria-pressed={p.extended}
              disabled={!p.extendable && !p.extended}
              title={p.extendable || p.extended ? undefined : 'No room to extend today'}
              onClick={p.onToggleExtend}
            >
              +5 min
            </button>
          </header>

          <ol className="plan">
            {workout.exercises.map((e, i) => (
              <li key={`${e.ladderId}-${i}`} className="plan-row">
                <div className="plan-thumb">
                  <Figure variationId={e.variationId} playing={false} decorative />
                </div>
                <div className="plan-text">
                  <span className="plan-name">{variationName(e.variationId)}</span>
                  <span className="plan-target">
                    {e.rounds} × {targetText(e)}
                    {e.tempo === 'slow' ? ', slow' : ''}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}

      <footer className="home-foot">
        {p.recentCount > 0 && (
          <p className="streak">
            {p.recentCount} {p.recentCount === 1 ? 'workout' : 'workouts'} in the last 7 days
          </p>
        )}
        {!p.doneToday && (
          <button className="primary-button" onClick={p.onStart}>
            Start workout
          </button>
        )}
      </footer>
    </div>
  );
}
