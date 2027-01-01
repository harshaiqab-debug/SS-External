import { useState, type FormEvent } from 'react';
import type { Burned } from '../domain/burned';
import { foodBetween, LIMITS, MAX_NOTES, microNeeds, MICROS, type Activity, type FoodProfile, type Sex, type Targets } from '../domain/food';
import { dayTotals, portionOf, sumNutrients, withPortion, type Meal } from '../domain/meal';
import { addDays, mondayOf } from '../domain/stats';
import { prettyDate } from '../ui/format';
import './food.css';

interface FoodProps {
  meals: Meal[];
  profile: FoodProfile;
  targets: Targets;
  /** calories burned by moving, which come on top of the target */
  burned: (date: string) => Burned;
  today: string;
  weightKg?: number;
  sync: { connected: boolean; badCode: boolean; offline: boolean; connect: (code: string) => boolean; disconnect: () => void };
  onSaveMeal: (meal: Omit<Meal, 'updatedAt'>) => void;
  onProfile: (p: FoodProfile) => void;
  onBack: () => void;
}

const WEEKDAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const num = (n: number) => Math.round(n).toLocaleString('en-GB');
const one = (n: number) => (n < 10 ? n.toFixed(1) : num(n));
const parseNumber = (t: string) => (t.trim() === '' ? undefined : Number(t.trim().replace(',', '.')));

function Meter({ value, max }: { value: number; max: number }) {
  return (
    <div className="food-meter" aria-hidden="true">
      <i style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
    </div>
  );
}

/** What is left today, or eaten so far when there is no target yet. */
export function leftText(eaten: number, target?: number): { value: string; unit: string } {
  if (!target) return { value: num(eaten), unit: 'kcal eaten' };
  return eaten <= target ? { value: num(target - eaten), unit: 'kcal left' } : { value: num(eaten - target), unit: 'kcal over' };
}

