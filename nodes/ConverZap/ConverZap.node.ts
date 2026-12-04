import type { INodeProperties, INodePropertyOptions, INodeType, INodeTypeDescription } from "n8n-workflow";

/**
 * ConverZAP node (declarative): each operation maps to one endpoint of https://api.converzap.com/v1.
 * Reference: https://developers.converzap.com/en/referencia
 */

type Metodo = "GET" | "POST" | "PATCH" | "DELETE";

/** Operation option with its request. `lista` = paginated list (`data`, `has_more`, `next_cursor`). */
function op(value: string, name: string, action: string, method: Metodo, url: string, lista = false, body?: Record<string, unknown>): INodePropertyOptions {
  return {
    name,
    value,
    action,
    routing: {
      request: { method, url, ...(body ? { body } : {}) },
      ...(lista
        ? {
            send: { paginate: "={{ $parameter.returnAll }}" },
            operations: {
              pagination: {
                type: "generic",
                properties: { continue: "={{ $response.body.has_more }}", request: { qs: { cursor: "={{ $response.body.next_cursor }}", limit: 100 } } },
              },
            },
            output: { postReceive: [{ type: "rootProperty", properties: { property: "data" } }] },
          }
        : {}),
    },
  };
}

const mostrar = (resource: string, operation: string[]) => ({ show: { resource: [resource], operation } });

/** Required ID in the path (`{{ $parameter.x }}` is used in the operation url). */
const id = (name: string, displayName: string, resource: string, operation: string[], description?: string): INodeProperties => ({
  displayName,
  name,
  type: "string",
  required: true,
  default: "",
  description,
  displayOptions: mostrar(resource, operation),
});

/** Return All + Limit for list operations. */
const paginacao = (resource: string, operation: string): INodeProperties[] => [
  { displayName: "Return All", name: "returnAll", type: "boolean", default: false, description: "Whether to return all results or only up to a given limit", displayOptions: mostrar(resource, [operation]) },
  {
    displayName: "Limit",
    name: "limit",
    type: "number",
    typeOptions: { minValue: 1, maxValue: 100 },
    default: 50,
    description: "Max number of results to return",
    displayOptions: { show: { resource: [resource], operation: [operation], returnAll: [false] } },
    routing: { send: { type: "query", property: "limit" } },
  },
];

const corpo = (property: string, value?: string) => ({ send: { type: "body" as const, property, ...(value ? { value } : {}) } });
const query = (property: string) => ({ send: { type: "query" as const, property } });
const LISTA_CSV = '={{ String($value).split(",").map(s => s.trim()).filter(Boolean) }}';
const JSON_VALOR = '={{ typeof $value === "string" ? JSON.parse($value) : $value }}';

