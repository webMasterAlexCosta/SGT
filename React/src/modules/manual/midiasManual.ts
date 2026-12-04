import { requisitar } from '../../core/http';
import type { IdJornadaDidatica, IdPassoDidatico, JornadaDidatica, MarcadorMidiaManual, MidiaPublicadaManual } from './tipos';

const ROTA_MIDIAS_MANUAL = '/api/manual/midias';
const LIMITE_DURACAO_MS = 20 * 60 * 1000;

type ArquivoMidiaManual = `${IdPassoDidatico}.png` | 'jornada.mp4' | 'legendas.vtt';

// URLs são derivadas de IDs conhecidos. Nunca usamos caminhos ou URLs fornecidos na resposta.
export function urlMidiaManual(jornada: IdJornadaDidatica, arquivo: ArquivoMidiaManual): string {
  return ROTA_MIDIAS_MANUAL + '/' + jornada + '/' + arquivo;
}

function objeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function midiaDaJornada(resposta: unknown, jornada: JornadaDidatica): MidiaPublicadaManual | null {
  if (!Array.isArray(resposta)) return null;
  const recebidas: readonly unknown[] = resposta;
  const publicado = recebidas.find((item) => objeto(item) && item.idJornada === jornada.id);
  if (!objeto(publicado)) return null;
  const { duracaoMs, passos } = publicado;
  if (typeof duracaoMs !== 'number' || !Number.isInteger(duracaoMs)
    || duracaoMs <= 0 || duracaoMs > LIMITE_DURACAO_MS
    || !Array.isArray(passos) || passos.length !== jornada.passos.length) return null;

  const declarados: readonly unknown[] = passos;
  const marcadores: MarcadorMidiaManual[] = [];
  let ultimo = -1;
  for (const [indice, passo] of jornada.passos.entries()) {
    const dado = declarados[indice];
    if (!objeto(dado) || dado.id !== passo.id) return null;
    const { inicioMs } = dado;
    if (typeof inicioMs !== 'number' || !Number.isInteger(inicioMs)
      || (indice === 0 && inicioMs !== 0) || inicioMs <= ultimo || inicioMs >= duracaoMs) return null;
    marcadores.push({ id: passo.id, inicioMs });
    ultimo = inicioMs;
  }
  return { idJornada: jornada.id, duracaoMs, passos: marcadores };
}

export async function obterMidiaManual(jornada: JornadaDidatica, sinal: AbortSignal): Promise<MidiaPublicadaManual | null> {
  // Mantém cookies, cancelamento e geração de sessão do cliente do SGT.
  // A origem é a mesma da página inclusive se o restante da API usar base configurada.
  const url = new URL(ROTA_MIDIAS_MANUAL, window.location.origin).href;
  const resposta = await requisitar<unknown>({
    method: 'GET', url, signal: sinal, retries: 0, silentError: true, skipLoading: true, skipAuthLogout: true,
  });
  return midiaDaJornada(resposta, jornada);
}
