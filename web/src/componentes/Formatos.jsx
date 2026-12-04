/* A lista de formatos que o produto aceita.
 *
 * Ela aparece em dois lugares — dentro da área de soltar e no meio da
 * Apresentação — e em nenhum dos dois pode ser escrita à mão. A LISTA VEM DE
 * QUEM DECIDE: escrita no cliente, ela divergia do backend nos dois sentidos, e
 * nenhuma das metades aparecia testando. Oferecer a mais dá erro depois do
 * upload; esconder de menos não dá erro nenhum — a pessoa simplesmente não
 * tenta.
 *
 * Duas cópias do fetch seriam duas chances de uma delas parar de buscar sem
 * ninguém ver, porque as duas continuariam mostrando a lista de espera.
 */
import { useEffect, useState } from "react";
import { lerFormatos } from "../../../contrato/api.js";
import "./formatos.css";

const EXEMPLOS_OFFLINE = [".docx", ".epub", ".pdf"];

/* Amostras de largura para oito formatos de documento e quatro opcionais.
 * Servem só para reservar a área dos chips, inclusive quando a resposta traz
 * menos itens. A lista anunciada e visível continua vindo do conversor. */
const NUMERO_DE_CHIPS_RESERVADOS = 12;

export function useFormatos() {
  const [formatos, setFormatos] = useState(null);
  useEffect(() => {
    let vivo = true;
    lerFormatos()
      .then((f) => { if (vivo) setFormatos(f?.todos?.length ? f.todos : EXEMPLOS_OFFLINE); })
      .catch(() => { if (vivo) setFormatos(EXEMPLOS_OFFLINE); });
    return () => { vivo = false; };
  }, []);
  return formatos;
}

export function Formatos() {
  const formatos = useFormatos();
  return (
    <div className="formatos-area" aria-busy={formatos === null}>
      <ul className={`formatos formatos-reserva${formatos === null ? " aguardando" : ""}`} aria-hidden="true">
        {Array.from({ length: NUMERO_DE_CHIPS_RESERVADOS }, (_, indice) => <li key={indice} />)}
      </ul>
      {formatos && (
        <ul className="formatos formatos-disponiveis">
          {formatos.map((f) => <li key={f}>{f}</li>)}
        </ul>
      )}
    </div>
  );
}