// ── Contact ───────────────────────────────────────────────────────────────────
const contato: INodeProperties[] = [
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["contact"] } },
    default: "upsert",
    options: [
      op("upsert", "Create or Update", "Create or update a contact", "POST", "/contacts"),
      op("get", "Get", "Get a contact", "GET", "=/contacts/{{$parameter.contactId}}"),
      op("getByPhone", "Get by Phone", "Get a contact by phone", "GET", "=/contacts/by-phone/{{encodeURIComponent($parameter.phone)}}"),
      op("getMany", "Get Many", "Get many contacts", "GET", "/contacts", true),
      op("update", "Update", "Update a contact", "PATCH", "=/contacts/{{$parameter.contactId}}"),
      op("delete", "Delete", "Delete a contact", "DELETE", "=/contacts/{{$parameter.contactId}}"),
      op("addLabels", "Add Labels", "Add labels to a contact", "POST", "=/contacts/{{$parameter.contactId}}/labels"),
      op("removeLabel", "Remove Label", "Remove a label from a contact", "DELETE", "=/contacts/{{$parameter.contactId}}/labels/{{encodeURIComponent($parameter.label)}}"),
      op("optOut", "Opt Out", "Stop sending messages to a contact", "POST", "=/contacts/{{$parameter.contactId}}/opt-out"),
      op("optIn", "Opt In", "Allow messages to a contact again", "POST", "=/contacts/{{$parameter.contactId}}/opt-in"),
    ],
  },
  id("contactId", "Contact ID", "contact", ["get", "update", "delete", "addLabels", "removeLabel", "optOut", "optIn"]),
  { ...id("phone", "Phone", "contact", ["getByPhone"], "E.164, e.g. +5511987654321 (Brazilian mobiles match with or without the 9th digit)") },
  {
    displayName: "Phone",
    name: "phone",
    type: "string",
    default: "",
    description: "E.164 (e.g. +5511987654321). The phone, or the email when there is no phone, identifies the contact.",
    displayOptions: mostrar("contact", ["upsert"]),
    routing: corpo("phone"),
  },
  { displayName: "Email", name: "email", type: "string", placeholder: "name@email.com", default: "", displayOptions: mostrar("contact", ["upsert"]), routing: corpo("email") },
  {
    displayName: "Additional Fields",
    name: "additionalFields",
    type: "collection",
    placeholder: "Add Field",
    default: {},
    displayOptions: mostrar("contact", ["upsert", "update"]),
    options: [
      { displayName: "City", name: "city", type: "string", default: "", routing: corpo("city") },
      { displayName: "Custom Fields (JSON)", name: "custom_fields", type: "json", default: "{}", description: "Key → value. On update it MERGES; a null value removes the key.", routing: corpo("custom_fields", JSON_VALOR) },
      { displayName: "Email", name: "email", type: "string", default: "", displayOptions: { show: { "/operation": ["update"] } }, routing: corpo("email") },
      { displayName: "Labels", name: "labels", type: "string", default: "", description: "Comma-separated (only on create/update; they are added, never removed)", displayOptions: { show: { "/operation": ["upsert"] } }, routing: corpo("labels", LISTA_CSV) },
      { displayName: "List ID", name: "list_id", type: "string", default: "", description: "Adds the contact to this list (triggers \"joined list\" automations)", displayOptions: { show: { "/operation": ["upsert"] } }, routing: corpo("list_id") },
      { displayName: "Name", name: "name", type: "string", default: "", routing: corpo("name") },
      { displayName: "Phone", name: "phone", type: "string", default: "", displayOptions: { show: { "/operation": ["update"] } }, routing: corpo("phone") },
      { displayName: "State", name: "state", type: "string", default: "", description: "2-letter state code", routing: corpo("state") },
    ],
  },
  { ...id("labels", "Labels", "contact", ["addLabels"], "Comma-separated"), routing: corpo("labels", LISTA_CSV) },
  id("label", "Label", "contact", ["removeLabel"]),
  ...paginacao("contact", "getMany"),
  {
    displayName: "Filters",
    name: "filters",
    type: "collection",
    placeholder: "Add Filter",
    default: {},
    displayOptions: mostrar("contact", ["getMany"]),
    options: [
      { displayName: "Search", name: "q", type: "string", default: "", description: "Name, phone or email", routing: query("q") },
      { displayName: "Label", name: "label", type: "string", default: "", routing: query("label") },
      { displayName: "List ID", name: "list", type: "string", default: "", routing: query("list") },
      { displayName: "Opted Out", name: "opted_out", type: "boolean", default: false, routing: query("opted_out") },
      { displayName: "Updated After", name: "updated_after", type: "dateTime", default: "", routing: query("updated_after") },
    ],
  },
];

