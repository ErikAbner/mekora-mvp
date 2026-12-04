/** Preserva, na tela de Estudos, a decisão espacial feita no Canvas.
 *
 * Só entram notas ainda disponíveis para formar um estudo. IDs antigos ou de
 * outra conta são ignorados, grupos vazios somem e livros continuam dando
 * identidade ao grupo mesmo quando não há nota elegível. */
export function organizarGruposDoCanvas(notasSoltas, gruposCanvas) {
  const porId = new Map(notasSoltas.map((nota) => [nota.id, nota]));
  const grupos = gruposCanvas
    .map((grupo) => ({
      ...grupo,
      notas: (grupo.notaIds ?? []).map((id) => porId.get(id)).filter(Boolean),
    }))
    .filter((grupo) => grupo.notas.length || (grupo.livros ?? []).length);

  const agrupadas = new Set(grupos.flatMap((grupo) => grupo.notas.map((nota) => nota.id)));
  return {
    grupos,
    notasSemGrupo: notasSoltas.filter((nota) => !agrupadas.has(nota.id)),
  };
}
