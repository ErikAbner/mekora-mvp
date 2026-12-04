export const CONTEXTO_DA_BUSCA = 60;

/** Procura em todos os capítulos, sem depender da janela atualmente montada.
 * O carregador é injetado para que a regra seja testável sem um EPUB real. */
export async function buscarEmLivro({
  capitulos,
  termo,
  carregarCapitulo,
  aoProgresso,
  aoResultados,
  contexto = CONTEXTO_DA_BUSCA,
}) {
  const alvo = termo.trim().toLowerCase();
  if (alvo.length < 2) return [];

  const encontrados = [];
  for (let capitulo = 0; capitulo < capitulos; capitulo += 1) {
    aoProgresso?.({ feito: capitulo, total: capitulos });
    const blocos = await carregarCapitulo(capitulo);
    if (!blocos) continue;

    for (const bloco of blocos) {
      const texto = bloco.texto ?? "";
      const normalizado = texto.toLowerCase();
      let onde = normalizado.indexOf(alvo);
      while (onde !== -1) {
        encontrados.push({
          capitulo,
          de: onde,
          antes: texto.slice(Math.max(0, onde - contexto), onde),
          achado: texto.slice(onde, onde + alvo.length),
          depois: texto.slice(onde + alvo.length, onde + alvo.length + contexto),
        });
        onde = normalizado.indexOf(alvo, onde + alvo.length);
      }
    }
    aoResultados?.([...encontrados]);
  }
  return encontrados;
}
