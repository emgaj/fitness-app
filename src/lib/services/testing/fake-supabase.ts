import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";

// Test-only: no app code imports this module. It fakes the HTTP responses and keeps the real Supabase client,
// so the client still builds each request and still turns a failure into an error.

const REST_PREFIX = "/rest/v1/";

export interface FakeAnswer {
  status: number;
  body: unknown;
}

export interface RecordedRequest {
  // Method and table, such as "GET videos". Paths outside the database API stay whole: "GET /auth/v1/user".
  route: string;
  method: string;
  url: URL;
  headers: Headers;
  body: unknown;
}

// A function answer sees every request so far, so a read-back can return what was just written.
type Answer = FakeAnswer | ((requests: readonly RecordedRequest[]) => FakeAnswer);

// Answers are used in order, one per request. A request with no answer left is unexpected.
export type FakeRoutes = Partial<Record<string, readonly Answer[]>>;

export interface FakeFetch {
  fetch: typeof fetch;
  requests: RecordedRequest[];
  // Assert that this is empty. App code may catch the failure below, which would look like a passing failure test.
  unexpected: string[];
}

export const rows = (body: readonly unknown[]): FakeAnswer => ({ status: 200, body });

// What PostgREST sends for `.single()`: the object itself, or 406 when there is no row.
export const singleRow = (row: object | null): FakeAnswer =>
  row
    ? { status: 200, body: row }
    : {
        status: 406,
        body: {
          code: "PGRST116",
          details: "The result contains 0 rows",
          hint: null,
          message: "Cannot coerce the result to a single JSON object",
        },
      };

export const inserted: FakeAnswer = { status: 201, body: null };
export const updated: FakeAnswer = { status: 204, body: null };

// Any failing status gives one error: neither the app's client nor the one below retries.
export const failure = (status = 500): FakeAnswer => ({
  status,
  body: { code: "XX000", details: null, hint: null, message: "fake failure" },
});

// The request never gets a response, so fetch itself rejects.
export const networkFailure = (): never => {
  throw new TypeError("fetch failed");
};

export function createFakeFetch(routes: FakeRoutes): FakeFetch {
  const requests: RecordedRequest[] = [];
  const unexpected: string[] = [];
  const used = new Map<string, number>();

  const fakeFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const text = await request.text();
    const path = url.pathname.startsWith(REST_PREFIX) ? url.pathname.slice(REST_PREFIX.length) : url.pathname;
    const route = `${request.method} ${path}`;
    requests.push({
      route,
      method: request.method,
      url,
      headers: request.headers,
      body: text === "" ? null : (JSON.parse(text) as unknown),
    });

    const index = used.get(route) ?? 0;
    used.set(route, index + 1);
    const answer = routes[route]?.at(index);
    if (answer === undefined) {
      unexpected.push(`${route}${url.search}`);
      return Response.json({ message: `unexpected request: ${route}` }, { status: 500 });
    }

    const { status, body } = typeof answer === "function" ? answer(requests) : answer;
    return body === null ? new Response(null, { status }) : Response.json(body, { status });
  };

  return { fetch: fakeFetch, requests, unexpected };
}

export function createFakeSupabase(routes: FakeRoutes): FakeFetch & { client: SupabaseClient<Database> } {
  const fake = createFakeFetch(routes);
  const client = createClient<Database>("http://supabase.test", "fake-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    // The same limits as src/lib/supabase.ts, so one failed read is one request here too.
    db: { retry: false, timeout: 5000 },
    global: { fetch: fake.fetch },
  });
  return { ...fake, client };
}
