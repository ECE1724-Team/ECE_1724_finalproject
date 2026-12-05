import { responseError } from "@/lib/response-error"

type AuthSession = {
  user: {
    id: string
    email: string
    name?: string
  }
  session: {
    id: string
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isAuthSession(value: unknown): value is AuthSession {
  return (
    isRecord(value) &&
    isRecord(value.user) &&
    typeof value.user.id === "string" &&
    typeof value.user.email === "string" &&
    (value.user.name === undefined || typeof value.user.name === "string") &&
    isRecord(value.session) &&
    typeof value.session.id === "string"
  )
}

export async function getSession(): Promise<AuthSession | null> {
  const response = await fetch("/api/auth/get-session", {
    credentials: "include",
  })

  if (!response.ok) {
    throw await responseError(response, "Unable to check sign-in status.")
  }

  const body: unknown = await response.json()
  if (body === null) return null
  if (!isAuthSession(body)) {
    throw new Error("The server returned an invalid session response.")
  }
  return body
}

export class EmailNotVerifiedError extends Error {}

export async function signIn(email: string, password: string): Promise<void> {
  const response = await fetch("/api/auth/sign-in/email", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password, rememberMe: true }),
  })

  if (!response.ok) {
    let body: unknown
    try {
      body = await response.clone().json()
    } catch {
      throw await responseError(response, "Unable to sign in.")
    }
    const error = await responseError(response, "Unable to sign in.")
    if (isRecord(body) && body.code === "EMAIL_NOT_VERIFIED") {
      throw new EmailNotVerifiedError(error.message)
    }
    throw error
  }

  const session = await getSession()
  if (!session) {
    throw new Error("Sign-in completed, but no active session was found.")
  }
}

export type SocialProvider = "google" | "github"

export async function socialSignInUrl(provider: SocialProvider): Promise<string> {
  const response = await fetch("/api/auth/sign-in/social", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      provider,
      callbackURL: new URL("/dashboard", window.location.origin).href,
      errorCallbackURL: new URL("/login", window.location.origin).href,
    }),
  })

  if (!response.ok) {
    throw await responseError(response, "Unable to start social sign-in.")
  }

  let body: unknown
  try {
    body = await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("The server returned an invalid social sign-in response.")
    }
    throw error
  }
  const expectedOrigin = provider === "google" ? "https://accounts.google.com" : "https://github.com"
  if (!isRecord(body) || body.redirect !== true || typeof body.url !== "string" ||
      !URL.canParse(body.url)) {
    throw new Error("The server returned an invalid social sign-in response.")
  }
  const url = new URL(body.url)
  if (url.origin !== expectedOrigin || url.username || url.password) {
    throw new Error("The server returned an invalid social sign-in URL.")
  }
  return url.href
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const response = await fetch("/api/auth/change-password", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  })

  if (!response.ok) {
    const error = await responseError(response, "Unable to change password.")
    if (error.message === "Server Error 400: Invalid password") {
      throw new Error("Server Error 400: Incorrect password")
    }
    throw error
  }
}

export async function getPasswordStatus(): Promise<boolean> {
  const response = await fetch("/api/v1/account/password-status", {
    credentials: "include",
  })

  if (!response.ok) {
    throw await responseError(response, "Unable to check password availability.")
  }

  const body: unknown = await response.json()
  if (!isRecord(body) || typeof body.hasPassword !== "boolean") {
    throw new Error("The server returned an invalid password status response.")
  }
  return body.hasPassword
}

// Where the emailed verification link sends the browser. The link is served by the backend, so
// without an absolute URL on this frontend the user lands on the API's own origin. A successful
// first verification also signs the user in (PRD FR-01), so the link opens the Dashboard. The
// backend accepts the URL only on a trusted origin (AUTH_TRUSTED_ORIGINS), which includes this one.
const VERIFIED_EMAIL_PATH = "/dashboard"

export async function signUp(name: string, email: string, password: string): Promise<void> {
  const callbackURL = new URL(VERIFIED_EMAIL_PATH, window.location.origin).href
  const response = await fetch("/api/auth/sign-up/email", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name, email, password, callbackURL }),
  })

  if (!response.ok) {
    throw await responseError(response, "Unable to register.")
  }
}

export async function resendVerificationEmail(email: string): Promise<void> {
  const callbackURL = new URL(VERIFIED_EMAIL_PATH, window.location.origin).href
  const response = await fetch("/api/auth/send-verification-email", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, callbackURL }),
  })

  if (!response.ok) {
    throw await responseError(response, "Unable to request a verification email.")
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const redirectTo = new URL("/reset-password", window.location.origin).href
  const response = await fetch("/api/auth/request-password-reset", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, redirectTo }),
  })

  if (!response.ok) {
    throw await responseError(response, "Unable to request a password reset.")
  }
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const response = await fetch("/api/auth/reset-password", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ token, newPassword }),
  })

  if (!response.ok) {
    throw await responseError(response, "Unable to reset your password.")
  }
}

export async function signOut(): Promise<void> {
  const response = await fetch("/api/auth/sign-out", {
    method: "POST",
    credentials: "include",
  })

  if (!response.ok) {
    throw await responseError(response, "Unable to sign out.")
  }
}
