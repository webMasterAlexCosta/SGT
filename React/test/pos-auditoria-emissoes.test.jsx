import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const { listar, filtros, previa, emitir, obter, notificar } = vi.hoisted(() => ({
  listar: vi.fn(), filtros: vi.fn(), previa: vi.fn(), emitir: vi.fn(), obter: vi.fn(), notificar: vi.fn(),
}));
vi.mock('../src/services/rh/ServicoFrequencia.ts',()=>({ServicoFrequencia:{carregarFiltrosRelatorio:filtros}}));
vi.mock('../src/services/rh/ServicoRelatorioAdministrativo.ts',()=>({ServicoRelatorioAdministrativo:{listar,previa,emitir,obter,urlArquivo:(id)=>"/api/relatorios/administrativos/emissoes/"+id+"/arquivo"},criarChaveIdempotenciaRelatorio:()=> 'intencao-sintetica'}));
vi.mock('../src/modules/auth/context.tsx',()=>({useAutenticacao:()=>({user:{id:1,perfil:'GESTOR_LOCAL',autoridade:'PERFIL_GESTOR_LOCAL'}})}));
vi.mock('../src/core/events.ts',()=>({notificar}));
import { PaginaRelatoriosAdministrativos } from '../src/modules/rh/pages/PaginaRelatoriosAdministrativos/index.tsx';
const diferida=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const pagina=(id,tipo='FREQUENCIA_CONSOLIDADA',number=0)=>({content:[{id,tipo,versao:1,estado:'VIGENTE',natureza:'ORIGINAL'}],number,totalPages:2,totalElements:6,first:number===0,last:number===1});
beforeEach(()=>{vi.resetAllMocks();filtros.mockResolvedValue({contratos:[],lotacoes:[],turnos:[]});});
afterEach(cleanup);
const regiao=()=>within(screen.getByRole('region',{name:'Histórico de emissões'}));
it('limpa linhas do filtro anterior enquanto a consulta nova está pendente',async()=>{
  const b=diferida();listar.mockImplementation(p=>p.tipo==='ABSENTEISMO'?b.promise:Promise.resolve(pagina(101)));
  render(<PaginaRelatoriosAdministrativos/>);await screen.findByText('#101');
  fireEvent.change(screen.getByRole('combobox',{name:'Relatório',exact:true}),{target:{value:'ABSENTEISMO'}});
  expect(regiao().queryByText('#101')).not.toBeInTheDocument();
  expect(regiao().getByRole('status')).toHaveTextContent(/carregando/i);
  await act(async()=>{b.resolve(pagina(202,'ABSENTEISMO'));await b.promise;});
  expect(regiao().getByText('#202')).toBeInTheDocument();
});
it('erro antigo não notifica nem apaga resultado mais recente de outro filtro',async()=>{
  const a=diferida();listar.mockImplementation(p=>p.tipo==='ABSENTEISMO'?Promise.resolve(pagina(202,'ABSENTEISMO')):a.promise);
  render(<PaginaRelatoriosAdministrativos/>);
  await waitFor(()=>expect(listar).toHaveBeenCalled());
  fireEvent.change(screen.getByRole('combobox',{name:'Relatório',exact:true}),{target:{value:'ABSENTEISMO'}});
  await screen.findByText('#202');
  await act(async()=>{a.reject({status:403,message:'Erro antigo'});await a.promise.catch(()=>{});});
  expect(regiao().getByText('#202')).toBeInTheDocument();
  expect(notificar).not.toHaveBeenCalledWith('error','Erro antigo');
});
it('página antiga não substitui a primeira página depois da alteração do estado',async()=>{
  const antiga=diferida();listar.mockImplementation(p=>p.estado==='SUPERADA'?Promise.resolve(pagina(303)):p.pagina===1?antiga.promise:Promise.resolve(pagina(101)));
  render(<PaginaRelatoriosAdministrativos/>);await screen.findByText('#101');
  fireEvent.click(regiao().getByRole('button',{name:'Próxima'}));
  const estado = screen.getByRole('combobox',{name:'Estado formal',exact:true});
  expect(within(estado).getByRole('option',{name:'Versão formal superada',exact:true})).toHaveValue('SUPERADA');
  fireEvent.change(estado,{target:{value:'SUPERADA'}});
  await screen.findByText('#303');
  await act(async()=>{antiga.resolve(pagina(202,'FREQUENCIA_CONSOLIDADA',1));await antiga.promise;});
  expect(regiao().getByText('#303')).toBeInTheDocument();
  expect(regiao().queryByText('#202')).not.toBeInTheDocument();
  expect(regiao().getByText('Página 1 de 2')).toBeInTheDocument();
});
it('desmontagem descarta erro tardio',async()=>{
  const p=diferida();listar.mockReturnValue(p.promise);const r=render(<PaginaRelatoriosAdministrativos/>);
  await waitFor(()=>expect(listar).toHaveBeenCalled());r.unmount();
  await act(async()=>{p.reject({status:500,message:'Tela encerrada'});await p.promise.catch(()=>{});});
  expect(notificar).not.toHaveBeenCalledWith('error','Tela encerrada');
});
it('prévia do filtro anterior não reaparece após mudar relatório',async()=>{
  listar.mockResolvedValue(pagina(101));const p=diferida();previa.mockReturnValue(p.promise);
  render(<PaginaRelatoriosAdministrativos/>);await screen.findByText('#101');
  fireEvent.click(screen.getByRole('button',{name:'Gerar prévia'}));
  await waitFor(()=>expect(previa).toHaveBeenCalled());
  fireEvent.change(screen.getByRole('combobox',{name:'Relatório',exact:true}),{target:{value:'ABSENTEISMO'}});
  await act(async()=>{p.resolve({metadados:{tipo:'FREQUENCIA_CONSOLIDADA'},conteudo:{registros:[]}});await p.promise;});
  expect(screen.queryByRole('region',{name:'Resultado administrativo'})).not.toBeInTheDocument();
});

