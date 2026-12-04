import { useState, type SubmitEvent } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { Alert, AlertDescription } from "@/components/ui/alert"
import ErrorAlert from "@/components/ErrorAlert"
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
import { signIn, signUp, socialSignInUrl, type SocialProvider } from "@/lib/auth"
import styles from "@/styles/Login.module.css"
import { useAuth } from "@/components/AuthProvider"

export default function Login() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { setAuthenticated } = useAuth()
  const [mode, setMode] = useState<"login" | "register">("login")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [signInError, setSignInError] = useState<string | null>(null)
  const [signUpError, setSignUpError] = useState<string | null>(null)
  const [registrationComplete, setRegistrationComplete] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [socialProvider, setSocialProvider] = useState<SocialProvider | null>(null)
  const [socialError, setSocialError] = useState<string | null>(null)
  const callbackError = searchParams.get("error")
  const callbackMessage = callbackError === "account_not_linked"
    ? "This email belongs to an unverified account. Verify your email before using social sign-in."
    : callbackError === "unable_to_get_user_info"
      ? "Unable to retrieve a verified email from the provider. GitHub requires a verified primary email."
      : callbackError
        ? "Social sign-in was not completed. Please try again."
        : null
  const busy = submitting || socialProvider !== null

  function clearSocialError() {
    setSocialError(null)
    if (searchParams.has("error")) {
      const next = new URLSearchParams(searchParams)
      next.delete("error")
      setSearchParams(next, { replace: true })
    }
  }

  async function handleSocialSignIn(provider: SocialProvider) {
    clearSocialError()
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
    clearSocialError()
    setSubmitting(true)
    const setError = mode === "login" ? setSignInError : setSignUpError
    setError(null)

    try {
      if (mode === "register") {
        await signUp(name, email, password)
        setRegistrationComplete(true)
      } else {
        await signIn(email, password)
        setAuthenticated()
        navigate("/")
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to continue. Please try again.")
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
                  onChange={(event) => setEmail(event.target.value)}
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
              <Button type="submit" disabled={busy}>
                {submitting ? "Signing in..." : "Login"}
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
              <Alert>
                <AlertDescription>
                  Check your email for a verification link. You must verify your email before logging in.
                </AlertDescription>
              </Alert>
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
        {(socialError || callbackMessage) && <ErrorAlert message={socialError || callbackMessage || ""} />}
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
