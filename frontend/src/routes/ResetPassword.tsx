import { useState, type SubmitEvent } from "react"
import { Link, useSearchParams } from "react-router"
import { useAuth } from "@/components/AuthProvider"
import ErrorAlert from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { resetPassword } from "@/lib/auth"
import styles from "@/styles/Login.module.css"

export default function ResetPassword() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { refreshSession } = useAuth()
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [complete, setComplete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const token = searchParams.get("token")
  const invalidLink = searchParams.has("error") || !token

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (password !== confirmation) {
      setError("Passwords do not match.")
      return
    }
    if (!token || invalidLink) {
      setError("This password reset link is invalid or has expired.")
      return
    }

    setSubmitting(true)
    try {
      await resetPassword(token, password)
      setPassword("")
      setConfirmation("")
      setComplete(true)
      setSearchParams({}, { replace: true })
      await refreshSession()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to reset your password.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className={styles.page}>
      <Card>
        <CardHeader>
          <CardTitle>Choose a new password</CardTitle>
          <CardDescription>Enter and confirm your new password.</CardDescription>
        </CardHeader>
        <CardContent>
          {complete ? (
            <Alert><AlertDescription>Your password has been reset. You can now sign in.</AlertDescription></Alert>
          ) : invalidLink ? (
            <div className={styles.form}>
              <ErrorAlert message="This password reset link is invalid or has expired." />
              <Button nativeButton={false} render={<Link to="/requestpasswordreset" />} variant="outline">
                Request a new link
              </Button>
            </div>
          ) : (
            <form className={styles.form} onSubmit={handleSubmit}>
              <div className={styles.fieldGroup}>
                <Label htmlFor="reset-password">New password</Label>
                <Input id="reset-password" type="password" autoComplete="new-password" required
                  minLength={8} maxLength={128} value={password}
                  onChange={(event) => setPassword(event.target.value)} />
              </div>
              <div className={styles.fieldGroup}>
                <Label htmlFor="reset-password-confirmation">Confirm new password</Label>
                <Input id="reset-password-confirmation" type="password" autoComplete="new-password" required
                  minLength={8} maxLength={128} value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)} />
              </div>
              {error && <ErrorAlert message={error} />}
              <Button type="submit" disabled={submitting}>
                {submitting ? "Resetting password..." : "Reset password"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
      <Button nativeButton={false} render={<Link to="/login" />} variant="link">Back to login</Button>
    </main>
  )
}
