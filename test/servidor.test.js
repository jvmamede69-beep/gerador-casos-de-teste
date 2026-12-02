import test from "node:test";
import assert from "node:assert/strict";
import { criarServidor } from "../src/app.js";

// Sobe o servidor numa porta livre, roda o teste e desliga.
async function comServidor(opcoes, fn) {
  const servidor = criarServidor(opcoes);
  await new Promise((ok) => servidor.listen(0, ok));
  const base = `http://localhost:${servidor.address().port}`;
  try {
    await fn(async (caminho, init = {}) => {
      const corpo = init.body === undefined || typeof init.body === "string" ? init.body : JSON.stringify(init.body);
      const r = await fetch(base + caminho, { ...init, body: corpo, headers: { "Content-Type": "application/json" } });
      const texto = await r.text();
      let json = null;
      try {
        json = JSON.parse(texto);
      } catch {
        // resposta não é JSON (arquivo, CSV...)
      }
      return { status: r.status, json, texto, tipo: r.headers.get("content-type"), cabecalhos: r.headers };
    });
  } finally {
    await new Promise((ok) => servidor.close(ok));
  }
}

const pedir = (historia) => ({ method: "POST", body: { historia } });
const HISTORIA = "Como usuário, quero fazer login com e-mail e senha para acessar minha conta.";

const caso = {
  titulo: "Login válido",
  tipo: "positivo",
  prioridade: "alta",
  precondicoes: "",
  passos: ["Entrar"],
  resultadoEsperado: "Acesso liberado",
};

test("GET /api/status mostra demo sem chave e ia com chave", async () => {
  await comServidor({}, async (req) => assert.deepEqual((await req("/api/status")).json, { modo: "demo" }));
  await comServidor({ apiKey: "k" }, async (req) => assert.deepEqual((await req("/api/status")).json, { modo: "ia" }));
});

test("POST /api/gerar em modo demo responde sem chamar a API", () =>
  comServidor({ fetchFn: () => assert.fail("não deveria chamar a API") }, async (req) => {
    const r = await req("/api/gerar", pedir(HISTORIA));
    assert.equal(r.status, 200);
    assert.ok(r.json.casos.length >= 6);
    assert.equal(r.json.casos[0].id, "CT-01");
  }));

test("POST /api/gerar com chave usa a IA e trata a resposta", () => {
  const chamadas = [];
  const fetchFn = async (url, opcoes) => {
    chamadas.push(JSON.parse(opcoes.body));
    return { ok: true, status: 200, json: async () => ({ content: [{ type: "text", text: JSON.stringify([caso]) }] }) };
  };
  return comServidor({ apiKey: "k", fetchFn }, async (req) => {
    const r = await req("/api/gerar", pedir(HISTORIA));
    assert.equal(r.status, 200);
    assert.equal(r.json.casos.length, 1);
    assert.equal(r.json.casos[0].titulo, "Login válido");
    assert.match(chamadas[0].messages[0].content, /<historia>/);
  });
});

test("POST /api/gerar devolve 502 quando a IA responde lixo ou falha", async () => {
  const lixo = async () => ({ ok: true, status: 200, json: async () => ({ content: [{ type: "text", text: "não sei" }] }) });
  const falha = async () => ({ ok: false, status: 500, json: async () => ({}) });
  for (const fetchFn of [lixo, falha]) {
    await comServidor({ apiKey: "k", fetchFn }, async (req) => {
      const r = await req("/api/gerar", pedir(HISTORIA));
      assert.equal(r.status, 502);
      assert.ok(r.json.erro);
    });
  }
});

test("POST /api/gerar valida a entrada (400)", () =>
  comServidor({}, async (req) => {
    assert.equal((await req("/api/gerar", { method: "POST", body: {} })).status, 400);
    assert.equal((await req("/api/gerar", pedir("curta"))).status, 400);
    assert.equal((await req("/api/gerar", pedir("a".repeat(2001)))).status, 400);
    assert.equal((await req("/api/gerar", { method: "POST", body: "{quebrado" })).status, 400);
  }));

test("/api/gerar só aceita POST e tem limite de requisições", () =>
  comServidor({ limitePorMinuto: 2 }, async (req) => {
    assert.equal((await req("/api/gerar")).status, 405);
    assert.equal((await req("/api/gerar", pedir(HISTORIA))).status, 200);
    assert.equal((await req("/api/gerar", pedir(HISTORIA))).status, 200);
    assert.equal((await req("/api/gerar", pedir(HISTORIA))).status, 429); // a 3ª passa do limite de 2
  }));

test("POST /api/exportar devolve CSV para download", () =>
  comServidor({}, async (req) => {
    const r = await req("/api/exportar", { method: "POST", body: { casos: [caso], formato: "csv" } });
    assert.equal(r.status, 200);
    assert.match(r.tipo, /text\/csv/);
    assert.match(r.cabecalhos.get("content-disposition"), /casos-de-teste\.csv/);
    assert.ok(r.texto.includes("CT-01"));
    assert.ok(r.texto.includes("Login válido"));
  }));

test("POST /api/exportar devolve Markdown", () =>
  comServidor({}, async (req) => {
    const r = await req("/api/exportar", { method: "POST", body: { casos: [caso], formato: "md" } });
    assert.equal(r.status, 200);
    assert.match(r.tipo, /text\/markdown/);
    assert.ok(r.texto.includes("## CT-01 – Login válido"));
  }));

test("POST /api/exportar valida formato e casos (400)", () =>
  comServidor({}, async (req) => {
    assert.equal((await req("/api/exportar", { method: "POST", body: { casos: [caso], formato: "pdf" } })).status, 400);
    assert.equal((await req("/api/exportar", { method: "POST", body: { casos: [], formato: "csv" } })).status, 400);
    assert.equal((await req("/api/exportar", { method: "POST", body: { casos: "x", formato: "csv" } })).status, 400);
    assert.equal((await req("/api/exportar")).status, 405);
  }));

test("a página inicial e os arquivos estáticos são servidos", () =>
  comServidor({}, async (req) => {
    const pagina = await req("/");
    assert.equal(pagina.status, 200);
    assert.match(pagina.tipo, /text\/html/);
    assert.match(pagina.texto, /Gerador de Casos de Teste/);
    assert.match((await req("/script.js")).tipo, /javascript/);
  }));

test("não permite ler arquivos fora da pasta public", () =>
  comServidor({}, async (req) => {
    for (const caminho of ["/../package.json", "/..%2fpackage.json", "/../.env", "/nao-existe.html"]) {
      assert.equal((await req(caminho)).status, 404, caminho);
    }
  }));
