import { createAuthClient } from "better-auth/react"

// No baseURL needed — the backend serves /api/auth/* on the same origin as
// the frontend in both dev (Vite's server.proxy forwards /api to :3001,
// see vite.config.ts) and prod (nginx serves both from mytracker.space).
//
// The login check (get-session) gives up after 4 s: on a hanging phone network
// it used to wait until the phone gave up (~10-20 s with a blank screen) before
// the app could open its offline view (owner, 2026-11-19). Other auth calls
// (sign in, sign up) keep the browser's own patience.
const SESSION_TIMEOUT_MS = 4000
export const authClient = createAuthClient({
  fetchOptions: {
    onRequest(context) {
      if (String(context.url).includes("/get-session"))
        context.signal = AbortSignal.timeout(SESSION_TIMEOUT_MS)
      return context
    },
  },
})

export const { useSession, signIn, signUp, signOut, requestPasswordReset, resetPassword, changePassword } =
  authClient
