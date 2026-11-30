import assert from "node:assert/strict";
import test from "node:test";
import { createAuthFixture, uniqueEmail, verifiedUser, type AuthFixture } from "../helpers/auth-fixture.js";

const APP = "http://localhost:5173";
const LANDING = { callbackURL: `${APP}/dashboard`, errorCallbackURL: `${APP}/login` };
const PROVIDERS = {
  google: { clientId: "google-client", clientSecret: "google-secret" },
  github: { clientId: "github-client", clientSecret: "github-secret" },
};

interface FakeProvider {
  github?: { id: number; login?: string; emails: { email: string; primary: boolean; verified: boolean }[] };
  google?: Record<string, unknown>;
  /** Delay before the provider answers the code exchange. */
  delayMs?: number;
}

function idToken(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256", typ: "JWT" })}.${part({ aud: "google-client", iss: "https://accounts.google.com", ...claims })}.signature`;
}

/** Stands in for Google and GitHub: global fetch is what Better Auth and our user-info code call. */
function fakeProviders(t: test.TestContext, provider: FakeProvider): string[] {
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    if (url === "https://github.com/login/oauth/access_token" || url === "https://oauth2.googleapis.com/token") {
      if (provider.delayMs) await new Promise((resolve) => setTimeout(resolve, provider.delayMs));
      return url.includes("github")
        ? Response.json({ access_token: "gho_raw_access_token", token_type: "bearer", scope: "read:user,user:email" })
        : Response.json({ access_token: "ya29.raw", id_token: idToken(provider.google ?? {}), expires_in: 3599, token_type: "Bearer", scope: "openid email profile" });
    }
    if (url === "https://api.github.com/user") return Response.json({ id: provider.github?.id, login: provider.github?.login ?? "octo", email: null });
    if (url === "https://api.github.com/user/emails") return Response.json(provider.github?.emails ?? []);
    return original(input, init);
  }) as typeof fetch;
  t.after(() => { globalThis.fetch = original; });
  return calls;
}

function cookieHeader(response: Response, previous = ""): string {
  const jar = new Map(previous.split("; ").filter(Boolean).map((pair) => [pair.slice(0, pair.indexOf("=")), pair]));
  for (const line of response.headers.getSetCookie()) {
    const pair = line.split(";")[0]!;
    jar.set(pair.slice(0, pair.indexOf("=")), pair);
  }
  return [...jar.values()].join("; ");
}

/** Start sign-in like the frontend, then come back from the provider like the browser. */
async function signInWith(fixture: AuthFixture, provider: "google" | "github", cookie = "") {
  const started = await fixture.request("/api/auth/sign-in/social", { body: { provider, ...LANDING }, cookie });
  assert.equal(started.status, 200, await started.clone().text());
  const { url, redirect } = await started.json() as { url: string; redirect: boolean };
  assert.equal(redirect, true);
  const authorize = new URL(url);
  assert.equal(authorize.searchParams.get("redirect_uri"), `http://localhost:3000/api/auth/callback/${provider}`);
  const state = authorize.searchParams.get("state");
  assert.ok(state);
  const stateCookie = cookieHeader(started, cookie);
  const back = await fixture.request(`/api/auth/callback/${provider}?code=provider-code&state=${encodeURIComponent(state)}`, { cookie: stateCookie });
  return { authorize, back, location: back.headers.get("location"), cookie: cookieHeader(back, stateCookie) };
}

async function sessionUser(fixture: AuthFixture, cookie: string) {
  const session = await fixture.authentication.getSession(new Headers({ cookie }));
  return session?.user ?? null;
}

const accounts = (fixture: AuthFixture, email: string) => fixture.pool.query<{ providerId: string; accountId: string; accessToken: string | null }>(
  `SELECT a."providerId", a."accountId", a."accessToken" FROM public.auth_account a JOIN public.auth_user u ON u.id = a."userId"
   WHERE u.email = $1 ORDER BY a."providerId"`, [email]);