it('mostra sem base na prévia e bloqueia emitir quando nenhum dia terminou', async () => {
  listar.mockResolvedValue(pagina(101));
  previa.mockResolvedValue({
    metadados: { tipo: 'FREQUENCIA_CONSOLIDADA', situacao: 'PREVIA',
      periodo: { inicio: '2026-12-01', fim: '2026-12-31', dataCorte: null, periodoParcial: true, semDiasConcluidos: true } },
    conteudo: { registros: [] },
  });
  render(<PaginaRelatoriosAdministrativos podeEmitir />);
  await screen.findByText('#101');
  fireEvent.click(screen.getByRole('button', { name: 'Gerar prévia' }));
  const resultado = within(await screen.findByRole('region', { name: 'Resultado administrativo' }));
  expect(resultado.getByText('Sem base')).toBeVisible();
  expect(resultado.getByText('Nenhum dia concluído')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Emitir versão formal' })).toBeDisabled();
  expect(emitir).not.toHaveBeenCalled();
});

it('distingue taxa individual legada sem base de 0% válido e oferece o arquivo da emissão', async () => {
  listar.mockResolvedValue(pagina(101));
  const periodo = { inicio: '2026-12-01', fim: '2026-12-31', dataCorte: '2026-12-04',
    periodoParcial: true, semDiasConcluidos: false };
  const previaAbs = { metadados: { tipo: 'ABSENTEISMO', formato: 'XLSX', periodo },
    conteudo: [
      { empregadoId: 1, nome: 'Pessoa sem jornada prevista', diasTrabalhaveis: 0, taxaIndividual: 0 },
      { empregadoId: 2, nome: 'Pessoa com jornada prevista', diasTrabalhaveis: 1, taxaIndividual: 0 },
    ] };
  previa.mockResolvedValue(previaAbs);
  emitir.mockResolvedValue({ ...previaAbs, metadados: { ...previaAbs.metadados, id: 42, versao: 1 } });
  render(<PaginaRelatoriosAdministrativos podeEmitir />);
  await screen.findByText('#101');
  fireEvent.change(screen.getByLabelText('Relatório'), { target: { value: 'ABSENTEISMO' } });
  fireEvent.change(screen.getByLabelText('Formato'), { target: { value: 'XLSX' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gerar prévia' }));
  const resultado = within(await screen.findByRole('region', { name: 'Resultado administrativo' }));
  expect(resultado.getByRole('row', { name: /Pessoa sem jornada prevista/ })).toHaveTextContent('Sem base');
  expect(resultado.getByRole('row', { name: /Pessoa com jornada prevista/ })).toHaveTextContent('0%');
  expect(resultado.getByText('Período parcial')).toBeVisible();
  expect(resultado.getByText('04/12/2026')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Emitir versão formal' }));
  expect(await screen.findByRole('link', { name: 'Baixar XLSX da emissão' }))
    .toHaveAttribute('href', '/api/relatorios/administrativos/emissoes/42/arquivo');
});


it('reabre a seleção contratual de uma emissão vazia e distingue o legado por ID', async () => {
  const base = { tipo: 'ABSENTEISMO', formato: 'VISUALIZACAO', versao: 1, estado: 'VIGENTE' };
  const atual = { ...base, id: 77, filtroContratos: { ids: [1], identificacao: 'LC-771/2024' } };
  const legada = { ...base, id: 78, filtroContratos: { ids: [2] } };
  listar.mockImplementation(filtro => Promise.resolve({
    ...pagina(77, 'ABSENTEISMO'),
    content: filtro.tipo === 'ABSENTEISMO' ? [atual, legada] : [],
  }));
  filtros.mockResolvedValue({ contratos: [{ id: 2, numeroContrato: 'ALTERADO', anoContrato: 2026 }], lotacoes: [], turnos: [] });
  obter.mockImplementation(id => Promise.resolve({ metadados: id === 77 ? atual : legada, conteudo: [] }));
  render(<PaginaRelatoriosAdministrativos />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Relatório', exact: true }), { target: { value: 'ABSENTEISMO' } });
  const primeira = await regiao().findByRole('row', { name: /#77/ });
  expect(primeira).toHaveTextContent('LC-771/2024');
  fireEvent.click(within(primeira).getByRole('button', { name: 'Abrir' }));
  const resultado = within(await screen.findByRole('region', { name: 'Resultado administrativo' }));
  expect(resultado.getByText('LC-771/2024')).toBeVisible();
  expect(resultado.getByText(/0 registro/)).toBeVisible();

  const segunda = regiao().getByRole('row', { name: /#78/ });
  fireEvent.click(within(segunda).getByRole('button', { name: 'Abrir' }));
  await screen.findByRole('heading', { name: 'Emissão #78' });
  const reaberta = within(screen.getByRole('region', { name: 'Resultado administrativo' }));
  expect(reaberta.getByText('Contrato #2 (número e exercício não registrados)')).toBeVisible();
  expect(reaberta.queryByText(/ALTERADO/)).not.toBeInTheDocument();
});

it('recarrega contratos pelas datas, preserva o ID e descarta uma resposta de recorte anterior', async () => {
  listar.mockResolvedValue(pagina(101));
  previa.mockResolvedValue({ metadados: { tipo: 'FREQUENCIA_CONSOLIDADA' }, conteudo: { registros: [] } });
  const anterior = '731/2024';
  const posterior = '842/2026';
  const misto = anterior + ' (30/12/2025 a 04/01/2026) | ' + posterior + ' (05/01/2026 a 07/01/2026)';
  const resposta = identificacaoTemporal => ({
    contratos: [{ id: 8101, numeroContrato: 'CADASTRO-ATUAL', anoContrato: 2027, identificacaoTemporal }],
    lotacoes: [], turnos: [],
  });
  const pendente = diferida();
  filtros.mockImplementation(({ params }) => {
    if (params.fim === '2026-01-06') return pendente.promise;
    if (params.inicio === '2026-01-05') return Promise.resolve(resposta(posterior));
    return Promise.resolve(resposta(params.fim === '2026-01-07' ? misto : anterior));
  });
  render(<PaginaRelatoriosAdministrativos />);
  fireEvent.change(screen.getByLabelText('Início'), { target: { value: '2025-12-30' } });
  fireEvent.change(screen.getByLabelText('Fim'), { target: { value: '2025-12-31' } });
  const item = await screen.findByRole('option', { name: anterior });
  item.selected = true;
  fireEvent.change(screen.getByRole('listbox', { name: /Contratos/ }));

  fireEvent.change(screen.getByLabelText('Fim'), { target: { value: '2026-01-07' } });
  expect(await screen.findByRole('option', { name: misto, selected: true })).toHaveValue('8101');
  expect(screen.queryByText('CADASTRO-ATUAL/2027')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Fim'), { target: { value: '2026-01-06' } });
  expect(screen.queryByRole('option', { name: misto })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Fim'), { target: { value: '2026-01-07' } });
  fireEvent.change(screen.getByLabelText('Início'), { target: { value: '2026-01-05' } });
  expect(await screen.findByRole('option', { name: posterior, selected: true })).toHaveValue('8101');
  await act(async () => { pendente.resolve(resposta('RÓTULO ATRASADO')); await pendente.promise; });
  expect(screen.queryByText('RÓTULO ATRASADO')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Gerar prévia' }));
  await waitFor(() => expect(previa).toHaveBeenCalledWith(expect.objectContaining({
    inicio: '2026-01-05', fim: '2026-01-07', contratoIds: [8101],
  }), expect.anything()));
});
