import type { Area } from '../domain/overall';

/** One quarter of the circle per area, next to its name, filled as far as its points. */
const QUARTER: Record<Area['key'], number> = { training: 180, food: 270, recovery: 0, body: 90 };
const GAP = 7;

function arc(from: number, degrees: number): string {
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(60 + 48 * Math.cos(a)).toFixed(2)} ${(60 + 48 * Math.sin(a)).toFixed(2)}`;
  };
  return `M${at(from)} A48 48 0 0 1 ${at(from + degrees)}`;
}

/** The health score, inside a circle made of its four areas. */
export function Overview({ areas, score }: { areas: Area[]; score?: number }) {
  return (
    <div className="overview">
      <div className="overview-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {areas.map((a) => {
            const from = QUARTER[a.key] + GAP;
            const full = 90 - 2 * GAP;
            return (
              <g key={a.key}>
                <path d={arc(from, full)} className="gauge-track" />
                {!!a.points && <path d={arc(from, (full * a.points) / 100)} className="gauge-fill" />}
              </g>
            );
          })}
        </svg>
        <p aria-label={score === undefined ? 'No health score yet' : `Health score ${score} of 100`}>
          <strong>{score ?? '–'}</strong>
          <small>of 100</small>
        </p>
      </div>
      <dl>
        {areas.map((a) => (
          <div key={a.key} className={`area-${a.key}`}>
            <dt>{a.label}</dt>
            <dd>{a.points === undefined ? 'No data yet' : Math.round(a.points)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
