import { markGone, mergeDevices, withMeals, type Units } from '../../src/domain/devices';
import { defaultState, exportState, importState, isSessionLog, validate } from '../../src/storage/store';
import type { AppState, SessionLog } from '../../src/domain/types';

const DAY = 86_400_000;
const T = Date.UTC(2027, 0, 2);
const workout = (id: string, startedAt: number, setsDone = 2): SessionLog => ({
  id, date: new Date(startedAt).toISOString().slice(0, 10), startedAt, dayType: 'push', completed: true,
  exercises: [{ ladderId: 'push-horizontal', stepIndex: 1, setsDone }],
});
const meal = (id: string, updatedAt: number, kcal = 300) => ({
  id, date: '2027-01-02', name: id, updatedAt,
  items: [{ name: 'Dal', amount: '1 bowl', kcal, protein: 10, b12: 0, iron: 1, calcium: 1, zinc: 1 }],
});
const levels = (stepIndex: number) => ({ 'push-horizontal': { stepIndex, cleanStreak: 0 } });
const phoneData = (): AppState => ({
  ...defaultState(),
  history: [workout('a', T - 2 * DAY), workout('b', T - DAY)],
  progress: levels(3),
  weights: [{ date: '2027-01-01', kg: 72 }, { date: '2027-01-02', kg: 71.5 }],
  introsSeen: { plank: 3 },
  food: { meals: [meal('m1', T), meal('m2', T)], profile: { heightCm: 175 } },
});

/** A device and the shared copy. */
function world() {
  let inbox: Units = {};
  let now = T;
  const device = (state: AppState, phone = false) => ({
    state,
    sync() {
      now += 1000;
      const r = mergeDevices(this.state, inbox, {
        now, phone, isWorkout: isSessionLog, check: (x) => { const c = validate(x); return c.ok ? c.state : null; },
      });
      this.state = r.state;
      if (r.send) inbox = JSON.parse(JSON.stringify(r.send));
      return r;
    },
    /** saved, closed and opened again */
    reload() {
      const c = validate(JSON.parse(JSON.stringify(this.state)));
      if (c.ok) this.state = c.state;
    },
  });
  return { device, tick: (ms: number) => (now += ms), now: () => now, inbox: () => inbox, setInbox: (u: Units) => (inbox = u) };
}
const data = ({ sync: _s, ...rest }: AppState) => rest;

test('an empty Mac gets everything and takes nothing away, whichever connects first', () => {
  for (const macFirst of [false, true]) {
    const w = world();
    const phone = w.device(phoneData(), true);
    const mac = w.device(defaultState());
    if (macFirst) mac.sync();
    phone.sync();
    mac.sync();
    phone.sync();
    expect(data(phone.state)).toEqual(phoneData());
    expect(data(mac.state)).toEqual(phoneData());
  }
});

test('once the same, nothing is written and the state object stays', () => {
  const w = world();
  const phone = w.device(phoneData(), true);
  const mac = w.device(defaultState());
  phone.sync(); mac.sync();
  for (const d of [phone, mac]) {
    d.reload();
    const before = d.state;
    const r = d.sync();
    expect(r.state).toBe(before);
    expect(r.send).toBeUndefined();
  }
});

test('an older copy imported on the Mac never beats the iPhone', () => {
  for (const macFirst of [false, true]) {
    const w = world();
    const old: AppState = {
      ...phoneData(), history: [workout('a', T - 2 * DAY, 1)], progress: levels(1), weights: [{ date: '2027-01-01', kg: 80 }],
      food: { meals: [meal('m1', T - DAY, 999)], profile: { heightCm: 170 } },
    };
    const phone = w.device(phoneData(), true);
    const mac = w.device(old);
    if (macFirst) mac.sync();
    phone.sync(); mac.sync(); phone.sync();
    expect(data(phone.state)).toEqual(phoneData());
    expect(data(mac.state)).toEqual(phoneData());
  }
});

test('a Mac that was away and eased its stale levels does not change the iPhone', () => {
  const w = world();
  const phone = w.device(phoneData(), true);
  const mac = w.device(defaultState());
  phone.sync(); mac.sync();
  w.tick(8 * DAY);
  phone.state = { ...phone.state, history: [...phone.state.history, workout('c', w.now())], progress: levels(4) };
  phone.sync();
  w.tick(1000);
  mac.state = { ...mac.state, progress: levels(2), gapEasedAfter: '2027-01-01' };
  mac.sync(); phone.sync();
  expect(phone.state.progress).toEqual(levels(4));
  expect(mac.state.progress).toEqual(levels(4));
  expect(mac.state.gapEasedAfter).toBeUndefined();
});