function MealCard({ meal, onSave }: { meal: Meal; onSave: FoodProps['onSaveMeal'] }) {
  const [open, setOpen] = useState(false);
  /** null = not editing */
  const [items, setItems] = useState<Meal['items'] | null>(null);
  const [asking, setAsking] = useState(false);
  const shown = items ?? meal.items;
  const total = sumNutrients(shown);
  const step = (i: number, by: number) =>
    setItems(shown.map((it, j) => (j === i ? withPortion(it, Math.min(10, Math.max(0.25, portionOf(it) + by))) : it)));

  return (
    <li className="meal">
      <button className="meal-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>
          <strong>{meal.name}</strong>
          <small>
            {meal.time ? `${meal.time}, ` : ''}
            {num(total.protein)} g protein
          </small>
        </span>
        <span className="meal-kcal">
          {num(total.kcal)} <small>kcal</small>
        </span>
      </button>
      {open && (
        <div className="meal-body">
          <ul>
            {shown.map((it, i) => (
              <li key={i}>
                <span>
                  {it.name}
                  <small>{it.amount}</small>
                </span>
                {items ? (
                  <span className="portion">
                    <button className="round-button" aria-label={`Less ${it.name}`} onClick={() => step(i, -0.25)}>
                      −
                    </button>
                    <span>{num(it.kcal)}</span>
                    <button className="round-button" aria-label={`More ${it.name}`} onClick={() => step(i, 0.25)}>
                      +
                    </button>
                    {shown.length > 1 && (
                      <button className="round-button" aria-label={`Remove ${it.name}`} onClick={() => setItems(shown.filter((_, j) => j !== i))}>
                        ×
                      </button>
                    )}
                  </span>
                ) : (
                  <span>{num(it.kcal)} kcal</span>
                )}
              </li>
            ))}
          </ul>
          <div className="actions-row">
            {items ? (
              <>
                <button
                  className="primary-button small"
                  onClick={() => {
                    onSave({ ...meal, items });
                    setItems(null);
                  }}
                >
                  Save
                </button>
                <button className="text-button" onClick={() => setItems(null)}>
                  Cancel
                </button>
              </>
            ) : asking ? (
              <>
                <button className="secondary-button" onClick={() => onSave({ ...meal, name: '', items: [], deleted: true })}>
                  Delete this meal
                </button>
                <button className="text-button" onClick={() => setAsking(false)}>
                  Keep it
                </button>
              </>
            ) : (
              <>
                <button className="secondary-button" onClick={() => setItems(meal.items)}>
                  Change amounts
                </button>
                <button className="text-button" onClick={() => setAsking(true)}>
                  Delete
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function ByHand({ date, onSave }: { date: string; onSave: FoodProps['onSaveMeal'] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [error, setError] = useState('');
  if (!open)
    return (
      <button className="text-button" onClick={() => setOpen(true)}>
        Type it in yourself
      </button>
    );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const k = parseNumber(kcal);
    const p = parseNumber(protein) ?? 0;
    if (!name.trim()) return setError('Say what it was.');
    if (k === undefined || !(k >= 0 && k <= 5000)) return setError('Enter calories between 0 and 5000.');
    if (!(p >= 0 && p <= 300)) return setError('Enter protein between 0 and 300 g.');
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    onSave({ id, date, name: name.trim(), items: [{ name: name.trim(), amount: '', kcal: k, protein: p, b12: 0, iron: 0, calcium: 0, zinc: 0 }] });
    setName('');
    setKcal('');
    setProtein('');
    setError('');
    setOpen(false);
  };
  return (
    <form className="card food-form" onSubmit={submit} noValidate>
      <label className="wide">
        Food
        <input type="text" value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Calories
        <input type="text" inputMode="numeric" value={kcal} autoComplete="off" onChange={(e) => setKcal(e.target.value)} />
      </label>
      <label>
        Protein (g)
        <input type="text" inputMode="decimal" value={protein} autoComplete="off" onChange={(e) => setProtein(e.target.value)} />
      </label>
      {error && (
        <p role="alert" className="message error wide">
          {error}
        </p>
      )}
      <div className="actions-row wide">
        <button type="submit" className="primary-button small">
          Save
        </button>
        <button type="button" className="text-button" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Setup({ profile, targets, weightKg, sync, onProfile, onClose }: Pick<FoodProps, 'profile' | 'targets' | 'weightKg' | 'sync' | 'onProfile'> & { onClose: () => void }) {
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const [notes, setNotes] = useState(profile.notes ?? '');

  /** Saved when the field is left, so half-typed numbers are never stored. */
  const field = (key: keyof typeof LIMITS, label: string, placeholder = '') => (
    <label>
      {label}
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        defaultValue={profile[key] ?? ''}
        aria-invalid={bad === key}
        onBlur={(e) => {
          const v = parseNumber(e.target.value);
          const [lo, hi] = LIMITS[key];
          if (v !== undefined && !(v >= lo && v <= hi)) return setBad(key);
          setBad(null);
          onProfile({ ...profile, [key]: v });
        }}
      />
      {bad === key && (
        <span role="alert" className="message error">
          Between {LIMITS[key][0]} and {LIMITS[key][1]}.
        </span>
      )}
    </label>
  );

  return (
    <div className="screen sub">
      <header className="sub-head">
        <button className="text-button" onClick={onClose}>
          Back
        </button>
        <h1 className="display small">Food setup</h1>
      </header>

      <section className="setting">
        <h2 className="setting-title">Claude</h2>
        {sync.connected && !sync.badCode ? (
          <>
            <p className="muted">Connected. Meals you tell Claude about appear here by themselves.</p>
            <button className="secondary-button" onClick={sync.disconnect}>
              Disconnect
            </button>
          </>
        ) : (
          <>
            {sync.badCode && (
              <p role="alert" className="message error">
                Your food connector didn’t accept the code. Paste a new one.
              </p>
            )}
            <label className="field">
              <strong>Food code</strong>
              <input
                type="text"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={code}
                aria-invalid={codeError}
                onChange={(e) => setCode(e.target.value)}
              />
              {codeError && (
                <span role="alert" className="message error">
                  That isn’t a full food code. Copy it again from your Mac.
                </span>
              )}
              <span className="muted">Paste the food code your Mac showed.</span>
            </label>
            <button
              className="secondary-button"
              onClick={() => {
                const ok = sync.connect(code);
                setCodeError(!ok);
                if (ok) setCode('');
              }}
            >
              Connect
            </button>
          </>
        )}
      </section>

      <section className="setting">
        <h2 className="setting-title">Notes for Claude</h2>
        <label className="field">
          <span className="muted">Your diet and how you cook, so that Claude knows it in any chat.</span>
          <textarea
            aria-label="Notes for Claude"
            rows={3}
            maxLength={MAX_NOTES}
            placeholder="For example: no nuts. I cook with 1 teaspoon of oil per person."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => onProfile({ ...profile, notes: notes.trim() || undefined })}
          />
        </label>
      </section>

      <section className="setting">
        <h2 className="setting-title">About you</h2>
        <p className="muted">Used to work out your daily targets. Only the targets and the calories you burned go to your food connector.</p>
        <div className="food-form">
          {field('heightCm', 'Height (cm)')}
          {field('birthYear', 'Year of birth')}
          <label>
            Sex
            <select value={profile.sex ?? ''} onChange={(e) => onProfile({ ...profile, sex: (e.target.value || undefined) as Sex | undefined })}>
              <option value="">Choose</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>
          </label>
          <label>
            Your days are
            <select
              value={profile.activity ?? ''}
              onChange={(e) => onProfile({ ...profile, activity: (e.target.value || undefined) as Activity | undefined })}
            >
              <option value="">Choose</option>
              <option value="sitting">Mostly sitting</option>
              <option value="mixed">Sitting and moving</option>
              <option value="active">Mostly on my feet</option>
            </select>
          </label>
        </div>
        {!weightKg && <p className="message">Add your weight on the Dashboard too. The targets need it.</p>}
      </section>

      <section className="setting">
        <h2 className="setting-title">Daily targets</h2>
        <p className="muted">
          {targets.basis === 'formula' &&
            (targets.steady
              ? `${num(targets.kcal!)} kcal, about what your body uses. You’re already lean, so nothing is taken off.`
              : targets.lowest
                ? `${num(targets.kcal!)} kcal, the lowest this app suggests.`
                : `${num(targets.kcal!)} kcal, about 400 below what your body uses.`)}
          {targets.basis === 'measured' && `${num(targets.kcal!)} kcal, adjusted by your weigh-ins and the food you logged.`}
          {targets.basis === 'typed' && 'You set the calories yourself.'}
          {!targets.basis && 'Fill in “About you”, or type your own target.'}
          {targets.kcal ? ' Calories you burn by moving are added each day.' : ''}
          {targets.protein ? ` Protein: ${targets.protein} g.` : ''}
        </p>
        <div className="food-form">
          {field('kcalTarget', 'Calories', 'Automatic')}
          {field('proteinTarget', 'Protein (g)', 'Automatic')}
        </div>
      </section>
    </div>
  );
}

export function Food({ meals, profile, targets, burned, today, weightKg, sync, onSaveMeal, onProfile, onBack }: FoodProps) {
  /** null = today, so the screen follows midnight */
  const [otherDay, setOtherDay] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  if (setup) return <Setup {...{ profile, targets, weightKg, sync, onProfile }} onClose={() => setSetup(false)} />;

  const date = otherDay ?? today;
  const go = (d: string) => setOtherDay(d >= today ? null : d);
  const total = dayTotals(meals, date);
  const moved = burned(date);
  const goal = targets.kcal && targets.kcal + moved.kcal;
  const left = leftText(total.kcal, goal);
  const list = meals.filter((m) => !m.deleted && m.date === date).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.updatedAt - b.updatedAt);
  const from = mondayOf(date);
  const week = foodBetween(meals, from, addDays(from, 6), today);
  const needs = microNeeds(profile, today);
  const top = Math.max(targets.kcal ?? 0, ...week.days.map((d) => d.kcal), 1) * 1.1;
  const needsSetup = !sync.connected || sync.badCode || !targets.kcal;

  return (
    <div className="screen dash food">
      <div className="dash-top">
        <button className="text-button" onClick={onBack}>
          Back
        </button>
        <button className="text-button" onClick={() => setSetup(true)}>
          Food setup
        </button>
      </div>

      <h1 className="dash-head">
        {left.value}
        <span>{left.unit}</span>
      </h1>
      <div className="dash-range">
        <button className="round-button" aria-label="Previous day" onClick={() => go(addDays(date, -1))}>
          ‹
        </button>
        <span>{date === today ? 'Today' : prettyDate(date)}</span>
        <button className="round-button" aria-label="Next day" onClick={() => go(addDays(date, 1))} disabled={date >= today}>
          ›
        </button>
      </div>

      <section className="dash-card food-day" aria-label="Totals">
        <p>
          <span>Calories</span>
          <strong>
            {num(total.kcal)}
            {goal ? ` of ${num(goal)}` : ''} kcal
          </strong>
        </p>
        {goal && <Meter value={total.kcal} max={goal} />}
        {(moved.watch || moved.workouts) && (
          <small className="food-burned">
            {targets.kcal ? `${num(targets.kcal)} plus ` : ''}
            {num(moved.kcal)} burned by moving, from {moved.watch ? 'Garmin' : ''}
            {moved.watch && moved.workouts ? ' and ' : ''}
            {moved.workouts ? 'your workout' : ''}
          </small>
        )}
        <p>
          <span>Protein</span>
          <strong>
            {num(total.protein)}
            {targets.protein ? ` of ${targets.protein}` : ''} g
          </strong>
        </p>
        {targets.protein && <Meter value={total.protein} max={targets.protein} />}
      </section>

      {needsSetup && (
        <button className="card evaluation-entry food-setup" onClick={() => setSetup(true)}>
          <span>
            <strong>{!sync.connected || sync.badCode ? 'Connect Claude' : 'Get a daily target'}</strong>
            <br />
            <span className="muted">
              {!sync.connected || sync.badCode ? 'Then meals you tell Claude about appear here.' : 'Add your height, age and weight.'}
            </span>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      )}

      <div className="food-add">
        {sync.connected && (
          <a className="primary-button" href="https://claude.ai/new" target="_blank" rel="noreferrer">
            Tell Claude what you ate
          </a>
        )}
        <ByHand key={date} date={date} onSave={onSaveMeal} />
        {sync.offline && <p className="dash-note">No connection. New meals appear when you’re back online.</p>}
      </div>

      <h2 className="dash-section">Meals</h2>
      {list.length === 0 ? (
        <p className="dash-empty">Nothing logged {date === today ? 'today yet' : 'this day'}.</p>
      ) : (
        <ul className="meals" aria-label="Meals">
          {list.map((m) => (
            <MealCard key={`${m.id}-${m.updatedAt}`} meal={m} onSave={onSaveMeal} />
          ))}
        </ul>
      )}

      <h2 className="dash-section">{from === mondayOf(today) ? 'This week' : `Week of ${prettyDate(from)}`}</h2>
      <div className="dash-grid">
        <section className="dash-card wide" aria-label="Calories per day">
          <h3 className="dash-label">Calories per day</h3>
          <svg
            viewBox="0 0 320 120"
            className="bars food-bars"
            role="img"
            aria-label={week.days.map((d) => `${prettyDate(d.date)}: ${num(d.kcal)} kcal`).join('; ')}
          >
            {week.days.map((d, i) => {
              const h = d.kcal ? Math.max(4, (d.kcal / top) * 96) : 2;
              return (
                <g key={d.date}>
                  <rect x={i * 45 + 6} y={98 - h} width={34} height={h} rx={d.kcal ? 6 : 1} className={d.date === date ? 'bar bar-now' : d.kcal ? 'bar' : 'bar bar-empty'} />
                  <text x={i * 45 + 23} y={115} textAnchor="middle">
                    {WEEKDAY[i]}
                  </text>
                </g>
              );
            })}
            {targets.kcal && <line x1={0} x2={320} y1={98 - (targets.kcal / top) * 96} y2={98 - (targets.kcal / top) * 96} className="food-target" />}
          </svg>
          <p className="dash-note">
            {week.average
              ? `Average ${num(week.average.kcal)} kcal and ${num(week.average.protein)} g protein a day.${targets.kcal ? ' The line is your target before burned calories.' : ''}`
              : 'The average appears after your first full day.'}
          </p>
        </section>

        <section className="dash-card wide" aria-label="Vitamins and minerals">
          <h3 className="dash-label">Vitamins and minerals</h3>
          {week.average && week.daysCounted >= 3 ? (
            <ul className="micros">
              {MICROS.map(({ key, label, unit }) => {
                const have = week.average![key];
                const low = have < 0.8 * needs[key];
                return (
                  <li key={key}>
                    <span>{label}</span>
                    <span>
                      about {one(have)} of {needs[key]} {unit}
                    </span>
                    <strong className={low ? 'pill' : ''}>{low ? 'Low' : 'Fine'}</strong>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="dash-note">Appears after 3 full days of food in a week.</p>
          )}
          <p className="dash-note">Rough averages per day, without supplements. They can’t tell you whether you have a deficiency.</p>
        </section>
      </div>
    </div>
  );
}
