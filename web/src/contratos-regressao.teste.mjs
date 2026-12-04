import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const css = fs.readFileSync(new URL("./jornadas/livro.css", import.meta.url), "utf8");
const cabecalhoCss = fs.readFileSync(new URL("./componentes/cabecalho.css", import.meta.url), "utf8");
const assistente = fs.readFileSync(new URL("./jornadas/AssistenteKindle.jsx", import.meta.url), "utf8");
const conta = fs.readFileSync(new URL("./jornadas/ContaKindle.jsx", import.meta.url), "utf8");
const api = fs.readFileSync(new URL("../../contrato/api.js", import.meta.url), "utf8");

test("detalhes v2 preserva o grid e a escala canônicos", () => {
  assert.match(css, /\.livro-pagina--v2 \{[\s\S]*?1222px/);
  assert.match(css, /grid-template-columns: 427px minmax\(0, 747px\)/);
  assert.match(css, /\.livro-pagina--v2 h1 \{ font-size: 40px; line-height: 48px/);
  assert.match(css, /\.livro-pagina-resumo \{[\s\S]*?font-size: 16px;[\s\S]*?line-height: 24px/);
  assert.doesNotMatch(css, /\.livro-pagina--v2 \.livro-pagina-corpo \{ max-inline-size: 1120px/);
  assert.doesNotMatch(css, /\.livro-pagina--v2 \.livro-pagina-o-que-ficou-conteudo \{ max-inline-size: 760px/);
});

test("navegação do livro quebra texto em vez de cortar rótulos", () => {
  assert.match(css, /\.livro-pagina-percurso \{[\s\S]*?repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.livro-pagina-percurso small \{[\s\S]*?white-space: normal/);
  assert.doesNotMatch(css, /\.livro-pagina-percurso small \{[\s\S]*?text-overflow: ellipsis/);
});

test("tablet usa destinos persistentes na base sem esconder o Canvas", () => {
  assert.match(cabecalhoCss, /@media \(min-width: 768px\) and \(max-width: 1023px\) \{[\s\S]*?\.cabecalho-lugares \{[\s\S]*?position: fixed;[\s\S]*?inset-block-end: 0/);
  assert.match(cabecalhoCss, /@media \(min-width: 768px\) and \(max-width: 1023px\) \{[\s\S]*?\.cabecalho-acoes,[\s\S]*?inline-size: 100%/);
  assert.doesNotMatch(cabecalhoCss, /@media \(min-width: 768px\) and \(max-width: 1023px\) \{[\s\S]*?\.lugar[^}]*display:\s*none/);
});

test("ações do cabeçalho não ultrapassam a largura do telefone", () => {
  assert.match(cabecalhoCss, /@media \(max-width: 767px\) \{[\s\S]*?\.cabecalho-acoes,[\s\S]*?inline-size: 100%;[\s\S]*?min-inline-size: 0;[\s\S]*?max-inline-size: 100%/);
});

test("assistente Kindle executa o teste SMTP real e só confirma depois da resposta", () => {
  assert.match(api, /export function testarSmtp\(\)/);
  assert.match(conta, /aoEnviarTeste=\{testarSmtp\}/);
  assert.match(assistente, /await aoEnviarTeste\?\.\(\);[\s\S]*?setTesteEnviado\(true\)/);
  assert.doesNotMatch(conta, /aoEnviarTeste=\{async \(\) => \{ \/\*/);
});
