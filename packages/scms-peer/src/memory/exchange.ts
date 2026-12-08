type Outcome = 'held' | 'handling' | 'delivered' | 'dropped' | 'response-lost';

export type Exchange = {
  id: number;
  from: string;
  to: string;
  method: string;
  path: string;
  requestBody: string;
  tampered: boolean;
  forged: boolean;
  outcome: Outcome;
  status: number | null;
  responseBody: string | null;
  requestOrder: number;
  responseOrder: number | null;
};

export type Handler = (request: Request) => Promise<Response>;

export type HeldRequest = {
  url: string;
  method: string;
  headers: Headers;
  body: string;
  handler: Handler;
  resolve: (response: Response) => void;
  reject: (error: Error) => void;
};

function rebuild(held: HeldRequest): Request {
  const init: RequestInit = { method: held.method, headers: held.headers };
  if (held.method !== 'GET' && held.method !== 'HEAD') {
    init.body = held.body;
  }
  return new Request(held.url, init);
}

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export type Answer = { response: Response; body: string };

function failure(error: unknown): Answer {
  const body = JSON.stringify({ error: messageOf(error) });
  const headers = { 'content-type': 'application/json' };
  return { response: new Response(body, { status: 500, headers }), body };
}

export async function answer(held: HeldRequest): Promise<Answer> {
  try {
    const response = await held.handler(rebuild(held));
    const body = await response.clone().text();
    return { response, body };
  } catch (error) {
    return failure(error);
  }
}
