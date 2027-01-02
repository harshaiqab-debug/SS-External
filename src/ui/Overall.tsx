import { useMemo, useState } from 'react';
import { BodyMap } from '../animation/BodyMap';
import { bmi, bmiRange, healthyWeights, latestTrend, pointsOf, weeklyTrend, type Metric, type Point, type WatchHealth } from '../domain/health';
import { LADDERS } from '../domain/library';
import { MUSCLE_NAME, muscleList, type Muscle } from '../domain/muscles';
import {
  ACTIVE_MINUTES,
  areasOn,
  climbs as climbsOf,
  dayNumber,
  ENOUGH_SETS,
  scoreHistory,
  scoreOf,
  setsPerMuscle,
  startDate,
  trainedMuscles,
  weakest,
  weekRows,
  type Climb,
  type OverallInput,
} from '../domain/overall';
import { foodBetween } from '../domain/food';
import { addDays } from '../domain/stats';
import type { ProgressState } from '../domain/types';
import { Big, Card } from './Card';
import { prettyDate, targetText, variationName } from './format';
import { Overview } from './Overview';

interface OverallProps {
  input: OverallInput;
  progress: ProgressState;
  /** steps on finished days, from the watch */
  steps: Point[];
  onBack: () => void;
  onFoodSetup: () => void;
}

const SHOWN = 5;
/** how far back the small graphs go */
const GRAPH_DAYS = 90;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const num = (n: number) => Math.round(n).toLocaleString('en-GB');
const signed = (n: number, digits: number) =>
  `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const dayMonth = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const setsText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** A small graph; the numbers themselves are in the card's text. `span` keeps small wobbles looking small. */
function Spark({ points, today, span, wide = false }: { points: Point[]; today: string; span?: number; wide?: boolean }) {
  const shown = points.filter((p) => p.date >= addDays(today, -GRAPH_DAYS));
  if (shown.length < 2) return null;
  const W = wide ? 320 : 140;
  const day = (d: string) => Date.parse(d);
  const [t0, t1] = [day(shown[0].date), day(shown[shown.length - 1].date)];
  const values = shown.map((p) => p.value);
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const range = Math.max(hi - lo, span ?? Math.abs(hi) * 0.03) || 1;
  const x = (p: Point) => 6 + ((day(p.date) - t0) / (t1 - t0)) * (W - 12);
  const y = (p: Point) => 20 - ((p.value - (lo + hi) / 2) / range) * 28;
  const last = shown[shown.length - 1];
  return (
    <>
      <svg viewBox={`0 0 ${W} 40`} className="spark" aria-hidden="true">
        <polyline points={shown.map((p) => `${x(p).toFixed(1)},${y(p).toFixed(1)}`).join(' ')} className="weight-line" />
        <circle cx={x(last)} cy={y(last)} r="4.5" className="weight-dot picked" />
      </svg>
      <p className="spark-ends" aria-hidden="true">
        <span>{dayMonth(shown[0].date)}</span>
        <span>{dayMonth(last.date)}</span>
      </p>
    </>
  );
}

function Strength({ climbs, stepsUp }: { climbs: Climb[]; stepsUp: number }) {
  const [all, setAll] = useState(false);
  if (climbs.length === 0) return <p className="dash-note">Your exercises show up here after your first workout.</p>;
  return (
    <>
      <Big value={stepsUp} unit={stepsUp === 1 ? 'step up since you started' : 'steps up since you started'} />
      <p className="dash-note">Each exercise gets harder in steps. Finish every set twice, or call it too easy, and it moves up.</p>
      <ul className="gains">
        {(all ? climbs : climbs.slice(0, SHOWN)).map((c) => {
          const steps = LADDERS[c.ladderId].steps;
          const at = steps[c.now];
          return (
            <li key={c.ladderId}>
              <div className="gain-top">
                <span>
                  {variationName(at.variationId)}, {targetText({ target: at.target, perSide: false })}
                </span>
                <span>
                  {c.now + 1} of {c.steps}
                </span>
              </div>
              <div className="ladder" aria-hidden="true">
                {steps.map((_, i) => (
                  <b key={i} className={i > c.now ? '' : i > c.from ? 'now' : 'was'} />
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      <ul className="legend" aria-label="Legend">
        <li>
          <i className="sw sw-was" /> Where you started
        </li>
        <li>
          <i className="sw sw-now" /> Gained since
        </li>
      </ul>
      {climbs.length > SHOWN && (
        <button className="text-button export-link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${climbs.length} exercises`}
        </button>
      )}
    </>
  );
}

