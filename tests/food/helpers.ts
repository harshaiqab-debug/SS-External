import worker, { FoodLog, type Env, type Store } from '../../food-sync/connector/worker';

export const CODE = `food-${'a'.repeat(48)}`;
export const URL_ = 'https://strength-food.example.workers.dev';

export function connector() {
  const m = new Map<string, unknown>();
  const storage: Store = {
    get: async <T>(k: string) => structuredClone(m.get(k)) as T | undefined,
    put: async (e) => void Object.entries(e).forEach(([k, v]) => m.set(k, structuredClone(v))),
    list: async <T>({ prefix }: { prefix: string }) => new Map([...m].filter(([k]) => k.startsWith(prefix))) as Map<string, T>,
  };
  const log = new FoodLog({ storage });
  const env: Env = { CODE, FOOD: { idFromName: (n) => n, get: () => log } };
  const send = ((url: string, init?: RequestInit) => worker.fetch(new Request(url, init), env)) as typeof fetch;
  const rpc = async (method: string, params?: unknown) => {
    const r = await send(`${URL_}/mcp/${CODE}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    return ((await r.json()) as { result: any }).result;
  };
  const tool = async (name: string, args: object = {}) => {
    const r = await rpc('tools/call', { name, arguments: args });
    return { text: r.content[0].text as string, error: r.isError as boolean | undefined };
  };
  return { send, rpc, tool };
}

export const DAL = { name: 'Dal', amount: '1 bowl, 200 g', kcal: 220, protein_g: 12, b12_ug: 0, iron_mg: 3, calcium_mg: 50, zinc_mg: 1.5 };
export const idIn = (text: string) => /id ([\w-]+)/.exec(text)![1];
