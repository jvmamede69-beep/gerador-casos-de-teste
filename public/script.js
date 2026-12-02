const campoHistoria = document.getElementById("historia");
const botaoGerar = document.getElementById("gerar");
const botaoExemplo = document.getElementById("exemplo");
const aviso = document.getElementById("aviso");
const resultado = document.getElementById("resultado");
const tituloResultado = document.getElementById("titulo-resultado");
const listaCasos = document.getElementById("casos");
const etiquetaModo = document.getElementById("modo");

const EXEMPLO =
  "Como usuário, quero fazer login com e-mail e senha para acessar minha conta e ver meus treinos.";

let casosAtuais = [];

function mostrarAviso(texto, erro = false) {
  aviso.textContent = texto;
  aviso.classList.toggle("erro", erro);
}

function criar(tag, classe, texto) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto !== undefined) el.textContent = texto; // textContent evita injeção de HTML
  return el;
}

function desenharCaso(caso) {
  const cartao = criar("article", "caso");

  const topo = criar("div", "caso-topo");
  topo.append(
    criar("span", "caso-id", caso.id),
    criar("span", "selo " + caso.tipo, caso.tipo),
    criar("span", "selo " + caso.prioridade, "prioridade " + caso.prioridade)
  );
  cartao.append(topo, criar("div", "caso-titulo", caso.titulo));

  if (caso.precondicoes) {
    const pre = criar("p");
    pre.append(criar("span", "rotulo", "Pré-condições: "), caso.precondicoes);
    cartao.append(pre);
  }

  cartao.append(criar("span", "rotulo", "Passos"));
  const passos = criar("ol");
  caso.passos.forEach((passo) => passos.append(criar("li", "", passo)));
  cartao.append(passos);

  const esperado = criar("p");
  esperado.append(criar("span", "rotulo", "Resultado esperado: "), caso.resultadoEsperado);
  cartao.append(esperado);

  return cartao;
}

function mostrarCasos(casos) {
  casosAtuais = casos;
  listaCasos.replaceChildren(...casos.map(desenharCaso));
  tituloResultado.textContent = `${casos.length} casos de teste`;
  resultado.hidden = false;
}

async function carregarModo() {
  try {
    const { modo } = await (await fetch("/api/status")).json();
    etiquetaModo.textContent = modo === "ia" ? "Modo IA" : "Modo demonstração";
  } catch {
    etiquetaModo.textContent = "Offline";
  }
}

async function gerar() {
  botaoGerar.disabled = true;
  resultado.hidden = true;
  mostrarAviso("Gerando casos de teste...");
  try {
    const resposta = await fetch("/api/gerar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ historia: campoHistoria.value }),
    });
    const dados = await resposta.json();
    if (!resposta.ok) return mostrarAviso(dados.erro || "Não foi possível gerar os casos.", true);
    mostrarAviso("");
    mostrarCasos(dados.casos);
  } catch {
    mostrarAviso("Sem conexão com o servidor.", true);
  } finally {
    botaoGerar.disabled = false;
  }
}

async function baixar(formato) {
  try {
    const resposta = await fetch("/api/exportar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ casos: casosAtuais, formato }),
    });
    if (!resposta.ok) return mostrarAviso("Não foi possível exportar.", true);

    const link = document.createElement("a");
    link.href = URL.createObjectURL(await resposta.blob());
    link.download = formato === "csv" ? "casos-de-teste.csv" : "casos-de-teste.md";
    link.click();
    URL.revokeObjectURL(link.href);
  } catch {
    mostrarAviso("Sem conexão com o servidor.", true);
  }
}

botaoGerar.addEventListener("click", gerar);
botaoExemplo.addEventListener("click", () => {
  campoHistoria.value = EXEMPLO;
  campoHistoria.focus();
});
document.getElementById("baixar-csv").addEventListener("click", () => baixar("csv"));
document.getElementById("baixar-md").addEventListener("click", () => baixar("md"));

carregarModo();
