import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { BookOpen, CheckCircle2, Play, ZoomIn } from 'lucide-react';
import { Link } from 'react-router-dom';
import { enderecoManual } from './NavegacaoManual';
import { acompanharAlternanciaDaLegenda, separarLegendasContiguas } from './legendasManual';
import { obterMidiaManual, urlMidiaManual } from './midiasManual';
import type { IdJornadaDidatica, JornadaDidatica, MidiaPublicadaManual, PassoDidatico } from './tipos';
import estilos from './JornadaGuiada.module.css';

interface PropsJornadasDoPerfil {
  readonly jornadas: readonly JornadaDidatica[];
}

export function JornadasDoPerfil({ jornadas }: PropsJornadasDoPerfil): ReactElement | null {
  if (!jornadas.length) return null;
  return (
    <nav className={estilos.entrada} aria-label="Jornadas guiadas">
      <BookOpen size={20} aria-hidden="true" />
      <div>
        <h2>Aprenda passo a passo</h2>
        <p>Veja o que fazer, como a tela responde e o que conferir antes de continuar.</p>
        <ul>{jornadas.map((jornada) => (
          <li key={jornada.id}><Link to={enderecoManual(jornada.idCapitulo, { id: jornada.idSecao })}>{jornada.titulo}</Link></li>
        ))}</ul>
      </div>
    </nav>
  );
}

interface PropsCapturaDoPasso {
  readonly jornada: IdJornadaDidatica;
  readonly passo: PassoDidatico;
  readonly numero: number;
}

function CapturaDoPasso({ jornada, passo, numero }: PropsCapturaDoPasso): ReactElement {
  const [falhou, setFalhou] = useState(false);
  const url = urlMidiaManual(jornada, `${passo.id}.png`);
  if (falhou) return <p className={estilos.recado}>Captura indisponível. Use a instrução e o resultado esperado acima.</p>;

  return (
    <figure className={estilos.captura}>
      <a href={url} target="_blank" rel="noopener noreferrer" title="Abre a imagem em nova aba"
        aria-label={'Ampliar captura do passo ' + numero}>
        <img src={url} alt={passo.captura.descricao} loading="lazy" decoding="async" onError={() => setFalhou(true)} />
        <span><ZoomIn size={16} aria-hidden="true" /> Ampliar captura do passo {numero}</span>
      </a>
      <figcaption>Passo {numero} em uma sessão de demonstração.</figcaption>
    </figure>
  );
}

interface PropsVideoDaJornada {
  readonly jornada: JornadaDidatica;
  readonly midia: MidiaPublicadaManual;
}

