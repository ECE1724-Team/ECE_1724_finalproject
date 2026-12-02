import { useEffect, useState, type SubmitEvent } from "react"
import { useAuth } from "@/components/AuthProvider"
import ErrorAlert from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { changePassword, getPasswordStatus, getSession } from "@/lib/auth"
import styles from "@/styles/Account.module.css"

export default function Account() {
  const { setUnauthenticated } = useAuth()
  const [user, setUser] = useState<{ name: string; email: string } | null>(null)
  const [hasPassword, setHasPassword] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordChanged, setPasswordChanged] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true

    async function loadAccount() {
      try {
        const session = await getSession()
        if (!active) return
        if (!session) {
          setUnauthenticated()
          return
        }
        if (typeof session.user.name !== "string") {
          throw new Error("The server returned an invalid account response.")
        }
        setUser({ name: session.user.name, email: session.user.email })
        const passwordAvailable = await getPasswordStatus()
        if (active) setHasPassword(passwordAvailable)
      } catch (error) {
        if (active) {
          setLoadError(error instanceof Error ? error.message : "Unable to load your account.")
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadAccount()
    return () => { active = false }
  }, [setUnauthenticated])

  async function handlePasswordChange(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setPasswordError(null)
    setPasswordChanged(false)

    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.")
      return
    }

    setSubmitting(true)
    try {
      await changePassword(currentPassword, newPassword)
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      setPasswordChanged(true)
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : "Unable to change password.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Account</h1>
      {loading && <p role="status">Loading account...</p>}
      {loadError && <ErrorAlert message={loadError} />}
      {user && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Account details</CardTitle>
            </CardHeader>
            <CardContent className={styles.details}>
              <div><span className={styles.label}>Username</span><p>{user.name}</p></div>
              <div><span className={styles.label}>Email</span><p>{user.email}</p></div>
            </CardContent>
          </Card>
          {hasPassword && <Card>
            <CardHeader>
              <CardTitle>Change password</CardTitle>
              <CardDescription>
                Enter your current password to change it.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form className={styles.form} onSubmit={handlePasswordChange}>
                <div className={styles.fieldGroup}>
                  <Label htmlFor="current-password">Current password</Label>
                  <Input id="current-password" type="password" autoComplete="current-password"
                    required maxLength={128} value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)} />
                </div>
                <div className={styles.fieldGroup}>
                  <Label htmlFor="new-password">New password</Label>
                  <Input id="new-password" type="password" autoComplete="new-password"
                    required minLength={8} maxLength={128} value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)} />
                </div>
                <div className={styles.fieldGroup}>
                  <Label htmlFor="confirm-password">Confirm new password</Label>
                  <Input id="confirm-password" type="password" autoComplete="new-password"
                    required minLength={8} maxLength={128} value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)} />
                </div>
                {passwordError && <ErrorAlert message={passwordError} />}
                {passwordChanged && (
                  <Alert><AlertDescription>Password changed successfully.</AlertDescription></Alert>
                )}
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Changing password..." : "Change password"}
                </Button>
              </form>
            </CardContent>
          </Card>}
        </>
      )}
    </main>
  )
}
