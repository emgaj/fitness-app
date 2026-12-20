import { expect, request } from "@playwright/test";

const MAILBOX_URL = process.env.MAILBOX_URL ?? "http://localhost:54324";

// Reads the password reset link for one address from local Supabase's test mailbox. `scripts/smoke.mjs` has its own copy,
// because it has no dependencies on purpose.
export async function readResetLink(email: string): Promise<string> {
  const mailbox = await request.newContext({ baseURL: MAILBOX_URL });
  try {
    let id: string | undefined;
    await expect(async () => {
      const response = await mailbox.get("/api/v1/search", { params: { query: `to:"${email}"` } });
      const { messages } = (await response.json()) as { messages: { ID: string }[] };
      id = messages[0]?.ID;
      expect(id, `a reset email for ${email} in the test mailbox at ${MAILBOX_URL}`).toBeDefined();
    }).toPass({ timeout: 10_000 });

    const { HTML } = (await (await mailbox.get(`/api/v1/message/${id}`)).json()) as { HTML: string };
    const link = /href="([^"]+)"/.exec(HTML)?.[1].replaceAll("&amp;", "&") ?? "";
    expect(link, "the email has Supabase's reset link").toContain("/auth/v1/verify?token=");
    return link;
  } finally {
    await mailbox.dispose();
  }
}
