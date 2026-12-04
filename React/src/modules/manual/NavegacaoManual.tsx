import { useId, type ReactElement, type RefObject } from 'react';
import { ArrowRight, BookOpen, CornerDownRight, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ROTA_MANUAL } from './acessoManual';
import type { CapituloManual, IdCapituloManual, ResultadoBuscaManual, SecaoManual, TarefaSugeridaManual } from './tipos';
import estilos from './PaginaManual.module.css';

export const ancoraManual = (capitulo: IdCapituloManual, secao?: Pick<SecaoManual, 'id'>): string =>
  secao ? capitulo + '/' + secao.id : capitulo;

export const enderecoManual = (capitulo: IdCapituloManual, secao?: Pick<SecaoManual, 'id'>): string =>
  ROTA_MANUAL + '#' + ancoraManual(capitulo, secao);

interface PropsTarefasDoPerfil {
  readonly tarefas: readonly TarefaSugeridaManual[];
}

export function TarefasDoPerfil({ tarefas }: PropsTarefasDoPerfil): ReactElement | null {
  const prefixo = useId();
  if (!tarefas.length) return null;
  return (
    <nav aria-label="Tarefas do seu perfil" className={estilos.tarefas}>
      <h2>O que você quer fazer?</h2>
      <ul>{tarefas.map(({ capitulo, secao, rotulo }) => {
        const id = prefixo + '-' + capitulo.id + '-' + secao.id;
        return <li key={id}>
          <Link to={enderecoManual(capitulo.id, secao)} aria-labelledby={id} aria-describedby={id + '-cap'}>
            <span><strong id={id}>{rotulo}</strong><small id={id + '-cap'}>{capitulo.titulo}</small></span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </li>;
      })}</ul>
    </nav>
  );
}

interface PropsSumarioManual {
  readonly busca: string;
  readonly resultado: ResultadoBuscaManual;
  readonly atual: CapituloManual;
  readonly campo: RefObject<HTMLInputElement | null>;
  readonly alterarBusca: (termo: string) => void;
}

export function SumarioManual({ busca, resultado, atual, campo, alterarBusca }: PropsSumarioManual): ReactElement {
  const id = useId();
  function limpar(): void {
    alterarBusca('');
    campo.current?.focus({ preventScroll: true });
  }
  const contagem = resultado.total === 0 ? 'Nenhum capítulo encontrado.'
    : resultado.total === 1 ? '1 capítulo' : resultado.total + ' capítulos';
  return (
    <nav className={estilos.sumario} aria-label="Sumário do manual">
      <h2>Sumário</h2>
      <label className={estilos.rotuloBusca} htmlFor={id}>Buscar no manual</label>
      <div className={estilos.campoBusca}>
        <Search size={17} aria-hidden="true" />
        <input id={id} ref={campo} type="search" value={busca} placeholder="Ex.: vínculo"
          aria-controls={id + '-lista'} onChange={(evento) => alterarBusca(evento.currentTarget.value)}
          onKeyDown={(evento) => {
            if (evento.key === 'Escape' && busca) { evento.preventDefault(); limpar(); }
          }} />
      </div>
      <div className={estilos.estadoBusca}>
        <span role="status" aria-atomic="true">{contagem}</span>
        {busca && <button type="button" onClick={limpar}>Limpar busca</button>}
      </div>
      {!resultado.total && <p className={estilos.dica}>Tente o nome de uma tela ou de uma tarefa.</p>}
      <div className={estilos.emLeitura} role="note" aria-label="Capítulo em leitura">
        <BookOpen size={16} aria-hidden="true" />
        <span>Em leitura<strong>{atual.titulo}</strong></span>
      </div>
      <div id={id + '-lista'} className={estilos.grupos}>
        {resultado.grupos.map((grupo) => (
          <section key={grupo.rotulo} className={estilos.grupo}>
            <h3>{grupo.rotulo}</h3>
            <ul>{grupo.itens.map(({ capitulo, tarefaEncontrada }) => (
              <li key={capitulo.id}>
                <Link to={enderecoManual(capitulo.id)} aria-current={capitulo.id === atual.id ? 'location' : undefined}>
                  {capitulo.titulo}
                </Link>
                {tarefaEncontrada && <Link className={estilos.achado} to={enderecoManual(capitulo.id, tarefaEncontrada)}>
                  <CornerDownRight size={14} aria-hidden="true" />{tarefaEncontrada.titulo}
                </Link>}
              </li>
            ))}</ul>
          </section>
        ))}
      </div>
    </nav>
  );
}

interface PropsIndiceCapitulo {
  readonly capitulo: CapituloManual;
  readonly secaoAtiva?: SecaoManual;
}

export function IndiceCapitulo({ capitulo, secaoAtiva }: PropsIndiceCapitulo): ReactElement | null {
  if (capitulo.secoes.length < 2) return null;
  return (
    <nav className={estilos.indice} aria-label="Neste capítulo">
      <h3>Neste capítulo</h3>
      <ul>{capitulo.secoes.map((secao) => (
        <li key={secao.id}><Link to={enderecoManual(capitulo.id, secao)}
          aria-current={secao.id === secaoAtiva?.id ? 'location' : undefined}>{secao.titulo}</Link></li>
      ))}</ul>
    </nav>
  );
}
