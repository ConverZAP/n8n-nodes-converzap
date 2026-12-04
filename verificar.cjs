// Confere que toda operação do node aponta para um endpoint do OpenAPI (node verificar.cjs <openapi.json>).
const fs = require("fs");
const { ConverZap } = require("./dist/nodes/ConverZap/ConverZap.node.js");
const { assinaturaValida } = require("./dist/nodes/ConverZapTrigger/ConverZapTrigger.node.js");
const oa = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const rotas = Object.entries(oa.paths).flatMap(([p, ms]) => Object.keys(ms).map((m) => [m.toUpperCase(), new RegExp("^" + p.replace(/\{\w+\}/g, "X") + "$")]));
let ruins = 0, total = 0;
for (const prop of new ConverZap().description.properties.filter((p) => p.name === "operation")) {
  for (const o of prop.options) {
    total++;
    const r = o.routing.request;
    const url = r.url.replace(/^=/, "").replace(/\{\{[^}]+\}\}/g, "X");
    if (!rotas.some(([m, re]) => m === r.method && re.test(url))) { ruins++; console.log("SEM ENDPOINT:", prop.displayOptions.show.resource[0], o.value, r.method, r.url); }
  }
}
const crypto = require("crypto");
const t = Math.floor(Date.now() / 1000), corpo = '{"event":"test"}';
const v1 = crypto.createHmac("sha256", "whsec_x").update(`${t}.${corpo}`).digest("hex");
if (!assinaturaValida("whsec_x", corpo, `t=${t},v1=${v1}`) || assinaturaValida("whsec_y", corpo, `t=${t},v1=${v1}`)) { ruins++; console.log("assinatura errada"); }
console.log(`${total} operações, ${ruins} problemas`);
if (ruins) process.exit(1);

// Gatilho por consulta: 1ª execução não dispara; depois só os novos, sem repetir.
(async () => {
  const { ConverZapPollTrigger } = require("./dist/nodes/ConverZapPollTrigger/ConverZapPollTrigger.node.js");
  let lote = [{ id: "a" }, { id: "b" }];
  const estatico = {};
  const ctx = (modo) => ({
    getNodeParameter: () => "newContact",
    getCredentials: async () => ({ baseUrl: "https://x/v1" }),
    getWorkflowStaticData: () => estatico,
    getMode: () => modo,
    getNode: () => ({}),
    helpers: { httpRequestWithAuthentication: async () => ({ data: lote }), returnJsonArray: (a) => a.map((json) => ({ json })) },
  });
  const t = new ConverZapPollTrigger();
  const r1 = await t.poll.call(ctx("trigger"));
  lote = [{ id: "c" }, { id: "a" }, { id: "b" }];
  const r2 = await t.poll.call(ctx("trigger"));
  const r3 = await t.poll.call(ctx("trigger"));
  const r4 = await t.poll.call(ctx("manual"));
  const ok = r1 === null && r2 && r2[0].length === 1 && r2[0][0].json.id === "c" && r3 === null && r4[0][0].json.id === "c";
  console.log(`gatilho por consulta: ${ok ? "ok" : "ERRADO"}`);
  if (!ok) process.exit(1);
})();
