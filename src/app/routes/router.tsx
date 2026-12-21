import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from "react"
import { createBrowserRouter, Navigate } from "react-router"
import { RootLayout } from "../layouts/RootLayout"
import { RouteErrorPage } from "./RouteErrorPage"
import { RouteAppearance } from "./RouteAppearance"
import { StartupDataReady, StartupReady } from "./StartupReady"

// Each screen is its own file, loaded the first time it's opened (speed
// iteration 2026-11-18, docs/PERFORMANCE.md): a phone used to download the
// code of every screen before showing the first one. The files of all screens
// are still kept on the phone in the background by the service worker
// (vite.config.ts lists them in index.html, public/sw.js keeps them).
//
// If a screen's file can't be loaded — the page is still on an old release
// whose files are gone (2026-11-19: the owner's screen broke this way) —
// reload once into the current release instead of showing a broken screen.
const RELOADED_FOR_CODE = "mytracker-reloaded-for-code"
function lazyPage<M>(load: () => Promise<M>, pick: (m: M) => ComponentType) {
  return lazy(() =>
    load().then(
      m => {
        try {
          sessionStorage.removeItem(RELOADED_FOR_CODE)
        } catch {
          // storage blocked — nothing to clear
        }
        return { default: pick(m) }
      },
      err => {
        let reloadedAlready = true
        try {
          reloadedAlready = sessionStorage.getItem(RELOADED_FOR_CODE) !== null
          if (!reloadedAlready) sessionStorage.setItem(RELOADED_FOR_CODE, "1")
        } catch {
          // storage blocked — don't risk a reload loop
        }
        if (reloadedAlready) throw err
        window.location.reload()
        return new Promise<never>(() => {})
      },
    ),
  )
}
const LoginPage = lazyPage(
  () => import("@/pages/auth"),
  m => m.LoginPage,
)
const RegisterPage = lazyPage(
  () => import("@/pages/auth"),
  m => m.RegisterPage,
)
const ForgotPasswordPage = lazyPage(
  () => import("@/pages/auth"),
  m => m.ForgotPasswordPage,
)
const ResetPasswordPage = lazyPage(
  () => import("@/pages/auth"),
  m => m.ResetPasswordPage,
)
const CalendarPage = lazyPage(
  () => import("@/pages/calendar"),
  m => m.CalendarPage,
)
const GoalsPage = lazyPage(
  () => import("@/pages/goals"),
  m => m.GoalsPage,
)
const HabitDetailPage = lazyPage(
  () => import("@/pages/habit"),
  m => m.HabitDetailPage,
)
const HabitsPage = lazyPage(
  () => import("@/pages/habits"),
  m => m.HabitsPage,
)
const TasksPage = lazyPage(
  () => import("@/pages/tasks"),
  m => m.TasksPage,
)
const SleepPage = lazyPage(
  () => import("@/pages/sleep"),
  m => m.SleepPage,
)
const MatrixPage = lazyPage(
  () => import("@/pages/matrix"),
  m => m.MatrixPage,
)
const MoodPage = lazyPage(
  () => import("@/pages/mood"),
  m => m.MoodPage,
)
const TodayPage = lazyPage(
  () => import("@/pages/today"),
  m => m.TodayPage,
)

// Keep the fade inside Suspense so it starts when the new screen mounts.
function page(Page: LazyExoticComponent<ComponentType>, Ready = StartupDataReady) {
  const content = (
    <>
      <Page />
      <Ready />
    </>
  )
  return (
    <Suspense fallback={null}>
      {Ready === StartupDataReady ? <RouteAppearance>{content}</RouteAppearance> : content}
    </Suspense>
  )
}

// One pathless parent route only to give every page the same `errorElement`:
// a crash anywhere shows our RouteErrorPage instead of React Router's default.
export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorPage />,
    children: [
      // Outside RootLayout on purpose — these render without the sidebar/nav
      // chrome, and RootLayout itself is what redirects here when logged out.
      { path: "login", element: page(LoginPage, StartupReady) },
      { path: "register", element: page(RegisterPage, StartupReady) },
      { path: "forgot-password", element: page(ForgotPasswordPage, StartupReady) },
      { path: "reset-password", element: page(ResetPasswordPage, StartupReady) },
      {
        element: <RootLayout />,
        children: [
          { index: true, element: <Navigate to="/today" replace /> },
          { path: "today", element: page(TodayPage) },
          { path: "sleep", element: page(SleepPage) },
          { path: "matrix", element: page(MatrixPage) },
          { path: "mood", element: page(MoodPage) },
          { path: "tasks", element: page(TasksPage) },
          { path: "goals", element: page(GoalsPage) },
          { path: "habits", element: page(HabitsPage) },
          { path: "habits/:habitId", element: page(HabitDetailPage) },
          { path: "calendar", element: page(CalendarPage) },
          { path: "*", element: <Navigate to="/today" replace /> },
        ],
      },
    ],
  },
])
