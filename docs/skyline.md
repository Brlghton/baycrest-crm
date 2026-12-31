# Positive reply intake

The partner workflow posts to the intake endpoint without access to the desk. Keep the intake credential in n8n Header Auth. Rotation uses SKYLINE_WEBHOOK_SECRET in Vercel and requires a redeploy and credential update. Without an override the server derives a dedicated key from INQUIRY_WEBHOOK_SECRET. Never share the parent secret.

Use the [partner setup guide](Baycrest-setup.md) and [HTTP Request node](Baycrest-n8n.json). The node starts in validation mode.

The CRM lists replies by arrival time. Imported notes and status stay separate from internal triage. No SMS, Slack message or contract is sent by this endpoint. Inbound refreshes every minute while visible with all detail panels closed.