// ── Conversation ──────────────────────────────────────────────────────────────
const conversa: INodeProperties[] = [
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["conversation"] } },
    default: "getMany",
    options: [
      op("get", "Get", "Get a conversation", "GET", "=/conversations/{{$parameter.conversationId}}"),
      op("getMany", "Get Many", "Get many conversations", "GET", "/conversations", true),
      op("getMessages", "Get Messages", "Get the messages of a conversation", "GET", "=/conversations/{{$parameter.conversationId}}/messages", true),
      op("resolve", "Resolve", "Resolve a conversation", "POST", "=/conversations/{{$parameter.conversationId}}/resolve"),
      op("reopen", "Reopen", "Reopen a conversation", "POST", "=/conversations/{{$parameter.conversationId}}/reopen"),
      op("assign", "Assign", "Assign a conversation to a user", "POST", "=/conversations/{{$parameter.conversationId}}/assign"),
      op("unassign", "Unassign", "Unassign a conversation", "POST", "=/conversations/{{$parameter.conversationId}}/unassign"),
      op("addLabels", "Add Labels", "Add labels to a conversation", "POST", "=/conversations/{{$parameter.conversationId}}/labels"),
      op("aiAgent", "AI Agent", "Take over or hand back to the AI agent", "POST", "=/conversations/{{$parameter.conversationId}}/ai-agent"),
    ],
  },
  id("conversationId", "Conversation ID", "conversation", ["get", "getMessages", "resolve", "reopen", "assign", "unassign", "addLabels", "aiAgent"]),
  { ...id("userId", "User ID", "conversation", ["assign"], "From Get Many users (GET /v1/users)"), routing: corpo("user_id") },
  { ...id("labels", "Labels", "conversation", ["addLabels"], "Comma-separated"), routing: corpo("labels", LISTA_CSV) },
  {
    displayName: "Action",
    name: "action",
    type: "options",
    options: [
      { name: "Take Over (Pause the AI)", value: "take_over" },
      { name: "Hand Back to the AI", value: "hand_back" },
    ],
    default: "take_over",
    displayOptions: mostrar("conversation", ["aiAgent"]),
    routing: corpo("action"),
  },
  ...paginacao("conversation", "getMany"),
  ...paginacao("conversation", "getMessages"),
  {
    displayName: "Filters",
    name: "filters",
    type: "collection",
    placeholder: "Add Filter",
    default: {},
    displayOptions: mostrar("conversation", ["getMany"]),
    options: [
      { displayName: "Assignee", name: "assignee", type: "string", default: "", description: "me, unassigned, assigned or a user ID", routing: query("assignee") },
      { displayName: "Awaiting Human", name: "awaiting_human", type: "boolean", default: true, routing: query("awaiting_human") },
      { displayName: "Channel (Phone Number ID)", name: "channel", type: "string", default: "", routing: query("channel") },
      { displayName: "Label", name: "label", type: "string", default: "", routing: query("label") },
      { displayName: "Search", name: "q", type: "string", default: "", routing: query("q") },
      {
        displayName: "Status",
        name: "status",
        type: "options",
        options: [
          { name: "Open", value: "open" },
          { name: "Snoozed", value: "snoozed" },
          { name: "Resolved", value: "resolved" },
        ],
        default: "open",
        routing: query("status"),
      },
    ],
  },
];

// ── Message ───────────────────────────────────────────────────────────────────
const IDEMPOTENCIA = '={{ $execution.id + "-" + $runIndex + "-" + $itemIndex }}';
const mensagem: INodeProperties[] = [
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["message"] } },
    default: "sendText",
    options: [
      op("sendText", "Send Text", "Send a text message", "POST", "=/conversations/{{$parameter.conversationId}}/messages", false, { type: "text" }),
      op("sendTemplate", "Send Template", "Send an approved template", "POST", "=/conversations/{{$parameter.conversationId}}/messages", false, { type: "template" }),
      op("addNote", "Add Note", "Add an internal note (never sent to WhatsApp)", "POST", "=/conversations/{{$parameter.conversationId}}/notes"),
      op("schedule", "Schedule", "Schedule a text message", "POST", "=/conversations/{{$parameter.conversationId}}/scheduled-messages"),
    ],
  },
  id("conversationId", "Conversation ID", "message", ["sendText", "sendTemplate", "addNote", "schedule"]),
  {
    displayName: "Text",
    name: "text",
    type: "string",
    typeOptions: { rows: 4 },
    required: true,
    default: "",
    description: "Text is only allowed within 24 hours of the contact's last message; otherwise send an approved template",
    displayOptions: mostrar("message", ["sendText", "addNote", "schedule"]),
    routing: corpo("text"),
  },
  { displayName: "Send At", name: "sendAt", type: "dateTime", required: true, default: "", description: "From 1 minute to 30 days ahead", displayOptions: mostrar("message", ["schedule"]), routing: corpo("send_at") },
  { displayName: "Template Name", name: "templateName", type: "string", required: true, default: "", displayOptions: mostrar("message", ["sendTemplate"]), routing: corpo("template.name") },
  { displayName: "Language", name: "language", type: "string", required: true, default: "pt_BR", displayOptions: mostrar("message", ["sendTemplate"]), routing: corpo("template.language") },
  {
    displayName: "Body Variables",
    name: "bodyParams",
    type: "string",
    default: "",
    description: "Comma-separated values for {{1}}, {{2}}… in order",
    displayOptions: mostrar("message", ["sendTemplate"]),
    routing: corpo("template.params.body", LISTA_CSV),
  },
  {
    displayName: "Idempotency Key",
    name: "idempotencyKey",
    type: "string",
    default: IDEMPOTENCIA,
    description: "Retries with the same key never send twice",
    displayOptions: mostrar("message", ["sendText", "sendTemplate"]),
    routing: { request: { headers: { "Idempotency-Key": "={{ $value }}" } } },
  },
];

