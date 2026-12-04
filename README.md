# n8n-nodes-converzap

n8n community nodes for [ConverZAP](https://converzap.com) — WhatsApp (official API) contacts, conversations, messages, deals, campaigns, automations and AI agents.

## Install

In n8n: **Settings → Community Nodes → Install** → `n8n-nodes-converzap`.

## Credentials

Create an API key in the ConverZAP app (**Settings → Public API**) and paste it into the **ConverZAP API** credential. The API is available on the Vendas, Completo and Enterprise plans (read-only during the free trial).

## Nodes

**ConverZAP** (also usable as an AI Agent tool)

| Resource | Operations |
|---|---|
| Contact | Create or Update (upsert by phone/email), Get, Get by Phone, Get Many, Update, Delete, Add Labels, Remove Label, Opt Out, Opt In |
| Conversation | Get, Get Many, Get Messages, Resolve, Reopen, Assign, Unassign, Add Labels, AI Agent (take over / hand back) |
| Message | Send Text, Send Template, Add Note, Schedule |
| Deal | Create, Get, Get Many, Update, Move |
| Campaign | Get, Get Many, Start, Pause, Resume, Cancel |
| Automation | Get Many, Enroll Contact, Remove Contact |
| AI Agent | Get Many, Activate, Pause |

**ConverZAP Polling Trigger** — New Contact, Contact Updated, New Deal, New Conversation, Conversation Needs a Human. Works on every plan with API access (checks on the schedule you set; the first run only records what already exists).

**ConverZAP Trigger** (instant) — message received/sent/status, conversation assigned/awaiting human/resolved/reopened. It registers the webhook in your account when the workflow is activated, removes it when deactivated and verifies the `X-ConverZAP-Signature` of every delivery. Requires a plan with webhooks.

WhatsApp rules apply as in the app: free text only within 24 hours of the contact's last message; otherwise send an approved template.

Docs: https://developers.converzap.com · MIT License

## Example workflows

Import any of these in n8n (**Workflows → Import from File**), then pick your credentials:

| File | What it does |
|---|---|
| [`examples/google-sheets-to-contact.json`](examples/google-sheets-to-contact.json) | A new row in Google Sheets creates or updates the contact in ConverZAP (by phone or email) with the label `lead-sheet`. |
| [`examples/ai-handoff-to-slack.json`](examples/ai-handoff-to-slack.json) | When the AI agent hands a WhatsApp conversation to a person, posts an alert in a Slack channel (instant trigger; plan with webhooks). |
| [`examples/new-deal-to-email.json`](examples/new-deal-to-email.json) | Every 5 minutes, checks for new deals and emails the sales team (polling trigger; any plan with API access). |

## Links

- ConverZAP: https://converzap.com
- n8n, Make and Zapier with ConverZAP: https://converzap.com/integracoes/n8n-make-zapier-api/
- API reference: https://developers.converzap.com/en/referencia
- MCP server (Claude, ChatGPT): https://github.com/ConverZAP/converzap-mcp
