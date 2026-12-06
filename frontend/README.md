# React + TypeScript + Vite

Users can request a password reset from the login screen and choose a new password using the
emailed link. Reset links expire after 15 minutes; a successful reset revokes existing sessions.

After registration, users can request another verification email from the confirmation screen.
The same option appears when a login attempt reports an unverified email. The resend button has
a 60-second cooldown.

Login and registration also support Google and GitHub sign-in. Configure each provider's client ID
and secret on the backend, register its backend callback URL, and add the frontend origin to
`AUTH_TRUSTED_ORIGINS` as described in the [backend setup](../backend/README.md#local-configuration).
Social sign-in requires a provider-verified email (GitHub requires a verified primary email).

Signed-in users can open Account from the navigation bar to view their name and email. Accounts
with a password can change it using their current password; social-only accounts without a
password do not see the password-change form.

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

The navigation bar includes a light/dark mode toggle. The selected mode is saved in browser local
storage; light mode is used by default. Both palettes are defined in `src/styles/global.css`.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
