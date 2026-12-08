import { bearerToken, type Transport } from '../token.js';
import { answer, type Exchange, type Handler, type HeldRequest } from './exchange.js';
import { forgeToken } from './keys.js';

export type { Exchange } from './exchange.js';

export type MemoryNetwork = {
  register(origin: string, handler: Handler): void;
  transportFor(origin: string): Transport;
  held(): Exchange[];
  deliver(id: number): void;
  loseResponse(id: number): void;
  drop(id: number): void;
  tamper(id: number, body: string): void;
  forge(id: number): void;
  log(): readonly Exchange[];
  subscribe(listener: () => void): () => void;
};

type MemoryNetworkOptions = { mode: 'auto' | 'manual'; nextOrder?: () => number };

type Answered = 'delivered' | 'response-lost';

function counter(): () => number {
  let count = 0;
  return () => {
    count += 1;
    return count;
  };
}

export function createMemoryNetwork(options: MemoryNetworkOptions): MemoryNetwork {
  const nextOrder = options.nextOrder ?? counter();
  const nextId = counter();
  const handlers = new Map<string, Handler>();
  const holding = new Map<number, HeldRequest>();
  const listeners = new Set<() => void>();
  let exchanges: readonly Exchange[] = [];

  function notify(): void {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        continue;
      }
    }
  }

  function update(id: number, patch: Partial<Exchange>): void {
    exchanges = exchanges.map((exchange) => {
      if (exchange.id !== id) {
        return exchange;
      }
      return { ...exchange, ...patch };
    });
    notify();
  }

  function heldRequest(id: number): HeldRequest {
    const held = holding.get(id);
    if (!held) {
      throw new Error(`Exchange ${id} is not held`);
    }
    return held;
  }

  function take(id: number): HeldRequest {
    const held = heldRequest(id);
    holding.delete(id);
    return held;
  }

  async function settle(id: number, held: HeldRequest, outcome: Answered): Promise<void> {
    const { response, body } = await answer(held);
    if (outcome === 'response-lost') {
      held.reject(new Error('timeout'));
    } else {
      held.resolve(response);
    }
    update(id, {
      outcome,
      status: response.status,
      responseBody: body,
      responseOrder: nextOrder(),
    });
  }

  function run(id: number, outcome: Answered): void {
    const held = take(id);
    update(id, { outcome: 'handling' });
    void settle(id, held, outcome);
  }

  function arrive(from: string, request: Request, body: string): Promise<Response> {
    const url = new URL(request.url);
    const handler = handlers.get(url.origin);
    if (!handler) {
      return Promise.reject(new Error('unreachable'));
    }
    const id = nextId();
    const exchange: Exchange = {
      id,
      from,
      to: url.origin,
      method: request.method,
      path: url.pathname,
      requestBody: body,
      tampered: false,
      forged: false,
      outcome: 'held',
      status: null,
      responseBody: null,
      requestOrder: nextOrder(),
      responseOrder: null,
    };
    return new Promise((resolve, reject) => {
      const headers = new Headers(request.headers);
      const { method } = request;
      holding.set(id, { url: request.url, method, headers, body, handler, resolve, reject });
      exchanges = [...exchanges, exchange];
      if (options.mode === 'auto') {
        run(id, 'delivered');
        return;
      }
      notify();
    });
  }

  return {
    register: (origin, handler) => {
      handlers.set(origin, handler);
    },
    transportFor: (origin) => async (request) => {
      const body = await request.text();
      return arrive(origin, request, body);
    },
    held: () => exchanges.filter((exchange) => exchange.outcome === 'held'),
    deliver: (id) => run(id, 'delivered'),
    loseResponse: (id) => run(id, 'response-lost'),
    drop: (id) => {
      take(id).reject(new Error('timeout'));
      update(id, { outcome: 'dropped', responseOrder: nextOrder() });
    },
    tamper: (id, body) => {
      heldRequest(id).body = body;
      update(id, { requestBody: body, tampered: true });
    },
    forge: (id) => {
      const { headers } = heldRequest(id);
      const token = bearerToken(headers);
      if (token) {
        headers.set('authorization', `Bearer ${forgeToken(token)}`);
      }
      update(id, { forged: true });
    },
    log: () => exchanges,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
