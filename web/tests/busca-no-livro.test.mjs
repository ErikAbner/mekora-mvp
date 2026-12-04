import test from "node:test";
import assert from "node:assert/strict";

import { buscarEmLivro } from "../src/leitor/busca-no-livro.js";

test("procura o livro inteiro e informa progresso por capítulo", async () => {
  const progresso = [];
  const parciais = [];
  const capitulos = [
    [{ texto: "Nada aqui." }],
    [{ texto: "Um método aparece no segundo capítulo." }],
    [{ texto: "Outro método encerra o livro." }],
  ];

  const achados = await buscarEmLivro({
    capitulos: capitulos.length,
    termo: "método",
    carregarCapitulo: async (indice) => capitulos[indice],
    aoProgresso: (estado) => progresso.push(estado),
    aoResultados: (itens) => parciais.push(itens.length),
  });

  assert.deepEqual(achados.map((item) => item.capitulo), [1, 2]);
  assert.deepEqual(progresso, [
    { feito: 0, total: 3 },
    { feito: 1, total: 3 },
    { feito: 2, total: 3 },
  ]);
  assert.deepEqual(parciais, [0, 1, 2]);
});

test("encontra ocorrências repetidas e preserva o texto original", async () => {
  const achados = await buscarEmLivro({
    capitulos: 1,
    termo: "mekora",
    carregarCapitulo: async () => [{ texto: "Mekora antes; MEKORA depois." }],
  });

  assert.equal(achados.length, 2);
  assert.deepEqual(achados.map((item) => item.achado), ["Mekora", "MEKORA"]);
});

test("mantém a decisão explícita de diferenciar acentos", async () => {
  const achados = await buscarEmLivro({
    capitulos: 1,
    termo: "metodo",
    carregarCapitulo: async () => [{ texto: "Este método tem acento." }],
  });
  assert.deepEqual(achados, []);
});

test("propaga falha de leitura para a interface encerrar a espera", async () => {
  await assert.rejects(
    buscarEmLivro({
      capitulos: 2,
      termo: "texto",
      carregarCapitulo: async (indice) => {
        if (indice === 1) throw new Error("capítulo indisponível");
        return [{ texto: "texto" }];
      },
    }),
    /capítulo indisponível/,
  );
});