test('changes and deletions travel both ways', () => {
  const w = world();
  const phone = w.device(phoneData(), true);
  const mac = w.device(defaultState());
  phone.sync(); mac.sync();
  mac.state = { ...mac.state, weights: [{ date: '2027-01-01', kg: 72 }, { date: '2027-01-02', kg: 70 }] };
  mac.state = withMeals(mac.state, (m) => m.filter((x) => x.id !== 'm1'), w.now());
  phone.state = markGone({ ...phone.state, weights: phone.state.weights!.slice(1) }, 'w:2027-01-01', w.now());
  phone.sync(); mac.sync(); phone.sync();
  expect(phone.state.weights).toEqual([{ date: '2027-01-02', kg: 70 }]);
  expect(data(mac.state)).toEqual(data(phone.state));
  expect(phone.state.food?.meals.map((m) => m.id)).toEqual(['m2']);
  // weighed again with the same value
  phone.state = { ...phone.state, weights: [{ date: '2027-01-01', kg: 72 }, ...phone.state.weights!] };
  phone.sync(); mac.sync();
  expect(mac.state.weights).toHaveLength(2);
});

test('removed and entered again with the same value before a sync: it stays', () => {
  const w = world();
  const phone = w.device(phoneData(), true);
  phone.sync();
  const weights = phone.state.weights!;
  phone.state = { ...markGone({ ...phone.state, weights: [] }, 'w:2027-01-01', w.now()), weights };
  phone.sync(); phone.sync();
  expect(phone.state.weights).toEqual(weights);
});

test('a lost or wiped inbox, or wiped device, heals', () => {
  const w = world();
  const phone = w.device(phoneData(), true);
  phone.sync();
  w.setInbox({});
  phone.sync();
  expect(Object.keys(w.inbox()).length).toBeGreaterThan(5);
  phone.state = { ...defaultState(), sync: phone.state.sync }; // storage damaged
  phone.sync();
  expect(data(phone.state)).toEqual(phoneData());
});

test('importing an old backup on a synced device adds, and removes nothing', () => {
  const w = world();
  const phone = w.device(phoneData(), true);
  const mac = w.device(defaultState());
  phone.sync(); mac.sync();
  const json = exportState({ ...mac.state, history: mac.state.history.slice(0, 1), progress: levels(0), weights: [] });
  expect(json).not.toContain('"sync"');
  const r = importState(json);
  if (r.ok) mac.state = r.state;
  mac.sync(); phone.sync();
  expect(data(phone.state)).toEqual(phoneData());
  expect(data(mac.state)).toEqual(phoneData());
});

test('damaged records from the inbox are ignored, unknown ones kept', () => {
  const w = world();
  const phone = w.device(phoneData(), true);
  phone.sync();
  const late = T * 2;
  w.setInbox({ ...w.inbox(), 'h:a': { t: late, v: { id: 'a' } }, 'w:2027-01-02': { t: late, v: 'x' }, 'm:m1': { t: late, v: {} }, 'z:new': { t: 5, v: 1 }, junk: 3 as never });
  const before = phone.state;
  phone.sync();
  expect(phone.state).toBe(before);
  phone.state = { ...phone.state, weights: [{ date: '2027-01-02', kg: 70 }] };
  phone.sync();
  expect(w.inbox()['z:new']).toEqual({ t: 5, v: 1 });
});

test('a meal deleted elsewhere stays hidden until the food connector knows', () => {
  const s = mergeDevices(phoneData(), {}, { now: T, phone: true, isWorkout: isSessionLog, check: (x) => { const c = validate(x); return c.ok ? c.state : null; } }).state;
  const r = mergeDevices(s, { 'm:m1': { t: T + 5 } }, {
    now: T + 9, phone: true, keepDeletedMeals: true, isWorkout: isSessionLog, check: (x) => { const c = validate(x); return c.ok ? c.state : null; },
  });
  expect(r.meals).toEqual([{ id: 'm1', date: '2027-01-02', name: '', items: [], deleted: true, updatedAt: T + 5 }]);
  expect(withMeals(r.state, (m) => m.filter((x) => !x.deleted), T + 20).sync?.gone['m:m1']).toBe(T + 5);
});
