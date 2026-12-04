import test from "node:test";
import assert from "node:assert/strict";

import {
  resultadoDaAtividade,
  resumirAtividades,
} from "../src/componentes/atividade.js";

test("conversão distingue andamento, interrupção, erro e conclusão", () => {
  const item = { tipo: "conversao" };
  assert.equal(resultadoDaAtividade(item, { estado: "convertendo", bruto: { conversion_status: "running" } }), null);
  assert.equal(resultadoDaAtividade(item, { estado: "fila", bruto: { conversion_status: "not_started" } }), "interrompido");
  assert.equal(resultadoDaAtividade(item, { estado: "erro", bruto: { conversion_status: "failed" } }), "erro");
  assert.equal(resultadoDaAtividade(item, { estado: "pronto", bruto: { conversion_status: "done" } }), "sucesso");
});

test("tradução, envio, análise e preparo usam os estados das próprias etapas", () => {
  assert.equal(resultadoDaAtividade({ tipo: "traducao" }, { bruto: { translation_status: "done" } }), "sucesso");
  assert.equal(resultadoDaAtividade({ tipo: "traducao" }, { bruto: { translation_status: "error" } }), "erro");
  assert.equal(resultadoDaAtividade({ tipo: "envio" }, { bruto: { send_status: "sent" } }), "sucesso");
  assert.equal(resultadoDaAtividade({ tipo: "analise" }, { estado: "erro", bruto: {} }), "erro");
  assert.equal(resultadoDaAtividade({ tipo: "preparo" }, { estado: "pronto", bruto: {} }), "sucesso");
});

test("muitos arquivos viram um resumo único sem esconder erro ou falta de conexão", () => {
  const resumo = resumirAtividades([
    { resultado: null, progresso: 42 },
    { resultado: null },
    { resultado: "sucesso" },
    { resultado: "erro" },
    { resultado: "interrompido" },
  ], true);

  assert.deepEqual(resumo, {
    ativos: 2,
    sucessos: 1,
    erros: 1,
    interrompidos: 1,
    terminou: false,
    percentual: 42,
    titulo: "2 arquivos em andamento",
    detalhes: "1 concluído · 1 com erro · 1 interrompido · 42% no arquivo atual · sem conexão",
  });
});

test("quando nada está em curso, o erro tem prioridade sobre o recibo de sucesso", () => {
  const resumo = resumirAtividades([
    { resultado: "sucesso" },
    { resultado: "erro" },
    { resultado: "erro" },
  ]);

  assert.equal(resumo.terminou, true);
  assert.equal(resumo.titulo, "2 arquivos precisam de atenção");
  assert.equal(resumo.detalhes, "1 concluído · 2 com erro");
});
