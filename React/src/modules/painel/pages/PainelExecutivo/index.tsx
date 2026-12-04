import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, BarChart3, Download, FileText } from 'lucide-react';
import type { PainelExecutivoDTO, RecorteExecutivo } from '../../../../contracts/painel-executivo';
import { obterDataNoFusoNegocio } from '../../../../core/formatters/dataHoraNegocio';
import { obterGeracaoSessao, sessaoAtual } from '../../../../core/security/geracaoSessao';
import { consultarPainelExecutivo } from '../../../../services/painel/ServicoPainelExecutivo';
import {
  colunas, dataBr, dataHoraBr, escopo, estadosBrasil, formatoHoras, formatoPercentual, mostrarMedida,
  notaAbsenteismo, notaCobertura, notaCorte, notaUnidade, periodoEfetivo, secoesDoRelatorio, ufBr, type SecaoExecutiva,
} from './apresentacao';
import type { FormatoExecutivo } from './exportar';
import css from './index.module.css';

type Visao = 'painel' | 'relatorio';
interface Formulario { competencia: string; dataCorte: string; uf: string; }
interface Foto { dados: PainelExecutivoDTO; geracao: number; }
function parametros(f: Formulario) {
  const p = new URLSearchParams(); p.set('competencia', f.competencia);
  if (f.dataCorte) p.set('dataCorte', f.dataCorte);
  if (f.uf) p.set('uf', f.uf);
  return p;
}
function fimDoMes(mes: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return '';
  const [ano, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  return mes + '-' + String(ultimo).padStart(2, '0');
}
// A subtração incide sobre uma data civil já convertida para Brasília, e não sobre o fuso do navegador.
function ultimoDiaCompleto(hoje: string) {
  const instanteCivil = Date.parse(hoje + 'T12:00:00Z');
  return Number.isFinite(instanteCivil) ? new Date(instanteCivil - 86_400_000).toISOString().slice(0, 10) : '';
}
function validar(f: Formulario, atual: string, ontem: string): string | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(f.competencia) || f.competencia < '1900-01' || f.competencia > atual)
    return 'Escolha um mês válido, até a competência atual.';
  if (f.dataCorte && (!/^\d{4}-\d\d-\d\d$/.test(f.dataCorte) || f.dataCorte < f.competencia + '-01'
      || f.dataCorte > fimDoMes(f.competencia))) return 'A data de corte deve pertencer à competência selecionada.';
  if (f.dataCorte && f.dataCorte > ontem) return 'Informe um dia já concluído em Brasília para a data de corte.';
  if (f.uf && !estadosBrasil.includes(f.uf)) return 'Selecione uma UF válida ou Brasil inteiro.';
  return null;
}
function Quadro({ secao }: { secao: SecaoExecutiva }) {
  return <section className={css.bloco} aria-label={secao.titulo}>
    <h2>{secao.titulo}</h2>
    {secao.linhas.length === 0 ? <p>Sem valores apurados neste recorte.</p> :
      <div className={css.rolagem} role="region" aria-label={'Tabela: ' + secao.titulo} tabIndex={0}>
        <table className={css.tabela}><caption className={css.sr}>{secao.titulo}</caption>
          <thead><tr><th scope="col">Recorte</th>{colunas.map(c => <th scope="col" key={c.campo}>{c.rotulo}</th>)}</tr></thead>
          <tbody>{secao.linhas.map(l => <tr key={l.rotulo}><th scope="row">{l.rotulo}</th>
            {colunas.map(c => <td key={c.campo}>{mostrarMedida(l.valores[c.campo], c.formato)}</td>)}</tr>)}</tbody>
        </table>
      </div>}
  </section>;
}
function Tendencia({ dados }: { dados: PainelExecutivoDTO }) {
  const serie = dados.evolucao;
  const limite = Math.max(100, ...serie.map(d => d.indicadores.absenteismo ?? 0));
  return <section className={css.bloco} aria-label="Tendência diária de absenteísmo">
    <h2>Tendência de absenteísmo</h2><p>Faltas e atestados em relação aos dias previstos de cada data.</p>
    {serie.length === 0 || !serie.some(d => d.indicadores.absenteismo !== null)
      ? <p className={css.vazio}>Ainda não há dias com base de cálculo neste recorte.</p>
      : <><div className={css.escala}><span>{formatoPercentual(limite)}</span><span>0%</span></div>
        <ol className={css.serie} aria-label="Absenteísmo por dia">{serie.map(p => {
          const taxa = p.indicadores.absenteismo;
          const texto = dataBr(p.data) + ': ' + formatoPercentual(taxa);
          return <li key={p.data} title={texto}>
            <span className={css.sr}>{texto}</span>
            {taxa === null ? <span aria-hidden="true" className={css.semBase}>·</span> :
              <span aria-hidden="true" className={css.barra} style={{ height: 'max(2px,' + (taxa / limite * 100) + '%)' }} />}
          </li>;
        })}</ol>
        <div className={css.datas}><span>{dataBr(serie[0].data)}</span><span>{dataBr(serie[serie.length - 1].data)}</span></div>
        <p className={css.legenda}>Ponto cinza: sem base de cálculo. No relatório, você encontra os valores de cada dia.</p></>}
  </section>;
}
function Indicadores({ dados }: { dados: PainelExecutivoDTO }) {
  const t = dados.total;
  return <dl className={css.cards} aria-label="Indicadores do recorte">
    {[
      ['Absenteísmo', formatoPercentual(t.absenteismo), t.ausencias + ' ausências no período'],
      ['Cobertura da frequência', formatoPercentual(t.cobertura), t.diasComLancamento + ' de ' + t.diasPrevistos + ' dias previstos lançados'],
      ['Dias pendentes', String(t.pendencias), 'Dias previstos ainda sem lançamento'],
      ['Horas físicas', formatoHoras(t.minutosFisicos), formatoHoras(t.minutosPagaveis) + ' pagáveis'],
    ].map(([chave, valor, contexto]) => <div key={chave}><dt>{chave}</dt><dd>{valor}</dd><dd className={css.contextoCard}>{contexto}</dd></div>)}
  </dl>;
}
function Estados({ dados }: { dados: PainelExecutivoDTO }) {
  return <section className={css.bloco} aria-label="Síntese por estado"><h2>Síntese por estado</h2>
    {dados.estados.length === 0 ? <p className={css.vazio}>Nenhum estado com registros ou escala comprovada no recorte.</p> :
      <div className={css.rolagem} role="region" tabIndex={0} aria-label="Indicadores por estado">
        <table className={css.tabela}><caption className={css.sr}>Indicadores por estado</caption>
          <thead><tr>{['UF', 'Dias previstos', 'Cobertura', 'Pendentes', 'Absenteísmo'].map(t => <th scope="col" key={t}>{t}</th>)}</tr></thead>
          <tbody>{dados.estados.map(e => <tr key={e.uf ?? 'sem-uf'}><th scope="row">{ufBr(e.uf)}</th>
            <td>{e.indicadores.diasPrevistos}</td><td>{formatoPercentual(e.indicadores.cobertura)}</td>
            <td>{e.indicadores.pendencias}</td><td>{formatoPercentual(e.indicadores.absenteismo)}</td></tr>)}</tbody>
        </table>
      </div>}
  </section>;
}

