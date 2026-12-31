# Baycrest positive reply setup for n8n

Import Baycrest-n8n.json into a blank workflow and copy the HTTP Request node into the existing automation. Keep Slack as it is. Branch from the same positive-reply item immediately before Slack, after the same filters. One item per reply. Use an Edit Fields node if your internal field names differ. Avoid using the Slack API response or parsing Slack message text.

## Connection

POST https://baycrest-crm.vercel.app/api/skyline with JSON. Select Generic Credential Type → Header Auth. Save the private value from Brighton under header name `x-skyline-key` in the n8n credential store. The attached node contains no credential.

## Mapping

Use flat fields with the following exact names. Only the first three are required. Omit missing values. Send full text with line breaks intact.

| Input field | Value |
| --- | --- |
| `message_id` | Stable inbound provider message ID, unique per reply and unchanged on retry. The node sets event_id from this and sets event to positive_reply. |
| `Email` | Prospect email, separate from the sending inbox |
| `Full Reply` | Complete incoming reply |
| First Name, Last Name, Title | Contact and role. Name also works for an unsplit name. |
| Phone, Phone Source | Direct number only and where it came from, e.g. Mobile from signature |
| Firm Phone, Firm Phone Source | Office number and origin, e.g. Firm list. Send as separate fields even if direct is missing. |
| Company Name, City, State, Website, LinkedIn URL | Firm and location plus available links |
| Practice Areas, Attorneys, About the Firm | Comma-separated practice areas, attorney count and firm summary |
| Wants, Campaign, Sender Account, Next Step | Request category, campaign name, sending inbox and follow-up instruction |
| Reply Time, Email Step, Subject, Initial Email | Reply timestamp with UTC offset, outbound sequence number, exact subject and full sent email |
| Slack Thread | Optional permalink if already available |

Existing sheet fields are also supported when available. These are Date Added, Last Response, First Attribution, Last touchpoint (date), Last touchpoint notes, Next touch point (date), Next touch point notes, Status, Notes, In Database?, Action Plan Sent (date) and Action Plan Link. Later edits to the sheet do not sync.

## Check before enabling

1. Run only the new branch using the December 23 test input. The included header `x-validate-only` is set to `true`. Expect HTTP 200 with `validationOnly: true` and `saved: false`. No lead is created. Compare the outgoing JSON with the Slack test for optional fields. Validation only checks required fields and format.
2. Remove the validation header before enabling production. Keep Header Auth. Confirm the first live alert with Brighton. A new lead returns 201. A retry with the same email and message ID returns 200 with `duplicate: true`. A different reply creates a separate lead.
3. Route failures to the workflow owner. Check credentials for 401, JSON or fields for 400/422, size for 413. Retry timeouts and 503 with the same message ID. Retry the CRM node only so Slack does not post twice.
