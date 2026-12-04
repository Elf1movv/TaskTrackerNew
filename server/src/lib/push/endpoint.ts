const exactHosts = new Set([
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
])
const providerDomains = [".push.apple.com", ".notify.windows.com"]

export function parsePushEndpoint(value: string): URL | undefined {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return
  const { hostname } = url
  if (exactHosts.has(hostname) || providerDomains.some(domain => hostname.endsWith(domain))) return url
}