function ConsultaExecutiva({ visao, aplicado, atual, ontem, aplicar }: {
  visao: Visao; aplicado: Formulario; atual: string; ontem: string; aplicar: (f: Formulario) => void;
}) {
  const [rascunho, setRascunho] = useState<Formulario>(aplicado);
  const [tentativa, setTentativa] = useState(0);
  const [foto, setFoto] = useState<Foto | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [falhaForm, setFalhaForm] = useState<string | null>(null);
  const [baixando, setBaixando] = useState<FormatoExecutivo | null>(null);
  const [aviso, setAviso] = useState('');
  const vigente = useRef<Foto | null>(null);
  const operacao = useRef(0);
  const mudou = aplicado.competencia !== rascunho.competencia || aplicado.dataCorte !== rascunho.dataCorte || aplicado.uf !== rascunho.uf;
  const erroAplicado = validar(aplicado, atual, ontem);
  const { competencia, dataCorte, uf } = aplicado;

  useEffect(() => {
    const geracao = obterGeracaoSessao(), controlador = new AbortController();
    vigente.current = null; setFoto(null); setErro(null); setAviso(''); setBaixando(null); operacao.current++;
    if (erroAplicado) { setErro(erroAplicado); return; }
    const recorte: RecorteExecutivo = { competencia, ...(dataCorte ? { dataCorte } : {}), ...(uf ? { uf } : {}) };
    consultarPainelExecutivo(recorte, controlador.signal, geracao).then(dados => {
      if (controlador.signal.aborted || !sessaoAtual(geracao)) return;
      if (!dados?.total || !dados.periodo || !Array.isArray(dados.estados) || !Array.isArray(dados.evolucao))
        throw new Error('Resposta da consulta indisponível.');
      const resultado = { dados, geracao }; vigente.current = resultado; setFoto(resultado);
    }).catch((falha: unknown) => {
      if (controlador.signal.aborted || !sessaoAtual(geracao)) return;
      const status = falha && typeof falha === 'object' && 'status' in falha ? falha.status : null;
      setErro(status === 403 ? 'Esta conta não tem acesso à visão da Presidência.' :
        'Não foi possível consultar o recorte. Nenhum valor foi apurado nesta tela.');
    });
    return () => { controlador.abort(); vigente.current = null; operacao.current++; };
  }, [competencia, dataCorte, uf, erroAplicado, tentativa]);

  useEffect(() => { setAviso(''); setBaixando(null); return () => { operacao.current++; }; }, [visao]);

  function alterar(campo: keyof Formulario, valor: string) {
    operacao.current++; setBaixando(null); setAviso(''); setFalhaForm(null);
    setRascunho(f => ({ ...f, [campo]: valor,
      ...(campo === 'competencia' && f.dataCorte && !f.dataCorte.startsWith(valor + '-') ? { dataCorte: '' } : {}) }));
  }
  function enviar(e: FormEvent) {
    e.preventDefault();
    const medicao = validar(rascunho, atual, ontem); setFalhaForm(medicao);
    if (medicao) return;
    operacao.current++; setBaixando(null); setAviso('');
    if (mudou) aplicar(rascunho);
    else { vigente.current = null; setFoto(null); setTentativa(v => v + 1); }
  }
  async function exportar(formato: FormatoExecutivo) {
    const origem = foto;
    if (!origem || origem !== vigente.current || mudou || !sessaoAtual(origem.geracao)) return;
    const id = ++operacao.current;
    const valida = () => id === operacao.current && origem === vigente.current && sessaoAtual(origem.geracao);
    setBaixando(formato); setAviso('');
    try {
      const { baixarExecutivo } = await import('./exportar');
      if (!valida()) return;
      if (await baixarExecutivo(formato, origem.dados, valida) && valida()) setAviso('Download de ' + formato + ' iniciado.');
    } catch {
      if (valida()) setAviso('Não foi possível preparar o arquivo. Tente novamente.');
    } finally {
      if (valida()) setBaixando(null);
    }
  }
  const dados = foto && sessaoAtual(foto.geracao) ? foto.dados : null;
  const painel = visao === 'painel', destino = painel ? '/relatorio-executivo' : '/painel-executivo';
  return <article className={css.pagina} aria-labelledby="titulo-executivo">
    <header className={css.cabecalho}><div><p className={css.selo}>PRESIDÊNCIA · SGT</p>
      <h1 id="titulo-executivo">{painel ? 'Painel Executivo' : 'Relatório Consolidado'}</h1>
      <p>{painel ? 'Veja a cobertura e o absenteísmo, do total nacional ao resumo por estado.' :
        'Confira os indicadores do período e baixe a mesma consulta em PDF ou Excel.'}</p></div>
      <Link className={css.link} to={destino + '?' + parametros(aplicado).toString()}>
        {painel ? <FileText aria-hidden="true" size={17} /> : <BarChart3 aria-hidden="true" size={17} />}
        {painel ? 'Ver relatório consolidado' : 'Voltar ao painel executivo'}<ArrowRight aria-hidden="true" size={15} />
      </Link>
    </header>
    <form onSubmit={enviar} className={css.filtros} aria-label="Filtros da consulta executiva">
      <label>Competência<input type="month" value={rascunho.competencia} min="1900-01" max={atual} required onChange={e => alterar('competencia', e.target.value)} /></label>
      <label>Data de corte (opcional)<input type="date" value={rascunho.dataCorte} min={rascunho.competencia + '-01'} max={[fimDoMes(rascunho.competencia), ontem].sort()[0]} onChange={e => alterar('dataCorte', e.target.value)} /></label>
      <label>Abrangência<select value={rascunho.uf} onChange={e => alterar('uf', e.target.value)}>
        <option value="">Brasil inteiro</option>{estadosBrasil.map(u => <option key={u} value={u}>{u}</option>)}
      </select></label>
      <button className={css.primario} type="submit">Aplicar filtros</button>
      <span className={css.ajuda}>Sem corte informado, são usados os dias completos já transcorridos, no horário de Brasília.</span>
    </form>
    {falhaForm && <p role="alert" className={css.erro}>{falhaForm}</p>}
    {mudou && <p className={css.pendente} role="status">Os filtros foram alterados. Aplique para atualizar os números.</p>}
    {erro ? <div role="alert" className={css.erro}>{erro} {!erroAplicado &&
      <button type="button" onClick={() => setTentativa(v => v + 1)}>Tentar novamente</button>}</div>
      : !dados ? <p className={css.bloco} role="status">Consultando indicadores do período…</p> :
      <><div className={css.contexto}><span className={css.tag} data-provisorio={dados.provisorio}>{dados.provisorio ? 'Apuração provisória' : 'Período completo'}</span>
        <span><strong>{escopo(dados.uf)}</strong> · {periodoEfetivo(dados)}</span><span>Corte efetivo: <strong>{dataBr(dados.periodo.dataCorte)}</strong></span>
      </div>
      <Indicadores dados={dados} />
      {painel ? <div className={css.grade}><Tendencia dados={dados} /><Estados dados={dados} /></div> :
        <><section className={css.downloads} aria-label="Downloads do relatório"><div><strong>Baixar este recorte</strong>
          <small>Mesmos valores exibidos. Exportação informativa, sem emissão administrativa.</small></div>
          {(['PDF', 'XLSX'] as const).map(f => <button key={f} type="button" disabled={mudou || baixando !== null}
            onClick={() => void exportar(f)}><Download size={16} aria-hidden="true" />{baixando === f ? 'Preparando ' + f + '…' : 'Baixar ' + f}</button>)}</section>
          {aviso && <p role="status" className={css.aviso}>{aviso}</p>}
          {secoesDoRelatorio(dados).map(s => <Quadro key={s.titulo} secao={s} />)}</>}
      <section className={css.metodo} aria-label="Como ler estes números"><h2>Como ler estes números</h2>
        <p>{notaUnidade}</p><p>{notaAbsenteismo}</p><p>{notaCobertura}</p><p>{notaCorte}</p>
        <small>Consulta gerada em {dataHoraBr(dados.geradoEm)} (Brasília).</small>
      </section></>}
  </article>;
}

export default function PaginaPainelExecutivo({ visao }: { visao: Visao }) {
  const [busca, definirBusca] = useSearchParams();
  const hoje = obterDataNoFusoNegocio() ?? '';
  const atual = hoje.slice(0, 7), ontem = ultimoDiaCompleto(hoje);
  const competencia = busca.get('competencia') ?? atual, dataCorte = busca.get('dataCorte') ?? '', uf = busca.get('uf') ?? '';
  const aplicado = useMemo(() => ({ competencia, dataCorte, uf }), [competencia, dataCorte, uf]);
  return <ConsultaExecutiva key={parametros(aplicado).toString()} aplicado={aplicado} atual={atual} ontem={ontem} visao={visao}
    aplicar={novos => definirBusca(parametros(novos))} />;
}
