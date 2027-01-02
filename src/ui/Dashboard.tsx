import { useMemo, useState, type ReactNode } from 'react';
import { LADDERS } from '../domain/library';
import {
  addDays,
  currentStreak,
  gainsBetween,
  monthRange,
  monthSummary,
  mondayOf,
  weekSummary,
  type DayCell,
  type LadderGain,
  type Totals,
} from '../domain/stats';
import type { Burned } from '../domain/burned';
import { foodBetween } from '../domain/food';
import { dayTotals, type Meal } from '../domain/meal';
import { logKcal } from '../domain/calories';
import type { DayType, SessionLog, WeighIn } from '../domain/types';
import type { Area } from '../domain/overall';
import { Big, Card } from './Card';
import { DAY_LABEL, prettyDate, targetText, timeOfDay, variationName } from './format';
import { Overview } from './Overview';
import { WeightCard } from './WeightCard';

interface DashboardProps {
  history: SessionLog[];
  today: string;
  weightKg?: number;
  /** daily weigh-ins, oldest first */
  weights?: WeighIn[];
  /** food logged in the Food section */
  meals?: Meal[];
  /** calories burned by moving on a day */
  burned?: (date: string) => Burned;
  /** calories to eat a day, before burned ones are added */
  targetKcal?: number;
  onSaveWeight?: (w: WeighIn) => void;
  onRemoveWeight?: (date: string) => void;
  /** shown first: app news and today's workout */
  top?: ReactNode;
  /** the health score and its four areas, and the way to the whole page */
  areas?: Area[];
  score?: number;
  onOverall?: () => void;
  /** export one workout as a Garmin .fit file */
  onExport?: (log: SessionLog) => Promise<string>;
  /** how the automatic sending to Garmin is going for one workout */
  garminStatus?: (log: SessionLog) => string | undefined;
}

type Tab = 'week' | 'month';

