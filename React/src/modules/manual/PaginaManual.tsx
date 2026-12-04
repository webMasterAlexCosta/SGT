import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { ArrowRight, ArrowUp, BookOpen, CheckCircle2, Info, Search } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import type { AuthenticatedUser } from '../../contracts/auth';
import { AcessoNegado } from '../../core/security/AcessoNegado';
import { rotaInicialPorPerfil, rotuloPerfil } from '../../core/security/roles';
import { buscarNoManual, indexarManual, manualDoUsuario } from './catalogoManual';
import { JornadaGuiada, JornadasDoPerfil } from './JornadaGuiada';
import { ancoraManual, IndiceCapitulo, SumarioManual, TarefasDoPerfil } from './NavegacaoManual';
import type { IdCapituloManual, ManualDoPerfil, SecaoManual, TelaManual } from './tipos';
import estilos from './PaginaManual.module.css';

interface PropsPaginaManual { readonly usuario: AuthenticatedUser }
interface PropsLeitorManual { readonly manual: ManualDoPerfil }
interface PropsAtalhoTela { readonly tela: TelaManual }
interface PropsSecaoDoManual { readonly idCapitulo: IdCapituloManual; readonly secao: SecaoManual }

function AtalhoTela({ tela }: PropsAtalhoTela): ReactElement {
  return <Link className={estilos.atalho} to={tela.rota}>Abrir {tela.rotulo} <ArrowRight size={16} aria-hidden="true" /></Link>;
}

interface PropsInstrucoesDeReferencia { readonly secao: SecaoManual }

function InstrucoesDeReferencia({ secao }: PropsInstrucoesDeReferencia): ReactElement {
  return <ol className={estilos.passos}>
    {secao.passos.map((item) => (
      <li key={item.titulo}><strong>{item.titulo}</strong><p>{item.instrucao}</p></li>
    ))}
  </ol>;
}

function SecaoDoManual({ idCapitulo, secao }: PropsSecaoDoManual): ReactElement {
  const id = ancoraManual(idCapitulo, secao);
  return (
    <section className={estilos.secao} aria-labelledby={id}>
      <h3 id={id} tabIndex={-1}>{secao.titulo}</h3>
      {secao.jornada ? <>
        <JornadaGuiada key={secao.jornada.id} jornada={secao.jornada} />
        <details className={estilos.referenciaJornada}>
          <summary>Leia também as orientações gerais</summary>
          <InstrucoesDeReferencia secao={secao} />
        </details>
      </> : <InstrucoesDeReferencia secao={secao} />}
      {secao.conferencia && <div className={estilos.conferencia} role="note" aria-label="Como conferir">
        <CheckCircle2 size={17} aria-hidden="true" /><p><strong>Como conferir</strong>{secao.conferencia}</p>
      </div>}
      {secao.aviso && <div className={estilos.nota} role="note" aria-label="Atenção">
        <Info size={17} aria-hidden="true" /><p><strong>Atenção</strong>{secao.aviso}</p>
      </div>}
      {secao.tela && <AtalhoTela tela={secao.tela} />}
    </section>
  );
}

