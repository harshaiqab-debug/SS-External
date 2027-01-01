import { foodSyncOnce, parseFoodCode, type FoodLink } from '../../src/platform/foodSync';
import { parseSetupCode } from '../../src/platform/garminSync';
import type { Meal } from '../../src/domain/meal';
import { CODE, connector, DAL, idIn, URL_ } from './helpers';

const link = (over: Partial<FoodLink> = {}): FoodLink => ({ url: URL_, code: CODE, rev: 0, unsent: {}, ...over });
const date = '2026-12-30';

test('a meal told to Claude reaches the app, corrections and deletions too', async () => {
  const { send, tool } = connector();
  const saved = await tool('save_meal', { name: 'Lunch', date, time: '13:05', items: [DAL] });
  const id = idIn(saved.text);
  let r = await foodSyncOnce(link(), [], {}, send);
  expect(r.news).toMatchObject([{ id, date, time: '13:05', name: 'Lunch', items: [{ name: 'Dal', kcal: 220, protein: 12, iron: 3 }] }]);

  await tool('update_meal', { id, items: [{ ...DAL, kcal: 330 }] });
  r = await foodSyncOnce(link({ rev: r.rev }), r.news, {}, send);
  expect(r.news[0].items[0].kcal).toBe(330);
  expect(r.news[0].name).toBe('Lunch');

  expect((await foodSyncOnce(link({ rev: r.rev }), [], {}, send)).news).toEqual([]);
  await tool('delete_meal', { id });
  expect((await foodSyncOnce(link({ rev: r.rev }), [], {}, send)).news).toMatchObject([{ id, deleted: true }]);
  expect((await tool('update_meal', { id, name: 'x' })).error).toBe(true);
});

test('Claude sees the targets, notes and changes made in the app; the newest version wins', async () => {
  const { send, tool, rpc } = connector();
  const meal = (kcal: number, updatedAt: number): Meal => ({
    id: 'm1', date, name: 'Tea', updatedAt, items: [{ name: 'Tea', amount: '', kcal, protein: 2, b12: 0, iron: 0, calcium: 0, zinc: 0 }],
  });
  const r = await foodSyncOnce(link({ unsent: { m1: 10 } }), [meal(90, 10)], { kcal: 1800, protein: 100, notes: 'No nuts.' }, send);
  expect(r.sent).toEqual({ m1: 10 });
  await foodSyncOnce(link({ unsent: { m1: 5 } }), [meal(50, 5)], {}, send); // an old backup
  await foodSyncOnce(link(), [], { kcal: 1800, protein: 100, notes: 'No nuts.' }, send);
  const day = await tool('get_day', { date });
  expect(day.text).toContain('90 kcal, 1710 kcal left of 1800');
  expect(day.text).toContain('id m1');
  const { tools } = await rpc('tools/list');
  expect(tools.find((t: { name: string }) => t.name === 'save_meal').description).toContain('No nuts.');
});

test('the same save sent twice counts once', async () => {
  const { tool } = connector();
  const a = await tool('save_meal', { name: 'Lunch', date, items: [DAL] });
  const b = await tool('save_meal', { name: 'Lunch', date, items: [DAL] });
  expect(idIn(b.text)).toBe(idIn(a.text));
  expect(b.text).toContain('220 kcal');
});

test('unusable meals are refused with a reason Claude can act on', async () => {
  const { tool } = connector();
  expect(await tool('save_meal', { name: 'X', items: [] })).toMatchObject({ error: true });
  expect((await tool('save_meal', { name: 'X', items: [{ ...DAL, kcal: 90_000 }] })).text).toMatch(/Dal: kcal/);
  expect((await tool('save_meal', { name: 'X', date: '2026-02-31', items: [DAL] })).text).toMatch(/real day/);
});

test('without the code nothing opens, and Claude is not sent to a sign-in', async () => {
  const { send } = connector();
  expect((await send(`${URL_}/mcp/wrong`, { method: 'POST', body: '{}' })).status).toBe(404);
  expect((await send(`${URL_}/.well-known/oauth-protected-resource`)).status).toBe(404);
  expect((await send(`${URL_}/meals`)).status).toBe(401);
  expect((await foodSyncOnce(link({ code: 'food-wrong' }), [], {}, send)).badCode).toBe(true);
});

test('offline is not an error', async () => {
  const r = await foodSyncOnce(link({ unsent: { a: 1 } }), [], {}, (() => Promise.reject(new TypeError('offline'))) as typeof fetch);
  expect(r).toMatchObject({ offline: true, sent: {}, rev: 0 });
});

test('the food code and the Garmin code cannot be mixed up', () => {
  expect(parseFoodCode(` ${URL_}/#${CODE} `)).toEqual({ url: URL_, code: CODE });
  expect(parseSetupCode(`${URL_}/#${CODE}`)).toBeNull();
  expect(parseFoodCode(`${URL_}/#${'a'.repeat(48)}`)).toBeNull();
});
