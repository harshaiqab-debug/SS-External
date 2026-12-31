import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Figure } from '../animation/Figure';
import { VARIATIONS } from '../domain/library';
import { keepAwake } from '../platform/wakeLock';
import { EVALUATIONS, HOLD_TARGETS } from './exercises';
import { Result } from './Result';
import { evaluate } from './score';
import { isValidHeight, loadEvaluations, saveEvaluations, type EvaluationStore } from './store';
import { Cancelled, DownloadError, readClip, trackerReady, VideoError, type Stage } from './tracker';
import type { Evaluation as EvaluationResult, ExerciseSpec } from './types';
import './evaluation.css';

type Step =
  | { name: 'pick' }
  | { name: 'film'; spec: ExerciseSpec; problem?: string }
  | { name: 'reading'; spec: ExerciseSpec; stage: Stage }
  | { name: 'result'; spec: ExerciseSpec; evaluation: EvaluationResult; url: string };

interface Props {
  storage: Storage;
  now: () => Date;
  onBack: () => void;
  /** swapped out in tests, where there is no video or tracker */
  read?: typeof readClip;
}

const PROBLEMS = {
  'no-person': 'I couldn’t see you clearly in this clip. Film in good light, with your whole body in view.',
  'not-side-on': 'This clip isn’t from the side, so the angles would be wrong. Stand side-on to the phone and film again.',
  'no-reps': 'I couldn’t find a complete rep of this exercise. Check that it is the right exercise and that your whole body stays in view.',
  'too-hidden': 'Too many of your joints were hidden to judge this fairly. Check that nothing blocks the view, and film again.',
  unreadable: 'This video couldn’t be read. Try another clip.',
  'too-long': 'This clip is longer than 90 seconds. Trim it in Photos, then try again.',
  'too-short': 'This clip is too short. Film at least one full rep.',
  download: 'The body tracking couldn’t be downloaded. Connect to the internet and try again.',
  other: 'Something went wrong while checking this clip. Try again, or try a shorter clip.',
};
const problemFor = (err: unknown) =>
  err instanceof VideoError ? PROBLEMS[err.reason] : err instanceof DownloadError ? PROBLEMS.download : PROBLEMS.other;

const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const nameOf = (id: string) => VARIATIONS[id].name;

