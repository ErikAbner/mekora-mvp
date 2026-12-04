import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Cabecalho } from "../componentes/Cabecalho.jsx";
import { Botao } from "../componentes/Botao.jsx";
import { TrazerDoKindle } from "../componentes/TrazerDoKindle.jsx";
import { CapaDeReserva } from "../componentes/CapaDeReserva.jsx";
import { Icone } from "../componentes/Icone.jsx";
import { Campo } from "../componentes/Campo.jsx";
import { achatar } from "../../../contrato/texto.js";
import { useEstreito } from "../estreito.js";
import "./notas.css";
import { experimentoAtivo } from "../config/experimentos.js";

/* Todas as notas, num lugar só.
 *
 * Elas já existiam em três lugares — dentro do livro, no Canvas, dentro de um
 * estudo — e em nenhum deles dava para ver o conjunto. Uma nota que se lembra
 * de ter escrito e não se lembra em qual livro era inencontrável.
 *
 * OS RECORTES SÃO OS QUE TÊM DADO POR TRÁS.
 * O protótipo desenha seis: Todas, De livros, Soltas, Para revisar, Ideias e
 * Por pergunta. Três deles dependiam de um marcador que não existia no modelo, e
 * um recorte que não filtra é um botão que responde ao clique com nada.
 *
 * "PARA REVISAR" ENTROU EM 03/09, com a marca que faltava — e ela é derivada:
 * a nota sai da lista quando é editada depois de marcada. Ver `revisar_desde`.
 * "Ideias" continua fora: separar ideia de nota ainda não tem o que marcar.
 *
 * DOIS EIXOS, E ELES NÃO SE MISTURAM
 * ==================================
 * ORIGEM   Do livro · Do Kindle · Escritas aqui — exclusivos entre si, porque
 *          uma nota vem de um lugar só.
 * ESTADO   Sem ligação · Para revisar — outro eixo. Uma nota pode ser "Do livro"
 *          E "Sem ligação" ao mesmo tempo.
 *
 * A SELEÇÃO É ÚNICA, um recorte por vez, e isso não é limitação: é o precedente
 * da Estante, e evita a pergunta que dois eixos combináveis criam — "clicar nos
 * dois soma ou troca?". Quem quiser o cruzamento tem a busca.
 *
 * "SOLTAS" VIROU "ESCRITAS AQUI". "Solta" nomeia a nota pelo que ela NÃO tem, e
 * uma nota escrita no Canvas não é deficiente: é um pensamento que não veio de
 * livro. Os dois nomes de origem passaram a ser positivos e paralelos, e
 * "escrita aqui" é palavra que o produto já falava, no rodapé do cartão.
 */

/* A NOTA ESTÁ PARA REVISAR quando foi marcada e NÃO foi editada depois.
 *
 * O critério mora aqui e no servidor pela mesma conta — as duas datas —, e não
 * num campo `para_revisar` que alguém teria de manter. Corrigir uma vírgula
 * limpa a marca, e isso é aceito: a alternativa é o campo que envelhece, e
 * marcar de novo é a correção. */
export const paraRevisar = (n) =>
  Boolean(n.revisar_desde) && !(n.atualizada_em > n.revisar_desde);

const RECORTES = [
  { id: "todas", rotulo: "Todas", cabe: () => true },
  { id: "livros", rotulo: "Do livro", cabe: (n) => n.fonte === "leitura" || !!n.job_id },
  { id: "kindle", rotulo: "Do Kindle", cabe: (n) => n.fonte === "kindle" },
  { id: "escritas-aqui", rotulo: "Escritas aqui", cabe: (n) => n.fonte === "solta" },
  { id: "sem-ligacao", rotulo: "Sem ligação", cabe: (n) => !n.ligadas },
  { id: "revisar", rotulo: "Para revisar", cabe: paraRevisar },
  { id: "escritas", rotulo: "Com comentário", cabe: (n) => !!n.comentario },
];

function ondeVeio(n) {
  /* A ORIGEM REMOVIDA VEM PRIMEIRO: "de lugar nenhum" e "de um lugar que não
     existe mais" são coisas diferentes, e a `DEC-0021 §15` manda dizer qual. */
  if (n.origem_removida_em) return `${n.origem || "um livro"} · removido da estante`;
  if (n.fonte === "solta") return "escrita no Canvas";
  if (n.fonte === "kindle") return n.origem ? `Kindle · ${n.origem}` : "do Kindle";
  return n.origem || n.livro_titulo || "de um livro seu";
}

