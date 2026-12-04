import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { CORPOS_TIPOGRAFICOS_DESKTOP, PAPEIS_TIPOGRAFICOS } from "./tipografia.js";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../../..");

test("cada papel declara pares completos e legíveis", () => {
  assert.equal(new Set(PAPEIS_TIPOGRAFICOS.map((papel) => papel.id)).size, PAPEIS_TIPOGRAFICOS.length);
  for (const papel of PAPEIS_TIPOGRAFICOS) {
    for (const [corpo, entrelinha] of [papel.desktop, papel.mobile]) {
      assert.ok(corpo >= 14, `${papel.nome}: corpo abaixo do piso`);
      assert.ok(entrelinha > corpo, `${papel.nome}: entrelinha não abre o texto`);
    }
  }
});

test("a escala desktop do catálogo permanece coberta pelo portão", () => {
  const portao = readFileSync(resolve(raiz, "scripts/portao.js"), "utf8");
  const trechoDesktop = portao.match(/: \[14, 16, 18, 20, 24, 28, 32, 40, 48, 56, 64\]/)?.[0];
  assert.ok(trechoDesktop, "escala desktop não encontrada no portão");
  for (const corpo of CORPOS_TIPOGRAFICOS_DESKTOP) assert.match(trechoDesktop, new RegExp(`\\b${corpo}\\b`));
  assert.match(portao, /22:\s*\[30\]/, "Heading\/SM mobile 22\/30 precisa ser aceito");
  assert.match(portao, /18:\s*\[26, 27\]/, "Body\/Medium mobile 18\/27 precisa ser aceito");
});

test("o catálogo demonstra papéis, sem escala paralela ou entrelinha genérica", () => {
  const sistema = readFileSync(resolve(aqui, "../jornadas/Sistema.jsx"), "utf8");
  assert.doesNotMatch(sistema, /const CORPOS\s*=/);
  assert.doesNotMatch(sistema, /lineHeight:\s*1\.2/);
  assert.match(sistema, /PAPEIS_TIPOGRAFICOS\.map/);
  assert.match(sistema, /tipo-estresse/, "catálogo precisa manter uma prova de conteúdo extremo");
});

test("regressões tipográficas corrigidas não reaparecem", () => {
  const arquivos = [
    "web/src/jornadas/mesa-cheia.css",
    "web/src/jornadas/notas.css",
    "web/src/componentes/limite-de-erro.css",
    "web/src/componentes/escolha.css",
    "web/src/jornadas/ainda-nao.css",
  ].map((arquivo) => readFileSync(resolve(raiz, arquivo), "utf8")).join("\n");
  for (const par of ["15px; line-height: 22px", "16px; line-height: 25px", "14px !important; line-height: 20px", "18px;\n  line-height: 28px"]) {
    assert.ok(!arquivos.includes(par), `par inválido reapareceu: ${par}`);
  }
});
