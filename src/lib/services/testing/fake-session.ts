// Test-only: no app code imports this module. A signed-in person for code that creates its own Supabase client.

export const FAKE_USER = { id: "user-1", aud: "authenticated", email: "person@example.com" };

// The cookie @supabase/ssr stores for http://supabase.test. `expiresIn` is in seconds; the client refreshes the
// session only once it has expired.
export function sessionCookie(expiresIn: number): string {
  const session = {
    access_token: "fake-access-token",
    refresh_token: "fake-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    user: FAKE_USER,
  };
  return `sb-supabase-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}
