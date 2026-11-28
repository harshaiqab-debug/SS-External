import { useState, type ChangeEvent } from 'react';
import { DEFAULT_WEIGHT_KG, isValidWeight } from '../domain/calories';
import type { AppState } from '../domain/types';
import { exportState, importState } from '../storage/store';

interface SettingsProps {
  state: AppState;
  today: string;
  onChange: (s: AppState) => void;
  onBack: () => void;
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

export function Settings({ state, today, onChange, onBack }: SettingsProps) {
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [weightText, setWeightText] = useState(state.settings.weightKg ? String(state.settings.weightKg) : '');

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
        <button className="text-button" onClick={onBack}>
          Back
        </button>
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
      </section>

      <section className="setting">
        <h2 className="setting-title">Backup</h2>
        <p className="muted">
          Your workouts are stored only on this phone. iPhone can clear website data, so export a backup now and then.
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
