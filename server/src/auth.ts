import { betterAuth } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"
import { APIError, createAuthMiddleware, getAuthoritativeSessionFromCtx } from "better-auth/api"
import { db } from "./db.js"
import { sendEmail } from "./lib/email.js"
import { passwordResetNoticeHtml, resetPasswordEmailHtml, verificationEmailHtml } from "./lib/emailTemplates.js"

// Every request path where a new password is actually set — used by the
// hooks.before check below. Must stay in sync with shared/lib/auth/
// passwordRequirements.ts on the frontend (separate packages, no shared
// types), and with itself here: missing one of these would let someone
// set a letter/digit-free password through that specific flow.
const PASSWORD_SETTING_PATHS = new Set(["/sign-up/email", "/change-password", "/reset-password"])

// The link re-sent on a sign-in attempt before verification (sendOnSignIn)
// carries callbackURL="/": LoginPage can't pass its own, because better-auth's
// client would then also redirect there after every successful sign-in. Send
// it to the same landing as the sign-up link, so LoginPage still recognises
// the first login (welcome dialog). Relative is fine: frontend and API share
// one origin on prod and staging.
export function withFirstLoginCallback(url: string): string {
  const link = new URL(url)
  if (link.searchParams.get("callbackURL") === "/") link.searchParams.set("callbackURL", "/login?verified=1")
  return link.toString()
}

const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
const google = clientId && clientSecret ? {
  clientId,
  clientSecret,
  includeGrantedScopes: false,
  requireEmailVerification: true,
} : undefined
export const googleEnabled = Boolean(google)

export const auth = betterAuth({
  socialProviders: google ? { google } : {},
  account: {
    accountLinking: { enabled: true, disableImplicitLinking: true, allowDifferentEmails: false },
    updateAccountOnSignIn: false,
  },
  // Sign-in needs the provider identity only. Calendar consent is separate.
  databaseHooks: {
    account: {
      update: {
        async before(account) {
          if (account.providerId !== "google") return
          return { data: { ...account, accessToken: null, refreshToken: null, idToken: null } }
        },
      },
      create: {
        async before(account) {
          if (account.providerId !== "google") return
          return { data: { ...account, accessToken: null, refreshToken: null, idToken: null } }
        },
      },
    },
  },
  database: prismaAdapter(db, { provider: "postgresql" }),
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  logger: {
    level: "warn",
    log(level) {
      console[level]("Authentication service reported an issue")
    },
  },
  advanced: { cookiePrefix: process.env.AUTH_COOKIE_PREFIX ?? "better-auth" },
  // The browser is always at :5173 in dev (Vite's server.proxy forwards
  // /api to :3001, but the request's Origin header is still :5173) — that
  // differs from BETTER_AUTH_URL (:3001), so without this Better Auth
  // rejects every request with 403 "Missing or null Origin"/untrusted
  // origin. Not needed in prod: nginx serves frontend and API from the
  // same origin there, so BETTER_AUTH_URL already matches the real Origin.
  trustedOrigins: process.env.NODE_ENV === "production" ? undefined : ["http://localhost:5173"],
  // Better Auth's own default (100 requests/10s, enabled in production
  // only) is far too loose to meaningfully slow a password-guessing
  // attempt against one account — it's a general anti-flood limit, not
  // per-account brute-force protection (see docs/SECURITY_AUDIT.md,
  // finding 4). Tightened for sign-in and recovery; other endpoints keep
  // the library default.
  rateLimit: {
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 3 },
      "/link-social": { window: 60, max: 5 },
      "/unlink-account": { window: 60, max: 5 },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 15 * 60,
    onPasswordReset: async ({ user }) => {
      void sendEmail({ to: user.email, subject: "Пароль MyTracker изменён", html: passwordResetNoticeHtml() })
    },
    // Explicit, not left as the library's implicit default — so the limit
    // is visible in source instead of only in better-auth's own code.
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // Not awaited — Better Auth's own recommendation, so response timing
    // never reveals whether an email address exists in the system.
    sendResetPassword: async ({ user, url }) => {
      void sendEmail({
        to: user.email,
        subject: "Восстановление пароля — MyTracker",
        html: resetPasswordEmailHtml(url),
      })
    },
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      void sendEmail({
        to: user.email,
        subject: "Добро пожаловать в MyTracker — подтвердите почту",
        html: verificationEmailHtml(withFirstLoginCallback(url)),
      })
    },
    // Without this, someone who tries to log in before verifying just gets
    // "email not verified" with no way to get a fresh link if the first
    // one was lost or landed in spam.
    sendOnSignIn: true,
  },
  hooks: {
    // Better Auth only checks password length by default — a password of
    // nothing but spaces or nothing but punctuation (e.g. "!!!!!!!!")
    // passes that check but is a degenerate password either way. This
    // rejects it wherever a password is actually being set — must also be
    // enforced client-side (shared/lib/auth/passwordRequirements.ts) for
    // instant feedback, but has to live here too, or it's only a UI
    // suggestion: anyone calling the API directly could skip it entirely.
    before: createAuthMiddleware(async ctx => {
      if ((ctx.path === "/sign-in/social" || ctx.path === "/link-social") &&
          (ctx.body?.scopes || ctx.body?.additionalParams || ctx.body?.idToken || ctx.body?.additionalData)) {
        throw new APIError("BAD_REQUEST", { message: "Use the standard sign-in flow" })
      }
      if (ctx.path === "/link-social" || ctx.path === "/unlink-account") {
        const session = await getAuthoritativeSessionFromCtx(ctx)
        if (!session?.user.emailVerified) throw new APIError("UNAUTHORIZED")
        const accounts = await ctx.context.internalAdapter.findAccounts(session.user.id)
        const hash = accounts.find(a => a.providerId === "credential")?.password
        const password = ctx.body?.password
        if (!hash || typeof password !== "string" || !password || password.length > 128 ||
            !await ctx.context.password.verify({ hash, password })) {
          throw new APIError("FORBIDDEN", { code: "INVALID_PASSWORD", message: "Password required" })
        }
        const linked = accounts.find(a => a.providerId === "google")
        const valid = ctx.path === "/link-social"
          ? googleEnabled && ctx.body.provider === "google" && !linked
          : linked && linked.id === ctx.body.accountId
        if (!valid) throw new APIError("BAD_REQUEST", { message: "Invalid Google account" })
      }
      if (!PASSWORD_SETTING_PATHS.has(ctx.path)) return
      const password = (ctx.body?.newPassword ?? ctx.body?.password) as string | undefined
      if (typeof password !== "string") return
      if (!/\p{L}/u.test(password) || !/\d/.test(password)) {
        throw new APIError("BAD_REQUEST", {
          code: "PASSWORD_NO_LETTER_OR_DIGIT",
          message: "Password must contain at least one letter and one digit",
        })
      }
    }),
  },
})
