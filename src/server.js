import fs from "node:fs";
import { criarServidor } from "./app.js";

// Lê o arquivo .env (se existir) sem precisar de bibliotecas.
function carregarEnv() {
  let texto;
  try {
    texto = fs.readFileSync(new URL("../.env", import.meta.url), "utf-8");
  } catch {
    return;
  }
  for (const linha of texto.split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/i);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

carregarEnv();

const porta = process.env.PORT || 3000;
const apiKey = process.env.ANTHROPIC_API_KEY || "";
const modelo = process.env.MODELO || undefined;

criarServidor({ apiKey, modelo }).listen(porta, () => {
  console.log(`Gerador de casos de teste rodando em http://localhost:${porta}`);
  console.log(apiKey ? "Modo IA: usando a API da Anthropic." : "Modo demonstração: sem chave de API (casos prontos).");
});
