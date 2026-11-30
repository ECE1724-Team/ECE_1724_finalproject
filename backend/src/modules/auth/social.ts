import type { BetterAuthOptions } from "@better-auth/core";
import type { GithubProfile, GoogleProfile } from "@better-auth/core/social-providers";
import { decodeJwt } from "jose";

/**
 * Social sign-in (Google, GitHub). Rules:
 * - A provider is on only when both its client ID and secret are configured.
 * - Only a provider-verified email is accepted. With none, the user info is withheld, so
 *   Better Auth writes nothing and redirects to the client's errorCallbackURL with
 *   `?error=unable_to_get_user_info`. Rejecting later, inside a database hook, would mark the
 *   shared request transaction as failed and turn that redirect into a 500.
 * - Linking to an existing user needs a verified email on both sides (see options.ts).
 */
export const SOCIAL_PROVIDER_IDS = ["google", "github"] as const;
export type SocialProviderId = (typeof SOCIAL_PROVIDER_IDS)[number];

export interface OAuthClientCredentials {
  clientId: string;
  clientSecret: string;
}
export type SocialProvidersConfig = Partial<Record<SocialProviderId, OAuthClientCredentials>>;

/** Bound on each provider API call this module makes (GitHub profile and email list). */
export const PROVIDER_FETCH_TIMEOUT_MS = 10_000;

/**
 * The OAuth callback runs inside the request transaction while Better Auth exchanges the code
 * with the provider, so the transaction is idle during that call. PostgreSQL ends a transaction
 * left idle longer than this, which rolls it back and frees the connection.
 */
export const OAUTH_CALLBACK_IDLE_TIMEOUT_MS = 20_000;

interface ProviderUserInfo<Profile> {
  user: { name: string; email: string; image?: string; emailVerified: true };
  /** The provider's raw profile; Better Auth reads the account ID from it (`sub` / `id`). */
  data: Profile;
}

/** Google: the ID token comes straight from Google's token endpoint over TLS (as in Better Auth). */
export function googleUserInfo(idToken: string | undefined): ProviderUserInfo<GoogleProfile> | null {
  if (!idToken) return null;
  let claims: Record<string, unknown>;
  try {
    claims = decodeJwt(idToken);
  } catch {
    return null;
  }
  if (typeof claims.sub !== "string" || typeof claims.email !== "string" || claims.email_verified !== true) return null;
  return {
    user: {
      name: typeof claims.name === "string" ? claims.name : "",
      email: claims.email,
      ...(typeof claims.picture === "string" ? { image: claims.picture } : {}),
      emailVerified: true,
    },
    data: claims as unknown as GoogleProfile,
  };
}

/**
 * GitHub: an account can have several emails, some unverified, and the profile email may be
 * hidden. Only the verified primary email counts, so one GitHub account maps to one address.
 */
export function primaryVerifiedEmail(emails: unknown): string | null {
  if (!Array.isArray(emails)) return null;
  const primary = emails.find((entry: unknown): entry is { email: string; primary: true; verified: boolean } =>
    typeof entry === "object" && entry !== null
    && (entry as { primary?: unknown }).primary === true
    && typeof (entry as { email?: unknown }).email === "string");
  return primary?.verified === true ? primary.email : null;
}

async function githubJson(url: string, accessToken: string, fetchImpl: typeof fetch): Promise<unknown> {
  try {
    const response = await fetchImpl(url, {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/vnd.github+json", "user-agent": "jobflow-ai" },
      redirect: "error",
      signal: AbortSignal.timeout(PROVIDER_FETCH_TIMEOUT_MS),
    });
    return response.ok ? await response.json() : undefined;
  } catch {
    return undefined;
  }
}

export async function githubUserInfo(
  accessToken: string | undefined,
  fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
): Promise<ProviderUserInfo<GithubProfile> | null> {
  if (!accessToken) return null;
  const [profile, emails] = await Promise.all([
    githubJson("https://api.github.com/user", accessToken, fetchImpl),
    githubJson("https://api.github.com/user/emails", accessToken, fetchImpl),
  ]);
  if (typeof profile !== "object" || profile === null) return null;
  const { id, name, login, avatar_url: avatar } = profile as Record<string, unknown>;
  // Better Auth keys the linked account on `data.id`, the stable GitHub user ID.
  if (typeof id !== "number" && typeof id !== "string") return null;
  const email = primaryVerifiedEmail(emails);
  if (!email) return null;
  return {
    user: {
      name: typeof name === "string" && name ? name : typeof login === "string" ? login : "",
      email,
      ...(typeof avatar === "string" ? { image: avatar } : {}),
      emailVerified: true,
    },
    data: profile as GithubProfile,
  };
}

/** Better Auth `socialProviders` for the configured providers; default (minimal) scopes. */
export function buildSocialProviders(config: SocialProvidersConfig = {}): NonNullable<BetterAuthOptions["socialProviders"]> {
  const providers: NonNullable<BetterAuthOptions["socialProviders"]> = {};
  if (config.google) {
    providers.google = {
      ...config.google,
      // Only the redirect flow is used; a client-supplied ID token is never accepted.
      disableIdTokenSignIn: true,
      getUserInfo: async (token) => googleUserInfo(token.idToken),
    };
  }
  if (config.github) {
    providers.github = {
      ...config.github,
      getUserInfo: async (token) => githubUserInfo(token.accessToken),
    };
  }
  return providers;
}
