import type { IDataObject, INodeExecutionData, INodeType, INodeTypeDescription, IPollFunctions } from "n8n-workflow";
import { NodeApiError } from "n8n-workflow";

/**
 * Polling trigger: works on every plan with API access (the instant ConverZAP Trigger needs webhooks).
 * Remembers the IDs already emitted (or the last update time) in the workflow static data.
 */
const EVENTOS: Record<string, { url: string; qs?: IDataObject; porData?: boolean }> = {
  newContact: { url: "/contacts" },
  updatedContact: { url: "/contacts", porData: true },
  newDeal: { url: "/deals" },
  newConversation: { url: "/conversations" },
  awaitingHuman: { url: "/conversations", qs: { awaiting_human: "true" } },
};
const MAX_IDS = 1000;

export class ConverZapPollTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: "ConverZAP Polling Trigger",
    name: "converZapPollTrigger",
    icon: "file:converzap.png",
    group: ["trigger"],
    version: 1,
    subtitle: '={{ $parameter["event"] }}',
    description: "Checks ConverZAP on a schedule for new contacts, deals and conversations (all plans with API access)",
    defaults: { name: "ConverZAP Polling Trigger" },
    polling: true,
    inputs: [],
    outputs: ["main"],
    credentials: [{ name: "converZapApi", required: true }],
    properties: [
      {
        displayName: "Event",
        name: "event",
        type: "options",
        options: [
          { name: "New Contact", value: "newContact" },
          { name: "Contact Updated", value: "updatedContact" },
          { name: "New Deal", value: "newDeal" },
          { name: "New Conversation", value: "newConversation" },
          { name: "Conversation Needs a Human (AI Handoff)", value: "awaitingHuman" },
        ],
        default: "newContact",
      },
    ],
  };

  async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
    const evento = this.getNodeParameter("event") as string;
    const def = EVENTOS[evento];
    const cred = await this.getCredentials("converZapApi");
    const dados = this.getWorkflowStaticData("node") as { ids?: string[]; desde?: string; evento?: string };
    if (dados.evento !== evento) {
      delete dados.ids;
      delete dados.desde;
      dados.evento = evento;
    }
    const manual = this.getMode() === "manual";
    const agora = new Date().toISOString();
    const qs: IDataObject = { limit: 100, ...(def.qs ?? {}) };
    if (def.porData && dados.desde && !manual) qs.updated_after = dados.desde;
    let itens: IDataObject[];
    try {
      const r = (await this.helpers.httpRequestWithAuthentication.call(this, "converZapApi", {
        method: "GET",
        url: `${String(cred.baseUrl).replace(/\/+$/, "")}${def.url}`,
        qs,
        json: true,
      })) as { data: IDataObject[] };
      itens = r.data ?? [];
    } catch (e) {
      throw new NodeApiError(this.getNode(), e as never);
    }
    if (manual) return itens.length ? [this.helpers.returnJsonArray(itens.slice(0, 1))] : null;

    if (def.porData) {
      const primeira = !dados.desde;
      dados.desde = agora;
      return primeira || !itens.length ? null : [this.helpers.returnJsonArray(itens)];
    }
    const vistos = new Set(dados.ids ?? []);
    const primeira = !dados.ids;
    const novos = itens.filter((i) => !vistos.has(String(i.id)));
    dados.ids = [...novos.map((i) => String(i.id)), ...(dados.ids ?? [])].slice(0, MAX_IDS);
    // 1ª execução só grava o que já existe (não dispara para o histórico).
    if (primeira || !novos.length) return null;
    return [this.helpers.returnJsonArray(novos.reverse())];
  }
}
