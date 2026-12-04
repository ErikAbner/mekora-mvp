/* Mesa — cheia. O meio da jornada: o arquivo em preparo.
 *
 * Vem do nó 895:9348. Os desvios estão em DESVIOS.md; o maior deles é que as
 * três cores de estado do desenho FALHAM AA e as três do sistema passam, então
 * a substituição aqui não é coerência, é conserto.
 *
 * A contagem por estado é DERIVADA da lista, nunca mantida à mão. Campo de
 * status que alguém precisa atualizar é a primeira coisa que fica desatualizada,
 * e aí o filtro mente com a culpa do usuário.
 *
 * O número de progresso sai do modelo, não da mão — e é lido em `Dado/Medida`,
 * a monoespaçada, porque num contador o dígito não pode mudar de largura ao
 * trocar, senão o número treme enquanto conta.
 */
import { Cabecalho } from "../componentes/Cabecalho.jsx";
import { Soltar } from "../componentes/Soltar.jsx";
import { Icone } from "../componentes/Icone.jsx";
import { Link } from "react-router-dom";
import { Botao } from "../componentes/Botao.jsx";
import { Campo } from "../componentes/Campo.jsx";
import { CapaDeReserva } from "../componentes/CapaDeReserva.jsx";
import { erroParaPessoa } from "../mensagem-de-erro.js";
import { apagarPreset, atualizarPreset, criarPreset, duplicarPreset, listarPresets } from "../../../contrato/api.js";
import "./mesa-cheia.css";
/* A PROMESSA E A ÁREA DE SOLTAR SÃO AS MESMAS DAS DUAS TELAS, e o CSS delas mora
 * no arquivo da mesa vazia. Importar aqui é o que torna a dependência explícita:
 * o pacote junta tudo num arquivo só, então funcionaria em silêncio — até o dia
 * em que a mesa vazia deixasse de existir e esta tela perdesse o estilo sem que
 * ninguém tivesse tocado nela. Copiar as regras não é opção: `scripts/classes.mjs`
 * recusa uma classe definida em dois arquivos, e com razão. */
import "./mesa-vazia.css";

const iconeEstante = "/icones/icone-estante.svg";
const iconeRefazer = "/icones/icone-refazer.svg";

/* Os quatro estados vêm do contrato, não daqui. Se esta lista divergir da de
 * `contrato/estado.js`, a tela passa a mostrar rótulo para um estado que não
 * existe — ou a esconder um que existe. */
import { useCallback, useEffect, useRef, useState } from "react";
import { ESTADOS as DO_CONTRATO } from "../../../contrato/estado.js";

/* Movimento continuo da faixa:
 *
 *   dedo acompanha -> solta com embalo -> desacelera ate repousar
 *
 * Os valores ficam nomeados para a sensacao poder ser afinada sem esconder a
 * coreografia em numeros espalhados. Nao ha snap: parar entre capas e valido. */
const MOVIMENTO_DA_FAIXA = {
  filtroDaVelocidade: 0.24,
  projecaoMs: 190,
  rigidez: 170,
  amortecimento: 26,
  distanciaDeParada: 0.35,
  velocidadeDeParada: 4,
  passoDoTeclado: 312,
};

/* O RÓTULO DO GRUPO PRECISA COBRIR MAIS DE UMA ETAPA.
 *
 * O desenho chamava todo trabalho ativo de "Enviando", mas a fila real também
 * analisa, traduz e converte. Na prática isto produzia a contradição visível
 * "Agora: convertendo" ao lado de "Enviando". O grupo usa "Em andamento" e o
 * cartão nomeia a etapa exata; assim resumo e detalhe não disputam a verdade. */
/* A ORDEM É A DO NÓ 895:9348 — em andamento, na fila, pronto, com erro —, e não a
 * ordem em que o contrato lista os estados. Ela segue o caminho do arquivo pela
 * tela: primeiro o que está acontecendo agora, depois o que espera, depois os
 * dois fins. `Object.keys` de um literal preserva a ordem de escrita, então é
 * aqui que ela se decide. */
const ESTADOS = {
  /* "PRECISA DE VOCÊ" VEM PRIMEIRO, e não por ordem alfabética: é o único
     estado em que a fila parou de andar e não volta a andar sozinha. Um arquivo
     esperando senha no meio de trinta é o que a pessoa precisa ver antes de
     tudo. */
  precisa: { rotulo: "Precisa de você", classe: "precisa" },
  trabalhando: { rotulo: "Em andamento", classe: "enviando" },
  fila: { rotulo: "Na fila", classe: "fila" },
  pronto: { rotulo: "Pronto", classe: "pronto" },
  erro: { rotulo: "Com erro", classe: "erro" },
};

/* Falha alto e cedo, e não na tela do usuário. */
for (const e of DO_CONTRATO) {
  if (!ESTADOS[e]) throw new Error(`o contrato conhece o estado "${e}" e esta tela não`);
}

function contar(arquivos) {
  // Derivado, sempre. A contagem não pode divergir da lista porque ela É a lista.
  //
  // A ORDEM VEM DE `ESTADOS`, e não de `DO_CONTRATO`: o contrato lista os
  // estados que existem, e não a ordem em que a tela os mostra. Os dois papéis
  // moravam na mesma lista, e por isso os recortes apareciam fora da ordem do
  // desenho. O laço acima continua garantindo que nenhum estado do contrato
  // fique de fora daqui.
  const c = Object.fromEntries(Object.keys(ESTADOS).map((e) => [e, 0]));
  for (const a of arquivos) if (c[a.estado] !== undefined) c[a.estado] += 1;
  return c;
}

/* O QUE CADA BLOQUEIO PEDE, em português e com o que fazer junto. O backend
 * guarda o NOME do motivo — hoje só `senha` —, e a tradução mora aqui: uma
 * chave nova aparece como texto genérico, e não como tela em branco. */
