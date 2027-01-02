import { useState, type FormEvent, type PointerEvent } from 'react';
import { addDays } from '../domain/stats';
import { parseWeight, weightAxis } from '../domain/weight';
import type { WeighIn } from '../domain/types';
import { prettyDate } from './format';

interface WeightCardProps {
  /** oldest first */
  weights: WeighIn[];
  today: string;
  range: { from: string; to: string };
  period: 'week' | 'month';
  onSave: (w: WeighIn) => void;
  onRemove: (date: string) => void;
}

const W = 320;
const H = 150;
const LEFT = 32;
const RIGHT = 12;
const TOP = 12;
const BOTTOM = 24;
const WEEKDAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const kgText = (kg: number) => kg.toFixed(1);

function WeightGraph({ points, range, period }: { points: WeighIn[]; range: WeightCardProps['range']; period: 'week' | 'month' }) {
  const [picked, setPicked] = useState<string | null>(null);
  const days: string[] = [];
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) days.push(d);

  const { min, max } = weightAxis(points.map((p) => p.kg));
  const x = (date: string) => LEFT + 8 + (days.indexOf(date) / (days.length - 1)) * (W - LEFT - RIGHT - 8);
  const y = (kg: number) => TOP + ((max - kg) / (max - min)) * (H - TOP - BOTTOM);
  const shown = points.find((p) => p.date === picked) ?? points[points.length - 1];

  /** the whole graph is the target: the nearest weigh-in to the finger is picked */
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const at = ((e.clientX - box.left) / box.width) * W;
    setPicked(points.reduce((a, b) => (Math.abs(x(b.date) - at) < Math.abs(x(a.date) - at) ? b : a)).date);
  };

  return (
    <>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="weight-graph"
        role="img"
        aria-label={`Weight graph. ${points.map((p) => `${prettyDate(p.date)}: ${kgText(p.kg)} kg`).join('; ')}`}
        onPointerDown={pick}
        onPointerMove={pick}
      >
        {[max, (max + min) / 2, min].map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - RIGHT + 4} y1={y(v)} y2={y(v)} className="weight-grid" />
            <text x={LEFT - 6} y={y(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        {days.map((d, i) =>
          period === 'week' || i % 7 === 0 ? (
            <text key={d} x={x(d)} y={H - 5} textAnchor="middle">
              {period === 'week' ? WEEKDAY[i] : i + 1}
            </text>
          ) : null,
        )}
        {points.length > 1 && <line x1={x(shown.date)} x2={x(shown.date)} y1={TOP} y2={H - BOTTOM} className="weight-cross" />}
        <polyline points={points.map((p) => `${x(p.date).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ')} className="weight-line" />
        {points.map((p) => (
          <circle key={p.date} cx={x(p.date)} cy={y(p.kg)} r={p === shown ? 6 : 3} className={p === shown ? 'weight-dot picked' : 'weight-dot'} />
        ))}
      </svg>
      <p className="dash-note weight-readout">
        {prettyDate(shown.date)}: <strong>{kgText(shown.kg)} kg</strong>
      </p>
    </>
  );
}

function WeightForm({ weights, today, onSave, onRemove }: Pick<WeightCardProps, 'weights' | 'today' | 'onSave' | 'onRemove'>) {
  /** null = today, so the form follows midnight */
  const [otherDay, setOtherDay] = useState<string | null>(null);
  /** null = not typed yet: show what is saved for that day */
  const [typed, setTyped] = useState<string | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const date = otherDay ?? today;
  const saved = weights.find((w) => w.date === date);
  const last = weights[weights.length - 1];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const kg = parseWeight(typed ?? (saved ? String(saved.kg) : ''));
    if (kg === null) return setMessage({ error: true, text: 'Enter a weight between 30 and 250 kg.' });
    if (date > today) return setMessage({ error: true, text: 'Pick today or an earlier day.' });
    onSave({ date, kg });
    setTyped(null);
    setMessage({ error: false, text: `Saved ${kgText(kg)} kg for ${date === today ? 'today' : prettyDate(date)}.` });
  };

  return (
    <form className="weight-form" onSubmit={submit} noValidate>
      <label>
        Weight (kg)
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          placeholder={last ? kgText(last.kg) : '0.0'}
          value={typed ?? (saved ? kgText(saved.kg) : '')}
          aria-invalid={!!message?.error}
          onChange={(e) => {
            setTyped(e.target.value);
            setMessage(null);
          }}
        />
      </label>
      <label>
        Day
        <input
          type="date"
          max={today}
          value={date}
          onChange={(e) => {
            setOtherDay(e.target.value && e.target.value !== today ? e.target.value : null);
            setTyped(null);
            setMessage(null);
          }}
        />
      </label>
      <button type="submit" className="primary-button small">
        {saved ? 'Update' : 'Save'}
      </button>
      {message && (
        <p role={message.error ? 'alert' : 'status'} className={`message${message.error ? ' error' : ''}`}>
          {message.text}
        </p>
      )}
      {saved && (
        <button
          type="button"
          className="text-button weight-remove"
          onClick={() => {
            onRemove(date);
            setTyped(null);
            setMessage({ error: false, text: 'Weigh-in removed.' });
          }}
        >
          Remove this weigh-in
        </button>
      )}
    </form>
  );
}

export function WeightCard({ weights, today, range, period, onSave, onRemove }: WeightCardProps) {
  const points = weights.filter((w) => w.date >= range.from && w.date <= range.to);
  const first = points[0];
  const last = points[points.length - 1];
  const change = last ? Math.round((last.kg - first.kg) * 10) / 10 : 0;

  return (
    <section className="dash-card wide" aria-labelledby="card-weight">
      <h2 className="dash-label" id="card-weight">
        Weight
      </h2>
      {last ? (
        <>
          <p className="dash-big">
            <span>{kgText(last.kg)}</span>
            <small>kg</small>
          </p>
          {points.length > 1 && (
            <p className="dash-note">
              {change === 0 ? 'No change' : `${change > 0 ? '+' : '−'}${kgText(Math.abs(change))} kg`} since {prettyDate(first.date)}
            </p>
          )}
          <WeightGraph key={range.from + period} points={points} range={range} period={period} />
        </>
      ) : (
        <p className="dash-note">
          No weigh-ins this {period}. {weights.length === 0 ? 'Add your weight each day to see it on a graph.' : ''}
        </p>
      )}
      <WeightForm weights={weights} today={today} onSave={onSave} onRemove={onRemove} />
    </section>
  );
}
