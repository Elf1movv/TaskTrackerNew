import { Router } from "express"
import { db } from "../db.js"
import { sendEmail } from "../lib/email.js"
import { escapeHtml } from "../lib/escapeHtml.js"
import { requireAuth } from "../middleware/requireAuth.js"
import { createFeedbackSchema } from "../validation/feedback.js"

export const feedbackRouter = Router()

feedbackRouter.use(requireAuth)

feedbackRouter.post("/", async (req, res) => {
  const parsed = createFeedbackSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid feedback", details: parsed.error.flatten() })
    return
  }

  const created = await db.feedback.create({ data: { ...parsed.data, userId: req.userId } })
  res.status(201).json({ id: created.id })

  // Feedback is already saved. Delivery does not affect the response.
  const to = process.env.FEEDBACK_EMAIL_TO
  if (!to) {
    console.info("Feedback saved. No email recipient configured.")
    return
  }

  const imageData = parsed.data.imageData
  const base64Content = imageData?.includes(",") ? imageData.split(",")[1] : imageData

  void (async () => {
    // The form itself has no name/email field — feedback is
    // authenticated-only, so the submitter's account already has both;
    // looking it up here beats asking them to type it in every time.
    const user = await db.user.findUnique({ where: { id: req.userId }, select: { name: true, email: true } })
    const from = user ? `${user.name} (${user.email})` : req.userId

    // A "[Bug]"/"[Suggestion]" subject tag, not just a body field, so the
    // two can be told apart at a glance in an inbox list and filtered by
    // subject text without opening each email.
    const typeLabel = parsed.data.type === "bug" ? "Bug" : "Suggestion"

    // Every one of these is user-controlled (the feedback message itself,
    // and the submitter's own account name/email, which nothing stops
    // them from setting to contain markup) — escaped before going into an
    // HTML email, or a message like "<img src=x onerror=...>" would reach
    // whoever reads FEEDBACK_EMAIL_TO's inbox unescaped.
    await sendEmail({
      to,
      subject: `MyTracker — [${typeLabel}] new feedback`,
      html: `
        <p><strong>Type:</strong> ${escapeHtml(typeLabel)}</p>
        <p><strong>From:</strong> ${escapeHtml(from)}</p>
        <p><strong>Page:</strong> ${escapeHtml(parsed.data.page ?? "unknown")}</p>
        <p><strong>Message:</strong></p>
        <p>${escapeHtml(parsed.data.message)}</p>
      `,
      attachments: base64Content ? [{ filename: "screenshot.png", content: base64Content }] : undefined,
    })
  })().catch(() => console.error("Failed to prepare feedback email"))
})