test("Social sign-in against isolated PostgreSQL databases", { timeout: 120_000 }, async (context) => {
  const fixture = await createAuthFixture({ config: { socialProviders: PROVIDERS } });
  context.after(() => fixture.close());

  await context.test("GitHub: a new user with a verified primary email is created verified and signed in", async (t) => {
    const email = uniqueEmail();
    const calls = fakeProviders(t, { github: { id: 1001, emails: [
      { email: `public-${email}`, primary: false, verified: false },
      { email, primary: true, verified: true },
    ] } });
    const { authorize, back, location, cookie } = await signInWith(fixture, "github");
    assert.equal(authorize.origin, "https://github.com");
    assert.deepEqual(authorize.searchParams.get("scope")?.split(" ").sort(), ["read:user", "user:email"], "minimal scopes");
    assert.equal(back.status, 302);
    assert.equal(location, LANDING.callbackURL);
    const user = await sessionUser(fixture, cookie);
    assert.equal(user?.email, email, "the verified primary email, not the unverified public one");
    assert.equal(user?.emailVerified, true);
    const { rows } = await accounts(fixture, email);
    assert.deepEqual(rows.map(({ providerId, accountId }) => ({ providerId, accountId })), [{ providerId: "github", accountId: "1001" }]);
    assert.ok(rows[0]!.accessToken && !rows[0]!.accessToken.includes("gho_raw_access_token"), "provider tokens are encrypted at rest");
    assert.ok(calls.includes("https://api.github.com/user/emails"));
  });

  await context.test("GitHub: the same GitHub account signs into the same user even after its email changes", async (t) => {
    const email = uniqueEmail();
    fakeProviders(t, { github: { id: 1002, emails: [{ email, primary: true, verified: true }] } });
    const first = await signInWith(fixture, "github");
    const firstUser = await sessionUser(fixture, first.cookie);
    fakeProviders(t, { github: { id: 1002, emails: [{ email: uniqueEmail(), primary: true, verified: true }] } });
    const second = await signInWith(fixture, "github");
    assert.equal(second.location, LANDING.callbackURL);
    assert.equal((await sessionUser(fixture, second.cookie))?.id, firstUser?.id, "matched by the stable GitHub user ID");
  });

  await context.test("GitHub: without a verified primary email nothing is written and the user returns with an error", async (t) => {
    const email = uniqueEmail();
    fakeProviders(t, { github: { id: 1003, emails: [
      { email, primary: true, verified: false },
      { email: `other-${email}`, primary: false, verified: true },
    ] } });
    const { back, location, cookie } = await signInWith(fixture, "github");
    assert.equal(back.status, 302);
    assert.equal(location, `${LANDING.errorCallbackURL}?error=unable_to_get_user_info`);
    assert.equal(await sessionUser(fixture, cookie), null);
    const { rowCount } = await fixture.pool.query("SELECT 1 FROM public.auth_user WHERE email IN ($1, $2)", [email, `other-${email}`]);
    assert.equal(rowCount, 0);
  });

  await context.test("linking: a verified local account joins the provider account with the same verified email", async (t) => {
    const local = await verifiedUser(fixture);
    const { rows: [{ email }] } = await fixture.pool.query<{ email: string }>("SELECT email FROM public.auth_user WHERE id = $1", [local.id]);
    fakeProviders(t, { github: { id: 1004, emails: [{ email: email!, primary: true, verified: true }] } });
    const { location, cookie } = await signInWith(fixture, "github");
    assert.equal(location, LANDING.callbackURL);
    assert.equal((await sessionUser(fixture, cookie))?.id, local.id, "the same user, not a duplicate");
    assert.deepEqual((await accounts(fixture, email!)).rows.map((row) => row.providerId), ["credential", "github"]);
  });

  await context.test("linking: an unverified local account is never joined (account takeover guard)", async (t) => {
    const email = uniqueEmail();
    const registered = await fixture.request("/api/auth/sign-up/email", { body: { name: "Squatter", email, password: "a-strong-password-123" } });
    assert.equal(registered.status, 200);
    fakeProviders(t, { github: { id: 1005, emails: [{ email, primary: true, verified: true }] } });
    const { back, location, cookie } = await signInWith(fixture, "github");
    assert.equal(back.status, 302);
    assert.equal(location, `${LANDING.errorCallbackURL}?error=account_not_linked`);
    assert.equal(await sessionUser(fixture, cookie), null);
    assert.deepEqual((await accounts(fixture, email)).rows.map((row) => row.providerId), ["credential"]);
  });

  await context.test("Google: a verified email signs in; an unverified one is rejected without writing", async (t) => {
    const email = uniqueEmail();
    fakeProviders(t, { google: { sub: "google-sub-1", email, email_verified: true, name: "Grace" } });
    const signedIn = await signInWith(fixture, "google");
    assert.equal(signedIn.authorize.origin, "https://accounts.google.com");
    assert.equal(signedIn.location, LANDING.callbackURL);
    const user = await sessionUser(fixture, signedIn.cookie);
    assert.equal(user?.email, email);
    assert.equal(user?.emailVerified, true);
    assert.deepEqual((await accounts(fixture, email)).rows.map(({ providerId, accountId }) => ({ providerId, accountId })), [{ providerId: "google", accountId: "google-sub-1" }]);

    const unverified = uniqueEmail();
    fakeProviders(t, { google: { sub: "google-sub-2", email: unverified, email_verified: false } });
    const rejected = await signInWith(fixture, "google");
    assert.equal(rejected.location, `${LANDING.errorCallbackURL}?error=unable_to_get_user_info`);
    assert.equal((await fixture.pool.query("SELECT 1 FROM public.auth_user WHERE email = $1", [unverified])).rowCount, 0);
  });

  await context.test("sign-in/social requires trusted absolute landing pages and refuses extra scopes or ID tokens", async () => {
    const start = (body: Record<string, unknown>) => fixture.request("/api/auth/sign-in/social", { body: { provider: "github", ...body } });
    const code = async (response: Response) => ((await response.json()) as { code?: string }).code;
    let response = await start({ callbackURL: LANDING.callbackURL });
    assert.equal(response.status, 400);
    assert.equal(await code(response), "VALIDATION_ERROR", "errorCallbackURL is required");
    response = await start({ ...LANDING, callbackURL: "/dashboard" });
    assert.equal(response.status, 400, "a relative path would land on the API's own origin");
    response = await start({ ...LANDING, callbackURL: "https://evil.example/steal" });
    assert.equal(response.status, 403);
    assert.equal(await code(response), "INVALID_CALLBACK_URL");
    response = await start({ ...LANDING, errorCallbackURL: "https://evil.example/err" });
    assert.equal(response.status, 403);
    response = await start({ ...LANDING, newUserCallbackURL: "https://evil.example/new" });
    assert.equal(response.status, 403);
    response = await start({ ...LANDING, scopes: ["repo"] });
    assert.equal(response.status, 400);
    response = await fixture.request("/api/auth/sign-in/social", { body: { provider: "google", ...LANDING, idToken: { token: "x" } } });
    assert.equal(response.status, 400);
  });

  await context.test("a forged or missing state never signs anyone in", async (t) => {
    fakeProviders(t, { github: { id: 1006, emails: [{ email: uniqueEmail(), primary: true, verified: true }] } });
    for (const query of ["code=provider-code&state=forged", "code=provider-code"]) {
      const response = await fixture.request(`/api/auth/callback/github?${query}`);
      assert.equal(response.status, 302, query);
      assert.match(response.headers.get("location") ?? "", /error=/);
      assert.equal(response.headers.getSetCookie().some((line) => line.includes("session_token=") && !line.includes("Max-Age=0")), false, query);
    }
  });
});

test("a provider that hangs during the code exchange cannot hold the transaction open", { timeout: 60_000 }, async (t) => {
  const fixture = await createAuthFixture({ config: { socialProviders: PROVIDERS }, oauthCallbackIdleTimeoutMs: 300 });
  t.after(() => fixture.close());
  const email = uniqueEmail();
  fakeProviders(t, { delayMs: 1500, github: { id: 2001, emails: [{ email, primary: true, verified: true }] } });
  const { back, cookie } = await signInWith(fixture, "github");
  assert.ok(back.status >= 500, `PostgreSQL ended the idle transaction (got ${back.status})`);
  assert.equal(await sessionUser(fixture, cookie), null);
  assert.equal((await fixture.pool.query("SELECT 1 FROM public.auth_user WHERE email = $1", [email])).rowCount, 0, "nothing was written");

  // The process survived the dropped connection, and the pool still serves new requests.
  fakeProviders(t, { github: { id: 2002, emails: [{ email: uniqueEmail(), primary: true, verified: true }] } });
  const healthy = await fixture.request("/api/auth/get-session");
  assert.equal(healthy.status, 200);
});
