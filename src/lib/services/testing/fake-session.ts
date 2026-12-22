// Test-only: no app code imports this module. A signed-in person for code that creates its own Supabase client.

export const FAKE_USER = { id: "user-1", aud: "authenticated", email: "person@example.com" };

// The cookie @supabase/ssr stores for http://supabase.test. `expiresIn` is in seconds; the client refreshes the
// session only once it has expired.
export function sessionCookie(expiresIn: number, accessToken = "fake-access-token"): string {
  const session = {
    access_token: accessToken,
    refresh_token: "fake-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    user: FAKE_USER,
  };
  return `sb-supabase-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}

// An access token that says how and when the person signed in, as Supabase writes it. The signature is not real.
// `expiresIn` is in seconds; null leaves the expiry out, as only a made-up token does.
export function accessToken(method: "otp" | "password", secondsAgo: number, expiresIn: number | null = 3600): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    sub: FAKE_USER.id,
    exp: expiresIn === null ? undefined : now + expiresIn,
    amr: [{ method, timestamp: now - secondsAgo }],
  };
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "HS256", typ: "JWT" })}.${part(claims)}.${Buffer.from("not real").toString("base64url")}`;
}
