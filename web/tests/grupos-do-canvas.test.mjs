import test from "node:test";
import assert from "node:assert/strict";

import { organizarGruposDoCanvas } from "../src/estudos/grupos-do-canvas.js";

test("mantém juntas as notas que pertencem à mesma seção do Canvas", () => {
  const notas = [{ id: 1, trecho: "A" }, { id: 2, trecho: "B" }, { id: 3, trecho: "C" }];
  const { grupos, notasSemGrupo } = organizarGruposDoCanvas(notas, [
    { id: 7, nome: "Método", notaIds: [2, 1], livros: [] },
  ]);

  assert.equal(grupos.length, 1);
  assert.deepEqual(grupos[0].notas.map((nota) => nota.id), [2, 1]);
  assert.deepEqual(notasSemGrupo.map((nota) => nota.id), [3]);
});

test("ignora referências antigas sem desmontar o restante do grupo", () => {
  const { grupos } = organizarGruposDoCanvas([{ id: 1 }], [
    { id: 7, nome: "Ainda existe", notaIds: [999, 1], livros: [] },
  ]);
  assert.deepEqual(grupos[0].notas.map((nota) => nota.id), [1]);
});

test("preserva grupo identificado por livro e remove grupo realmente vazio", () => {
  const { grupos } = organizarGruposDoCanvas([], [
    { id: 7, nome: "Com livro", notaIds: [], livros: [{ id: 4 }] },
    { id: 8, nome: "Vazio", notaIds: [], livros: [] },
  ]);
  assert.deepEqual(grupos.map((grupo) => grupo.id), [7]);
});

test("uma nota repetida em dados antigos não reaparece como item solto", () => {
  const { notasSemGrupo } = organizarGruposDoCanvas([{ id: 1 }, { id: 2 }], [
    { id: 7, notaIds: [1], livros: [] },
    { id: 8, notaIds: [1], livros: [] },
  ]);
  assert.deepEqual(notasSemGrupo.map((nota) => nota.id), [2]);
});
