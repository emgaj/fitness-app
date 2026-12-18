import type { AstroCookies } from "astro";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeFetch, failure, networkFailure } from "@/lib/services/testing/fake-supabase";
import { createClient } from "@/lib/supabase";

vi.mock("astro:env/server", () => ({ SUPABASE_URL: "http://supabase.test", SUPABASE_KEY: "fake-key" }));

function readVideos() {
  const client = createClient(new Headers(), { set: vi.fn() } as unknown as AstroCookies);
  if (!client) throw new Error("expected a configured client");
  return client.from("videos").select("id");
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a failing database is reported promptly", () => {
  it.each([
    ["a 503", failure(503)],
    ["a network failure", networkFailure],
  ])("%s is not retried", async (_, answer) => {
    const fake = createFakeFetch({ "GET videos": [answer] });
    vi.stubGlobal("fetch", fake.fetch);
    const { data, error } = await readVideos();
    expect(error).not.toBeNull();
    expect(data).toBeNull();
    expect(fake.requests).toHaveLength(1);
  });

  it("a request that hangs is abandoned after 5 seconds", async () => {
    vi.useFakeTimers();
    // Like the real fetch, it ends only when its signal is aborted.
    const hangingFetch = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("This operation was aborted", "AbortError"));
          });
        }),
    );
    vi.stubGlobal("fetch", hangingFetch);

    const settled = vi.fn();
    void readVideos().then(settled);
    await vi.advanceTimersByTimeAsync(4999);
    expect(hangingFetch).toHaveBeenCalledOnce();
    expect(settled).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledOnce();
    expect(settled).toHaveBeenCalledWith(expect.objectContaining({ data: null, error: expect.anything() as unknown }));
    expect(hangingFetch).toHaveBeenCalledOnce();
  });
});