function Sign({ good, title, text }: { good: boolean; title: string; text: string }) {
  return (
    <li className={good ? 'sign good' : 'sign'}>
      <span aria-hidden="true">{good ? '✓' : ''}</span>
      <p>
        <strong>
          {title}: {good ? 'yes' : 'not yet'}
        </strong>
        {text}
      </p>
    </li>
  );
}

/** A number from the watch: this week's average, its graph, and the change since the start. */
function WatchTile(p: { label: string; points: Point[]; unit: string; digits?: number; note?: string; today: string; start?: string; kind?: 'average' | 'latest' | 'week' }) {
  const { points, digits = 0, unit, kind = 'average' } = p;
  const latest = latestTrend(points, p.start);
  const { now, change } = kind === 'latest' ? latest : weeklyTrend(points, p.today, p.start);
  if (now === undefined) return null;
  const week = (until: string) => points.filter((x) => x.date >= addDays(until, -6) && x.date <= until).reduce((a, x) => a + x.value, 0);
  // the graph shows the same 7 days as the big number, so single days don't hide the direction
  const graph =
    kind === 'latest' ? points : kind === 'week' ? points.slice(6).map((x) => ({ ...x, value: week(x.date) })) : points.map((x) => ({ ...x, value: weeklyTrend(points, x.date).now! }));
  const shown = kind === 'week' ? week(p.today) : now;
  return (
    <Card label={p.label} className="watch-tile">
      <Big value={shown.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits })} unit={unit} />
      <Spark points={graph} today={p.today} />
      <p className="dash-note">
        {kind === 'latest' ? `Measured ${dayMonth(latest.date!)}.` : kind === 'week' ? 'In the last 7 days.' : 'Average of 7 days.'}
        {kind === 'week' ? '' : since(change, digits)} {p.note}
      </p>
    </Card>
  );
}

const since = (change: number | undefined, digits: number, unit = '') =>
  change === undefined ? '' : Number(Math.abs(change).toFixed(digits)) === 0 ? ' No change since you started.' : ` ${signed(change, digits)}${unit} since you started.`;

