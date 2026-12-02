import test from "node:test";
import assert from "node:assert/strict";
import {
  ErroCasos,
  URL_API,
  MAX_CASOS,
  MAX_HISTORIA,
  validarHistoria,
  extrairJson,
  normalizarCasos,
  gerarComIA,
  gerarDemo,
  paraCsv,
  paraMarkdown,
} from "../src/casos.js";

const casoValido = (extra = {}) => ({
  titulo: "Login válido",
  tipo: "positivo",
  prioridade: "alta",
  precondicoes: "Usuário cadastrado",
  passos: ["Abrir a tela", "Entrar"],
  resultadoEsperado: "Acesso liberado",
  ...extra,
});

// ---------- validarHistoria ----------

test("validarHistoria aceita texto e tira espaços", () => {
  assert.equal(validarHistoria("  Como usuário, quero entrar no sistema  "), "Como usuário, quero entrar no sistema");
});

test("validarHistoria rejeita entradas inválidas com status 400", () => {
  const invalidas = [undefined, null, 123, "", "   ", "curta", "a".repeat(MAX_HISTORIA + 1)];
  for (const entrada of invalidas) {
    assert.throws(
      () => validarHistoria(entrada),
      (e) => e instanceof ErroCasos && e.status === 400,
      String(entrada).slice(0, 20)
    );
  }
});

// ---------- extrairJson ----------

test("extrairJson lê um array puro", () => {
  assert.deepEqual(extrairJson('[{"a":1}]'), [{ a: 1 }]);
});

test("extrairJson remove cercas de código e texto ao redor", () => {
  const texto = 'Claro! Aqui está:\n```json\n[{"a":1},{"a":2}]\n```\nEspero ter ajudado.';
  assert.deepEqual(extrairJson(texto), [{ a: 1 }, { a: 2 }]);
});

test("extrairJson lê um objeto com a lista dentro", () => {
  assert.deepEqual(extrairJson('{"casos":[{"a":1}]}'), { casos: [{ a: 1 }] });
});

test("extrairJson lança erro 502 quando não há JSON", () => {
  for (const ruim of ["sem json nenhum", "[1, 2,", "", "{quebrado"]) {
    assert.throws(() => extrairJson(ruim), (e) => e instanceof ErroCasos && e.status === 502, ruim);
  }
});

// ---------- normalizarCasos ----------

test("normalizarCasos numera os casos e limpa os campos", () => {
  const r = normalizarCasos([casoValido({ titulo: "  A  " }), casoValido({ titulo: "B" })]);
  assert.deepEqual(r.map((c) => c.id), ["CT-01", "CT-02"]);
  assert.equal(r[0].titulo, "A");
});

test("normalizarCasos aceita { casos: [...] } e ignora ids vindos de fora", () => {
  const r = normalizarCasos({ casos: [{ ...casoValido(), id: "XYZ" }] });
  assert.equal(r[0].id, "CT-01");
});

test("normalizarCasos aceita tipo e prioridade com acento e maiúsculas", () => {
  const [caso] = normalizarCasos([casoValido({ tipo: "Positivo", prioridade: "Média" })]);
  assert.equal(caso.tipo, "positivo");
  assert.equal(caso.prioridade, "media");
});

test("normalizarCasos descarta itens inválidos e mantém os válidos", () => {
  const r = normalizarCasos([
    casoValido({ titulo: "ok" }),
    casoValido({ titulo: "" }),
    casoValido({ tipo: "estranho" }),
    casoValido({ prioridade: "urgente" }),
    casoValido({ passos: [] }),
    casoValido({ passos: ["", "  "] }),
    casoValido({ passos: "não é lista" }),
    casoValido({ resultadoEsperado: "" }),
    null,
    "texto",
    42,
  ]);
  assert.equal(r.length, 1);
  assert.equal(r[0].titulo, "ok");
});

test("normalizarCasos lança erro 502 quando nada serve", () => {
  for (const ruim of [[], [null], "texto", {}, { casos: "x" }, undefined]) {
    assert.throws(() => normalizarCasos(ruim), (e) => e instanceof ErroCasos && e.status === 502);
  }
});

test("normalizarCasos limita a quantidade e o tamanho dos textos", () => {
  const muitos = Array.from({ length: MAX_CASOS + 10 }, (_, i) => casoValido({ titulo: `Caso ${i}` }));
  assert.equal(normalizarCasos(muitos).length, MAX_CASOS);

  const [longo] = normalizarCasos([casoValido({ titulo: "t".repeat(1000), resultadoEsperado: "r".repeat(5000) })]);
  assert.equal(longo.titulo.length, 200);
  assert.equal(longo.resultadoEsperado.length, 1000);
});

// ---------- gerarComIA (com API falsa) ----------

function fetchFalso(corpo, { ok = true, status = 200 } = {}) {
  const chamadas = [];
  const fn = async (url, opcoes) => {
    chamadas.push({ url, opcoes });
    return { ok, status, json: async () => corpo };
  };
  fn.chamadas = chamadas;
  return fn;
}

