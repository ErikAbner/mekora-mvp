/* Regras puras do centro de atividade.
 *
 * Ficam fora do componente para que conversão, tradução, envio e preparo
 * sejam provados sem depender do navegador. O React continua responsável por
 * persistência, atualização e apresentação; este arquivo decide somente o que
 * cada resposta significa e como o conjunto deve ser resumido. */

export const RESULTADOS_FINAIS = new Set(["sucesso", "erro", "interrompido"]);

export function resultadoDaAtividade(item, situacao) {
  const bruto = situacao?.bruto ?? {};
  const falhou = (valor) => valor === "failed" || valor === "error" || valor === "interrupted";

  if (item.tipo === "conversao") {
    if (falhou(bruto.conversion_status)) return "erro";
    if (bruto.conversion_status === "done") return "sucesso";
    if (bruto.conversion_status === "not_started" && situacao?.estado === "fila") return "interrompido";
  }
  if (item.tipo === "traducao") {
    if (falhou(bruto.translation_status)) return "erro";
    if (bruto.translation_status === "done") return "sucesso";
  }
  if (item.tipo === "envio") {
    if (falhou(bruto.send_status)) return "erro";
    if (bruto.send_status === "sent") return "sucesso";
  }
  if (item.tipo === "analise") {
    if (situacao?.estado === "erro") return "erro";
    if (bruto.status && bruto.status !== "uploaded" && bruto.status !== "analyzing") return "sucesso";
  }
  if (item.tipo === "preparo") {
    if (situacao?.estado === "erro") return "erro";
    if (situacao?.estado === "pronto") return "sucesso";
  }
  return null;
}

export function resumirAtividades(itens, semConexao = false) {
  const ativos = itens.filter((item) => !RESULTADOS_FINAIS.has(item.resultado)).length;
  const sucessos = itens.filter((item) => item.resultado === "sucesso").length;
  const erros = itens.filter((item) => item.resultado === "erro").length;
  const interrompidos = itens.filter((item) => item.resultado === "interrompido").length;
  const terminou = ativos === 0;
  const ativoContavel = itens.find(
    (item) => !RESULTADOS_FINAIS.has(item.resultado) && typeof item.progresso === "number",
  );
  const percentual = ativoContavel?.progresso ?? null;
  const titulo = ativos
    ? `${ativos} ${ativos === 1 ? "arquivo em andamento" : "arquivos em andamento"}`
    : erros
      ? `${erros} ${erros === 1 ? "arquivo precisa" : "arquivos precisam"} de atenção`
      : `${sucessos} ${sucessos === 1 ? "arquivo concluído" : "arquivos concluídos"}`;
  const detalhes = [
    sucessos ? `${sucessos} ${sucessos === 1 ? "concluído" : "concluídos"}` : null,
    erros ? `${erros} com erro` : null,
    interrompidos ? `${interrompidos} ${interrompidos === 1 ? "interrompido" : "interrompidos"}` : null,
    percentual != null ? `${percentual}% no arquivo atual` : null,
    semConexao ? "sem conexão" : null,
  ].filter(Boolean).join(" · ");

  return { ativos, sucessos, erros, interrompidos, terminou, percentual, titulo, detalhes };
}
