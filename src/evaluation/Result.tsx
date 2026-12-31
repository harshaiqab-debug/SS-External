import { useEffect, useMemo, useRef, useState } from 'react';
import { chartLine, drawOverlay, repAt, STATUS_COLOR } from './overlay';
import { formatValue } from './score';
import type { CheckSummary, Evaluation, ExerciseSpec, Status } from './types';

const W = 320;
const H = 90;
const SPEEDS = [1, 0.5, 0.25];

function Replay({ evaluation: e, url, hold }: { evaluation: Evaluation; url: string; hold: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [i, setI] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);

  // follow the video: find the tracked frame nearest to the time on screen
  useEffect(() => {
    let raf = 0;
    let shown = -1;
    const tick = () => {
      const v = video.current;
      const c = canvas.current;
      if (v && c && v.videoWidth) {
        if (c.width !== v.videoWidth) {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          shown = -1;
        }
        const step = e.bodies.length > 1 ? e.bodies[1].t - e.bodies[0].t : 1;
        const at = Math.max(0, Math.min(e.bodies.length - 1, Math.round((v.currentTime - e.bodies[0].t) / step)));
        if (at !== shown) {
          shown = at;
          const ctx = c.getContext('2d');
          if (ctx) drawOverlay(ctx, e, at);
          setI(at);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [e]);

  const goTo = (t: number, play = false) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = t;
    if (play) void v.play().catch(() => undefined);
  };
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  };
  const rep = repAt(e, i);

  return (
    <section className="ev-replay" aria-label="Your clip with the coaching drawn on it">
      <div className="ev-video">
        <video
          ref={video} src={`${url}#t=0.01`} playsInline muted preload="auto" onClick={toggle}
          onPlay={(ev) => {
            ev.currentTarget.playbackRate = speed;
            setPlaying(true);
          }}
          onPause={() => setPlaying(false)}
        />
        <canvas ref={canvas} aria-hidden="true" />
        {rep && (
          <span className="ev-tag">
            {hold ? 'Part' : 'Rep'} {e.reps.indexOf(rep) + 1}: {rep.score}
          </span>
        )}
      </div>
      {/* own controls: the phone's would cover your feet, and its full screen would lose the drawing */}
      <div className="ev-controls">
        <button className="chip" onClick={toggle}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <input
          type="range" min={0} max={e.bodies.length - 1} value={i} aria-label="Position in the clip"
          onChange={(ev) => {
            video.current?.pause();
            goTo(e.bodies[Number(ev.target.value)].t);
          }}
        />
        <button
          className="chip"
          aria-label={`Speed ${speed}×`}
          onClick={() => {
            const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
            setSpeed(next);
            if (video.current) video.current.playbackRate = next;
          }}
        >
          {speed}×
        </button>
      </div>
      <ul className="legend">
        {(['good', 'slight', 'bad'] as Status[]).map((s) => (
          <li key={s}>
            <span className="sw" style={{ background: STATUS_COLOR[s] }} />
            {{ good: 'Good', slight: 'Slightly off', bad: 'Off' }[s]}
          </li>
        ))}
        <li>
          <span className="ev-dash" />
          Good form
        </li>
      </ul>
      {!hold && <Chart evaluation={e} now={e.bodies[i]?.t ?? 0} />}
      <ol className="ev-reps" aria-label={hold ? 'Score for each part' : 'Score for each rep'}>
        {e.reps.map((r, n) => (
          <li key={r.start}>
            <button className={r === rep ? 'on' : ''} onClick={() => goTo(e.bodies[r.start].t, true)}>
              <span>
                {hold ? 'Part' : 'Rep'} {n + 1}
              </span>
              <strong>{r.score}</strong>
              {!hold && (
                <small>
                  {r.lowering.toFixed(1)} s down
                  <br />
                  {r.lifting.toFixed(1)} s up
                </small>
              )}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** How far through the movement you are over time, one hill per rep. */
function Chart({ evaluation: e, now }: { evaluation: Evaluation; now: number }) {
  const { path, x } = useMemo(() => {
    const pts = chartLine(e);
    const t0 = e.bodies[0].t;
    const span = e.bodies[e.bodies.length - 1].t - t0 || 1;
    const toX = (t: number) => ((t - t0) / span) * W;
    let d = '';
    let pen = false;
    for (const p of pts) {
      if (p.v === null) pen = false;
      else {
        d += `${pen ? 'L' : 'M'}${toX(p.t).toFixed(1)} ${(H - 6 - p.v * (H - 24)).toFixed(1)}`;
        pen = true;
      }
    }
    return { path: d, x: toX };
  }, [e]);
  return (
    <figure className="ev-chart">
      <figcaption>Your movement, rep by rep</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Movement chart with ${e.reps.length} reps`}>
        {e.reps.map((r, n) => {
          const [a, b] = [x(e.bodies[r.start].t), x(e.bodies[r.end].t)];
          return (
            <g key={r.start}>
              <rect className="ev-chart-rep" x={a} y={0} width={Math.max(1, b - a)} height={H} rx={5} />
              <text x={(a + b) / 2} y={12} textAnchor="middle">
                {n + 1}
              </text>
            </g>
          );
        })}
        <path d={path} />
        <line x1={x(now)} x2={x(now)} y1={0} y2={H} />
      </svg>
    </figure>
  );
}

const worst = (c: CheckSummary): Status => (c.bad ? 'bad' : c.slight ? 'slight' : 'good');

export function Result({ evaluation: e, spec, url }: { evaluation: Evaluation; spec: ExerciseSpec; url: string }) {
  const hold = e.kind === 'hold';
  const good = e.checks.filter((c) => c.typical !== null && worst(c) === 'good');
  const missing = e.checks.filter((c) => c.typical === null);
  return (
    <>
      <section className="ev-score">
        <p className="dash-label">{hold ? `Held for ${Math.round(e.heldSeconds)} seconds` : `${e.reps.length} ${e.reps.length === 1 ? 'rep' : 'reps'}, average score`}</p>
        <p className="ev-number">
          {e.score}
          <small> / 100</small>
        </p>
        <p>
          <strong>
            {e.failedChecks === 0 ? 'No checks flagged' : `${e.failedChecks} of ${e.judgedChecks} checks flagged`}
          </strong>
          {missing.length > 0 && `. Scored on ${e.judgedChecks} of ${e.checks.length} checks`}
        </p>
        {e.offAngle && <p>The camera was a little off from side-on, so treat this as a rough guide.</p>}
      </section>

      {e.fixes.length > 0 ? (
        <ol className="ev-fixes" aria-label="What to fix">
          {e.fixes.map((f, n) => (
            <li key={f.id} className="card">
              <p className="card-label">{n === 0 ? 'Work on this first' : 'Then this'}</p>
              <h2>{f.title}</h2>
              <p>{f.detail}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="card ev-clear">
          {e.failedChecks === 0
            ? 'Nothing to fix in what I could check.'
            : 'No mistake repeated enough to work on. The list below shows the odd slip.'}
        </p>
      )}

      <Replay evaluation={e} url={url} hold={hold} />

      <section className="setting">
        <h2 className="setting-title">Every check</h2>
        <ul className="ev-checks">
          {e.checks
            .filter((c) => c.typical !== null)
            .map((c) => {
              const s = worst(c);
              return (
                <li key={c.id}>
                  <span className={`ev-dot ${s}`} aria-hidden="true" />
                  <span className="ev-check-name">
                    {c.label}
                    <small>
                      {s === 'good' ? 'Good' : `${s === 'bad' ? 'Off' : 'Slightly off'} in ${c.slight + c.bad} of ${c.good + c.slight + c.bad}`}. Target: {c.target}
                    </small>
                  </span>
                  <strong>{formatValue(c.typical!, c.unit)}</strong>
                </li>
              );
            })}
        </ul>
        {good.length > 0 && e.failedChecks > 0 && (
          <p className="ev-good">
            <strong>Good:</strong> {good.map((c) => c.label.split(':')[0].toLowerCase()).join(', ')}.
          </p>
        )}
      </section>

      <section className="setting">
        <h2 className="setting-title">Not checked</h2>
        <ul className="ev-missing">
          {missing.map((c) => (
            <li key={c.id}>
              {c.label}: {c.whyMissing}.
            </li>
          ))}
          {spec.notChecked.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p className="ev-small">
          This is a beta, and its angles are approximate. It is a training aid, not medical advice. If something hurts, stop.
        </p>
      </section>
    </>
  );
}
