import React, { useLayoutEffect, useState } from 'react';
import type { AcompanhamentoFrequenciaPosto, PeriodoFrequenciaPosto, TotaisFrequenciaPosto } from '../../../../../contracts/frequencia';
import { obterDataNoFusoNegocio } from '../../../../../core/formatters/dataHoraNegocio';
import { useConsultaVigente } from '../../../../../core/hooks/useConsultaVigente';
import { mensagemFalha } from '../../../../../core/http/mensagemFalha';
import { obterGeracaoSessao } from '../../../../../core/security/geracaoSessao';
import { Botao } from '../../../../../core/ui/EnvolucroDica';
import { ServicoFrequencia } from '../../../../../services/rh/ServicoFrequencia';
import { minutosParaDuracao } from '../../../../../services/rh/ServicoDominioRelatorioFrequencia';
import estilos from './AcompanhamentoPosto.module.css';

const periodos: Record<PeriodoFrequenciaPosto, string> = {
  SEMANAL: 'Semanal', MENSAL: 'Mensal', TRIMESTRAL: 'Trimestral', ANUAL: 'Anual',
};
const colunas: [keyof TotaisFrequenciaPosto, string][] = [
  ['previstos', 'Previstos'], ['lancados', 'Lançados entre previstos'], ['pendentes', 'Pendentes'],
  ['presencas', 'Presenças'], ['parciais', 'Parciais'], ['faltas', 'Faltas registradas'],
  ['atestados', 'Atestados'], ['minutosFisicos', 'Horas físicas'],
];
const dataBr = (data: string) => data.split('-').reverse().join('/');
const intervalo = (inicio: string, fim: string) => inicio === fim ? dataBr(inicio) : dataBr(inicio) + ' a ' + dataBr(fim);
const celulas = (totais: TotaisFrequenciaPosto) => colunas.map(([chave]) => (
  <td key={chave}>{chave === 'minutosFisicos' ? minutosParaDuracao(totais[chave]) : totais[chave].toLocaleString('pt-BR')}</td>
));

export function AcompanhamentoPosto({ lotacaoId, jornadaId, rotuloPosto }: {
  lotacaoId: string; jornadaId: string; rotuloPosto: string;
}) {
  const hoje = obterDataNoFusoNegocio() ?? '';
  const [referencia, setReferencia] = useState(hoje);
  const [granularidade, setGranularidade] = useState<PeriodoFrequenciaPosto>('SEMANAL');
  const [resultado, setResultado] = useState<AcompanhamentoFrequenciaPosto | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const contexto = JSON.stringify([lotacaoId, jornadaId, granularidade, referencia, obterGeracaoSessao()]);
  const consultas = useConsultaVigente(contexto);
  const postoSelecionado = Boolean(lotacaoId && jornadaId);

  useLayoutEffect(() => {
    setResultado(null);
    setCarregando(false);
    setErro('');
  }, [contexto]);

  const consultar = async (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!postoSelecionado || !referencia || referencia > hoje) return;
    const consulta = consultas.iniciar();
    setResultado(null);
    setCarregando(true);
    setErro('');
    try {
      const dados = await ServicoFrequencia.acompanharPosto({ granularidade, referencia, lotacaoId, jornadaId },
        { signal: consulta.signal, silentError: true, skipLoading: true, retries: 0 });
      if (consulta.atual()) setResultado(dados);
    } catch (falha) {
      if (consulta.atual()) setErro(mensagemFalha(falha, 'Não foi possível consultar a frequência do posto.'));
    } finally {
      if (consulta.atual()) setCarregando(false);
    }
  };

  return <details className={estilos.painel}>
    <summary>Acompanhamento por período do posto</summary>
    {postoSelecionado ? <>
      <p>{rotuloPosto}</p>
      <form className={estilos.filtros} onSubmit={consultar}>
        <label>Período do posto
          <select value={granularidade} onChange={evento => setGranularidade(evento.target.value as PeriodoFrequenciaPosto)}>
            {Object.entries(periodos).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
          </select>
        </label>
        <label>Data de referência do posto
          <input type="date" max={hoje} required value={referencia} onChange={evento => setReferencia(evento.target.value)} />
        </label>
        <Botao type="submit" disabled={carregando || !referencia || referencia > hoje}>Consultar período</Botao>
      </form>
    </> : <p>Selecione a lotação e o turno nos filtros da frequência.</p>}
    {carregando && <p role="status">Consultando a frequência do posto…</p>}
    {erro && <p role="alert">{erro}</p>}
    {resultado && <>
      <p role="status">
        {intervalo(resultado.inicio, resultado.fim)} (Brasília).
        {resultado.incluiHoje && ' Acompanhamento provisório. Inclui o dia em andamento.'}
        {resultado.totais.previstos === 0 && ' Sem jornadas previstas para o recorte.'}
      </p>
      <p>Pendências são jornadas previstas ainda sem lançamento. As faltas exibidas foram registradas.</p>
      <div className={estilos.rolagem}>
        <table aria-label="Frequência por período do posto">
          <thead><tr><th scope="col">Data</th>{colunas.map(([chave, titulo]) => <th key={chave} scope="col">{titulo}</th>)}</tr></thead>
          <tbody>{resultado.faixas.map(faixa => <tr key={faixa.inicio}>
            <th scope="row">{intervalo(faixa.inicio, faixa.fim)}</th>{celulas(faixa.totais)}
          </tr>)}</tbody>
          <tfoot><tr><th scope="row">Total do período</th>{celulas(resultado.totais)}</tr></tfoot>
        </table>
      </div>
    </>}
  </details>;
}
