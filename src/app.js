import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ErroCasos,
  MODELO_PADRAO,
  validarHistoria,
  gerarComIA,
  gerarDemo,
  normalizarCasos,
  paraCsv,
  paraMarkdown,
} from "./casos.js";

const PASTA_PUBLICA = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

const FORMATOS = {
  csv: { tipo: "text/csv; charset=utf-8", arquivo: "casos-de-teste.csv", gerar: paraCsv },
  md: { tipo: "text/markdown; charset=utf-8", arquivo: "casos-de-teste.md", gerar: paraMarkdown },
};

function responderJson(res, status, corpo) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(corpo));
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let dados = "";
    req.on("data", (pedaco) => {
      dados += pedaco;
      if (dados.length > 300_000) {
        reject(new ErroCasos(413, "Corpo da requisição grande demais."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(dados === "" ? {} : JSON.parse(dados));
      } catch {
        reject(new ErroCasos(400, "JSON inválido."));
      }
    });
    req.on("error", reject);
  });
}

function servirArquivo(url, res) {
  const nome = url === "/" ? "/index.html" : url;
  const caminho = path.join(PASTA_PUBLICA, path.normalize(nome));

  // Impede acesso a arquivos fora da pasta public (ex.: /../.env).
  if (!caminho.startsWith(PASTA_PUBLICA + path.sep)) {
    return responderJson(res, 404, { erro: "Não encontrado." });
  }
  fs.readFile(caminho, (erro, conteudo) => {
    const tipo = TIPOS[path.extname(caminho)];
    if (erro || !tipo) return responderJson(res, 404, { erro: "Não encontrado." });
    res.writeHead(200, { "Content-Type": tipo });
    res.end(conteudo);
  });
}

// Cria o servidor. Em testes dá para passar apiKey e fetchFn falsos.
export function criarServidor({
  apiKey = "",
  modelo = MODELO_PADRAO,
  fetchFn = fetch,
  limitePorMinuto = 20,
} = {}) {
  const acessos = new Map(); // ip -> horários das últimas requisições

  function estourouLimite(ip) {
    const agora = Date.now();
    const recentes = (acessos.get(ip) ?? []).filter((t) => agora - t < 60_000);
    recentes.push(agora);
    acessos.set(ip, recentes);
    return recentes.length > limitePorMinuto;
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost").pathname;

      if (url === "/api/status" && req.method === "GET") {
        return responderJson(res, 200, { modo: apiKey ? "ia" : "demo" });
      }

      if (url === "/api/gerar") {
        if (req.method !== "POST") throw new ErroCasos(405, "Use POST.");
        if (estourouLimite(req.socket.remoteAddress)) {
          throw new ErroCasos(429, "Muitas requisições. Espere um minuto e tente de novo.");
        }
        const historia = validarHistoria((await lerCorpo(req)).historia);
        const casos = apiKey ? await gerarComIA({ historia, apiKey, modelo, fetchFn }) : gerarDemo(historia);
        return responderJson(res, 200, { casos });
      }

      if (url === "/api/exportar") {
        if (req.method !== "POST") throw new ErroCasos(405, "Use POST.");
        const { casos, formato } = await lerCorpo(req);
        const saida = FORMATOS[formato];
        if (!saida) throw new ErroCasos(400, 'formato deve ser "csv" ou "md".');
        const conteudo = saida.gerar(normalizarCasos(casos));
        res.writeHead(200, {
          "Content-Type": saida.tipo,
          "Content-Disposition": `attachment; filename="${saida.arquivo}"`,
        });
        return res.end(conteudo);
      }

      if (req.method === "GET") return servirArquivo(url, res);
      throw new ErroCasos(404, "Rota não encontrada.");
    } catch (erro) {
      if (erro instanceof ErroCasos) {
        // Dados enviados para exportar que não passam na validação são erro do cliente (400), não da IA.
        const status = erro.status === 502 && req.url.startsWith("/api/exportar") ? 400 : erro.status;
        return responderJson(res, status, { erro: erro.message });
      }
      console.error(erro);
      return responderJson(res, 500, { erro: "Erro interno do servidor." });
    }
  });
}