// ── Deal ──────────────────────────────────────────────────────────────────────
const negocio: INodeProperties[] = [
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["deal"] } },
    default: "create",
    options: [
      op("create", "Create", "Create a deal", "POST", "/deals"),
      op("get", "Get", "Get a deal", "GET", "=/deals/{{$parameter.dealId}}"),
      op("getMany", "Get Many", "Get many deals", "GET", "/deals", true),
      op("update", "Update", "Update a deal", "PATCH", "=/deals/{{$parameter.dealId}}"),
      op("move", "Move", "Move a deal to a stage", "POST", "=/deals/{{$parameter.dealId}}/move"),
    ],
  },
  id("dealId", "Deal ID", "deal", ["get", "update", "move"]),
  { ...id("pipelineId", "Pipeline ID", "deal", ["create"]), routing: corpo("pipeline_id") },
  { ...id("stageId", "Stage ID", "deal", ["create", "move"]), routing: corpo("stage_id") },
  { ...id("title", "Title", "deal", ["create"]), routing: corpo("title") },
  {
    displayName: "Additional Fields",
    name: "additionalFields",
    type: "collection",
    placeholder: "Add Field",
    default: {},
    displayOptions: mostrar("deal", ["create", "update"]),
    options: [
      { displayName: "Contact ID", name: "contact_id", type: "string", default: "", routing: corpo("contact_id") },
      { displayName: "Expected Close Date", name: "expected_close_date", type: "string", default: "", placeholder: "2026-12-31", routing: corpo("expected_close_date") },
      { displayName: "Lost Reason", name: "lost_reason", type: "string", default: "", displayOptions: { show: { "/operation": ["update"] } }, routing: corpo("lost_reason") },
      { displayName: "Notes", name: "notes", type: "string", default: "", routing: corpo("notes") },
      { displayName: "Owner ID", name: "owner_id", type: "string", default: "", routing: corpo("owner_id") },
      { displayName: "Title", name: "title", type: "string", default: "", displayOptions: { show: { "/operation": ["update"] } }, routing: corpo("title") },
      { displayName: "Value", name: "value", type: "number", default: 0, routing: corpo("value") },
    ],
  },
  ...paginacao("deal", "getMany"),
  {
    displayName: "Filters",
    name: "filters",
    type: "collection",
    placeholder: "Add Filter",
    default: {},
    displayOptions: mostrar("deal", ["getMany"]),
    options: [
      { displayName: "Contact ID", name: "contact", type: "string", default: "", routing: query("contact") },
      { displayName: "Owner ID", name: "owner", type: "string", default: "", routing: query("owner") },
      { displayName: "Pipeline ID", name: "pipeline", type: "string", default: "", routing: query("pipeline") },
      { displayName: "Stage ID", name: "stage", type: "string", default: "", routing: query("stage") },
      {
        displayName: "Status",
        name: "status",
        type: "options",
        options: [
          { name: "Open", value: "open" },
          { name: "Closed", value: "closed" },
        ],
        default: "open",
        routing: query("status"),
      },
    ],
  },
];

