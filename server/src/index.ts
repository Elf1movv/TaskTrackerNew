import { db } from "./db.js"
import { createApp } from "./app.js"
import { startPushScheduler } from "./lib/push/scheduler.js"

const port = process.env.PORT ?? 3001

createApp().listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`)
  // Push notifications: a once-a-minute check (off without VAPID keys).
  startPushScheduler()
})

// Receipts outlive the automatic delivery window, including long device outages.
async function purgeExpiredReceipts() {
  try {
    await db.$executeRaw`DELETE FROM "OfflineReceipt" WHERE "receivedAt" < (now() AT TIME ZONE 'UTC') - interval '90 days'`
  } catch {
    console.error("Offline receipt maintenance failed")
  }
}
void purgeExpiredReceipts()
setInterval(purgeExpiredReceipts, 86400000).unref()
