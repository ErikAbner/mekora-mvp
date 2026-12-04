import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const componente = new URL("./Escolha.jsx", import.meta.url);
const estilo = new URL("./escolha.css", import.meta.url);
const catalogo = new URL("../jornadas/Sistema.jsx", import.meta.url);

test("a legenda semantica nao recorta a moldura visual do grupo", async () => {
  const [fonte, css] = await Promise.all([
    readFile(componente, "utf8"),
    readFile(estilo, "utf8"),
  ]);

  assert.match(
    fonte,
    /<fieldset className="escolha" aria-describedby=\{descritosPor\}>[\s\S]*?<legend className="visualmente-oculto">\{titulo\}<\/legend>[\s\S]*?<div className="escolha-superficie">/,
    "a legenda deve nomear o grupo sem participar da moldura visual",
  );
  assert.match(css, /\.escolha\s*\{[\s\S]*?border:\s*0;/);
  assert.match(css, /\.escolha-superficie\s*\{[\s\S]*?border:\s*1px solid var\(--border\);/);
  assert.doesNotMatch(css, /\.escolha\s+legend\s*\{[\s\S]*?inline-size:\s*100%/);
});

test("explicacao e aviso continuam associados ao grupo", async () => {
  const fonte = await readFile(componente, "utf8");

  assert.match(fonte, /const descritosPor = \[explicacaoId, avisoId\]\.filter\(Boolean\)\.join\(" "\)/);
  assert.match(fonte, /id=\{explicacaoId\} className="escolha-explicacao"/);
  assert.match(fonte, /id=\{avisoId\} className="escolha-aviso"/);
});

test("o catalogo preserva fixtures de cinco e dez opcoes", async () => {
  const fonte = await readFile(catalogo, "utf8");

  assert.match(fonte, /const ESCOLHAS_CINCO = Array\.from\(\{ length: 5 \}/);
  assert.match(fonte, /const ESCOLHAS_DEZ = Array\.from\(\{ length: 10 \}/);
  assert.match(fonte, /rotulo="cinco opções, conteúdo mínimo"/);
  assert.match(fonte, /rotulo="dez opções, conteúdo extremo"/);
});