const BLOQUEIOS = {
  senha: {
    titulo: "O PDF pede senha",
    diz: "Sem ela não consigo abrir as páginas, e ele fica parado.",
    acao: "Informar senha",
  },
};

const ROTULOS_DE_ETAPA = {
  analisando: "Analisando",
  convertendo: "Convertendo",
  traduzindo: "Traduzindo",
  exportando: "Exportando",
  "enviando ao Kindle": "Enviando ao Kindle",
};

function tempoDecorrido(comeco, agora) {
  const inicio = Date.parse(comeco || "");
  if (!Number.isFinite(inicio)) return null;
  const segundos = Math.max(0, Math.floor((agora - inicio) / 1000));
  const minutos = Math.floor(segundos / 60);
  const resto = String(segundos % 60).padStart(2, "0");
  return `${String(minutos).padStart(2, "0")}:${resto}`;
}

function ProgressoDoArquivo({ nome, progresso, andamento }) {
  const [agora, setAgora] = useState(Date.now());
  const contavel = typeof progresso === "number";

  useEffect(() => {
    if (contavel || !andamento?.comeco) return undefined;
    const timer = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [andamento?.comeco, contavel]);

  const tempo = tempoDecorrido(andamento?.comeco, agora);
  return (
    <div className="arquivo-andamento">
      <div
        className={`barra${contavel ? "" : " indeterminada"}`}
        role="progressbar"
        aria-valuenow={contavel ? progresso : undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={contavel ? `${nome}: ${progresso}%` : `${nome}: conversão em andamento, sem estimativa`}
      >
        <div className="barra-feita" style={contavel ? { inlineSize: `${progresso}%` } : undefined} />
      </div>
      <p className="arquivo-andamento-medida">
        <span>{contavel ? `${progresso}% concluído` : andamento?.recado || "Atividade detectada · sem estimativa"}</span>
        {tempo && <span><span className="dado">{tempo}</span> decorridos</span>}
      </p>
    </div>
  );
}

function Arquivo({ nome, estado, feito, total, progresso, andamento, detalhe, etapa, motivo, digitalizado, preparo }) {
  const e = ESTADOS[estado];
  /* O motivo vem do backend e É mostrado. O contrato o preserva justamente para
   * isto — uma linha que diz "Com erro" e cala o porquê faz o usuário abrir um
   * chamado que ninguém consegue responder. */
  const explicacao = estado === "erro" ? erroParaPessoa(motivo || detalhe) : motivo || detalhe;
  const proximo = {
    precisa: "Aguardando uma decisão sua",
    trabalhando: etapa ? `Agora: ${etapa}` : "Preparando para leitura",
    fila: "Aguardando os arquivos anteriores",
    pronto: "Disponível na Estante",
    erro: "Precisa de atenção",
  }[estado];
  return (
    <li className={`arquivo ${e.classe}`} data-estado={estado}>
      <div className="arquivo-sinal" aria-hidden="true" />
      <div className="arquivo-corpo">
        <div className="arquivo-topo">
          <div className="arquivo-identidade">
            <span className="arquivo-nome">{nome}</span>
            <span className="arquivo-proximo">{proximo}</span>
          </div>
        {/* O estado é COR e PALAVRA. A cor já estava certa — as três do sistema
            passam AA —, mas quem não vê a cor precisa da palavra, e ela está
            aqui em texto desde sempre. O que faltava era o anúncio quando ela
            MUDA, e isso vive no resumo acima: anunciar cada linha faria um lote
            de dez arquivos falar dez vezes por transição. */}
          <span className="arquivo-estado">
            {estado === "trabalhando" ? ROTULOS_DE_ETAPA[etapa] || "Em andamento" : e.rotulo}
          </span>
        </div>

      {estado === "trabalhando" && (
        <ProgressoDoArquivo nome={nome} progresso={progresso} andamento={andamento} />
      )}

      {/* O ARQUIVO ANALISADO ESPERA POR UMA DECISÃO, e a tela oferece o lugar
          onde ela é tomada. Sem isto, ele ficaria parado em "na fila" para
          sempre, sem dizer o que falta. */}
        <div className="arquivo-rodape">
          <p className="arquivo-detalhe">
            {feito != null && total != null && (
              <span className="dado">
                {feito} MB de {total} MB
              </span>
            )}
        {/* A etapa diz ONDE parou; o motivo diz o quê. Os dois juntos são o que
            transforma "falhou" em algo que dá para resolver. */}
            {estado === "erro" && etapa && <span className="detalhe-texto">Parou em: {etapa}.</span>}
            {explicacao && (
          /* `role="alert"` só no ERRO. Ele interrompe o que o leitor de tela
             estiver dizendo, e isso é certo para uma falha e errado para um
             detalhe: usar em tudo faria a tela gritar a cada MB carregado, e
             quem ouve isso desliga o leitor — perdendo também os avisos que
             importam. */
              <span className="detalhe-texto" role={estado === "erro" ? "alert" : undefined}>
                {explicacao}
              </span>
            )}
            {digitalizado && <span className="detalhe-texto">Documento digitalizado.</span>}
          </p>

          {preparo && (
            <p className="arquivo-preparo">
              <Link to={`/preparo/${preparo}`}>Ver o que encontrei</Link>
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

/* HÁ QUANTO TEMPO, EM PALAVRAS. O nó 895:9981 escreve "Agora há pouco" ao lado
 * de "Ficaram prontos", e escrever isso fixo seria mentira no dia seguinte. */
function quandoFoi(iso) {
  if (!iso) return null;
  const t = Date.parse(iso.endsWith("Z") || iso.includes("+") ? iso : `${iso}Z`);
  if (!Number.isFinite(t)) return null;
  const min = Math.floor((Date.now() - t) / 60000);
  if (min < 0) return "Agora há pouco";
  if (min < 10) return "Agora há pouco";
  if (min < 60) return `Há ${min} minutos`;
  const h = Math.floor(min / 60);
  if (h < 24) return h === 1 ? "Há uma hora" : `Há ${h} horas`;
  const d = Math.floor(h / 24);
  if (d === 1) return "Ontem";
  if (d < 30) return `Há ${d} dias`;
  return null;
}

/* "PRECISA DE VOCÊ" — a seção do nó 895:9348, e o item que faltava dela.
 *
 * O desenho a põe entre a fila e as capas: os arquivos que pararam esperando
 * uma decisão. Ela não existia porque o ESTADO não existia — um PDF com senha
 * era tratado como PDF quebrado, e a pessoa recebia "OCR falhou" para um
 * arquivo que só precisava de uma senha.
 *
 * A SENHA É `type="password"` E NÃO É GUARDADA. Ela vai uma vez para o
 * servidor, que abre o arquivo, regrava sem proteção e esquece — e aqui o
 * estado do campo morre com o componente.
 */
function PrecisaDeVoce({ arquivos, livrosSemCapa, aoDestravar }) {
  const [senhas, setSenhas] = useState({});
  const [tentando, setTentando] = useState(null);
  const [erros, setErros] = useState({});
  const [limite, setLimite] = useState(6);
  const espacoParaArquivos = Math.max(0, limite - livrosSemCapa.length);
  const arquivosVisiveis = arquivos.slice(0, espacoParaArquivos);
  const total = livrosSemCapa.length + arquivos.length;
  const visiveis = livrosSemCapa.length + arquivosVisiveis.length;

  if (!arquivos.length && !livrosSemCapa.length) return null;

  return (
    <section className="precisa-de-voce">
      <div className="precisa-de-voce-caixa">
        <header className="precisa-de-voce-cabecalho">
          <h2>Precisa de você</h2>
          <img className="precisa-de-voce-ilustracao" src="/icones/ilustracao-precisa-de-voce.svg" alt="" aria-hidden="true" />
        </header>

        <ul className="precisa-de-voce-lista">
          {livrosSemCapa.map((l) => (
            <li key={`capa-${l.chave ?? l.id}`} className="precisa-de-voce-item">
              <div className="precisa-de-voce-texto">
                <h3>{l.titulo}</h3>
                <p className="precisa-de-voce-motivo">
                  <strong>O arquivo não tem capa.</strong> Montei uma com o título e o autor; vale conferir antes de mandar para o aparelho.
                </p>
                <Link className="botao secundaria" to={`/preparo/${l.chave ?? l.id}`}>Ver capa proposta</Link>
              </div>
              <CapaDeReserva
                className="precisa-de-voce-capa"
                titulo={l.titulo}
                autor={l.autor}
                formato={(l.formato || "epub").toUpperCase()}
                chave={l.chave ?? l.id}
              />
            </li>
          ))}
          {arquivosVisiveis.map((a) => {
            const qual = BLOQUEIOS[a.bloqueio] ?? {
              titulo: "Este arquivo parou",
              diz: "O servidor não disse o motivo com um nome que eu conheça.",
              acao: null,
            };
            return (
              <li key={a.id} className="precisa-de-voce-item">
                <div className="precisa-de-voce-texto">
                  <h3>{a.nome}</h3>
                  <p className="precisa-de-voce-motivo">
                    <strong>{qual.titulo}</strong> {qual.diz}
                  </p>

                {a.bloqueio === "senha" && (
                  <form
                    className="precisa-de-voce-forma"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const senha = senhas[a.id] ?? "";
                      if (!senha) return;
                      setTentando(a.id);
                      setErros((x) => ({ ...x, [a.id]: null }));
                      try {
                        await aoDestravar(a.id, senha);
                        /* O campo é limpo assim que a senha serve: deixá-la ali
                           depois de usada é guardar em tela o que o servidor
                           acabou de esquecer. */
                        setSenhas((x) => ({ ...x, [a.id]: "" }));
                      } catch (err) {
                        setErros((x) => ({ ...x, [a.id]: err.message }));
                      } finally {
                        setTentando(null);
                      }
                    }}
                  >
                    <Campo
                      tipo="password"
                      rotulo={`Senha de ${a.nome}`}
                      rotuloOculto
                      placeholder="A senha do arquivo"
                      autoComplete="off"
                      value={senhas[a.id] ?? ""}
                      erro={erros[a.id] ?? null}
                      onChange={(e) => setSenhas((x) => ({ ...x, [a.id]: e.target.value }))}
                    />
                    {/* `tipo="submit"` PORQUE O PADRÃO DO `Botao` É `button`.
                        Sem isto o clique não envia o formulário — e a tecla
                        Enter no campo de senha, que é como se manda uma senha,
                        também não faz nada. Medido: senha errada não mostrava
                        erro nenhum, porque nada tinha sido enviado. */}
                    <Botao
                      tom="primaria"
                      tipo="submit"
                      porque={!(senhas[a.id] ?? "").length ? "Escreva a senha do arquivo" : tentando === a.id ? "Abrindo…" : null}
                    >
                      {tentando === a.id ? "Abrindo…" : qual.acao}
                    </Botao>
                  </form>
                  )}
                </div>
                <CapaDeReserva className="precisa-de-voce-capa" titulo={a.nome} formato="PDF" chave={a.id} />
              </li>
            );
          })}
        </ul>
        {visiveis < total && (
          <div className="precisa-de-voce-mais">
            <p>
              Mostrando <span className="dado">{visiveis}</span> de <span className="dado">{total}</span> pendências.
            </p>
            <Botao tom="secundaria" onClick={() => setLimite((n) => n + 6)}>
              Mostrar mais pendências
            </Botao>
          </div>
        )}
      </div>
    </section>
  );
}

/* Uma fileira de capas, com o título por baixo. Serve às duas faixas do fim da
 * Mesa — "Ficaram prontos" e "Na estante" —, que no desenho são a mesma coisa
 * com listas diferentes. */
function Faixa({ titulo, quando, livros, verTudo }) {
  const trilho = useRef(null);
  const arrasto = useRef({ ativo: false, moveu: false, x: 0, scroll: 0, ultimoX: 0, ultimoTempo: 0, velocidade: 0 });
  const animacao = useRef({ quadro: 0, alvo: 0, velocidade: 0, ultimoTempo: 0 });

  const pararAnimacao = useCallback(() => {
    if (animacao.current.quadro) cancelAnimationFrame(animacao.current.quadro);
    animacao.current.quadro = 0;
  }, []);

  const moverAte = useCallback((alvo, velocidadeInicial = 0) => {
    const no = trilho.current;
    if (!no) return;
    pararAnimacao();
    const limite = Math.max(0, no.scrollWidth - no.clientWidth);
    const destino = Math.max(0, Math.min(limite, alvo));
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      no.scrollLeft = destino;
      return;
    }

    animacao.current = {
      quadro: 0,
      alvo: destino,
      velocidade: velocidadeInicial * 1000,
      ultimoTempo: performance.now(),
    };

    const quadro = (agora) => {
      const estado = animacao.current;
      const delta = Math.min(0.032, (agora - estado.ultimoTempo) / 1000);
      estado.ultimoTempo = agora;
      const distancia = estado.alvo - no.scrollLeft;
      const aceleracao = distancia * MOVIMENTO_DA_FAIXA.rigidez
        - estado.velocidade * MOVIMENTO_DA_FAIXA.amortecimento;
      estado.velocidade += aceleracao * delta;
      no.scrollLeft += estado.velocidade * delta;

      if (
        Math.abs(distancia) <= MOVIMENTO_DA_FAIXA.distanciaDeParada
        && Math.abs(estado.velocidade) <= MOVIMENTO_DA_FAIXA.velocidadeDeParada
      ) {
        no.scrollLeft = estado.alvo;
        estado.quadro = 0;
        return;
      }
      estado.quadro = requestAnimationFrame(quadro);
    };
    animacao.current.quadro = requestAnimationFrame(quadro);
  }, [pararAnimacao]);

  useEffect(() => pararAnimacao, [pararAnimacao]);
  if (!livros.length) return null;

  const moverComTeclado = (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const passo = e.key === "ArrowRight" ? MOVIMENTO_DA_FAIXA.passoDoTeclado : -MOVIMENTO_DA_FAIXA.passoDoTeclado;
    moverAte((trilho.current?.scrollLeft ?? 0) + passo);
  };

  return (
    <section className="faixa">
      <header className="faixa-topo">
        <h2>{titulo}</h2>
        {quando && <p className="faixa-quando">{quando}</p>}
      </header>
      <ul
        className="faixa-capas"
        ref={trilho}
        tabIndex={0}
        aria-label={`${titulo}: arraste ou use as setas para percorrer`}
        onKeyDown={moverComTeclado}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          pararAnimacao();
          arrasto.current = {
            ativo: true,
            moveu: false,
            x: e.clientX,
            scroll: trilho.current.scrollLeft,
            ultimoX: e.clientX,
            ultimoTempo: performance.now(),
            velocidade: 0,
          };
          trilho.current.setPointerCapture(e.pointerId);
          trilho.current.dataset.arrastando = "true";
        }}
        onPointerMove={(e) => {
          if (!arrasto.current.ativo) return;
          const delta = e.clientX - arrasto.current.x;
          if (Math.abs(delta) > 6) arrasto.current.moveu = true;
          trilho.current.scrollLeft = arrasto.current.scroll - delta;
          const agora = performance.now();
          const tempo = Math.max(1, agora - arrasto.current.ultimoTempo);
          const velocidadeInstantanea = (arrasto.current.ultimoX - e.clientX) / tempo;
          arrasto.current.velocidade += (velocidadeInstantanea - arrasto.current.velocidade)
            * MOVIMENTO_DA_FAIXA.filtroDaVelocidade;
          arrasto.current.ultimoX = e.clientX;
          arrasto.current.ultimoTempo = agora;
        }}
        onPointerUp={(e) => {
          arrasto.current.ativo = false;
          delete trilho.current.dataset.arrastando;
          if (trilho.current?.hasPointerCapture?.(e.pointerId)) {
            trilho.current.releasePointerCapture(e.pointerId);
          }
          const velocidade = performance.now() - arrasto.current.ultimoTempo > 80
            ? 0
            : arrasto.current.velocidade;
          moverAte(
            trilho.current.scrollLeft + velocidade * MOVIMENTO_DA_FAIXA.projecaoMs,
            velocidade,
          );
        }}
        onPointerCancel={() => {
          arrasto.current.ativo = false;
          if (trilho.current) delete trilho.current.dataset.arrastando;
        }}
        onClickCapture={(e) => {
          if (!arrasto.current.moveu) return;
          e.preventDefault();
          e.stopPropagation();
          arrasto.current.moveu = false;
        }}
      >
        {livros.map((l) => (
          <li key={l.chave}>
            <Link to={`${verTudo}/${l.chave}`} draggable={false} onDragStart={(e) => e.preventDefault()}>
              {l.capa ? (
                <img src={l.capa} alt="" draggable={false} />
              ) : (
                <span className="faixa-sem-capa">{l.titulo}</span>
              )}
              <span className="faixa-titulo">{l.titulo}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MesaCheia({ arquivos = [], livros = [], aoVerEstante, aoReceberArquivos, aoRefazerErros, aoPrepararLote, aoDestravar, backend }) {
  const [recorte, setRecorte] = useState("tudo");
  const [limiteArquivos, setLimiteArquivos] = useState(20);
  const [refazendo, setRefazendo] = useState(false);
  const [presets, setPresets] = useState([]);
  const [presetId, setPresetId] = useState("system-doc-read-pt-nllb");
  const [loteEstado, setLoteEstado] = useState("parado");
  const [loteRecado, setLoteRecado] = useState("");
  const [novaReceita, setNovaReceita] = useState({
    name: "", description: "", translation_rule: "different_from_target", translator_engine: "nllb",
    source_language: "auto", target_language: "por",
  });
  const [editandoReceita, setEditandoReceita] = useState(null);
  useEffect(() => {
    let vivo = true;
    listarPresets()
      .then((lista) => { if (vivo) setPresets(lista.filter((p) => p.processing_mode === "document")); })
      .catch(() => { if (vivo) setLoteRecado("Não consegui carregar as receitas agora."); });
    return () => { vivo = false; };
  }, []);
  /* PRIMEIRA VEZ É TER ARQUIVO E NENHUM LIVRO PRONTO — ver a nota na seção
     `promessa`.
     O `livros` NÃO serve como está: ele é o histórico inteiro e inclui o que
     ainda está em preparo (é o R-51). Medido em 05/09 numa conta recém-criada
     com um único arquivo em `analyzed`: `livros.length` valia 1 e a primeira
     vez nunca acontecia. Quem conta aqui é o ESTADO de cada um. */
  const primeiraVez = arquivos.length > 0 && !livros.some((l) => l.estado === "pronto");
  const c = contar(arquivos);
  /* A lista filtrada pelo recorte. `tudo` é o padrão, e é o que o desenho marca. */
  /* "Precisa de você" tem seção e ação próprias mais abaixo. Repeti-lo dentro
     da fila fazia o mesmo arquivo ocupar dois lugares e transformava um bloqueio
     em filtro. */
  const naFila = arquivos.filter((a) => a.estado !== "precisa");
  const visiveis = recorte === "tudo" ? naFila : naFila.filter((a) => a.estado === recorte);
  const arquivosNaPagina = visiveis.slice(0, limiteArquivos);
  const candidatosAoLote = arquivos.filter((a) =>
    Number.isInteger(a.id) && a.estado !== "pronto" && a.estado !== "precisa" && a.etapa !== "analisando",
  );
  useEffect(() => { setLimiteArquivos(20); }, [recorte]);

  /* O CARTÃO "CONTINUE" — nó 895:9981, o primeiro bloco depois da área de
     soltar. É UM livro: o que a pessoa estava lendo. A escolha sai de
     `lidoEm`, que é a data do progresso; sem progresso não há leitura em
     curso, e o cartão não aparece — em vez de escolher o primeiro da lista e
     dizer "Continue" para um livro que ninguém abriu. */
  const lendo = livros
    .filter((l) => l.lidoEm && l.leituraUrl)
    .sort((a, b) => String(b.lidoEm).localeCompare(String(a.lidoEm)));
  const continuar = lendo[0] ?? null;
  const outrosAbertos = Math.max(0, lendo.length - 1);

  /* "Ficaram prontos": os últimos preparados, pela data em que o trabalho mudou
     de estado. "Na estante": os mesmos livros, na ordem em que a estante os
     mostra. As duas faixas do fim do desenho. */
  const prontos = livros
    .filter((l) => l.leituraUrl)
    .slice()
    .sort((a, b) => String(b.mexidoEm ?? "").localeCompare(String(a.mexidoEm ?? "")))
    .slice(0, 6);
  const [sobre, setSobre] = useState(false);

  /* SOLTAR CONTINUA VALENDO COM A MESA CHEIA.
   *
   * A zona de arrastar só existia na mesa vazia, e com um arquivo dentro a tela
   * trocava para esta — sem input, sem botão, sem zona. Quem subiu um arquivo
   * ficava preso: para adicionar o segundo, tinha que recarregar a página.
   *
   * Achado tentando fazer exatamente isso: soltar um arquivo, depois outro. */
  const soltar = (e) => {
    e.preventDefault();
    setSobre(false);
    if (e.dataTransfer?.files?.length) aoReceberArquivos?.(e.dataTransfer.files);
  };

  return (
    <div
      className={`mesa${sobre ? " recebendo" : ""}`} data-clarity-mask="true"
      onDragOver={(e) => { e.preventDefault(); setSobre(true); }}
      onDragLeave={(e) => {
        /* Só apaga o realce quando o ponteiro sai da MESA, e não de um filho:
         * sem esta conferência, passar por cima de qualquer item da lista faz o
         * realce piscar. */
        if (!e.currentTarget.contains(e.relatedTarget)) setSobre(false);
      }}
      onDrop={soltar}
    >
      <Cabecalho lugar="mesa" />

      {/* A PROMESSA E A ÁREA DE SOLTAR, NO TOPO — nó 895:9348.
       *
       * A mesa cheia começava direto na fila, e a única forma de acrescentar um
       * arquivo era o botão "Adicionar mais", no fim de uma lista que pode ter
       * trinta itens. No desenho a área de soltar é a PRIMEIRA coisa da tela,
       * antes da fila, igual à mesa vazia — a mesma área, com a mesma lista de
       * formatos e a mesma frase sobre não precisar de conta.
       *
       * É o mesmo componente das outras duas telas. Uma segunda cópia aqui seria
       * a lista de formatos divergindo em um dos três lugares. */}
      {/* A PRIMEIRA VEZ TEM OUTRO TÍTULO — nó `895:9736`.
          Quem já tem livro na estante lê a promessa: "uma estante para aquilo
          que ainda está em movimento". Quem soltou o primeiro arquivo e ainda
          não tem livro nenhum lê uma instrução — "Comece soltando um arquivo" —,
          porque prometer uma estante a quem ainda não tem uma é descrever um
          lugar que ela não viu.

          O estado é derivado, e não guardado: há arquivo em preparo e nenhum
          livro pronto. A tela já recebe as duas listas. */}
      <section className={`promessa${primeiraVez ? " primeira-vez" : ""}`}>
        {primeiraVez ? (
          <>
            <h1>Comece soltando um arquivo</h1>
            <p className="promessa-diz">
              O Mekora abre, vê o que tem dentro e prepara para leitura. Você
              confirma uma vez.
            </p>
          </>
        ) : (
          <h1>
            Uma estante para aquilo{" "}
            <br />
            que ainda está em movimento.
          </h1>
        )}
      </section>

      {aoReceberArquivos && (
        <section className="entrada">
          <Soltar aoReceberArquivos={aoReceberArquivos} backend={backend} />
        </section>
      )}

      {/* O CARTÃO "CONTINUE" — nós 895:9348, 895:9981 e 966:28476.
          A Mesa terminava na fila, e o desenho a continua: o livro em curso, e
          depois as duas faixas de capas. Sem isso a Mesa é só uma fila de
          espera — e a promessa do topo é "uma estante para aquilo que ainda
          está em movimento".

          ELE VEM ANTES DA FILA, e isto foi conferido contra o NÓ em 04/09.
          O comentário anterior citava só o 895:9981 e o punha DEPOIS — e os
          três nós põem o Continue logo abaixo da área de soltar, com "Em
          preparo" em seguida. Não é conflito entre desenhos: os três
          concordam, e a tela é que estava invertida.

          E a ordem não é arbitrária. Quem chega na Mesa quase sempre volta
          para o que estava lendo; a fila é o que ele já mandou fazer e não
          precisa olhar. O desenho põe primeiro o que se procura. */}
      {continuar && (
        <section className="continue">
          <div className="continue-capa">
            {continuar.capa ? <img src={continuar.capa} alt="" /> : <span>{continuar.titulo}</span>}
          </div>
          <div className="continue-texto">
            <p className="continue-marca">Continue</p>
            <h2>{continuar.titulo}</h2>
            {typeof continuar.fracao === "number" && (
              <p className="continue-onde">
                Você parou em <span className="dado">{Math.round(continuar.fracao * 100)}%</span>.
              </p>
            )}
            {/* O filete marca a citação, e aqui marca o que o livro tem de seu:
                as notas e quem escreveu. O autor só entra quando existe. */}
            <p className="continue-dados">
              {continuar.notas === 1 ? "1 nota neste livro" : `${continuar.notas} notas neste livro`}
              {continuar.autor ? ` · ${continuar.autor}` : ""}
            </p>
            {outrosAbertos > 0 && (
              <p className="continue-outros">
                {outrosAbertos === 1 ? "Mais um aberto" : `Mais ${outrosAbertos} abertos`}
              </p>
            )}
            <div className="continue-acoes">
              <Link to={`/estante/${continuar.chave}`} className="botao primaria">
                Continuar
              </Link>
              <Link to={`/leitura/${continuar.chave}`} className="botao secundaria">
                Voltar à leitura
              </Link>
            </div>
          </div>
        </section>
      )}

      <section className="preparo">
        <div className="preparo-caixa">
          <header className="preparo-topo">
            <h2>Em preparo</h2>
            {/* O RESUMO É QUEM ANUNCIA. Ele já é a contagem derivada da lista,
                então muda exatamente quando algo muda de estado — e é uma frase
                curta, contra a lista inteira relida a cada transição.

                Sem isto, um arquivo ia de "Em andamento" a "Pronto" ou a "Com erro"
                em silêncio total para quem usa leitor de tela, numa tela cujo
                propósito inteiro é mostrar progresso.

                Ele fica invisível: quem enxerga tem os recortes logo abaixo,
                com os mesmos números. Dois textos idênticos lado a lado seriam
                lidos duas vezes por quem usa leitor de tela. */}
            <p className="resumo visualmente-oculto" role="status" aria-live="polite">
              {Object.entries(c).map(([k, n]) => (
                <span key={k} className="contagem">
                  <span className="dado">{n}</span> {ESTADOS[k].rotulo}
                </span>
              ))}
            </p>
          </header>

          {/* OS RECORTES DA MESA — nó 895:9736. As contagens eram uma frase, e
              o desenho as põe como recortes clicáveis, com "N arquivos
              adicionados" marcado por padrão. É a mesma forma da estante e dos
              estudos, e ela vale aqui pelo mesmo motivo: numa fila de trinta,
              "só os que deram erro" é a pergunta que se faz.

              Recorte vazio não é clicável: levar alguém a uma lista em branco é
              pior que dizer antes que não há nada nela. */}
          <nav className="recortes soltos" aria-label="Recortes da mesa">
            {/* "N ARQUIVOS ADICIONADOS" VEM POR ÚLTIMO, e à direita.
                Conferido contra o nó em 04/09: no `895:9523` a faixa é um
                `justify-between` com os recortes de estado à esquerda e o total
                sozinho na outra ponta. Aqui ele era o PRIMEIRO da fila, colado
                nos outros — o que o lê como mais um recorte de estado, e ele
                não é: os outros dividem a fila, ele mostra a fila inteira. */}
            {[...Object.entries(c).filter(([k]) => k !== "precisa").map(([k, n]) => [k, ESTADOS[k].rotulo, n]),
              ["tudo", `${naFila.length} ${naFila.length === 1 ? "arquivo na fila" : "arquivos na fila"}`, naFila.length],
            ].map(([id, rotulo, quantos]) => (
              <button
                key={id}
                type="button"
                /* A CLASSE DO ESTADO VIAJA ATÉ O CHIP. O nó 895:9525–9532 dá a
                   cada recorte uma borda da cor do estado; sem a classe aqui,
                   o CSS não teria como distinguir "Pronto" de "Com erro". */
                className={id === "tudo" ? "recorte-tudo" : `recorte-${ESTADOS[id]?.classe || id}`}
                aria-pressed={id === recorte ? "true" : "false"}
                disabled={quantos === 0 && id !== recorte}
                title={quantos === 0 && id !== recorte ? `Nenhum arquivo em ${String(rotulo).toLowerCase()}` : null}
                onClick={() => setRecorte(id)}
              >
                {/* O NÚMERO ANTES DO RÓTULO — "1 Em andamento", "0 Na fila", como o
                    nó 895:9348 escreve. Estava ao contrário. A ordem importa
                    numa fileira de quatro: o olho corre a coluna dos números,
                    e com eles no fim ele precisa ler o rótulo de cada um para
                    achar onde o número está. */}
                {id === "tudo" ? rotulo : <><span className="dado">{quantos}</span> {rotulo}</>}
              </button>
            ))}
          </nav>

          {aoPrepararLote && candidatosAoLote.length > 0 && (
            <section className="preparo-lote" aria-labelledby="preparo-lote-titulo">
              <div className="preparo-lote-introducao">
                <p className="preparo-lote-marca">Vários arquivos</p>
                <h3 id="preparo-lote-titulo">Preparar todos com uma receita</h3>
                <p>
                  A receita “Leitura em português” traduz o que estiver em inglês, mantém o que já estiver em português e converte tudo para EPUB.
                </p>
              </div>
              <div className="preparo-lote-controles">
                <label htmlFor="receita-do-lote">Receita</label>
                <select id="receita-do-lote" value={presetId} onChange={(e) => setPresetId(e.target.value)}>
                  {presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                </select>
                {presets.find((p) => p.id === presetId) && (
                  <p className="preparo-lote-receita-resumo">{presets.find((p) => p.id === presetId).description || "Receita pessoal sem descrição."}</p>
                )}
                <Botao
                  tom="primaria"
                  disabled={loteEstado === "enviando" || !presetId}
                  porque={loteEstado === "enviando" ? "Organizando a fila…" : null}
                  onClick={async () => {
                    setLoteEstado("enviando");
                    setLoteRecado("");
                    try {
                      const resultado = await aoPrepararLote(candidatosAoLote.map((a) => a.id), presetId);
                      const n = resultado?.succeeded ?? 0;
                      setLoteRecado(`${n} ${n === 1 ? "arquivo entrou" : "arquivos entraram"} no preparo.`);
                      setLoteEstado("feito");
                    } catch (erro) {
                      setLoteRecado(erroParaPessoa(erro?.message));
                      setLoteEstado("erro");
                    }
                  }}
                >
                  {loteEstado === "enviando" ? "Organizando…" : `Preparar ${candidatosAoLote.length} ${candidatosAoLote.length === 1 ? "arquivo" : "arquivos"}`}
                </Botao>
              </div>

              <details className="preparo-lote-nova" open={Boolean(editandoReceita) || undefined}>
                <summary>{editandoReceita ? "Editar receita" : "Criar uma receita pessoal"}</summary>
                <div className="preparo-lote-formulario">
                  <label>Nome<input value={novaReceita.name} onChange={(e) => setNovaReceita((r) => ({ ...r, name: e.target.value }))} /></label>
                  <label>Descrição<input value={novaReceita.description} onChange={(e) => setNovaReceita((r) => ({ ...r, description: e.target.value }))} placeholder="Quando esta receita é útil" /></label>
                  <label>Quando traduzir
                    <select value={novaReceita.translation_rule} onChange={(e) => setNovaReceita((r) => ({ ...r, translation_rule: e.target.value }))}>
                      <option value="english_to_portuguese">Traduzir inglês para português; manter português</option>
                      <option value="different_from_target">Traduzir quando for diferente do idioma final</option>
                      <option value="always">Traduzir sempre</option>
                      <option value="never">Não traduzir</option>
                    </select>
                  </label>
                  {novaReceita.translation_rule === "always" && (
                    <label>De<select value={novaReceita.source_language} onChange={(e) => setNovaReceita((r) => ({ ...r, source_language: e.target.value }))}>
                        <option value="eng">Inglês</option><option value="por">Português</option><option value="spa">Espanhol</option><option value="fra">Francês</option><option value="deu">Alemão</option><option value="ita">Italiano</option><option value="nld">Holandês</option><option value="jpn">Japonês</option><option value="kor">Coreano</option><option value="zho">Chinês</option><option value="ara">Árabe</option><option value="rus">Russo</option>
                    </select></label>
                  )}
                  {novaReceita.translation_rule !== "never" && (
                    <label>Para<select value={novaReceita.target_language} onChange={(e) => setNovaReceita((r) => ({ ...r, target_language: e.target.value }))}>
                        <option value="por">Português</option><option value="eng">Inglês</option><option value="spa">Espanhol</option><option value="fra">Francês</option><option value="deu">Alemão</option><option value="ita">Italiano</option><option value="nld">Holandês</option><option value="jpn">Japonês</option><option value="kor">Coreano</option><option value="zho">Chinês</option><option value="ara">Árabe</option><option value="rus">Russo</option>
                    </select></label>
                  )}
                  {novaReceita.translation_rule !== "never" && (
                    <label>Motor<select value={novaReceita.translator_engine} onChange={(e) => setNovaReceita((r) => ({ ...r, translator_engine: e.target.value }))}>
                      <option value="nllb">NLLB — melhor qualidade</option><option value="argos">Argos — mais leve</option>
                    </select></label>
                  )}
                  <Botao
                    tom="secundaria"
                    porque={!novaReceita.name.trim() ? "Dê um nome à receita" : null}
                    onClick={async () => {
                      try {
                        const dados = {
                          ...novaReceita,
                          processing_mode: "document", comic_mode: false, manga_rtl: false,
                          translation_enabled: novaReceita.translation_rule !== "never",
                          source_language: ["different_from_target", "english_to_portuguese"].includes(novaReceita.translation_rule) ? "auto" : novaReceita.source_language,
                        };
                        const salva = editandoReceita ? await atualizarPreset(editandoReceita, dados) : await criarPreset(dados);
                        setPresets((lista) => editandoReceita ? lista.map((p) => p.id === salva.id ? salva : p) : [...lista, salva]);
                        setPresetId(salva.id);
                        setEditandoReceita(null);
                        setNovaReceita({ name: "", description: "", translation_rule: "different_from_target", translator_engine: "nllb", source_language: "auto", target_language: "por" });
                        setLoteRecado("Receita salva e selecionada.");
                      } catch (erro) {
                        setLoteRecado(erroParaPessoa(erro?.message));
                      }
                    }}
                  >{editandoReceita ? "Guardar alterações" : "Salvar receita"}</Botao>
                </div>
              </details>
              <details className="preparo-lote-nova preparo-lote-gerenciar">
                <summary>Ver e gerenciar receitas</summary>
                <ul>
                  {presets.map((preset) => <li key={preset.id}>
                    <div><strong>{preset.name}</strong><p>{preset.description || "Sem descrição."}</p></div>
                    <div className="preparo-lote-receita-acoes">
                      <button type="button" onClick={() => setPresetId(preset.id)}>Selecionar</button>
                      {preset.is_system ? <button type="button" onClick={async () => { const copia = await duplicarPreset(preset.id); setPresets((l) => [...l, copia]); setPresetId(copia.id); }}>Duplicar para editar</button> : <>
                        <button type="button" onClick={() => { setEditandoReceita(preset.id); setNovaReceita({ name: preset.name, description: preset.description || "", translation_rule: preset.translation_rule, translator_engine: preset.translator_engine || "nllb", source_language: preset.source_language || "auto", target_language: preset.target_language || "por" }); }}>Editar</button>
                        <button type="button" onClick={async () => { if (!window.confirm(`Apagar a receita “${preset.name}”?`)) return; await apagarPreset(preset.id); setPresets((l) => l.filter((p) => p.id !== preset.id)); if (presetId === preset.id) setPresetId("system-doc-read-pt-nllb"); }}>Apagar</button>
                      </>}
                    </div>
                  </li>)}
                </ul>
              </details>
              {loteRecado && <p className="preparo-lote-recado" role="status" aria-live="polite">{loteRecado}</p>}
            </section>
          )}

          <ul className="lista">
            {arquivosNaPagina.map((a) => (
              <Arquivo key={a.id ?? a.nome} {...a} />
            ))}
          </ul>

          {arquivosNaPagina.length < visiveis.length && (
            <div className="preparo-carregar-mais">
              <p>
                Mostrando <span className="dado">{arquivosNaPagina.length}</span> de <span className="dado">{visiveis.length}</span> arquivos neste recorte.
              </p>
              <Botao tom="secundaria" onClick={() => setLimiteArquivos((n) => n + 20)}>
                Mostrar mais arquivos
              </Botao>
            </div>
          )}

          {!visiveis.length && (
            <p className="arquivo-detalhe">
              Nenhum arquivo neste recorte. Os outros continuam na fila.
            </p>
          )}

          <div className="preparo-acoes">
            {c.erro > 0 && aoRefazerErros && (
              <Botao
                tom="secundaria"
                icone={iconeRefazer}
                porque={refazendo ? "Iniciando novas tentativas…" : null}
                onClick={async () => {
                  setRefazendo(true);
                  try {
                    await aoRefazerErros(arquivos.filter((a) => a.estado === "erro").map((a) => a.id));
                  } finally {
                    setRefazendo(false);
                  }
                }}
              >
                {refazendo ? "Tentando novamente…" : c.erro === 1 ? "Tentar arquivo novamente" : `Tentar ${c.erro} arquivos novamente`}
              </Botao>
            )}
            <Botao
              tom="primaria"
              icone={iconeEstante}
              onClick={aoVerEstante}
              porque={c.pronto === 0 ? "Nenhum arquivo ficou pronto ainda" : null}
            >
              Ver na estante
            </Botao>
            {/* "Adicionar mais" saiu: a área de soltar do topo faz a mesma
                coisa, com a lista de formatos junto, e é ela que o desenho põe
                na tela. Dois caminhos para a mesma ação em pontas opostas de uma
                página que pode ter trinta itens é a pessoa procurando qual dos
                dois vale. */}
          </div>
        </div>
      </section>
    
      {/* "PRECISA DE VOCÊ" — nó 895:9348, entre a fila e as capas. Os arquivos
          que pararam esperando uma decisão sua. */}
      {aoDestravar && (
        <PrecisaDeVoce
          arquivos={arquivos.filter((a) => a.estado === "precisa")}
          livrosSemCapa={livros.filter((l) => l.leituraUrl && !l.capa).slice(0, 3)}
          aoDestravar={aoDestravar}
        />
      )}


      <Faixa
        titulo="Ficaram prontos"
        quando={quandoFoi(prontos[0]?.mexidoEm)}
        livros={prontos}
        verTudo="/estante"
      />

      <Faixa titulo="Na estante" livros={livros.filter((l) => l.leituraUrl).slice(0, 6)} verTudo="/estante" />

    </div>
  );
}
