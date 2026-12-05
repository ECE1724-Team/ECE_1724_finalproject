import { useEffect, useState, type SubmitEvent } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { Alert, AlertDescription } from "@/components/ui/alert"
import ErrorAlert from "@/components/ErrorAlert"
import ResendVerificationEmail from "@/components/ResendVerificationEmail"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  EmailNotVerifiedError,
  resendVerificationEmail,
  signIn,
  signUp,
  socialSignInUrl,
  type SocialProvider,
} from "@/lib/auth"
import styles from "@/styles/Login.module.css"
import { useAuth } from "@/components/AuthProvider"

const RESEND_COOLDOWN_SECONDS = 60

function callbackErrorMessage(error: string | null): string | null {
  switch (error) {
    case null: return null
    case "INVALID_TOKEN": return "This verification link is invalid or has been replaced by a newer link."
    case "TOKEN_EXPIRED": return "This verification link has expired. Request a new verification email."
    case "USER_NOT_FOUND": return "The account for this verification link could not be found."
    case "access_denied": return "Social sign-in was unable to be completed."
    case "account_not_linked": return "This email belongs to an unverified account. Verify your email before using social sign-in."
    case "unable_to_get_user_info": return "Unable to retrieve a verified email from the provider. GitHub requires a verified primary email."
    default: return "Authentication could not be completed because of an unknown error. Please try again."
  }
}