function formatarInstante(inicioMs: number): string {
  const total = Math.floor(inicioMs / 1000);
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

function VideoDaJornada({ jornada, midia }: PropsVideoDaJornada): ReactElement {
  const [aberto, setAberto] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [legendaFalhou, setLegendaFalhou] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const seekPendente = useRef<number | null>(null);
  const idPainel = useId();

  function irPara(inicioMs: number): void {
    const elemento = video.current;
    if (!elemento) return;
    if (elemento.readyState < 1) {
      seekPendente.current = inicioMs;
      return;
    }
    const segundos = inicioMs / 1000;
    elemento.currentTime = Number.isFinite(elemento.duration) ? Math.min(segundos, elemento.duration) : segundos;
  }

  if (falhou) return <p className={estilos.recado} role="status">
    Não foi possível reproduzir o vídeo. O passo a passo continua disponível.
  </p>;

  return (
    <div className={estilos.blocoVideo}>
      <button type="button" className={estilos.botao} aria-expanded={aberto} aria-controls={idPainel}
        onClick={() => { seekPendente.current = null; setAberto(!aberto); }}>
        <Play size={16} aria-hidden="true" />{aberto ? 'Fechar vídeo' : 'Assistir ao vídeo'}
      </button>
      <div id={idPainel} hidden={!aberto}>
        {aberto && <>
          <video className={estilos.video} ref={video} src={urlMidiaManual(jornada.id, 'jornada.mp4')}
            aria-label={'Vídeo: ' + jornada.titulo} controls playsInline preload="metadata" crossOrigin="use-credentials"
            onLoadedMetadata={() => {
              const pendente = seekPendente.current;
              seekPendente.current = null;
              if (pendente !== null) irPara(pendente);
            }}
            onError={() => setFalhou(true)}>
            {/* load e error do track não borbulham. */}
            <track ref={acompanharAlternanciaDaLegenda} kind="captions" srcLang="pt-BR" label="Português (Brasil)"
              src={urlMidiaManual(jornada.id, 'legendas.vtt')} default
              onLoadCapture={(evento) => separarLegendasContiguas(evento.currentTarget.track)}
              onErrorCapture={() => setLegendaFalhou(true)} />
            Seu navegador não reproduz este vídeo. Use o passo a passo abaixo.
          </video>
          {legendaFalhou && <p className={estilos.recado} role="status">
            Não foi possível carregar as legendas. O texto de todos os passos está disponível abaixo.
          </p>}
          <h5>Ir a uma etapa do vídeo</h5>
          <ol className={estilos.marcadores} aria-label="Etapas do vídeo">
            {midia.passos.map((marcador, indice) => <li key={marcador.id}>
              <button type="button" className={estilos.botaoMarcador}
                onClick={() => irPara(marcador.inicioMs)}>
                Passo {indice + 1} · {formatarInstante(marcador.inicioMs)} · {jornada.passos[indice]?.titulo}
              </button>
            </li>)}
          </ol>
        </>}
      </div>
    </div>
  );
}

interface PropsJornadaGuiada { readonly jornada: JornadaDidatica }
type EstadoMidia = 'carregando' | 'indisponivel' | MidiaPublicadaManual;

export function JornadaGuiada({ jornada }: PropsJornadaGuiada): ReactElement {
  const titulo = useId();
  const [publicacao, setPublicacao] = useState<EstadoMidia>('carregando');
  useEffect(() => {
    const solicitacao = new AbortController();
    void obterMidiaManual(jornada, solicitacao.signal)
      .then((resultado) => {
        if (!solicitacao.signal.aborted) setPublicacao(resultado ?? 'indisponivel');
      })
      .catch(() => {
        if (!solicitacao.signal.aborted) setPublicacao('indisponivel');
      });
    return () => solicitacao.abort();
  }, [jornada]);
  const midia = typeof publicacao === 'object' && publicacao.idJornada === jornada.id ? publicacao : null;

  return (
    <section className={estilos.roteiro} aria-labelledby={titulo}>
      <header className={estilos.cabecalho}>
        <span>Jornada guiada · {jornada.passos.length} passos</span>
        <h4 id={titulo}>{jornada.titulo}</h4>
        <div className={estilos.preparo}>
          <strong>Antes de começar</strong>
          <ul>{jornada.antes.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      </header>
      {midia ? <VideoDaJornada jornada={jornada} midia={midia} />
        : <p className={estilos.recado} role="status">{publicacao === 'carregando' ? 'Verificando mídia disponível…'
          : 'Ainda não há vídeo nem capturas publicados para esta jornada. Siga o passo a passo abaixo.'}</p>}

      <ol className={estilos.passos}>
        {jornada.passos.map((passo, indice) => (
          <li className={estilos.passo} key={passo.id}>
            <h5>{passo.titulo}</h5>
            <p>{passo.acao}</p>
            <div className={estilos.resultado}>
              <CheckCircle2 size={18} aria-hidden="true" />
              <div><strong>Resultado esperado</strong><p>{passo.resultado}</p></div>
            </div>
            {midia && <CapturaDoPasso jornada={jornada.id} passo={passo} numero={indice + 1} />}
          </li>
        ))}
      </ol>
    </section>
  );
}
