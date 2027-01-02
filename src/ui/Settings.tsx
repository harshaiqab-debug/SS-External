import { useState, type ChangeEvent } from 'react';
import { DEFAULT_WEIGHT_KG, isValidWeight } from '../domain/calories';
import type { AppState } from '../domain/types';
import type { DeviceStatus } from './useDeviceSync';
import { exportState, importState } from '../storage/store';

const DEVICE_TEXT: Record<DeviceStatus, string> = {
  starting: 'Comparing with your other devices…',
  same: 'Up to date.',
  offline: 'No connection right now. It continues by itself.',
  changed: 'Comparing with your other devices…',
  code: 'Your inbox didn’t accept the setup code. Disconnect below, then paste it again.',
  old: 'Your inbox needs an update first. On your Mac, run garmin-sync/setup.sh update.',
  big: 'There is too much data for the inbox. Nothing is lost on this device.',
};

interface SettingsProps {
  devices: { on: boolean; status: DeviceStatus; set: (on: boolean) => void };
  garmin: { connected: boolean; badCode: boolean; connect: (code: string) => boolean; disconnect: () => void };
  state: AppState;
  today: string;
  onChange: (s: AppState) => void;
}

function readFile(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

export function Settings({ devices, garmin, state, today, onChange }: SettingsProps) {
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [weightText, setWeightText] = useState(state.settings.weightKg ? String(state.settings.weightKg) : '');

  const [setupCode, setSetupCode] = useState('');
  const [codeError, setCodeError] = useState(false);
  const connect = () => {
    const ok = garmin.connect(setupCode);
    setCodeError(!ok);
    if (ok) setSetupCode('');
  };
  const latest = state.weights?.[state.weights.length - 1];
  const [weightError, setWeightError] = useState(false);

  /** Save when the field is left, so half-typed numbers are never stored. Empty = back to the default. */
  const saveWeight = () => {
    const text = weightText.trim();
    if (text === '') {
      setWeightError(false);
      const { weightKg: _drop, ...rest } = state.settings;
      onChange({ ...state, settings: rest });
      return;
    }
    const kg = Number(text.replace(',', '.'));
    if (!isValidWeight(kg)) {
      setWeightError(true);
      return;
    }
    setWeightError(false);
    onChange({ ...state, settings: { ...state.settings, weightKg: kg } });
  };

  const doExport = () => {
    const blob = new Blob([exportState(state)], { type: 'application/json' });
    if (typeof URL.createObjectURL !== 'function') return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ten-minute-strength-${today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage({ kind: 'ok', text: 'Backup exported.' });
  };

  const doImport = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    let text: string;
    try {
      text = await readFile(file);
    } catch {
      setMessage({ kind: 'error', text: 'Couldn’t import: the file could not be opened.' });
      return;
    }
    const r = importState(text);
    if (!r.ok) {
      setMessage({ kind: 'error', text: `Couldn’t import: ${r.error} Your current data is unchanged.` });
      return;
    }
    onChange(r.state);
    setMessage({ kind: 'ok', text: `Backup imported: ${r.state.history.filter((h) => h.completed).length} workouts.` });
  };

  return (
    <div className="screen sub">
      <header className="sub-head">
        <h1 className="display small">Settings</h1>
      </header>

      <section className="setting">
        <label className="toggle">
          <input
            type="checkbox"
            checked={state.settings.voice}
            onChange={(e) => onChange({ ...state, settings: { ...state.settings, voice: e.target.checked } })}
          />
          <span>
            <strong>Spoken cues</strong>
            <br />
            <span className="muted">Says the next exercise out loud. Beeps play either way.</span>
          </span>
        </label>
      </section>

      <section className="setting">
        {latest ? (
          <>
            <strong>Body weight</strong>
            <br />
            <span className="muted">
              Calories use your latest weigh-in, {latest.kg.toFixed(1)} kg. Add or change weigh-ins on the Dashboard.
            </span>
          </>
        ) : (
          <label className="field">
            <strong>Body weight (kg)</strong>
            <input
              type="number"
              inputMode="decimal"
              min={30}
              max={250}
              step={0.5}
              placeholder={String(DEFAULT_WEIGHT_KG)}
              value={weightText}
              aria-invalid={weightError}
              onChange={(e) => setWeightText(e.target.value)}
              onBlur={saveWeight}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            {weightError && (
              <span role="alert" className="message error">
                Enter a weight between 30 and 250 kg.
              </span>
            )}
            <span className="muted">Used only to estimate calories. Until you set it, {DEFAULT_WEIGHT_KG} kg is assumed.</span>
          </label>
        )}
      </section>

      <section className="setting">
        <h2 className="setting-title">Garmin and your devices</h2>
        {garmin.connected && !garmin.badCode ? (
          <>
            <p className="muted">Finished workouts go to Garmin by themselves, through your Mac.</p>
            <label className="toggle">
              <input type="checkbox" checked={devices.on} onChange={(e) => devices.set(e.target.checked)} />
              <span>
                <strong>Same data on all my devices</strong>
                <br />
                <span className="muted">
                  {devices.on
                    ? 'Keeps a copy of your workouts, weight and food in your private inbox. '
                    : 'Off: changes here stay on this device, and changes elsewhere don’t arrive.'}
                  {devices.on && <span role="status">{DEVICE_TEXT[devices.status]}</span>}
                </span>
              </span>
            </label>
            <div className="actions-row">
              <button className="secondary-button" onClick={garmin.disconnect}>
                Disconnect
              </button>
            </div>
          </>
        ) : (
          <>
            {garmin.badCode && (
              <p role="alert" className="message error">
                Your inbox didn’t accept the setup code. Paste a new one.
              </p>
            )}
            <label className="field">
              <strong>Setup code</strong>
              <input
                type="text"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={setupCode}
                aria-invalid={codeError}
                onChange={(e) => setSetupCode(e.target.value)}
              />
              {codeError && (
                <span role="alert" className="message error">
                  That isn’t a full setup code. Copy it again from your Mac.
                </span>
              )}
              <span className="muted">Paste the code from your Mac. This device then shows the same workouts, weight and food as your others, and finished workouts go to Garmin by themselves.</span>
            </label>
            <div className="actions-row">
              <button className="secondary-button" onClick={connect}>
                Connect
              </button>
            </div>
          </>
        )}
      </section>

      <section className="setting">
        <h2 className="setting-title">Backup</h2>
        <p className="muted">
          {garmin.connected && devices.on && devices.status === 'same'
            ? 'Your workouts, weigh-ins and meals are stored on this device and in your private inbox. A backup file is an extra copy.'
            : 'Your workouts, weigh-ins and meals are stored only on this device. The browser can clear them, so export a backup now and then.'}
        </p>
        <div className="actions-row">
          <button className="secondary-button" onClick={doExport}>
            Export backup
          </button>
          <label className="secondary-button file-button">
            Import backup
            <input type="file" accept="application/json,.json" onChange={doImport} />
          </label>
        </div>
        {message &&
          (message.kind === 'error' ? (
            <p role="alert" className="message error">
              {message.text}
            </p>
          ) : (
            <p role="status" className="message">
              {message.text}
            </p>
          ))}
      </section>
    </div>
  );
}