export function Notas({
  notas = [], carregando, total = 0, contagens = {}, temMais = false,
  aoConsultar, aoCarregarMais, aoApagar, aoImportar,
}) {
  const hierarquiaV3 = experimentoAtivo("notas_hierarquia_v3");
  const estreito = useEstreito();
  const loteDeGrupos = estreito ? 8 : 12;
  const loteDeNotas = estreito ? 4 : 8;
  const loteDaLista = estreito ? 24 : 40;
  const [recorte, setRecorte] = useState("todas");
  const [porLivro, setPorLivro] = useState(true);
  const [procura, setProcura] = useState("");
  const [limiteGrupos, setLimiteGrupos] = useState(loteDeGrupos);
  const [limites, setLimites] = useState({});

  const regra = RECORTES.find((r) => r.id === recorte) ?? RECORTES[0];
  const alvo = achatar(procura.trim());
  const mostradas = useMemo(() => notas.filter((n) =>
    regra.cabe(n)
    && (!alvo || achatar(`${n.trecho ?? ""} ${n.comentario ?? ""} ${ondeVeio(n)}`).includes(alvo)),
  ), [notas, regra, alvo]);

  /* AGRUPAR POR ORIGEM é o arranjo que a nota pede: ela pertence a um livro, e
   * ler quinze notas seguidas de livros diferentes é ler quinze assuntos
   * embaralhados. A lista corrida continua disponível — quem procura uma nota
   * específica não quer navegar por livro. */
  const grupos = useMemo(() => {
    if (!porLivro) return [["", mostradas]];
    const mapa = new Map();
    for (const n of mostradas) {
      const chave = ondeVeio(n);
      if (!mapa.has(chave)) mapa.set(chave, []);
      mapa.get(chave).push(n);
    }
    return [...mapa.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [mostradas, porLivro]);
  const gruposNaPagina = grupos.slice(0, porLivro ? limiteGrupos : 1);

  useEffect(() => {
    setLimiteGrupos(loteDeGrupos);
    setLimites({});
  }, [recorte, porLivro, procura, loteDeGrupos]);

  useEffect(() => {
    if (!aoConsultar) return undefined;
    const espera = window.setTimeout(() => aoConsultar(recorte, procura), procura ? 250 : 0);
    return () => window.clearTimeout(espera);
    /* `aoConsultar` carrega o cursor seguinte e, por isso, muda depois da
       resposta. A consulta pertence ao recorte e ao texto — não à identidade
       momentânea da função que os transporta. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorte, procura]);

  return (
    <div className="mesa">
      <Cabecalho lugar="notas" />

      <section className={`notas-lugar${hierarquiaV3 ? " notas-lugar--v3" : ""}`}>
        <header className="notas-topo">
          <div>
            <h1>Notas</h1>
            <p className="notas-sobre">
              Tudo que você marcou lendo, trouxe do Kindle ou escreveu solto.
            </p>
          </div>
          <div className="notas-acoes">
            {/* A importação do Kindle mora aqui, e não na estante: o botão que
                eu tinha posto lá não existe no 895:7315. */}
            <TrazerDoKindle aoTrazer={async (arquivo) => {
              const resultado = await aoImportar(arquivo);
              await aoConsultar?.(recorte, procura);
              return resultado;
            }} />
            <Botao
              tom="secundaria"
              aria-pressed={porLivro ? "true" : "false"}
              onClick={() => setPorLivro((v) => !v)}
            >
              {porLivro ? "Ver em lista" : "Agrupar por origem"}
            </Botao>
          </div>
        </header>

        <nav className="notas-recortes" aria-label="Recortes das notas">
          {RECORTES.map((r) => {
            const quantas = contagens[r.id] ?? notas.filter(r.cabe).length;
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={r.id === recorte ? "true" : "false"}
                onClick={() => setRecorte(r.id)}
                disabled={quantas === 0 && r.id !== "todas"}
                title={quantas === 0 && r.id !== "todas" ? `Nenhuma nota em ${r.rotulo.toLowerCase()}` : null}
              >
                {r.rotulo} <span className="dado">{quantas}</span>
              </button>
            );
          })}
        </nav>

        {((contagens.todas ?? total) > 12 || procura) && (
          <Campo
            tipo="search"
            rotulo="Buscar nas notas"
            rotuloOculto
            placeholder="Buscar em trechos, comentários e origens"
            value={procura}
            onChange={(e) => setProcura(e.target.value)}
          />
        )}

        {carregando && <p className="notas-vazio">Buscando…</p>}

        {!carregando && !notas.length && !procura && (
          <p className="notas-vazio">
            Nenhuma nota ainda. Marque um trecho enquanto lê, traga o
            <strong> My Clippings.txt</strong> do seu Kindle pela estante, ou
            escreva uma solta no Canvas.
          </p>
        )}

        {!carregando && !notas.length && procura && (
          <p className="notas-vazio">
            Nenhuma nota combina com “{procura}”. Limpe a busca para ver todas.
          </p>
        )}

        {!carregando && notas.length > 0 && !mostradas.length && (
          <p className="notas-vazio">Nenhuma nota neste recorte.</p>
        )}

        <div className="notas-grupos" data-clarity-mask="true">
          {gruposNaPagina.map(([origem, doGrupo]) => {
            const chaveDoGrupo = origem || "todas";
            const limite = limites[chaveDoGrupo] ?? (porLivro ? loteDeNotas : loteDaLista);
            const notasNaPagina = doGrupo.slice(0, limite);
            return (
            <section key={origem || "todas"} className={`notas-grupo${origem ? "" : " notas-grupo-lista"}`}>
              {origem && (
                <header className="notas-grupo-topo">
                  <div className="notas-grupo-capa">
                    {doGrupo[0]?.job_id ? (
                      doGrupo[0]?.cover_url
                        ? <img src={doGrupo[0].cover_url} alt="" aria-hidden="true" />
                        : <CapaDeReserva titulo={doGrupo[0]?.livro_titulo || doGrupo[0]?.origem || origem} autor={doGrupo[0]?.livro_autor} chave={doGrupo[0]?.job_id} />
                    ) : (
                      <Icone src="/icones/icone-caderno.svg" />
                    )}
                  </div>
                  <div>
                    <p>{doGrupo[0]?.fonte === "kindle" ? "Importadas do Kindle" : doGrupo[0]?.job_id ? "De um livro" : "Escritas no Mekora"}</p>
                    <h2>{origem}</h2>
                    <span className="notas-grupo-conta"><span className="dado">{doGrupo.length}</span> {doGrupo.length === 1 ? "nota" : "notas"}</span>
                  </div>
                </header>
              )}
              <ul>
                {notasNaPagina.map((n, indice) => (
                  <li key={n.id}>
                    {hierarquiaV3 && <span className="nota-sequencia" aria-hidden="true">{String(indice + 1).padStart(2, "0")}</span>}
                    {/* O CHÃO marca o conteúdo — a nota é o que a pessoa marcou.
                        O comentário dela vem depois, com filete, porque é fala
                        sobre a fala. É a mesma regra da leitura. */}
                    {/* O TRECHO LEVA À NOTA. A lista mostra o que foi marcado;
                        a tela dela mostra o resto — estudos, ligadas, e de onde
                        veio. */}
                    <Link to={`/nota/${n.id}`} className="nota-link">
                      {n.trecho
                        ? <blockquote className="trecho-citado" data-cor={n.cor}>{n.trecho}</blockquote>
                        : <p className="nota-sem-trecho">Nota escrita no Mekora</p>}
                    </Link>
                    {n.comentario && <p className="nota-escrita">{n.comentario}</p>}
                    <div className="nota-pe">
                      {!porLivro && <span className="nota-origem">{ondeVeio(n)}</span>}
                      {n.job_id && <Link to={`/leitura/${n.job_id}`}>Abrir no livro</Link>}
                      {aoApagar && (
                        <button type="button" onClick={async () => {
                          await aoApagar(n);
                          await aoConsultar?.(recorte, procura);
                        }}>Apagar</button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {notasNaPagina.length < doGrupo.length && (
                <div className="notas-grupo-mais">
                  <p>
                    Mostrando <span className="dado">{notasNaPagina.length}</span> de <span className="dado">{doGrupo.length}</span> notas desta origem.
                  </p>
                  <Botao
                    tom="secundaria"
                    onClick={() => setLimites((atuais) => ({ ...atuais, [chaveDoGrupo]: limite + (porLivro ? loteDeNotas : loteDaLista) }))}
                  >
                    Mostrar mais notas
                  </Botao>
                </div>
              )}
            </section>
          ); })}
          {porLivro && gruposNaPagina.length < grupos.length && (
            <div className="notas-mais-origens">
              <p>
                Mostrando <span className="dado">{gruposNaPagina.length}</span> de <span className="dado">{grupos.length}</span> origens.
              </p>
              <Botao tom="secundaria" onClick={() => setLimiteGrupos((n) => n + loteDeGrupos)}>
                Mostrar mais origens
              </Botao>
            </div>
          )}
          {temMais && (
            <div className="notas-mais-origens">
              <p>
                Mostrando <span className="dado">{notas.length}</span> de <span className="dado">{total}</span> notas encontradas.
              </p>
              <Botao tom="secundaria" disabled={carregando} onClick={aoCarregarMais}>
                {carregando ? "Buscando…" : "Carregar mais notas"}
              </Botao>
            </div>
          )}
        </div>
      </section>
    
    </div>
  );
}