const nothingBurned = (): Burned => ({ kcal: 0, trained: 0, watch: false, workouts: false });
const num = (n: number) => Math.round(n).toLocaleString('en-GB');

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Spelled-out numbers read like the sample's headline; large numbers stay as digits. */
export function spell(n: number): string {
  if (n <= 20) return WORDS[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${WORDS[n % 10]}` : '');
  return String(n);
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const SHORT: Record<DayType, string> = { push: 'Push', pull: 'Pull', legs: 'Legs', core: 'Core' };
const WEEKDAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const dayNum = (d: string) => Number(d.slice(8, 10));
const monthName = (d: string) => MONTHS[Number(d.slice(5, 7)) - 1];
function weekLabel(start: string): string {
  const end = addDays(start, 6);
  return monthName(start) === monthName(end)
    ? `${dayNum(start)} – ${dayNum(end)} ${monthName(end)}`
    : `${dayNum(start)} ${monthName(start)} – ${dayNum(end)} ${monthName(end)}`;
}
const longDate = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
};

function DayTile({ cell, compact = false }: { cell: DayCell; compact?: boolean }) {
  const label = `${longDate(cell.date)}: ${cell.status === 'done' && cell.dayType ? `${DAY_LABEL[cell.dayType]}, ${cell.minutes} min` : cell.status}`;
  return (
    <div
      className={`tile tile-${cell.status}${cell.dayType ? ` tile-${cell.dayType}` : ''}${cell.isToday ? ' tile-today' : ''}${compact ? ' tile-compact' : ''}`}
      aria-label={label}
      title={label}
    >
      {compact && <span className="tile-date">{dayNum(cell.date)}</span>}
      {cell.status === 'done' && cell.dayType && <span className="tile-type">{compact ? SHORT[cell.dayType][0] : SHORT[cell.dayType]}</span>}
    </div>
  );
}

function Legend() {
  return (
    <ul className="legend" aria-label="Legend">
      {(Object.keys(SHORT) as DayType[]).map((d) => (
        <li key={d}>
          <i className={`sw tile-${d}`} />
          {SHORT[d]}
        </li>
      ))}
      <li>
        <i className="sw tile-missed" />
        Missed
      </li>
    </ul>
  );
}

/** Half-circle gauge: value against the best period so far. */
function Gauge({ value, max }: { value: number; max: number }) {
  const t = max > 0 ? Math.min(1, value / max) : 0;
  const a = Math.PI * (1 - t);
  const x = 60 + 46 * Math.cos(a);
  const y = 62 - 46 * Math.sin(a);
  return (
    <svg viewBox="0 0 120 70" className="gauge" aria-hidden="true">
      <path d="M14 62 A46 46 0 0 1 106 62" className="gauge-track" />
      {t > 0 && <path d={`M14 62 A46 46 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`} className="gauge-fill" />}
      <circle cx="60" cy="62" r="4" className="gauge-hub" />
    </svg>
  );
}

/** Bars with a rounded data-end, 2px gaps; the highlighted bar is "now". */
function Bars({ items }: { items: { key: string; value: number; label: string; now: boolean }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const w = 140 / items.length;
  return (
    <svg viewBox="0 0 140 50" className="bars" role="img" aria-label={items.map((i) => i.label).join('; ')}>
      {items.map((it, i) => {
        const h = it.value > 0 ? Math.max(4, (it.value / max) * 46) : 2;
        return (
          <g key={it.key}>
            <title>{it.label}</title>
            <rect
              x={i * w + 1}
              y={50 - h}
              width={w - 2}
              height={h}
              rx={it.value > 0 ? 4 : 1}
              className={it.now ? 'bar bar-now' : it.value > 0 ? 'bar' : 'bar bar-empty'}
            />
          </g>
        );
      })}
    </svg>
  );
}

function Rings() {
  return (
    <svg viewBox="0 0 120 80" className="rings" aria-hidden="true">
      <circle cx="70" cy="50" r="10" strokeWidth="4" />
      <circle cx="70" cy="50" r="20" strokeWidth="2" opacity=".6" />
      <circle cx="70" cy="50" r="30" strokeWidth="1.5" opacity=".35" />
      <circle cx="70" cy="50" r="40" strokeWidth="1" opacity=".2" />
      <circle cx="70" cy="50" r="4" className="rings-dot" />
    </svg>
  );
}

function stepText(ladderId: string, step: number): string {
  const s = LADDERS[ladderId]?.steps[step];
  if (!s) return '';
  return `${variationName(s.variationId)} ${targetText({ target: s.target, perSide: false })}`;
}

function MovedUp({ gains, period }: { gains: LadderGain[]; period: string }) {
  return (
    <Card label={`Moved up this ${period}`} className="wide">
      {gains.length === 0 ? (
        <p className="dash-note">Nothing moved up this {period} yet. Finish every set of an exercise twice to step up.</p>
      ) : (
        <ul className="gains">
          {gains.slice(0, 4).map((g) => {
            const steps = LADDERS[g.ladderId].steps;
            const to = steps[g.toStep];
            return (
              <li key={g.ladderId}>
                <div className="gain-top">
                  <span>{variationName(to.variationId)}</span>
                  <span>
                    step {g.toStep + 1} of {steps.length}
                  </span>
                </div>
                <p className="dash-note">
                  {stepText(g.ladderId, g.fromStep)} → {stepText(g.ladderId, g.toStep)}
                </p>
                <div className="ladder" aria-hidden="true">
                  {steps.map((_, i) => (
                    <b key={i} className={i < g.fromStep ? 'was' : i <= g.toStep ? 'now' : ''} />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** Food and movement at a glance; the details are in the Food section. */
function CaloriesToday({ eaten, burned, target }: { eaten: number; burned: Burned; target?: number }) {
  const left = target === undefined ? undefined : target + burned.kcal - eaten;
  const moving = burned.kcal - burned.trained;
  return (
    <Card label="Calories today" className="wide">
      <dl className="cal-today">
        <div>
          <dt>Eaten</dt>
          <dd>{num(eaten)}</dd>
        </div>
        <div>
          <dt>Burned</dt>
          <dd>{num(burned.kcal)}</dd>
        </div>
        {left !== undefined && (
          <div>
            <dt>{left < 0 ? 'Over' : 'Left'}</dt>
            <dd>{num(Math.abs(left))}</dd>
          </div>
        )}
      </dl>
      <p className="dash-note">
        {burned.watch
          ? `Burned: ${num(moving)} from steps and daily movement${burned.steps === undefined ? '' : ` (${num(burned.steps)} steps)`}, ${num(burned.trained)} from workouts. Garmin’s count${burned.until ? ` up to ${timeOfDay(burned.until)}, your watch’s last sync` : ''}, without what your body uses at rest.`
          : burned.workouts
            ? 'Burned in your workout. Nothing from Garmin yet today.'
            : 'Nothing burned yet from Garmin or a workout today.'}
      </p>
    </Card>
  );
}

function diffText(cur: Totals, prev: Totals) {
  const d = cur.workouts - prev.workouts;
  const m = cur.minutes - prev.minutes;
  return { workouts: `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}`, minutes: `${m >= 0 ? '+' : '−'}${Math.abs(m)} min` };
}

export function Dashboard({ history, today, weightKg, weights = [], meals = [], burned = nothingBurned, targetKcal, onSaveWeight, onRemoveWeight, top, areas, score, onOverall, onExport, garminStatus }: DashboardProps) {
  const [tab, setTab] = useState<Tab>('week');
  const [exportStatus, setExportStatus] = useState<Record<string, string>>({});
  const [exporting, setExporting] = useState<string | null>(null);
  const exportOne = (h: SessionLog) => {
    if (!onExport || exporting) return;
    setExporting(h.id);
    void onExport(h)
      .then((msg) => setExportStatus((s) => ({ ...s, [h.id]: msg })))
      .finally(() => setExporting(null));
  };
  const thisWeek = mondayOf(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [ym, setYm] = useState<[number, number]>([Number(today.slice(0, 4)), Number(today.slice(5, 7))]);

  const done = useMemo(() => history.filter((h) => h.completed), [history]);
  const isCurrent = tab === 'week' ? weekStart >= thisWeek : ym[0] === Number(today.slice(0, 4)) && ym[1] === Number(today.slice(5, 7));

  const week = weekSummary(history, weekStart, today, weightKg);
  const month = monthSummary(history, ym[0], ym[1], today, weightKg);
  const totals = tab === 'week' ? week.totals : month.totals;
  const previous = tab === 'week' ? week.previous : month.previous;
  const range = tab === 'week' ? { from: weekStart, to: addDays(weekStart, 6) } : monthRange(ym[0], ym[1]);
  const inRange = done
    .filter((h) => h.date >= range.from && h.date <= range.to)
    .sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1));
  const eaten = foodBetween(meals, range.from, range.to, today);
  const gains = tab === 'week' ? gainsBetween(history, range.from, range.to) : month.progress;

  // best period so far, for the calorie gauge
  const bestKcal = useMemo(() => {
    const per = new Map<string, number>();
    for (const h of done) {
      const key = tab === 'week' ? mondayOf(h.date) : h.date.slice(0, 7);
      per.set(key, (per.get(key) ?? 0) + logKcal(h, weightKg));
    }
    return Math.max(0, ...per.values());
  }, [done, tab, weightKg]);

  // with Garmin: all movement in the period, against the best period so far
  const moved = useMemo(() => {
    const per = new Map<string, number>();
    let kcal = 0;
    let steps = 0;
    let watch = false;
    for (let d = addDays(today, -44); d <= today; d = addDays(d, 1)) {
      const b = burned(d);
      const key = tab === 'week' ? mondayOf(d) : d.slice(0, 7);
      per.set(key, (per.get(key) ?? 0) + b.kcal);
      if (d < range.from || d > range.to) continue;
      kcal += b.kcal;
      steps += b.steps ?? 0;
      watch ||= b.watch;
    }
    return { kcal, steps, watch, best: Math.max(0, ...per.values()) };
  }, [burned, today, tab, range.from, range.to]);

  const period = tab === 'week' ? 'week' : 'month';
  const step = (dir: -1 | 1) => {
    if (tab === 'week') setWeekStart((w) => addDays(w, dir * 7));
    else setYm(([y, m]) => (m + dir < 1 ? [y - 1, 12] : m + dir > 12 ? [y + 1, 1] : [y, m + dir]));
  };

  const bars =
    tab === 'week'
      ? week.days.map((d, i) => ({ key: d.date, value: d.minutes, now: d.isToday, label: `${WEEKDAY[i]} ${dayNum(d.date)}: ${d.minutes} min` }))
      : Array.from({ length: Math.ceil(month.cells.length / 7) }, (_, wi) => {
          const cells = month.cells.slice(wi * 7, wi * 7 + 7).filter((c): c is DayCell => !!c);
          const mins = cells.reduce((s, c) => s + c.minutes, 0);
          return { key: `w${wi}`, value: mins, now: cells.some((c) => c.isToday), label: `Week ${wi + 1}: ${mins} min` };
        });

  const diff = diffText(totals, previous);
  const streakNow = currentStreak(history, today);
  const bestStreakWeek = (() => {
    let best = 0;
    let run = 0;
    for (const d of week.days) {
      run = d.status === 'done' ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best;
  })();

  return (
    <div className="screen dash">
      {top}
      <CaloriesToday eaten={dayTotals(meals, today).kcal} burned={burned(today)} target={targetKcal} />
      {areas && onOverall && (
        <Card label="Overall progress" className="wide overall-card">
          <Overview areas={areas} score={score} />
          <button className="secondary-button" onClick={onOverall}>
            See all my progress
          </button>
        </Card>
      )}

      <div className="dash-top dash-period">
        <h2 className="dash-section">Progress</h2>
        <div className="seg-control" role="group" aria-label="Period">
          <button aria-pressed={tab === 'week'} onClick={() => setTab('week')}>
            Week
          </button>
          <button aria-pressed={tab === 'month'} onClick={() => setTab('month')}>
            Month
          </button>
        </div>
      </div>

      <h1 className="dash-head">
        {cap(spell(totals.workouts))} {totals.workouts === 1 ? 'workout' : 'workouts'}.
        <span>
          {cap(spell(totals.minutes))} {totals.minutes === 1 ? 'minute' : 'minutes'}.
        </span>
      </h1>

      <div className="dash-range">
        <button className="round-button" aria-label={`Previous ${period}`} onClick={() => step(-1)}>
          ‹
        </button>
        <span>{tab === 'week' ? weekLabel(weekStart) : `${MONTHS[ym[1] - 1]} ${ym[0]}`}</span>
        <button className="round-button" aria-label={`Next ${period}`} onClick={() => step(1)} disabled={isCurrent}>
          ›
        </button>
      </div>

      {totals.workouts === 0 && (
        <p className="dash-empty">
          No workouts this {period} yet. {isCurrent ? 'Your first one will show up here.' : ''}
        </p>
      )}

      <div className="dash-grid">
        {tab === 'week' ? (
          <Card label="This week" className="wide">
            <div className="tiles">
              {week.days.map((d, i) => (
                <div key={d.date} className="tile-col">
                  <DayTile cell={d} />
                  <span>{WEEKDAY[i]}</span>
                </div>
              ))}
            </div>
            <Legend />
          </Card>
        ) : (
          <Card label="This month" className="wide">
            <div className="month-grid">
              {WEEKDAY.map((w, i) => (
                <span key={i} className="month-head">
                  {w}
                </span>
              ))}
              {month.cells.map((c, i) => (c ? <DayTile key={c.date} cell={c} compact /> : <span key={`p${i}`} />))}
            </div>
            <Legend />
          </Card>
        )}

        {onSaveWeight && onRemoveWeight && (
          <WeightCard weights={weights} today={today} range={range} period={period} onSave={onSaveWeight} onRemove={onRemoveWeight} />
        )}

        {eaten.average && (
          <Card label="Calories eaten" className="wide">
            <Big value={Math.round(eaten.average.kcal).toLocaleString('en-GB')} unit="kcal a day" />
            <p className="dash-note">
              ≈ average over {eaten.daysCounted} {eaten.daysCounted === 1 ? 'day' : 'days'}, with {Math.round(eaten.average.protein)} g protein.
            </p>
          </Card>
        )}

        <Card label="Calories burned">
          <Big value={moved.watch ? num(moved.kcal) : totals.kcal} unit="kcal" />
          <Gauge value={moved.watch ? moved.kcal : totals.kcal} max={moved.watch ? moved.best : bestKcal} />
          <p className="dash-note">
            {moved.watch ? `≈ by moving and in workouts, ${num(moved.steps)} steps. From Garmin.` : '≈ estimate, workouts only.'} Full gauge = your best {period}.
          </p>
        </Card>

        <Card label="Streak" className="night">
          <Big value={streakNow} unit={streakNow === 1 ? 'day' : 'days'} />
          <Rings />
          <p className="dash-note streak-note">
            Best this {period}: {tab === 'week' ? bestStreakWeek : month.bestStreak}
          </p>
        </Card>

        <Card label="Minutes">
          <Big value={totals.minutes} unit="min" />
          <Bars items={bars} />
          <p className="dash-note">{tab === 'week' ? 'Per day' : 'Per week'}</p>
        </Card>

        <Card label={`Vs last ${period}`}>
          <Big value={diff.workouts} unit={Math.abs(totals.workouts - previous.workouts) === 1 ? 'workout' : 'workouts'} />
          <p className="pill">{diff.minutes}</p>
          <p className="dash-note">
            Last {period}: {previous.workouts} {previous.workouts === 1 ? 'workout' : 'workouts'}, {previous.minutes} min
          </p>
        </Card>

        <MovedUp gains={gains} period={period} />
      </div>

      {inRange.length > 0 && (
        <>
          <h2 className="dash-section">Workouts</h2>
          <ul className="history" aria-label="Workouts">
            {inRange.map((h) => (
              <li key={h.id}>
                <div className="history-top">
                  <span className="history-day">{DAY_LABEL[h.dayType]}</span>
                  <span className="muted">{prettyDate(h.date)}</span>
                </div>
                <p className="history-moves">
                  {h.exercises
                    .filter((e) => e.setsDone > 0)
                    .map((e) => {
                      const st = LADDERS[e.ladderId]?.steps[e.stepIndex];
                      return `${st ? variationName(st.variationId) : e.ladderId} ×${e.setsDone}`;
                    })
                    .join(', ') || 'All exercises skipped'}
                </p>
                {garminStatus?.(h) && <p className="export-status">{garminStatus(h)}</p>}
                {onExport && (
                  <button
                    className="text-button export-link"
                    aria-label={`Export ${DAY_LABEL[h.dayType]}, ${prettyDate(h.date)} to Garmin`}
                    onClick={() => exportOne(h)}
                    disabled={exporting !== null}
                  >
                    Export to Garmin
                  </button>
                )}
                {exportStatus[h.id] && (
                  <p role="status" className="export-status">
                    {exportStatus[h.id]}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
