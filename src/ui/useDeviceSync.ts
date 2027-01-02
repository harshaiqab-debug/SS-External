import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { mergeDevices, type Merged, type MergeOptions } from '../domain/devices';
import type { AppState } from '../domain/types';
import { readCopy, writeCopy, type Copy, type Inbox, type Problem } from '../platform/deviceSync';
import { isSessionLog, validate } from '../storage/store';

const POLL_MS = 30_000;

export type DeviceStatus = 'starting' | 'same' | Problem;

interface Options {
  /** null = not connected, or this device is kept apart */
  inbox: Inbox | null;
  state: AppState;
  setState: (change: (s: AppState) => AppState) => void;
  /** a workout or its summary is open: it is logged on top of the levels it started from */
  paused: boolean;
  keepDeletedMeals: boolean;
  /** called before the state changes */
  onWorkouts: (merged: Merged) => void;
  /** called once the state has changed */
  onMeals: (merged: Merged) => void;
}

const isPhone = () => /iPhone|iPod|Android/.test(navigator.userAgent);
const check = (raw: unknown) => {
  const r = validate(raw);
  return r.ok ? r.state : null;
};

export function useDeviceSync(options: Options): DeviceStatus {
  const [status, setStatus] = useState<DeviceStatus>('starting');
  const latest = useRef(options);
  latest.current = options;
  const copy = useRef<Copy | null>(null);
  const busy = useRef(false);
  const again = useRef(false);
  const { inbox, state, paused } = options;
  const address = inbox && `${inbox.url}#${inbox.code}`;

  const sync = useCallback(async () => {
    const { inbox: to } = latest.current;
    if (!to || latest.current.paused || document.visibilityState === 'hidden') return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    const still = () => latest.current.inbox?.url === to.url && latest.current.inbox.code === to.code && !latest.current.paused;
    try {
      const got = await readCopy(to, copy.current, fetch);
      if (!still()) return;
      if (typeof got === 'string') return setStatus(got);
      copy.current = got;
      const opts: MergeOptions = {
        now: Date.now(),
        phone: isPhone(),
        check,
        isWorkout: isSessionLog,
        keepDeletedMeals: latest.current.keepDeletedMeals,
      };
      const seen = latest.current.state;
      const merged = mergeDevices(seen, got.units, opts);
      if (merged.workouts.length) latest.current.onWorkouts(merged);
      if (merged.state !== seen) {
        // merged again if something was tapped in the meantime
        flushSync(() => latest.current.setState((s) => (s === seen ? merged.state : mergeDevices(s, got.units, opts).state)));
        if (merged.meals.length) latest.current.onMeals(merged);
      }
      if (merged.send) {
        const sent = await writeCopy(to, got.v, merged.send, fetch);
        if (!still()) return;
        if (sent === 'changed') copy.current = null; // another device was faster: the next round merges its changes
        if (typeof sent === 'string') return setStatus(sent === 'changed' ? 'starting' : sent);
        copy.current = sent;
      }
      setStatus('same');
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        void sync();
      }
    }
  }, []);

  useEffect(() => {
    copy.current = null;
    setStatus('starting');
  }, [address]);
  useEffect(() => void sync(), [sync, address, state, paused]);
  useEffect(() => {
    const wake = () => void sync();
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    const timer = setInterval(wake, POLL_MS);
    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      clearInterval(timer);
    };
  }, [sync]);

  return status;
}