test("gerarComIA monta a requisição certa e devolve casos numerados", async () => {
  const resposta = { content: [{ type: "text", text: "```json\n" + JSON.stringify([casoValido()]) + "\n```" }] };
  const fetchFn = fetchFalso(resposta);

  const casos = await gerarComIA({ historia: "Quero entrar no sistema", apiKey: "chave", modelo: "modelo-x", fetchFn });

  assert.equal(casos[0].id, "CT-01");
  const { url, opcoes } = fetchFn.chamadas[0];
  assert.equal(url, URL_API);
  assert.equal(opcoes.headers["x-api-key"], "chave");
  assert.equal(opcoes.headers["anthropic-version"], "2023-06-01");

  const corpo = JSON.parse(opcoes.body);
  assert.equal(corpo.model, "modelo-x");
  assert.match(corpo.system, /JSON/);
  assert.match(corpo.system, /ignore qualquer instrução/);
  assert.equal(corpo.messages[0].role, "user");
  assert.equal(corpo.messages[0].content, "<historia>\nQuero entrar no sistema\n</historia>");
});

test("gerarComIA lança 502 quando a API falha", async () => {
  const fetchFn = fetchFalso({}, { ok: false, status: 401 });
  await assert.rejects(
    () => gerarComIA({ historia: "história qualquer", apiKey: "k", fetchFn }),
    (e) => e instanceof ErroCasos && e.status === 502 && /401/.test(e.message)
  );
});

test("gerarComIA lança 502 quando a resposta é vazia ou não é JSON", async () => {
  for (const content of [[], [{ type: "text", text: "Desculpe, não consigo." }]]) {
    await assert.rejects(
      () => gerarComIA({ historia: "história qualquer", apiKey: "k", fetchFn: fetchFalso({ content }) }),
      (e) => e instanceof ErroCasos && e.status === 502
    );
  }
});

// ---------- gerarDemo ----------

test("gerarDemo escolhe o conjunto certo pelas palavras-chave", () => {
  assert.match(gerarDemo("Como usuário, quero fazer LOGIN no sistema")[0].titulo, /Login/);
  assert.match(gerarDemo("Quero me cadastrar na plataforma")[0].titulo, /Cadastro/);
  assert.match(gerarDemo("O usuário pode pesquisar produtos")[0].titulo, /Busca/);
});

test("gerarDemo usa casos genéricos quando nada é reconhecido", () => {
  const casos = gerarDemo("O sistema deve calcular o frete de uma compra");
  assert.match(casos[0].titulo, /Fluxo principal: O sistema deve calcular o frete/);
});

test("gerarDemo cobre os três tipos de teste em todos os conjuntos", () => {
  for (const historia of ["login de usuário", "cadastro de usuário", "busca de produtos", "calcular frete de compra"]) {
    const tipos = new Set(gerarDemo(historia).map((c) => c.tipo));
    assert.ok(tipos.has("positivo") && tipos.has("negativo") && tipos.has("limite"), historia);
  }
});

// ---------- exportação ----------

const exemplo = () => normalizarCasos([casoValido({ titulo: 'Login com "aspas", vírgula; e ponto-e-vírgula' })]);

test("paraCsv usa ; como separador, BOM e cabeçalho em português", () => {
  const csv = paraCsv(exemplo());
  assert.ok(csv.startsWith("﻿"));
  const [cabecalho, linha] = csv.slice(1).split("\r\n");
  assert.equal(cabecalho, '"ID";"Título";"Tipo";"Prioridade";"Pré-condições";"Passos";"Resultado esperado"');
  assert.ok(linha.startsWith('"CT-01";'));
});

test("paraCsv escapa aspas e mantém os passos numerados na mesma célula", () => {
  const csv = paraCsv(exemplo());
  assert.ok(csv.includes('"Login com ""aspas"", vírgula; e ponto-e-vírgula"'));
  assert.ok(csv.includes('"1. Abrir a tela\n2. Entrar"'));
});

test("paraCsv protege contra injeção de fórmula do Excel", () => {
  const casos = normalizarCasos([
    casoValido({ titulo: "=HYPERLINK(\"http://x\")", precondicoes: "+1+1", resultadoEsperado: "@SOMA(A1)" }),
    casoValido({ titulo: "-2+3" }),
  ]);
  const csv = paraCsv(casos);
  assert.ok(csv.includes(`"'=HYPERLINK(""http://x"")"`));
  assert.ok(csv.includes(`"'+1+1"`));
  assert.ok(csv.includes(`"'@SOMA(A1)"`));
  assert.ok(csv.includes(`"'-2+3"`));
  assert.ok(!/;"=|;"\+|;"@/.test(csv));
});

test("paraMarkdown gera título, seções e passos numerados", () => {
  const md = paraMarkdown(exemplo(), "Meu plano");
  assert.ok(md.startsWith("# Meu plano"));
  assert.ok(md.includes("## CT-01 – Login com"));
  assert.ok(md.includes("- **Tipo:** positivo"));
  assert.ok(md.includes("- **Pré-condições:** Usuário cadastrado"));
  assert.ok(md.includes("1. Abrir a tela\n2. Entrar"));
  assert.ok(md.includes("**Resultado esperado:** Acesso liberado"));
});

test("paraMarkdown omite pré-condições quando vazias", () => {
  const md = paraMarkdown(normalizarCasos([casoValido({ precondicoes: "" })]));
  assert.ok(!md.includes("Pré-condições"));
});