export default function Login() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { setAuthenticated } = useAuth()
  const [mode, setMode] = useState<"login" | "register">("login")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [signInError, setSignInError] = useState<string | null>(null)
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null)
  const [signUpError, setSignUpError] = useState<string | null>(null)
  const [registrationComplete, setRegistrationComplete] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [resending, setResending] = useState(false)
  const [resendError, setResendError] = useState<string | null>(null)
  const [resendRequested, setResendRequested] = useState(false)
  const [resendDeadline, setResendDeadline] = useState<number | null>(null)
  const [resendSeconds, setResendSeconds] = useState(0)
  const [socialProvider, setSocialProvider] = useState<SocialProvider | null>(null)
  const [socialError, setSocialError] = useState<string | null>(null)
  const callbackMessage = callbackErrorMessage(searchParams.get("error"))
  const busy = submitting || resending || socialProvider !== null

  useEffect(() => {
    if (resendDeadline === null) return
    const interval = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((resendDeadline - Date.now()) / 1000))
      setResendSeconds(seconds)
      if (seconds === 0) window.clearInterval(interval)
    }, 1000)
    return () => window.clearInterval(interval)
  }, [resendDeadline])

  function startResendCooldown(seconds: number) {
    setResendSeconds(seconds)
    setResendDeadline(Date.now() + seconds * 1000)
  }

  async function handleResendVerification() {
    setResending(true)
    setResendError(null)
    setResendRequested(false)
    try {
      await resendVerificationEmail(email)
      setResendRequested(true)
      startResendCooldown(RESEND_COOLDOWN_SECONDS)
    } catch (error) {
      setResendError(error instanceof Error ? error.message : "Unable to request a verification email.")
    } finally {
      setResending(false)
    }
  }

  function clearCallbackError() {
    setSocialError(null)
    if (searchParams.has("error")) {
      const next = new URLSearchParams(searchParams)
      next.delete("error")
      setSearchParams(next, { replace: true })
    }
  }

  async function handleSocialSignIn(provider: SocialProvider) {
    clearCallbackError()
    setSocialProvider(provider)
    try {
      const url = await socialSignInUrl(provider)
      window.location.assign(url)
    } catch (error) {
      setSocialError(error instanceof Error ? error.message : "Unable to start social sign-in.")
      setSocialProvider(null)
    }
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const submittedEmail = email
    clearCallbackError()
    setSubmitting(true)
    const setError = mode === "login" ? setSignInError : setSignUpError
    setError(null)
    if (mode === "login") {
      setUnverifiedEmail(null)
      setResendError(null)
      setResendRequested(false)
    }

    try {
      if (mode === "register") {
        await signUp(name, email, password)
        setResendError(null)
        setResendRequested(false)
        startResendCooldown(RESEND_COOLDOWN_SECONDS)
        setRegistrationComplete(true)
      } else {
        await signIn(submittedEmail, password)
        setAuthenticated()
        navigate("/dashboard")
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to continue. Please try again.")
      if (mode === "login" && error instanceof EmailNotVerifiedError) {
        setUnverifiedEmail(submittedEmail)
      }
    } finally {
      setSubmitting(false)
    }
  }

  function switchMode(nextMode: "login" | "register") {
    setMode(nextMode)
    setRegistrationComplete(false)
  }

  return (
    <main className={styles.page}>
      <div className={styles.modeSwitch} role="group" aria-label="Choose login or registration">
        <Button
          type="button"
          variant={mode === "login" ? "default" : "outline"}
          aria-pressed={mode === "login"}
          disabled={busy}
          onClick={() => switchMode("login")}
        >
          Login
        </Button>
        <Button
          type="button"
          variant={mode === "register" ? "default" : "outline"}
          aria-pressed={mode === "register"}
          disabled={busy}
          onClick={() => switchMode("register")}
        >
          Register
        </Button>
      </div>

      {callbackMessage && <ErrorAlert message={callbackMessage} />}

      {mode === "login" ? (
        <Card>
          <CardHeader>
            <CardTitle>Login</CardTitle>
            <CardDescription>Sign in to your JobFlo.AI account.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className={styles.form} onSubmit={handleSubmit}>
              <div className={styles.fieldGroup}>
                <Label htmlFor="login-email">Email</Label>
                <Input
                  autoComplete="email"
                  id="login-email"
                  name="email"
                  type="email"
                  required
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    setUnverifiedEmail(null)
                    setSignInError(null)
                    setResendError(null)
                    setResendRequested(false)
                  }}
                />
              </div>
              <div className={styles.fieldGroup}>
                <Label htmlFor="login-password">Password</Label>
                <Input
                  autoComplete="current-password"
                  id="login-password"
                  name="password"
                  type="password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              {signInError && <ErrorAlert message={signInError} />}
              {unverifiedEmail !== null && email === unverifiedEmail && (
                <ResendVerificationEmail
                  busy={busy}
                  resending={resending}
                  resendSeconds={resendSeconds}
                  resendRequested={resendRequested}
                  resendError={resendError}
                  onResend={() => void handleResendVerification()}
                />
              )}
              <Button type="submit" disabled={busy}>
                {submitting ? "Signing in..." : "Login"}
              </Button>
              <Button nativeButton={false} render={<Link to="/requestpasswordreset" />} variant="link" disabled={busy}>
                Forgot password?
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Register</CardTitle>
            <CardDescription>
              Create a JobFlo.AI account.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {registrationComplete ? (
              <div className={styles.form}>
                <Alert>
                  <AlertDescription>
                    Check your email for a verification link. You must verify your email before logging in.
                  </AlertDescription>
                </Alert>
                <ResendVerificationEmail
                  busy={busy}
                  resending={resending}
                  resendSeconds={resendSeconds}
                  resendRequested={resendRequested}
                  resendError={resendError}
                  onResend={() => void handleResendVerification()}
                />
              </div>
            ) : (
              <form className={styles.form} onSubmit={handleSubmit}>
                <div className={styles.fieldGroup}>
                  <Label htmlFor="register-name">Name</Label>
                  <Input
                    autoComplete="name"
                    id="register-name"
                    name="name"
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <Label htmlFor="register-email">Email</Label>
                  <Input
                    autoComplete="email"
                    id="register-email"
                    name="email"
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <Label htmlFor="register-password">Password</Label>
                  <Input
                    autoComplete="new-password"
                    id="register-password"
                    name="password"
                    type="password"
                    minLength={8}
                    maxLength={128}
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </div>
                {signUpError && <ErrorAlert message={signUpError} />}
                <Button type="submit" disabled={busy}>
                  {submitting ? "Creating account..." : "Create account"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}
      <div className={styles.socialSignIn}>
        {socialError && <ErrorAlert message={socialError} />}
        <p>Or continue with</p>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void handleSocialSignIn("google")}>
          {socialProvider === "google" ? "Connecting to Google..." : "Continue with Google"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void handleSocialSignIn("github")}>
          {socialProvider === "github" ? "Connecting to GitHub..." : "Continue with GitHub"}
        </Button>
      </div>
    </main>
  )
}