export default function Evaluation({ storage, now, onBack, read = readClip }: Props) {
  const [store, setStore] = useState<EvaluationStore>(() => loadEvaluations(storage));
  const [step, setStep] = useState<Step>({ name: 'pick' });
  const [heightText, setHeightText] = useState(store.heightCm ? String(store.heightCm) : '');
  const [heightError, setHeightError] = useState(false);
  const [slow, setSlow] = useState(false);
  const [holdSeconds, setHoldSeconds] = useState(HOLD_TARGETS[0]);
  const [downloaded, setDownloaded] = useState(true);
  const job = useRef<AbortController | null>(null);
  const clipUrl = useRef<string | null>(null);

  const dropClip = () => {
    if (clipUrl.current) URL.revokeObjectURL(clipUrl.current);
    clipUrl.current = null;
  };
  useEffect(() => {
    void trackerReady().then(setDownloaded);
    return () => {
      job.current?.abort();
      dropClip();
    };
  }, []);
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [step.name]);

  const save = (s: EvaluationStore) => {
    setStore(s);
    saveEvaluations(s, storage);
  };

  const saveHeight = () => {
    const text = heightText.trim();
    const cm = Number(text.replace(',', '.'));
    if (text !== '' && !isValidHeight(cm)) return setHeightError(true);
    setHeightError(false);
    const { heightCm: _drop, ...rest } = store;
    save(text === '' ? rest : { ...rest, heightCm: cm });
  };

  const check = async (ev: ChangeEvent<HTMLInputElement>, spec: ExerciseSpec) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    dropClip();
    const url = (clipUrl.current = URL.createObjectURL(file));
    const mine = (job.current = new AbortController());
    const alive = () => job.current === mine && !mine.signal.aborted;
    setStep({ name: 'reading', spec, stage: { stage: 'download', share: 0 } });
    const awake = keepAwake();
    try {
      const frames = await read(url, (stage) => alive() && setStep({ name: 'reading', spec, stage }), mine.signal);
      if (!alive()) return;
      setDownloaded(true);
      const r = evaluate(frames, spec.id, { heightCm: store.heightCm, slow, holdSeconds });
      if (!r.ok) return setStep({ name: 'film', spec, problem: PROBLEMS[r.problem] });
      const e = r.evaluation;
      const at = now().getTime();
      save({
        ...store,
        results: [
          {
            id: `${at}-${spec.id}`, at, exerciseId: spec.id, score: e.score, reps: e.reps.length,
            failedChecks: e.failedChecks, judgedChecks: e.judgedChecks, ...(e.fixes[0] ? { topFix: e.fixes[0].title } : {}),
          },
          ...store.results,
        ],
      });
      setStep({ name: 'result', spec, evaluation: e, url });
    } catch (err) {
      if (alive() && !(err instanceof Cancelled)) setStep({ name: 'film', spec, problem: problemFor(err) });
    } finally {
      void awake.then((release) => release());
    }
  };

  const toFilm = (spec: ExerciseSpec) => {
    job.current?.abort();
    dropClip();
    setSlow(false);
    setStep({ name: 'film', spec });
  };
  const toPick = () => {
    job.current?.abort();
    dropClip();
    setStep({ name: 'pick' });
  };

  const head = (title: string, back: () => void, label = 'Back') => (
    <header className="sub-head">
      <button className="text-button" onClick={back}>
        {label}
      </button>
      <h1 className="display small">{title}</h1>
    </header>
  );

  if (step.name === 'reading') {
    const { stage, share } = step.stage;
    const percent = Math.round(share * 100);
    return (
      <div className="screen sub ev">
        {head(nameOf(step.spec.id), () => toFilm(step.spec), 'Cancel')}
        <section className="card ev-reading" aria-live="polite">
          <h2 className="setting-title">{stage === 'download' ? 'Getting the body tracking ready' : 'Measuring your movement'}</h2>
          <progress max={100} value={percent} aria-label="Progress" />
          <p className="muted">
            {percent}%. {stage === 'download' ? 'This downloads once.' : 'Keep this screen open until it finishes.'}
          </p>
        </section>
      </div>
    );
  }

  if (step.name === 'result') {
    return (
      <div className="screen sub ev">
        {head(nameOf(step.spec.id), toPick, 'Done')}
        <Result evaluation={step.evaluation} spec={step.spec} url={step.url} />
        <div className="ev-again">
          <button className="secondary-button" onClick={() => toFilm(step.spec)}>
            Check another clip
          </button>
        </div>
      </div>
    );
  }

  if (step.name === 'film') {
    const { spec } = step;
    return (
      <div className="screen sub ev">
        {head(nameOf(spec.id), toPick)}
        {step.problem && (
          <p role="alert" className="card ev-problem">
            {step.problem}
          </p>
        )}
        <div className="ev-demo">
          <Figure variationId={spec.id} playing decorative />
        </div>
        <section className="setting">
          <h2 className="setting-title">Film it like this</h2>
          <ol className="howto-steps">
            <li>Prop the phone up so it stays still. Stand side-on, with your whole body in view.</li>
            <li>Stand tall for a second at the start.</li>
            {spec.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
            <li>{spec.kind === 'hold' ? 'Get into position and hold.' : 'Do about 5 reps.'} Keep the clip under 90 seconds.</li>
          </ol>
        </section>
        {spec.kind === 'hold' ? (
          <section className="setting">
            <label className="field">
              <strong>Hold target</strong>
              <select value={holdSeconds} onChange={(e) => setHoldSeconds(Number(e.target.value))}>
                {HOLD_TARGETS.map((s) => (
                  <option key={s} value={s}>
                    {s} seconds
                  </option>
                ))}
              </select>
            </label>
          </section>
        ) : (
          <section className="setting">
            <label className="toggle">
              <input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} />
              <span>
                <strong>This is a slow set</strong>
                <br />
                <span className="muted">Checks for 3 seconds on the way down.</span>
              </span>
            </label>
          </section>
        )}
        <div className="actions">
          <label className="primary-button file-button">
            Choose or film a clip
            <input type="file" accept="video/*" onChange={(ev) => void check(ev, spec)} />
          </label>
          <p className="ev-small">
            Your video stays on this phone.
            {!downloaded && ' The first check downloads about 21 MB, so use Wi-Fi.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="screen sub ev">
      {head('Exercise evaluation', onBack)}
      <p className="ev-intro">
        <span className="beta-tag">Beta</span> Film a few reps from the side, and see a score and what to fix. This doesn’t change your
        workouts or progress.
      </p>
      <section className="setting">
        <label className="field">
          <strong>Your height (cm)</strong>
          <input
            type="number"
            inputMode="decimal"
            min={120}
            max={230}
            value={heightText}
            aria-invalid={heightError}
            onChange={(e) => setHeightText(e.target.value)}
            onBlur={saveHeight}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          {heightError && (
            <span role="alert" className="message error">
              Enter a height between 120 and 230 cm.
            </span>
          )}
          <span className="muted">Turns the video into centimetres. Without it, some checks are left out.</span>
        </label>
      </section>
      <h2 className="dash-section">Choose an exercise</h2>
      <ul className="plan ev-list">
        {EVALUATIONS.map((spec) => (
          <li key={spec.id}>
            <button className="plan-card ev-pick" onClick={() => toFilm(spec)}>
              <span className="plan-picture">
                <Figure variationId={spec.id} playing={false} decorative />
              </span>
              <span className="plan-name">{nameOf(spec.id)}</span>
            </button>
          </li>
        ))}
      </ul>
      {store.results.length > 0 && (
        <>
          <h2 className="dash-section">Past results</h2>
          <ul className="history">
            {store.results.slice(0, 10).map((r) => (
              <li key={r.id}>
                <div className="history-top">
                  <span className="history-day">{nameOf(r.exerciseId)}</span>
                  <strong>{r.score}</strong>
                </div>
                <p className="history-moves">
                  {day(r.at)}, {r.failedChecks} of {r.judgedChecks} checks flagged.{r.topFix ? ` ${r.topFix}` : ''}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
