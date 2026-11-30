// Sign in once through the API and share the session cookie with every test (the login endpoint
// is rate limited to 5 attempts per minute per IP, by design).
import { request } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

export default async function globalSetup(config) {
  const baseURL = config.projects[0].use.baseURL;
  const data = path.resolve(import.meta.dirname, "../.e2e-data");
  const { username, password } = JSON.parse(fs.readFileSync(path.join(data, "credentials.json"), "utf8"));
  const ctx = await request.newContext({ baseURL });
  const res = await ctx.post("/api/auth/login", {
    data: { username, password },
    headers: { "X-Qikade": "1", Origin: new URL(baseURL).origin },
  });
  if (!res.ok()) throw new Error(`e2e login failed: ${res.status()}`);
  await ctx.storageState({ path: path.join(data, "state.json") });
  await ctx.dispose();
}