function LeitorManual({ manual }: PropsLeitorManual): ReactElement {
  const localizacao = useLocation();
  const inicioManual = useRef<HTMLElement>(null);
  const tituloManual = useRef<HTMLHeadingElement>(null);
  const avisoIndisponivel = useRef<HTMLParagraphElement>(null);
  const entradaBusca = useRef<HTMLInputElement>(null);
  const tituloCapitulo = useRef<HTMLHeadingElement>(null);
  const [busca, alterarBusca] = useState('');
  const indice = useMemo(() => indexarManual(manual.capitulos), [manual.capitulos]);
  const inicial = manual.capitulos.find((item) => item.id === manual.capituloInicial) ?? manual.capitulos[0];
  const encontrados = useMemo(() => buscarNoManual(indice, busca, inicial?.grupo), [indice, busca, inicial?.grupo]);

  const fragmento = localizacao.hash.slice(1);
  const partes = fragmento.split('/');
  const solicitado = manual.capitulos.find((item) => item.id === partes[0]);
  const capitulo = solicitado ?? inicial;
  const secao = partes.length === 2 ? solicitado?.secoes.find((item) => item.id === partes[1]) : undefined;
  const destino = solicitado && (partes.length === 1 || secao) ? ancoraManual(solicitado.id, secao) : undefined;
  const aviso = fragmento && !destino ? (solicitado && partes.length > 1
    ? 'Esta tarefa não está disponível para seu perfil.' : 'Este capítulo não está disponível para seu perfil.') : '';

  const voltarAoTopo = useCallback((): void => {
    tituloManual.current?.focus({ preventScroll: true });
    inicioManual.current?.scrollIntoView?.({ block: 'start' });
  }, []);

  useLayoutEffect(() => {
    if (!fragmento) {
      voltarAoTopo();
      return;
    }
    // Procura apenas um ID resolvido no catálogo autorizado, nunca a âncora bruta.
    const alvo = destino ? inicioManual.current?.ownerDocument.getElementById(destino) : avisoIndisponivel.current;
    alvo?.focus({ preventScroll: true });
    const quadro = window.requestAnimationFrame(() => alvo?.scrollIntoView?.({ block: 'start' }));
    return () => window.cancelAnimationFrame(quadro);
  }, [destino, fragmento, localizacao.key, voltarAoTopo]);

  function voltarABusca(): void {
    entradaBusca.current?.focus({ preventScroll: true });
    entradaBusca.current?.scrollIntoView?.({ block: 'nearest' });
  }

  function irAoCapituloEmLeitura(): void {
    tituloCapitulo.current?.focus({ preventScroll: true });
    tituloCapitulo.current?.scrollIntoView?.({ block: 'start' });
  }

  return (
    <section ref={inicioManual} className={estilos.manual} aria-labelledby="manual-titulo">
      <header className={estilos.capa}>
        <div className={estilos.cabecalhoCapa}>
          <span className={estilos.marca}><BookOpen size={17} aria-hidden="true" /> SGT · Guia de trabalho</span>
          <span className={estilos.perfil}>Seu perfil: <strong>{rotuloPerfil(manual.perfil)}</strong></span>
        </div>
        <h1 id="manual-titulo" ref={tituloManual} tabIndex={-1}>Manual de uso</h1>
        <p className={estilos.introducao}>{manual.introducao}</p>
        {capitulo && <div className={estilos.acoesCapa}>
          <button type="button" onClick={voltarABusca}><Search size={16} aria-hidden="true" /> Ir para a busca</button>
          <button type="button" onClick={irAoCapituloEmLeitura}><BookOpen size={16} aria-hidden="true" /> Ir ao capítulo em leitura</button>
        </div>}
      </header>
      {aviso && <p className={estilos.indisponivel} ref={avisoIndisponivel} tabIndex={-1} role="status">{aviso}</p>}
      <TarefasDoPerfil tarefas={manual.tarefas} />
      <JornadasDoPerfil jornadas={manual.jornadas} />

      {capitulo && <div className={estilos.leitura}>
        <SumarioManual busca={busca} resultado={encontrados} atual={capitulo} campo={entradaBusca} alterarBusca={alterarBusca} />
        <article className={estilos.capitulo} aria-labelledby={capitulo.id}>
          <header className={estilos.cabecalhoCapitulo}>
            <span className={estilos.rotuloGrupo}>{capitulo.grupo}</span>
            <h2 id={capitulo.id} ref={tituloCapitulo} tabIndex={-1}>{capitulo.titulo}</h2>
            <p>{capitulo.resumo}</p>
            {capitulo.tela && <AtalhoTela tela={capitulo.tela} />}
          </header>
          <IndiceCapitulo capitulo={capitulo} secaoAtiva={secao} />
          {capitulo.secoes.map((item) => <SecaoDoManual key={item.id} idCapitulo={capitulo.id} secao={item} />)}
          <footer className={estilos.fimCapitulo}>
            <button type="button" className={estilos.acaoSecundaria} onClick={voltarABusca}>
              <Search size={16} aria-hidden="true" /> Voltar à busca
            </button>
            <button type="button" className={estilos.acaoSecundaria} onClick={voltarAoTopo}>
              <ArrowUp size={16} aria-hidden="true" /> Voltar ao topo do manual
            </button>
          </footer>
        </article>
      </div>}
    </section>
  );
}

export default function PaginaManual({ usuario }: PropsPaginaManual): ReactElement {
  const manual = useMemo(() => manualDoUsuario(usuario), [usuario]);
  return manual ? <LeitorManual key={JSON.stringify([manual.perfil, usuario.username])} manual={manual} />
    : <AcessoNegado rotaRetorno={rotaInicialPorPerfil(usuario)} />;
}
