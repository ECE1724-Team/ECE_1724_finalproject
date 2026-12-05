import { Alert, AlertDescription } from "@/components/ui/alert"
import ErrorAlert from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"

type Props = {
  busy: boolean
  resending: boolean
  resendSeconds: number
  resendRequested: boolean
  resendError: string | null
  onResend: () => void
}

export default function ResendVerificationEmail({
  busy, resending, resendSeconds, resendRequested, resendError, onResend,
}: Props) {
  return (
    <>
      {resendRequested && (
        <Alert><AlertDescription>If your account needs verification, another email will be sent.</AlertDescription></Alert>
      )}
      {resendError && <ErrorAlert message={resendError} />}
      <Button type="button" variant="outline" disabled={busy || resendSeconds > 0} onClick={onResend}>
        {resending ? "Requesting email..." : resendSeconds > 0
          ? `Resend verification email (${resendSeconds}s)`
          : "Resend verification email"}
      </Button>
    </>
  )
}