// ── Campaign ──────────────────────────────────────────────────────────────────
const campanha: INodeProperties[] = [
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["campaign"] } },
    default: "getMany",
    options: [
      op("get", "Get", "Get a campaign with stats", "GET", "=/campaigns/{{$parameter.campaignId}}"),
      op("getMany", "Get Many", "Get many campaigns", "GET", "/campaigns", true),
      op("start", "Start", "Start a draft campaign", "POST", "=/campaigns/{{$parameter.campaignId}}/start"),
      op("pause", "Pause", "Pause a campaign", "POST", "=/campaigns/{{$parameter.campaignId}}/pause"),
      op("resume", "Resume", "Resume a paused campaign", "POST", "=/campaigns/{{$parameter.campaignId}}/resume"),
      op("cancel", "Cancel", "Cancel a campaign", "POST", "=/campaigns/{{$parameter.campaignId}}/cancel"),
    ],
  },
  id("campaignId", "Campaign ID", "campaign", ["get", "start", "pause", "resume", "cancel"]),
  ...paginacao("campaign", "getMany"),
];

// ── Automation ────────────────────────────────────────────────────────────────
const automacao: INodeProperties[] = [
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["automation"] } },
    default: "enroll",
    options: [
      op("getMany", "Get Many", "Get many automations", "GET", "/automations", true),
      op("enroll", "Enroll Contact", "Enroll a contact in an automation", "POST", "=/automations/{{$parameter.automationId}}/enrollments"),
      op("unenroll", "Remove Contact", "Remove a contact from an automation", "DELETE", "=/automations/{{$parameter.automationId}}/enrollments/{{$parameter.contactId}}"),
    ],
  },
  id("automationId", "Automation ID", "automation", ["enroll", "unenroll"], "The automation must be active. Each contact goes through it once."),
  { ...id("contactId", "Contact ID", "automation", ["enroll"]), routing: corpo("contact_id") },
  id("contactId", "Contact ID", "automation", ["unenroll"]),
  ...paginacao("automation", "getMany"),
];

// ── AI Agent ──────────────────────────────────────────────────────────────────
const agente: INodeProperties[] = [
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["aiAgent"] } },
    default: "getMany",
    options: [
      op("getMany", "Get Many", "Get many AI agents", "GET", "/agents", true),
      op("activate", "Activate", "Activate an AI agent", "POST", "=/agents/{{$parameter.agentId}}/activate"),
      op("pause", "Pause", "Pause an AI agent", "POST", "=/agents/{{$parameter.agentId}}/pause"),
    ],
  },
  id("agentId", "AI Agent ID", "aiAgent", ["activate", "pause"]),
  { displayName: "Phone Number ID", name: "channel", type: "string", default: "", description: "Optional: activate on this WhatsApp number", displayOptions: mostrar("aiAgent", ["activate"]), routing: corpo("channel", '={{ $value || undefined }}') },
  ...paginacao("aiAgent", "getMany"),
];

export class ConverZap implements INodeType {
  description: INodeTypeDescription = {
    displayName: "ConverZAP",
    name: "converZap",
    icon: "file:converzap.png",
    group: ["transform"],
    version: 1,
    subtitle: '={{ $parameter["operation"] + ": " + $parameter["resource"] }}',
    description: "WhatsApp (official API) contacts, conversations, messages, deals, campaigns, automations and AI agents",
    defaults: { name: "ConverZAP" },
    inputs: ["main"],
    outputs: ["main"],
    usableAsTool: true,
    credentials: [{ name: "converZapApi", required: true }],
    requestDefaults: {
      baseURL: "={{ $credentials.baseUrl }}",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
    },
    properties: [
      {
        displayName: "Resource",
        name: "resource",
        type: "options",
        noDataExpression: true,
        options: [
          { name: "AI Agent", value: "aiAgent" },
          { name: "Automation", value: "automation" },
          { name: "Campaign", value: "campaign" },
          { name: "Contact", value: "contact" },
          { name: "Conversation", value: "conversation" },
          { name: "Deal", value: "deal" },
          { name: "Message", value: "message" },
        ],
        default: "contact",
      },
      ...contato,
      ...conversa,
      ...mensagem,
      ...negocio,
      ...campanha,
      ...automacao,
      ...agente,
    ],
  };
}