export function Overall({ input, progress, steps, onBack, onFoodSetup }: OverallProps) {
  const { history, today, weights, heightCm, health, targetProtein } = input;
  const start = startDate(history);
  const areas = useMemo(() => areasOn(input), [input]);
  const scores = useMemo(() => scoreHistory(input), [input]);
  const score = scoreOf(areas);
  const scoreTrend = latestTrend(scores);
  const climbs = climbsOf(history, progress);
  const stepsUp = climbs.reduce((n, c) => n + Math.max(0, c.now - c.from), 0);
  const sets = setsPerMuscle(history, addDays(today, -6), today);
  const trained = trainedMuscles(sets);
  const weeks = weekRows(history, input.meals, weights, today);
  const low = weakest(areas);
  const missing = areas.filter((a) => a.points === undefined).map((a) => a.label);
  const protein = foodBetween(input.meals, addDays(today, -7), addDays(today, -1), today).average?.protein;

  const weightPoints = weights.map((w) => ({ date: w.date, value: w.kg }));
  const weight = latestTrend(weightPoints, start);
  const kg = weight.now;
  const bmiNow = kg && heightCm ? bmi(kg, heightCm) : undefined;
  const healthy = heightCm ? healthyWeights(heightCm) : undefined;

  const get = (m: Metric) => pointsOf(health?.[m], today);
  const tile = { today, start };
  const fromWatch = Object.keys(health ?? {}).length > 0;
  const deep = weeklyTrend(get('deep'), today).now;
  const rem = weeklyTrend(get('rem'), today).now;
  const younger = latestTrend(get('younger')).now;

  const muscles = (Object.keys(sets) as Muscle[]).sort((a, b) => sets[b] - sets[a]);
  const most = Math.max(ENOUGH_SETS * 2, ...Object.values(sets));
  const some = muscles.filter((m) => sets[m] > 0 && !trained.includes(m));
  const proteinGood = protein !== undefined && targetProtein !== undefined && protein >= 0.9 * targetProtein;

  return (
    <div className="screen dash overall">
      <header className="sub-head">
        <button className="text-button" onClick={onBack}>
          ‹ Dashboard
        </button>
      </header>
      <h1 className="dash-head">
        Overall progress.
        <span>{start ? `Day ${dayNumber(start, today)}.` : 'Day one is next.'}</span>
      </h1>
      <p className="dash-empty">{start ? `Since your first workout on ${prettyDate(start)}.` : 'Finish your first workout and this page starts to fill.'}</p>

      <div className="dash-grid">
        <Card label="Health score" className="wide">
          <Overview areas={areas} score={score} />
          {score === undefined ? (
            <p className="overview-next">The score appears once two of the four areas have data.</p>
          ) : (
            <>
              {low && (
                <p className="overview-next">
                  Most room to improve: {low.label}, {low.text}.
                </p>
              )}
              {missing.length > 0 && <p className="dash-note">Not counted yet, because there is no data: {missing.join(', ')}.</p>}
              {scores.length > 1 && (
                <div className="score-graph">
                  <Spark points={scores} today={today} span={20} wide />
                  <p className="dash-note">Your score by day.{scoreTrend.change === undefined ? '' : ` ${scoreTrend.change === 0 ? 'The same as' : `${signed(scoreTrend.change, 0)} against`} your first full week.`}</p>
                </div>
              )}
            </>
          )}
          <details className="overview-how">
            <summary>How the score is worked out</summary>
            {areas.map((a) => (
              <div key={a.key}>
                <h3>
                  {a.label}
                  {a.points === undefined ? '' : `, ${Math.round(a.points)} points`}
                </h3>
                <ul>
                  {a.parts.map((p) => (
                    <li key={p.label}>
                      <span>
                        {p.label}: {p.text}
                      </span>
                      <span>{Math.round(p.points)}</span>
                    </li>
                  ))}
                  {a.parts.length === 0 && <li>No data yet</li>}
                </ul>
              </div>
            ))}
            <p className="dash-note">
              It looks at the last 7 days. Each area is the average of its parts, and the score is the average of the areas. A food day is near your target from a
              quarter below to a tenth above it. This is the app’s own sum, not a medical score.
            </p>
          </details>
        </Card>
      </div>

      <h2 className="dash-section">Your body</h2>
      <div className="dash-grid">
        <Card label="Weight">
          {kg === undefined ? (
            <p className="dash-note">Add your weight on the Dashboard to see it here.</p>
          ) : (
            <>
              <Big value={kg.toFixed(1)} unit="kg" />
              <Spark points={weightPoints} today={today} />
              <p className="dash-note">
                {prettyDate(weight.date!)}.{since(weight.change, 1, ' kg')}
              </p>
            </>
          )}
        </Card>
        <Card label="BMI">
          {bmiNow === undefined ? (
            <>
              <p className="dash-note">BMI compares your weight with your height. {heightCm ? 'Add your weight on the Dashboard.' : 'Add your height to see it.'}</p>
              {!heightCm && (
                <button className="text-button export-link" onClick={onFoodSetup}>
                  Add it in Food setup
                </button>
              )}
            </>
          ) : (
            <>
              <Big value={bmiNow.toFixed(1)} unit="" />
              <Spark points={weightPoints.map((p) => ({ ...p, value: bmi(p.value, heightCm!) }))} today={today} />
              <p className="dash-note">
                {bmiRange(bmiNow)}, {healthy!.from} to {healthy!.to} kg at your height.
              </p>
            </>
          )}
        </Card>
        {bmiNow !== undefined && (
          <p className="dash-note wide-note">
            Healthy BMI is 18.5 to 25. For people of Asian descent, health risks start to rise from about 23. BMI can’t tell muscle from fat.
          </p>
        )}
      </div>

      {!fromWatch && (
        <p className="dash-empty watch-missing">
          Your fitness, sleep and stress numbers come from your Garmin watch through your Mac. Nothing has arrived yet.
        </p>
      )}
      {(fromWatch || steps.length > 0) && (
        <>
          <h2 className="dash-section">Fitness</h2>
          <div className="dash-grid">
            <WatchTile {...tile} label="VO2 max" kind="latest" points={get('vo2max')} unit="" digits={1} note="Higher is fitter. It updates on runs and brisk walks, not in strength workouts." />
            <WatchTile
              {...tile}
              label="Fitness age"
              kind="latest"
              points={get('age')}
              unit="years"
              digits={1}
              note={younger === undefined ? '' : `Your age ${younger < 0 ? 'plus' : 'minus'} ${Math.abs(younger).toFixed(1)}.`}
            />
            <WatchTile {...tile} label="Resting heart rate" points={get('rest')} unit="a minute" note="It usually drops as you get fitter." />
            <WatchTile {...tile} label="Active minutes" kind="week" points={get('active')} unit="min" note={`Aim for ${ACTIVE_MINUTES} or more. Hard minutes count twice.`} />
            <WatchTile {...tile} label="Steps" points={steps} unit="a day" />
            <WatchTile {...tile} label="Floors" points={get('floors')} unit="a day" />
          </div>
        </>
      )}
      {fromWatch && (
        <>
          <h2 className="dash-section">Sleep and recovery</h2>
          <div className="dash-grid">
            <WatchTile
              {...tile}
              label="Sleep"
              points={get('sleep')}
              unit="h a night"
              digits={1}
              note={`${deep !== undefined && rem !== undefined ? `Deep ${deep.toFixed(1)} h, REM ${rem.toFixed(1)} h. ` : ''}Adults need 7 or more.`}
            />
            <WatchTile {...tile} label="Sleep score" points={get('score')} unit="of 100" note="Garmin calls 80 or more good." />
            <WatchTile {...tile} label="Stress" points={get('stress')} unit="of 100" note="Lower is calmer: up to 25 is rest, 26 to 50 is low." />
            <WatchTile {...tile} label="Body Battery" points={get('battery')} unit="of 100" note="The day’s highest charge. Higher means better rested." />
            <WatchTile {...tile} label="Heart rate variability" points={get('hrv')} unit="ms" note="Overnight. Compare it only with your own usual values." />
            <WatchTile {...tile} label="Breathing asleep" points={get('breath')} unit="a minute" note="A steady number is normal." />
            <WatchTile {...tile} label="Blood oxygen asleep" points={get('spo2')} unit="%" />
          </div>
        </>
      )}

      <h2 className="dash-section">Strength and muscles</h2>
      <div className="dash-grid">
        <Card label="Exercises" className="wide">
          <Strength climbs={climbs} stepsUp={stepsUp} />
        </Card>
        <Card label="Muscle growth" className="wide">
          <p className="dash-note">The app can’t measure muscle. These are the three things muscle needs to grow.</p>
          <ul className="signs">
            <Sign
              good={trained.length >= 10}
              title="Enough sets"
              text={`${trained.length} of ${muscles.length} muscles had ${ENOUGH_SETS} or more sets in the last 7 days.`}
            />
            <Sign
              good={stepsUp > 0}
              title="Harder exercises"
              text={stepsUp ? `${stepsUp} ${stepsUp === 1 ? 'step' : 'steps'} up since you started.` : 'The first steps up come after an exercise is finished twice.'}
            />
            <Sign
              good={proteinGood}
              title="Enough protein"
              text={
                protein === undefined
                  ? 'No finished day with food logged in the last 7 days.'
                  : `${num(protein)} g a day in the last 7 days${targetProtein ? `, your target is ${num(targetProtein)} g` : ''}.`
              }
            />
          </ul>
        </Card>
        <Card label="Sets per muscle, last 7 days" className="wide">
          <div className="muscle-map">
            <BodyMap
              main={trained}
              helping={some}
              label={`${ENOUGH_SETS} or more sets: ${muscleList(trained) || 'none'}. Fewer: ${muscleList(some) || 'none'}`}
            />
          </div>
          <ul className="legend" aria-label="Legend">
            <li>
              <i className="sw sw-enough" /> {ENOUGH_SETS} or more sets
            </li>
            <li>
              <i className="sw sw-some" /> Fewer
            </li>
          </ul>
          <ul className="muscle-sets" aria-label="Sets per muscle">
            {muscles.map((m) => (
              <li key={m}>
                <span>{cap(MUSCLE_NAME[m])}</span>
                <span className="set-bar" aria-hidden="true">
                  <i className={trained.includes(m) ? 'enough' : ''} style={{ width: `${(sets[m] / most) * 100}%` }} />
                  <b style={{ left: `${(ENOUGH_SETS / most) * 100}%` }} />
                </span>
                <span>{setsText(sets[m])}</span>
              </li>
            ))}
          </ul>
          <p className="dash-note">
            The line marks {ENOUGH_SETS} sets, the least that made muscles grow in studies. A set counts half for a muscle that only helps.
          </p>
        </Card>
      </div>

      {weeks.length > 0 && (
        <>
          <h2 className="dash-section">Week by week</h2>
          <div className="dash-card week-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Week of</th>
                  <th scope="col">Workouts</th>
                  <th scope="col">Sets</th>
                  <th scope="col">Protein</th>
                  <th scope="col">Weight</th>
                </tr>
              </thead>
              <tbody>
                {weeks.map((w) => (
                  <tr key={w.from}>
                    <th scope="row">{dayMonth(w.from)}</th>
                    <td>{w.workouts}</td>
                    <td>{w.sets}</td>
                    <td>{w.protein === undefined ? '–' : `${num(w.protein)} g`}</td>
                    <td>{w.kg === undefined ? '–' : `${w.kg.toFixed(1)} kg`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="dash-note">Protein is the average a day, weight the average of the week’s weigh-ins.</p>
          </div>
        </>
      )}
    </div>
  );
}
