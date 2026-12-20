// The adapter types `locals.cfContext` with this name from Cloudflare's type package, which is not installed here. Only
// what the app uses is declared.
interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

declare namespace App {
  interface Locals {
    supabase: import("@supabase/supabase-js").SupabaseClient<import("@/db/database.types").Database> | null;
    user: import("@supabase/supabase-js").User | null;
    // True when `user` is null because the sign-in check itself failed, not because the person is signed out.
    authCheckFailed: boolean;
  }
}
