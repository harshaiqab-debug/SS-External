import { Figure } from '../animation/Figure';
import { BodyMap } from '../animation/BodyMap';
import { muscleList, musclesFor } from '../domain/muscles';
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
  /** today's calories; undefined before any food was logged */
  foodLeft?: { value: string; unit: string };
  onFood: () => void;
  onEvaluation: () => void;
}

export function Home(p: HomeProps) {
  const { workout } = p;
  const minutes = Math.max(1, Math.round(workout.estimatedSeconds / 60));
  const worked = musclesFor(workout.exercises.map((e) => e.variationId));
  const rounds = workout.exercises[0]?.rounds ?? 2;

  return (
    <div className="screen home">
      <div className="home-top">
        <nav className="home-links">
          <button className="text-button" onClick={p.onDashboard}>
            Dashboard
          </button>
          <button className="text-button" onClick={p.onFood}>
            Food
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
      )}

      <ol className="plan" aria-label={p.doneToday ? 'Tomorrow’s exercises' : 'Today’s exercises'}>
        {workout.exercises.map((e, i) => (
          <li key={`${e.ladderId}-${i}`} className="plan-card">
            <div className="plan-picture">
              <Figure variationId={e.variationId} playing decorative />
              <span className="plan-number" aria-hidden="true">
                {i + 1}
              </span>
            </div>
            <span className="plan-name">{variationName(e.variationId)}</span>
            <span className="plan-target">
              {e.rounds} × {targetText(e)}
              {e.tempo === 'slow' ? ', slow' : ''}
            </span>
          </li>
        ))}
      </ol>

      <section className="worked">
        <BodyMap {...worked} />
        <div>
          <h2 className="worked-title">{p.doneToday ? 'Muscles it works' : 'Muscles worked'}</h2>
          <p className="worked-main">Mostly {muscleList(worked.main)}.</p>
          {worked.helping.length > 0 && <p className="worked-helping">Also {muscleList(worked.helping)}.</p>}
        </div>
      </section>

      <button className="card evaluation-entry" onClick={p.onFood}>
        <span>
          <strong>Food today</strong>
          <br />
          <span className="muted">{p.foodLeft ? `${p.foodLeft.value} ${p.foodLeft.unit}` : 'Tell Claude what you ate, see your calories here.'}</span>
        </span>
        <span aria-hidden="true">›</span>
      </button>

      <button className="card evaluation-entry" onClick={p.onEvaluation}>
        <span>
          <strong>Exercise evaluation</strong> <span className="beta-tag">Beta</span>
          <br />
          <span className="muted">Check your form from a video.</span>
        </span>
        <span aria-hidden="true">›</span>
      </button>

      <footer className="home-foot">
        {p.recentCount > 0 && (
          <p className="streak">
            {p.recentCount} {p.recentCount === 1 ? 'workout' : 'workouts'} in the last 7 days
          </p>
        )}
        {p.doneToday ? (
          <button className="secondary-button" onClick={p.onStart}>
            Do it now instead
          </button>
        ) : (
          <button className="primary-button" onClick={p.onStart}>
            Start workout
          </button>
        )}
      </footer>
    </div>
  );
}
