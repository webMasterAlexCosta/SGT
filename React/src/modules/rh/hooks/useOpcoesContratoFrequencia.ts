import { useEffect, useState } from "react";
import type { ContratoOpcaoDTO } from "../../../contracts/java";
import { useConsultaVigente } from "../../../core/hooks/useConsultaVigente";
import { notificar } from "../../../core/events";
import { ServicoContrato } from "../../../services/admin/ServicoContrato";
import { ehReferenciaCivilIso } from "../../../services/rh/ServicoSelecaoFrequencia";

const VAZIAS: ContratoOpcaoDTO[] = [];

export function useOpcoesContratoFrequencia(data: string | null, sessao: string, habilitado: boolean) {
  const recorte = JSON.stringify([sessao, data, habilitado]);
  const consultas = useConsultaVigente(recorte);
  const [resultado, setResultado] = useState<{ recorte: string; opcoes: ContratoOpcaoDTO[] } | null>(null);

  useEffect(() => {
    if (!habilitado || !ehReferenciaCivilIso(data)) return;
    const consulta = consultas.iniciar();
    ServicoContrato.obterOpcoesFrequencia(data, { signal: consulta.signal })
      .then(opcoes => {
        if (consulta.atual()) setResultado({ recorte, opcoes });
      })
      .catch(() => {
        if (consulta.atual()) notificar("error", "Não foi possível carregar os contratos para a data da frequência.");
      });
    return consultas.invalidar;
  }, [consultas, data, habilitado, recorte]);

  return resultado?.recorte === recorte ? resultado.opcoes : VAZIAS;
}
