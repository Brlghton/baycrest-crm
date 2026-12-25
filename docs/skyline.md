# Skyline positive replies

In Baycrest, open Inbound → Connect n8n → Copy intake key. Use this key only for the Skyline node. Keep it in the n8n credential store. To rotate it, set SKYLINE_WEBHOOK_SECRET to a new high-entropy random value in Vercel, redeploy and replace the credential. Until then the app derives a separate key from INQUIRY_WEBHOOK_SECRET.

## HTTP Request node

1. Connect only the branch that has already classified the incoming message as positive. Use the same flat item that feeds the Positive Reply DB sheet. Include the incoming provider message ID as message_id. This must identify the individual reply and remain stable on retry.
2. POST to `https://baycrest-crm.vercel.app/api/skyline`. Choose Generic Credential Type → Header Auth and enter `x-skyline-key` as the name and the copied key as the value.
3. Enable Send Body, choose JSON and Using JSON. Switch to Expression and paste the following for an item containing only the mapped fields and message ID.

```js
{{ { ...$json, event: 'positive_reply', event_id: $json.message_id } }}
```

4. For a test, add the header `x-validate-only` with value `true`. Run with this synthetic input and expect 200 with validationOnly true and saved false.

```json
{
  "message_id": "example-reply-001",
  "First Name": "Alex",
  "Last Name": "River",
  "Company Name": "Example LLP",
  "Email": "alex@example.com",
  "Full Reply": "Yes, please send the plan.",
  "Initial Email": "Would you like a plan?"
}
```

5. Remove the validation header before enabling live intake. Confirm the first real positive reply in Inbound. The list refreshes every minute while visible with all detail panels closed. A 201 creates an inquiry. A 200 with duplicate true means that email and message ID already arrived. A later distinct reply creates another inquiry. This is a one-way import at reply time. Later sheet edits do not sync.

## Fields

Use the sheet headers as written. Send flat text, numbers or booleans only. Leave missing optional values empty. Do not send workflow credentials or unrelated node data.

- Contact fields include First Name, Last Name, Company Name, Email (required), Phone, Title, State, Website and LinkedIn URL.
- Message fields include Full Reply (required unless Reply or Last Response supplies it), Last Response, First Attribution and Sender Account. Include Initial Email when available.
- Tracking fields include Date Added, Last touchpoint (date), Last touchpoint notes, Next touch point (date), Next touch point notes, Status, Notes, In Database?, Action Plan Sent (date) and Action Plan Link.

The CRM uses arrival time for its list and preserves Date Added in the details. Imported status and notes stay separate from internal triage. No SMS, Slack message or contract is sent by this endpoint.

A 401 means the header credential is missing or incorrect. For 400 or 422, check the JSON and required fields. For 413, reduce the payload. Retry 503 with the same message ID.
