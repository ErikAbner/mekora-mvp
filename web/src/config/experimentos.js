/* Pontes temporárias entre uma interface vigente e sua substituta.
 *
 * `?ui=anterior` e `?ui=nova` persistem o modo neste navegador. `?ui=padrao`
 * remove o desvio. Isso permite voltar sem trocar banco, storage ou instalação;
 * a flag individual continua decidindo o padrão entregue pelo build. */
const CHAVE = "mekora:modo-interface";

const PADROES = {
  leitura_controles_v2: import.meta.env.VITE_MEKORA_UI_LEITURA_CONTROLES_V2 !== "0",
  detalhes_livro_v2: import.meta.env.VITE_MEKORA_UI_DETALHES_LIVRO_V2 !== "0",
  estudos_hierarquia_v2: import.meta.env.VITE_MEKORA_UI_ESTUDOS_HIERARQUIA_V2 !== "0",
  estante_progresso_v3: import.meta.env.VITE_MEKORA_UI_ESTANTE_PROGRESSO_V3 !== "0",
  atividade_painel_v3: import.meta.env.VITE_MEKORA_UI_ATIVIDADE_PAINEL_V3 !== "0",
  detalhes_percurso_v3: import.meta.env.VITE_MEKORA_UI_DETALHES_PERCURSO_V3 !== "0",
  notas_hierarquia_v3: import.meta.env.VITE_MEKORA_UI_NOTAS_HIERARQUIA_V3 !== "0",
  canvas_grupos_v3: import.meta.env.VITE_MEKORA_UI_CANVAS_GRUPOS_V3 !== "0",
  qualidade_revisao_v3: import.meta.env.VITE_MEKORA_UI_QUALIDADE_REVISAO_V3 !== "0",
};

function modoDoNavegador() {
  if (typeof window === "undefined") return null;
  const pedido = new URLSearchParams(window.location.search).get("ui");
  try {
    if (pedido === "anterior" || pedido === "nova") localStorage.setItem(CHAVE, pedido);
    if (pedido === "padrao") localStorage.removeItem(CHAVE);
    return pedido === "padrao" ? null : (pedido === "anterior" || pedido === "nova" ? pedido : localStorage.getItem(CHAVE));
  } catch {
    return pedido === "anterior" || pedido === "nova" ? pedido : null;
  }
}

export function experimentoAtivo(id) {
  const modo = modoDoNavegador();
  if (modo === "anterior") return false;
  if (modo === "nova") return true;
  return Boolean(PADROES[id]);
}
