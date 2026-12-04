import { useState, type SubmitEvent } from "react"
import { Link } from "react-router"
import ErrorAlert from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { requestPasswordReset } from "@/lib/auth"
import styles from "@/styles/Login.module.css"

export default function RequestPasswordReset() {
  const [email, setEmail] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [requested, setRequested] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await requestPasswordReset(email)
      setRequested(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to request a password reset.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className={styles.page}>
      <Card>
        <CardHeader>
          <CardTitle>Reset password</CardTitle>
          <CardDescription>Enter your email to request a password reset link.</CardDescription>
        </CardHeader>
        <CardContent>
          {requested ? (
            <Alert>
              <AlertDescription>
                If an account exists for that email, a password reset link will be sent.
              </AlertDescription>
            </Alert>
          ) : (
            <form className={styles.form} onSubmit={handleSubmit}>
              <div className={styles.fieldGroup}>
                <Label htmlFor="reset-email">Email</Label>
                <Input id="reset-email" name="email" type="email" autoComplete="email"
                  required value={email} onChange={(event) => setEmail(event.target.value)} />
              </div>
              {error && <ErrorAlert message={error} />}
              <Button type="submit" disabled={submitting}>
                {submitting ? "Sending request..." : "Send reset link"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
      <Button nativeButton={false} render={<Link to="/login" />} variant="link">Back to login</Button>
    </main>
  )
}
