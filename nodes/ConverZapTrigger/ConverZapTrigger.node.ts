import { createHmac, timingSafeEqual } from "crypto";
import type { IDataObject, IHookFunctions, INodeType, INodeTypeDescription, IWebhookFunctions, IWebhookResponseData } from "n8n-workflow";
import { NodeApiError } from "n8n-workflow";

/** Events sent by ConverZAP webhooks (GET /v1/webhook-events). */
const EVENTOS = [
  { name: "Conversation Assigned", value: "conversation.assigned" },
  { name: "Conversation Awaiting Human (AI Handoff)", value: "conversation.awaiting_human" },
  { name: "Conversation Reopened", value: "conversation.reopened" },
  { name: "Conversation Resolved", value: "conversation.resolved" },
  { name: "Message Received", value: "message.received" },
  { name: "Message Sent", value: "message.sent" },
  { name: "Message Status Updated", value: "message.status_updated" },
];

async function api(this: IHookFunctions, method: "GET" | "POST" | "DELETE", url: string, body?: IDataObject) {
  const cred = await this.getCredentials("converZapApi");
  try {
    return (await this.helpers.httpRequestWithAuthentication.call(this, "converZapApi", {
      method,
      url: `${String(cred.baseUrl).replace(/\/+$/, "")}${url}`,
      body,
      json: true,
    })) as IDataObject;
  } catch (e) {
    throw new NodeApiError(this.getNode(), e as never);
  }
}

/** `t=<unix>,v1=<hex>` = HMAC-SHA256(secret, "t.body"), at most 5 minutes old. */
export function assinaturaValida(segredo: string, corpo: string, cabecalho: string, agoraS = Math.floor(Date.now() / 1000)): boolean {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec((cabecalho ?? "").trim());
  if (!m || Math.abs(agoraS - Number(m[1])) > 300) return false;
  const esperado = Buffer.from(createHmac("sha256", segredo).update(`${m[1]}.${corpo}`).digest("hex"));
  const recebido = Buffer.from(m[2]);
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}

export class ConverZapTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: "ConverZAP Trigger",
    name: "converZapTrigger",
    icon: "file:converzap.png",
    group: ["trigger"],
    version: 1,
    subtitle: '={{ $parameter["events"].join(", ") }}',
    description: "Starts the workflow on ConverZAP events (WhatsApp messages and conversations). Requires a plan with webhooks.",
    defaults: { name: "ConverZAP Trigger" },
    inputs: [],
    outputs: ["main"],
    credentials: [{ name: "converZapApi", required: true }],
    webhooks: [{ name: "default", httpMethod: "POST", responseMode: "onReceived", path: "webhook" }],
    properties: [
      {
        displayName: "Events",
        name: "events",
        type: "multiOptions",
        options: EVENTOS,
        required: true,
        default: ["message.received"],
      },
      {
        displayName: "Verify Signature",
        name: "verify",
        type: "boolean",
        default: true,
        description: "Whether to reject deliveries without a valid X-ConverZAP-Signature",
      },
    ],
  };

  webhookMethods = {
    default: {
      async checkExists(this: IHookFunctions): Promise<boolean> {
        const dados = this.getWorkflowStaticData("node");
        const url = this.getNodeWebhookUrl("default");
        const r = await api.call(this, "GET", "/webhooks");
        const achado = ((r.data as IDataObject[]) ?? []).find((w) => w.url === url);
        if (!achado) return false;
        if (dados.webhookId !== achado.id || !dados.secret) {
          // Exists but we lost the secret: recreate it so the signature can be verified.
          await api.call(this, "DELETE", `/webhooks/${achado.id}`);
          return false;
        }
        return true;
      },
      async create(this: IHookFunctions): Promise<boolean> {
        const url = this.getNodeWebhookUrl("default");
        const events = this.getNodeParameter("events") as string[];
        const r = await api.call(this, "POST", "/webhooks", { name: `n8n · ${this.getWorkflow().name ?? this.getWorkflow().id}`.slice(0, 80), url, events });
        const dados = this.getWorkflowStaticData("node");
        dados.webhookId = r.id;
        dados.secret = r.secret;
        return true;
      },
      async delete(this: IHookFunctions): Promise<boolean> {
        const dados = this.getWorkflowStaticData("node");
        if (dados.webhookId) {
          try {
            await api.call(this, "DELETE", `/webhooks/${dados.webhookId}`);
          } catch {
            return false;
          }
        }
        delete dados.webhookId;
        delete dados.secret;
        return true;
      },
    },
  };

  async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
    const req = this.getRequestObject() as unknown as { rawBody?: Buffer; body: IDataObject };
    const dados = this.getWorkflowStaticData("node");
    if (this.getNodeParameter("verify", true)) {
      const cab = (this.getHeaderData() as IDataObject)["x-converzap-signature"] as string | undefined;
      const corpo = req.rawBody ? req.rawBody.toString("utf8") : JSON.stringify(req.body);
      if (!dados.secret || !cab || !assinaturaValida(String(dados.secret), corpo, cab)) {
        const res = this.getResponseObject();
        res.status(401).send("invalid signature");
        return { noWebhookResponse: true };
      }
    }
    const body = req.body;
    if (body.event === "test") return { workflowData: [this.helpers.returnJsonArray([body])] };
    const eventos = this.getNodeParameter("events") as string[];
    if (!eventos.includes(String(body.event))) return {};
    return { workflowData: [this.helpers.returnJsonArray([body])] };
  }
}
