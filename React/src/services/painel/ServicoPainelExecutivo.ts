import type { PainelExecutivoDTO, RecorteExecutivo } from '../../contracts/painel-executivo';
import { requisitar } from '../../core/http';

export function consultarPainelExecutivo(recorte: RecorteExecutivo, signal: AbortSignal, geracaoSessao: number) {
  return requisitar<PainelExecutivoDTO>({
    method: 'GET', url: '/painel-executivo', params: { ...recorte }, signal, geracaoSessao,
    timeout: 120_000, skipLoading: true, silentError: true,
  });
}
