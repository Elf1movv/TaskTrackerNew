export function requestLogArea(url: string): "auth" | "api" | "web" {
  const path = url.split("?", 1)[0]
  if (path === "/api/auth" || path.startsWith("/api/auth/")) return "auth"
  return path === "/api" || path.startsWith("/api/") ? "api" : "web"
}
