# Gerador de Casos de Teste com IA

Ferramenta web para analistas de QA: você cola uma **história de usuário** (ou um requisito) e recebe casos de teste prontos, com passos e resultado esperado, cobrindo o caminho feliz, entradas inválidas e valores-limite. Dá para baixar tudo em **CSV** (abre direto no Excel) ou em **Markdown**.

Funciona de dois jeitos:

- **Modo IA:** com uma chave de API configurada, os casos são gerados pelo modelo de IA da Anthropic.
- **Modo demonstração:** sem chave, o gerador usa conjuntos prontos (login, cadastro, busca e um conjunto genérico). Dá para testar tudo sem gastar nada.

## Funcionalidades

- Casos de teste com ID, título, tipo (positivo, negativo ou limite), prioridade, pré-condições, passos e resultado esperado
- Exportação para CSV (separador `;` e acentos corretos para o Excel em português) e para Markdown
- Interface simples, que funciona no celular

## Detalhes técnicos

- **Tratamento da resposta da IA:** a resposta é extraída de JSON dentro de blocos de código ou de texto solto, validada campo a campo, e os itens inválidos são descartados. Se nada servir, a API devolve um erro claro
- **Proteção contra prompt injection:** a história vai dentro de tags `<historia>`, e o prompt manda a IA tratá-la só como requisito
- **Proteção contra injeção de fórmula no CSV:** células que começam com `=`, `+`, `-` ou `@` são neutralizadas, para que o Excel não execute fórmulas maliciosas
- A chave de API fica só no servidor e nunca chega ao navegador
- Limite de requisições por minuto, validação de entrada e proteção contra leitura de arquivos fora da pasta pública
- Texto exibido com `textContent`, sem injeção de HTML
- Sem nenhuma biblioteca externa: só módulos nativos do Node
- 34 testes automatizados, rodando também no GitHub Actions. A API de IA é simulada nos testes, então eles não precisam de chave nem de internet

## Como rodar

Precisa do Node.js 20 ou mais novo. Não há nada para instalar.

```bash
npm start
```

Abra `http://localhost:3000` no navegador, clique em **Usar exemplo** e depois em **Gerar casos de teste**.

### Usando a IA de verdade (opcional)

1. Crie uma chave de API no [Console da Anthropic](https://console.anthropic.com).
2. Copie o arquivo `.env.example` para `.env` e coloque a chave:

```
ANTHROPIC_API_KEY=sua-chave-aqui
```

3. Rode `npm start` de novo. A etiqueta no topo muda para "Modo IA".

O arquivo `.env` está no `.gitignore`, então a chave não vai para o GitHub. Nunca publique sua chave.

Para trocar o modelo, defina `MODELO=nome-do-modelo` no `.env`.

## Rodando os testes

```bash
npm test
```

## Rotas

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/status` | Informa se está em modo `ia` ou `demo` |
| POST | `/api/gerar` | Recebe `{ "historia": "..." }` e devolve `{ "casos": [...] }` |
| POST | `/api/exportar` | Recebe `{ "casos": [...], "formato": "csv" ou "md" }` e devolve o arquivo |

## Estrutura

```
public/
  index.html, style.css, script.js   interface web
src/
  casos.js    validação, chamada à IA, tratamento da resposta, modo demonstração e exportação
  app.js      servidor HTTP, rotas e limite de requisições
  server.js   inicia o servidor e lê o .env
test/
  casos.test.js      testes da lógica
  servidor.test.js   testes das rotas e da segurança
```

## Tecnologias

Node.js, HTML, CSS, JavaScript, API da Anthropic (Messages API), `node:test` e GitHub Actions.

## Autor

João Vitor Mamede de Araújo – [GitHub](https://github.com/jvmamede69-beep)
