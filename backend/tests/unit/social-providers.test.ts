import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSocialProviders, githubUserInfo, googleUserInfo, primaryVerifiedEmail, PROVIDER_FETCH_TIMEOUT_MS,
} from "../../src/modules/auth/social.js";

/** An unsigned JWT: googleUserInfo only decodes the token it got from Google's token endpoint. */
function idToken(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}.signature`;
}

test("GitHub: only the verified primary email is accepted", () => {
  assert.equal(primaryVerifiedEmail([
    { email: "secondary@example.test", primary: false, verified: true },
    { email: "main@example.test", primary: true, verified: true },
  ]), "main@example.test");
  // An unverified primary is not replaced by another verified address.
  assert.equal(primaryVerifiedEmail([
    { email: "main@example.test", primary: true, verified: false },
    { email: "other@example.test", primary: false, verified: true },
  ]), null);
  assert.equal(primaryVerifiedEmail([{ email: "a@example.test", primary: false, verified: true }]), null);
  for (const malformed of [undefined, null, {}, "x", [null], [{ primary: true, verified: true }], [{ email: "a@example.test", primary: "true", verified: true }]]) {
    assert.equal(primaryVerifiedEmail(malformed), null, JSON.stringify(malformed));
  }
});

test("Google: a verified email from the ID token, nothing otherwise", () => {
  const claims = { sub: "google-sub-1", email: "user@example.test", email_verified: true, name: "Ada", picture: "https://example.test/a.png" };
  assert.deepEqual(googleUserInfo(idToken(claims))?.user, {
    name: "Ada", email: "user@example.test", image: "https://example.test/a.png", emailVerified: true,
  });
  assert.equal(googleUserInfo(idToken(claims))?.data.sub, "google-sub-1", "the account key comes from sub");
  assert.equal(googleUserInfo(idToken({ ...claims, email_verified: false })), null);
  assert.equal(googleUserInfo(idToken({ ...claims, email_verified: "true" })), null, "only a JSON true counts");
  assert.equal(googleUserInfo(idToken({ ...claims, sub: undefined })), null);
  assert.equal(googleUserInfo(idToken({ ...claims, email: undefined })), null);
  assert.equal(googleUserInfo(undefined), null);
  assert.equal(googleUserInfo("not-a-jwt"), null);
  assert.equal(googleUserInfo(idToken({ ...claims, name: undefined, picture: undefined }))?.user.name, "");
});

test("GitHub: profile and email list are read with a token, a timeout and no redirects", async () => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const responses: Record<string, unknown> = {
    "https://api.github.com/user": { id: 12345, login: "octo", name: "", email: "public@example.test", avatar_url: "https://example.test/o.png" },
    "https://api.github.com/user/emails": [
      { email: "public@example.test", primary: false, verified: false },
      { email: "main@example.test", primary: true, verified: true },
    ],
  };
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return Response.json(responses[url]);
  }) as typeof fetch;

  const info = await githubUserInfo("gho_token", fetchImpl);
  assert.deepEqual(info?.user, { name: "octo", email: "main@example.test", image: "https://example.test/o.png", emailVerified: true },
    "the primary email wins over the public profile email; an empty name falls back to the login");
  assert.equal(info?.data.id, 12345, "the account key comes from the GitHub user ID");
  assert.deepEqual(calls.map((call) => call.url).sort(), ["https://api.github.com/user", "https://api.github.com/user/emails"]);
  for (const { init } of calls) {
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer gho_token");
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal instanceof AbortSignal, `each call is bounded by ${PROVIDER_FETCH_TIMEOUT_MS} ms`);
  }
});

test("GitHub: any failure or missing piece yields no user info", async () => {
  const profile = { id: 1, login: "octo" };
  const emails = [{ email: "main@example.test", primary: true, verified: true }];
  const serve = (user: unknown, list: unknown, status = 200) => (async (url: string) =>
    new Response(JSON.stringify(url.endsWith("/emails") ? list : user), { status })) as unknown as typeof fetch;

  assert.ok(await githubUserInfo("t", serve(profile, emails)));
  assert.equal(await githubUserInfo(undefined, serve(profile, emails)), null);
  assert.equal(await githubUserInfo("t", serve(profile, emails, 401)), null, "a rejected token");
  assert.equal(await githubUserInfo("t", serve({ login: "octo" }, emails)), null, "no GitHub user ID");
  assert.equal(await githubUserInfo("t", serve(profile, [{ email: "main@example.test", primary: true, verified: false }])), null);
  assert.equal(await githubUserInfo("t", (async () => { throw new TypeError("network down"); }) as typeof fetch), null);
  const emailsFail = (async (url: string) => url.endsWith("/emails") ? new Response("", { status: 403 }) : Response.json(profile)) as unknown as typeof fetch;
  assert.equal(await githubUserInfo("t", emailsFail), null, "the email list is required");
});

test("only configured providers are built; Google never accepts a client-supplied ID token", () => {
  assert.deepEqual(buildSocialProviders({}), {});
  assert.deepEqual(buildSocialProviders(), {});
  const both = buildSocialProviders({
    google: { clientId: "g-id", clientSecret: "g-secret" },
    github: { clientId: "h-id", clientSecret: "h-secret" },
  });
  assert.deepEqual(Object.keys(both).sort(), ["github", "google"]);
  // Our builder returns plain option objects (Better Auth also accepts functions).
  const { google, github } = both as Record<string, Record<string, unknown>>;
  assert.equal(google?.disableIdTokenSignIn, true);
  assert.equal(google?.clientId, "g-id");
  assert.equal(typeof github?.getUserInfo, "function");
  assert.equal(github?.scope, undefined, "default scopes only: read:user and user:email");
});
