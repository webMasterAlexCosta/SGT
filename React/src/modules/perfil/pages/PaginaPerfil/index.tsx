import { observarFalha } from '../../../../core/http/falhaObservada';
import React, { useState, useRef, useEffect, useCallback, useId } from "react";
import { SENHA_MINIMA_UI, SENHA_MAXIMA_UI } from "../../../../core/security/politicaSenha.ts";
import { useLocation } from "react-router-dom";
import {
  UserCircle,
  Shield,
  Key,
  Mail,
  Building2,
  Camera,
  Loader2,
  Upload,
  X,
  ScanFace,
  BadgeInfo,
  Calendar,
  Clock,
  MapPin,
  ZoomIn,
  Move,
  Globe,
  MonitorSmartphone,
  Timer,
} from "lucide-react";

import { useAutenticacao } from "../../../auth/context";
import { ServicoPerfil } from "../../../../services/perfil/ServicoPerfil";
import { Botao, Cartao, CampoEntrada, JanelaModal } from "../../../../core/ui/EnvolucroDica";
import { ModalSegurancaSegundoFator } from "../../components/ModalSegurancaSegundoFator";
import { notificar } from "../../../../core/events";
import { CONFIG } from "../../../../core/config";
import { ePresidente, rotuloPerfil } from "../../../../core/security/roles";
import { carregarImagemParaRecorte } from "./imagemParaRecorte";
import estilos from "./index.module.css";

const obterContexto2D = (canvas: HTMLCanvasElement): CanvasRenderingContext2D => {
  const contexto = canvas.getContext('2d');
  if (!contexto) throw new TypeError('Contexto gráfico indisponível para processar a imagem.');
  return contexto;
};

interface PoliticaDaCamera {
  allowsFeature(recurso: 'camera'): boolean;
}

function politicaBloqueiaCamera(): boolean {
  const alvo = document as Document & {
    permissionsPolicy?: PoliticaDaCamera;
    featurePolicy?: PoliticaDaCamera;
  };
  const politica = alvo.permissionsPolicy ?? alvo.featurePolicy;
  return politica?.allowsFeature?.('camera') === false;
}

export const PaginaPerfil = () => {
  const { user, atualizarPerfil, atualizarInformacoesSessao, sessionExpiresAtEpochMs } = useAutenticacao();
  const localizacao: import("react-router-dom").Location<unknown> = useLocation();

  const [modalSenhaAberto, setModalSenhaAberto] = useState(false);
  const [modalTwoFactorAberto, setModalTwoFactorAberto] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(Boolean(user?.twoFactorEnabled));

  useEffect(() => {
    const parametros = new URLSearchParams(localizacao.search);
    if (parametros.get("security") === "2fa") {
      setModalTwoFactorAberto(true);
    }
  }, [localizacao.search]);

  useEffect(() => {
    if (!modalSenhaAberto) return undefined;

    const controlador = new AbortController();
    ServicoPerfil.buscarStatusSegundoFator({ signal: controlador.signal })
      .then((status) => setTwoFactorEnabled(Boolean(status?.enabled)))
      .catch(() => {});

    return () => controlador.abort();
  }, [modalSenhaAberto]);
  const [carregando, setCarregando] = useState(false);
  const [dadosSenha, setDadosSenha] = useState({
    current: "",
    newPass: "",
    confirmPass: "",
    token: "",
  });

  const [detalhesSessao, setDetalhesSessao] = useState<({ expiresAtUtc: import("../../../../contracts/shared").Instant; remainingSeconds: number; boundToDevice: boolean; lastSeenAt: import("../../../../contracts/shared").LocalDateTime | null; loginIp: string | null; userAgent: string | null; }) | null>(null);

  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const referenciaArquivoInput = useRef<HTMLElementTagNameMap['input'] | null>(null);
  const chaveCacheFotoPerfil = `${CONFIG.APP_NAME.toLowerCase()}_foto_url`;
  const [fotoLocal, setFotoLocal] = useState(
    ePresidente(user) ? user?.fotoUrl : localStorage.getItem(chaveCacheFotoPerfil) || user?.fotoUrl,
  );
  const [modalVisualizarFotoAberto, setModalVisualizarFotoAberto] =
    useState(false);

  const [modalRecorteAberto, setModalRecorteAberto] = useState(false);
  const [imagemParaRecortar, setImagemParaRecortar] = useState<HTMLImageElement | null>(null);
  const [zoomRecorte, setZoomRecorte] = useState(1);
  const [posicaoRecorte, setPosicaoRecorte] = useState({ x: 0, y: 0 });
  const [estaArrastando, setEstaArrastando] = useState(false);
  const inicioArraste = useRef({ x: 0, y: 0 });
  const referenciaCanvasRecorte = useRef<HTMLElementTagNameMap['canvas'] | null>(null);
  const cancelarPreparacaoFoto = useRef<(() => void) | null>(null);

  const [cameraAberta, setCameraAberta] = useState(false);
  const [estaAlinhado, setEstaAlinhado] = useState(false);
  const [progressoScan, setProgressoScan] = useState(0);
  const [dicaScan, setDicaScan] = useState("Iniciando câmera...");
  const [modelosCarregados, setModelosCarregados] = useState(false);
  const idAvisoCamera = useId();

  const referenciaVideo = useRef<HTMLElementTagNameMap['video'] | null>(null);
  const referenciaFluxoCamera = useRef<(MediaStream) | null>(null);
  const referenciaAnimacaoQuadro = useRef<(number) | null>(null);
  const geracaoCaptura = useRef(0);

  const lidarComMudancaSenha = useCallback((evento: React.ChangeEvent<HTMLInputElement>) => {
    const { name } = evento.target;
    const value = name === "token"
      ? evento.target.value.replace(/\D/g, "").slice(0, 6)
      : evento.target.value;
    setDadosSenha((estadoAnterior) => ({
      ...estadoAnterior,
      [name]: value,
    }));
  }, []);

  const urlBase = CONFIG.API_URL.replace(/\/api\/?$/, "");
  const urlFotoCompleta = fotoLocal ? `${urlBase}${fotoLocal}` : null;

  const analisarAgenteUsuario = useCallback((agente: (string | null | undefined)) => {
    if (!agente) return "Desconhecido";
    if (agente.includes("Edg")) return "Microsoft Edge";
    if (agente.includes("Chrome")) return "Google Chrome";
    if (agente.includes("Firefox")) return "Mozilla Firefox";
    if (agente.includes("Safari")) return "Apple Safari";
    return "Navegador Web";
  }, []);

  useEffect(() => {
    atualizarInformacoesSessao({ touch: false, skipLoading: true, silentError: true })
      .then((informacoes) => {
        if (informacoes?.session) setDetalhesSessao(informacoes.session);
      })
      .catch(() => {});
  }, [atualizarInformacoesSessao]);

  const cancelarFotoPendente = useCallback(() => {
    cancelarPreparacaoFoto.current?.();
    cancelarPreparacaoFoto.current = null;
  }, []);
  useEffect(() => cancelarFotoPendente, [cancelarFotoPendente]);

  const fecharRecorte = useCallback(() => {
    cancelarFotoPendente();
    setImagemParaRecortar(null);
    setEstaArrastando(false);
    setModalRecorteAberto(false);
  }, [cancelarFotoPendente]);

  const prepararRecorte = useCallback((origem: File | string) => {
    cancelarFotoPendente();
    setImagemParaRecortar(null);
    setZoomRecorte(1);
    setPosicaoRecorte({ x: 0, y: 0 });
    setModalRecorteAberto(true);
    const avisarFalha = () => {
      fecharRecorte();
      notificar("error", "Não foi possível abrir a foto. Escolha uma imagem PNG, JPEG ou WebP válida.");
    };
    try {
      cancelarPreparacaoFoto.current = carregarImagemParaRecorte(origem, (imagem) => {
        cancelarPreparacaoFoto.current = null;
        setImagemParaRecortar(imagem);
      }, avisarFalha);
    } catch {
      avisarFalha();
    }
  }, [cancelarFotoPendente, fecharRecorte]);

  const lidarComSelecaoArquivo = useCallback((evento: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = evento.currentTarget.files?.[0];
    if (!arquivo) return;
    evento.currentTarget.value = "";
    prepararRecorte(arquivo);
  }, [prepararRecorte]);

  const desenharPreviaRecorte = useCallback(() => {
    if (!imagemParaRecortar || !referenciaCanvasRecorte.current) return;
    const canvas = referenciaCanvasRecorte.current;
    try {
      const contexto = obterContexto2D(canvas);
      contexto.clearRect(0, 0, canvas.width, canvas.height);
      const escalaBase = Math.max(
        canvas.width / imagemParaRecortar.width,
        canvas.height / imagemParaRecortar.height,
      );
      const escalaFinal = escalaBase * zoomRecorte;
      const larguraDesejada = imagemParaRecortar.width * escalaFinal;
      const alturaDesejada = imagemParaRecortar.height * escalaFinal;
      const posicaoX = (canvas.width - larguraDesejada) / 2 + posicaoRecorte.x;
      const posicaoY = (canvas.height - alturaDesejada) / 2 + posicaoRecorte.y;
      contexto.drawImage(
        imagemParaRecortar,
        posicaoX,
        posicaoY,
        larguraDesejada,
        alturaDesejada,
      );
      contexto.fillStyle = "rgba(0, 0, 0, 0.6)";
      contexto.beginPath();
      contexto.rect(0, 0, canvas.width, canvas.height);
      contexto.arc(
        canvas.width / 2,
        canvas.height / 2,
        canvas.width / 2,
        0,
        Math.PI * 2,
        true,
      );
      contexto.fill();
      contexto.strokeStyle = "#facc15";
      contexto.lineWidth = 3;
      contexto.beginPath();
      contexto.arc(
        canvas.width / 2,
        canvas.height / 2,
        canvas.width / 2 - 2,
        0,
        Math.PI * 2,
      );
      contexto.stroke();
    } catch {
      fecharRecorte();
      notificar("error", "Não foi possível exibir o recorte da foto.");
    }
  }, [imagemParaRecortar, zoomRecorte, posicaoRecorte, fecharRecorte]);

  useEffect(() => {
    if (modalRecorteAberto) desenharPreviaRecorte();
  }, [modalRecorteAberto, desenharPreviaRecorte]);

  const lidarComInicioArrasteImagem = (evento: React.MouseEvent<HTMLElement>) => {
    setEstaArrastando(true);
    inicioArraste.current = {
      x: evento.clientX - posicaoRecorte.x,
      y: evento.clientY - posicaoRecorte.y,
    };
  };

  const lidarComArrasteImagem = (evento: React.MouseEvent<HTMLElement>) => {
    if (!estaArrastando) return;
    setPosicaoRecorte({
      x: evento.clientX - inicioArraste.current.x,
      y: evento.clientY - inicioArraste.current.y,
    });
  };

  const lidarComFimArrasteImagem = () => setEstaArrastando(false);

  const confirmarRecorteEEnviar = useCallback(() => {
    if (!imagemParaRecortar) return;
    setEnviandoFoto(true);
    fecharRecorte();
    try {
      const canvasFinal = document.createElement("canvas");
      canvasFinal.width = 300;
      canvasFinal.height = 300;
      const contextoFinal = obterContexto2D(canvasFinal);
      const escalaBase = Math.max(
        300 / imagemParaRecortar.width,
        300 / imagemParaRecortar.height,
      );
      const escalaFinal = escalaBase * zoomRecorte;
      const larguraDesejada = imagemParaRecortar.width * escalaFinal;
      const alturaDesejada = imagemParaRecortar.height * escalaFinal;
      const posicaoX = (300 - larguraDesejada) / 2 + posicaoRecorte.x;
      const posicaoY = (300 - alturaDesejada) / 2 + posicaoRecorte.y;

      contextoFinal.drawImage(
        imagemParaRecortar,
        posicaoX,
        posicaoY,
        larguraDesejada,
        alturaDesejada,
      );

      canvasFinal.toBlob(
        async (blob) => {
          if (!blob) {
            notificar("error", "Não foi possível gerar o recorte da foto.");
            setEnviandoFoto(false);
            return;
          }
          const arquivoBlob = new File(
            [blob],
            `avatar_recortado_${Date.now()}.jpg`,
            { type: "image/jpeg" },
          );
          try {
            const maximoBytesPermitido =
              CONFIG.UPLOAD_MAX_SIZE_MB * 1024 * 1024;
            if (arquivoBlob.size > maximoBytesPermitido) {
              notificar(
                "error",
                `A imagem deve ter no máximo ${CONFIG.UPLOAD_MAX_SIZE_MB}MB.`,
              );
              return;
            }
            const resposta = await ServicoPerfil.enviarAvatar(arquivoBlob);
            if (resposta?.fotoUrl) {
              setFotoLocal(resposta.fotoUrl);
              localStorage.setItem(chaveCacheFotoPerfil, resposta.fotoUrl);
            }
            await atualizarPerfil();
            notificar("success", "Foto de perfil atualizada com sucesso!");
          } catch (erro) {
            notificar("error", "Falha ao atualizar a foto.");
          } finally {
            setEnviandoFoto(false);
          }
        },
        "image/jpeg",
        0.95,
      );
    } catch {
      notificar("error", "Não foi possível gerar o recorte da foto.");
      setEnviandoFoto(false);
    }
  }, [imagemParaRecortar, zoomRecorte, posicaoRecorte, atualizarPerfil, chaveCacheFotoPerfil, fecharRecorte]);

  const pararCamera = useCallback(() => {
    geracaoCaptura.current += 1;
    const quadro = referenciaAnimacaoQuadro.current;
    referenciaAnimacaoQuadro.current = null;
    if (quadro !== null) cancelAnimationFrame(quadro);
    if (referenciaFluxoCamera.current) {
      referenciaFluxoCamera.current
        .getTracks()
        .forEach((track) => track.stop());
      referenciaFluxoCamera.current = null;
    }
    if (referenciaVideo.current) referenciaVideo.current.srcObject = null;
    setCameraAberta(false);
    setEstaAlinhado(false);
    setProgressoScan(0);
  }, []);

  useEffect(() => {
    return () => pararCamera();
  }, [pararCamera]);

  const capturarFoto = useCallback(() => {
    if (referenciaAnimacaoQuadro.current)
      cancelAnimationFrame(referenciaAnimacaoQuadro.current);
    if (!referenciaVideo.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = referenciaVideo.current.videoWidth;
    canvas.height = referenciaVideo.current.videoHeight;
    const contexto = obterContexto2D(canvas);
    contexto.translate(canvas.width, 0);
    contexto.scale(-1, 1);
    contexto.drawImage(
      referenciaVideo.current,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const dataUrlDaImagem = canvas.toDataURL("image/jpeg", 1.0);
    prepararRecorte(dataUrlDaImagem);
    pararCamera();
  }, [pararCamera, prepararRecorte]);

  // LAZY LOAD DO FACE-API
  const carregarModelosIA = useCallback(async (geracao: number) => {
    if (geracao !== geracaoCaptura.current) return;
    try {
      setDicaScan("A carregar modelos visuais...");
      const faceapi = await import("@vladmandic/face-api");
      if (geracao !== geracaoCaptura.current) return;
      await faceapi.nets.tinyFaceDetector.loadFromUri("/models");
      if (geracao !== geracaoCaptura.current) return;
      setModelosCarregados(true);
      setDicaScan("Modelos carregados! Enquadre o rosto no círculo.");
    } catch (erro) {
      if (geracao !== geracaoCaptura.current) return;
      console.error("Erro na IA:", erro);
      setDicaScan(
        "Falha na IA. Verifique se os modelos estão na pasta public/models.",
      );
    }
  }, []);

  // ===== INICIALIZAÇÃO DA CÂMERA CORRIGIDA =====
  const iniciarCamera = useCallback(async () => {
    if (politicaBloqueiaCamera()) return;
    const geracao = ++geracaoCaptura.current;
    try {
      setCameraAberta(true); // Abre o modal primeiro para a UI aparecer
      setDicaScan("Conectando à câmera...");
      
      let fluxoCamera: MediaStream;
      
      try {
        // TENTATIVA 1: Configuração ideal
        fluxoCamera = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
        });
      } catch (erroRestricao) {
        if (geracao !== geracaoCaptura.current) return;
        // Uma negação de consentimento não é um erro de restrição do vídeo.
        if (observarFalha(erroRestricao).name !== 'OverconstrainedError') throw erroRestricao;
        console.warn("Restrições ideais não suportadas, tentando fallback...", erroRestricao);
        // TENTATIVA 2: Fallback genérico para qualquer câmera (resolve o erro)
        fluxoCamera = await navigator.mediaDevices.getUserMedia({ video: true });
      }

      if (geracao !== geracaoCaptura.current) {
        fluxoCamera.getTracks().forEach((track) => track.stop());
        return;
      }
      referenciaFluxoCamera.current = fluxoCamera;
      setEstaAlinhado(false);
      setProgressoScan(0);
      setDicaScan("Carregando vídeo...");
      
      // Pequeno timeout para garantir que a tag <video> já foi renderizada no DOM
      setTimeout(() => {
        if (geracao === geracaoCaptura.current && referenciaVideo.current) {
          referenciaVideo.current.srcObject = fluxoCamera;
        }
      }, 150);

      if (!modelosCarregados) {
        void carregarModelosIA(geracao);
      } else {
          setDicaScan("Enquadre o rosto no círculo");
      }
      
    } catch (erroOriginal) {
      if (geracao !== geracaoCaptura.current) return;
      const erro = observarFalha(erroOriginal);

      console.error("Erro final ao acessar a câmera:", erroOriginal);
      setCameraAberta(false); // Fecha o modal
      
      // Tratamento claro para o usuário
      if (erro.name === 'NotFoundError' || erro.message?.includes('Requested device not found')) {
          notificar('error', 'Nenhuma câmera detectada no computador. Verifique o hardware.');
      } else if (erro.name === 'NotAllowedError') {
          notificar('error', 'Acesso negado à câmera. Verifique as permissões do navegador.');
      } else if (erro.name === 'NotReadableError') {
          notificar('error', 'Sua câmera já está em uso por outro programa (Zoom, Teams, etc).');
      } else {
          notificar('error', `Falha ao acessar a câmera: ${erro.message || erro.name}`);
      }
    }
  }, [modelosCarregados, carregarModelosIA]);

  useEffect(() => {
    const video = referenciaVideo.current;
    if (!cameraAberta || !video || !modelosCarregados) return;
    const geracao = geracaoCaptura.current;
    let cicloAtivo = true;
    let quadroDoCiclo: number | null = null;
    let alinhadoDesde = 0;
    let faceapiModulo: typeof import("@vladmandic/face-api") | null = null;
    // A importação ou detecção pode retornar depois de fechar ou trocar este vídeo.
    const cicloVigente = () =>
      cicloAtivo && geracao === geracaoCaptura.current && video === referenciaVideo.current;

    const agendarQuadro = () => {
      if (!cicloVigente()) return;
      quadroDoCiclo = requestAnimationFrame(verificarRosto);
      referenciaAnimacaoQuadro.current = quadroDoCiclo;
    };

    const verificarRosto = async () => {
      if (!cicloVigente()) return;
      if (referenciaAnimacaoQuadro.current === quadroDoCiclo) referenciaAnimacaoQuadro.current = null;
      quadroDoCiclo = null;
      if (video.readyState < 2) {
        agendarQuadro();
        return;
      }
      try {
        if (!faceapiModulo) {
          const modulo = await import("@vladmandic/face-api");
          if (!cicloVigente()) return;
          faceapiModulo = modulo;
        }

        const deteccao = await faceapiModulo.detectSingleFace(
          video,
          new faceapiModulo.TinyFaceDetectorOptions({
            inputSize: 224,
            scoreThreshold: 0.5,
          }),
        );
        if (!cicloVigente()) return;

        if (deteccao) {
          const rostoDetectado = deteccao.box;
          const larguraVideo = video.videoWidth;
          const alturaVideo = video.videoHeight;
          const dimensaoMinima = Math.min(larguraVideo, alturaVideo);
          const centroX = larguraVideo / 2;
          const centroY = alturaVideo / 2;
          const rostoX = rostoDetectado.x + rostoDetectado.width / 2;
          const rostoY = rostoDetectado.y + rostoDetectado.height / 2;

          const centralizadoX =
            Math.abs(rostoX - centroX) < dimensaoMinima * 0.15;
          const centralizadoY =
            Math.abs(rostoY - centroY) < dimensaoMinima * 0.15;
          const temTamanhoSuficiente =
            rostoDetectado.height > alturaVideo * 0.35;
          const naoETaoGrande = rostoDetectado.height < alturaVideo * 0.7;

          if (
            centralizadoX &&
            centralizadoY &&
            temTamanhoSuficiente &&
            naoETaoGrande
          ) {
            setEstaAlinhado(true);
            setDicaScan("Perfeito! Segure...");
            if (alinhadoDesde === 0) alinhadoDesde = Date.now();
            const progressoAtual = Math.min(
              ((Date.now() - alinhadoDesde) / 2000) * 100,
              100,
            );
            setProgressoScan(progressoAtual);
            if (progressoAtual >= 100) {
              if (cicloVigente()) capturarFoto();
              return;
            }
          } else {
            setEstaAlinhado(false);
            setProgressoScan(0);
            alinhadoDesde = 0;
            if (!temTamanhoSuficiente) setDicaScan("Aproxime-se mais");
            else if (!naoETaoGrande) setDicaScan("Afaste-se um pouco");
            else setDicaScan("Centralize o seu rosto");
          }
        } else {
          setEstaAlinhado(false);
          setProgressoScan(0);
          alinhadoDesde = 0;
          setDicaScan("Nenhum rosto detectado");
        }
      } catch (e) {}
      agendarQuadro();
    };

    agendarQuadro();
    return () => {
      cicloAtivo = false;
      if (quadroDoCiclo !== null) {
        cancelAnimationFrame(quadroDoCiclo);
        if (referenciaAnimacaoQuadro.current === quadroDoCiclo) referenciaAnimacaoQuadro.current = null;
      }
    };
  }, [cameraAberta, modelosCarregados, capturarFoto]);

  const lidarComEnvioSenha = useCallback(
    async (evento: React.FormEvent<HTMLFormElement>) => {
      evento.preventDefault();
      if (!dadosSenha.current) {
        notificar("error", "Informe a senha atual.");
        return;
      }
      if (dadosSenha.newPass.length < SENHA_MINIMA_UI) {
        notificar("error", `A nova senha deve ter no mínimo ${SENHA_MINIMA_UI} caracteres neste ambiente; o servidor valida a política final.`);
        return;
      }
      if (dadosSenha.newPass.length > SENHA_MAXIMA_UI) {
        notificar("error", "A nova senha deve ter no máximo 72 caracteres.");
        return;
      }
      if (dadosSenha.newPass === dadosSenha.current) {
        notificar("error", "A nova senha deve ser diferente da senha atual.");
        return;
      }
      if (dadosSenha.newPass !== dadosSenha.confirmPass) {
        notificar("error", "A nova senha e a confirmação não coincidem.");
        return;
      }
      if (twoFactorEnabled && !/^\d{6}$/.test(dadosSenha.token)) {
        notificar("error", "O código deve conter exatamente 6 dígitos.");
        return;
      }
      setCarregando(true);
      try {
        const resultado = await ServicoPerfil.alterarSenha(
          dadosSenha.current,
          dadosSenha.newPass,
          twoFactorEnabled ? dadosSenha.token : undefined,
        );
        if (resultado) {
          setDadosSenha({
            current: "",
            newPass: "",
            confirmPass: "",
            token: "",
          });
          setModalSenhaAberto(false);
          notificar("success", resultado?.message || "Senha alterada com sucesso.");

          // O backend preserva a sessão após a troca de senha. Revalide as
          // fontes autoritativas sem criar logout artificial no frontend.
          await atualizarPerfil();
          await atualizarInformacoesSessao({ touch: false, silentError: true });
        }
      } catch (e) {
      } finally {
        setCarregando(false);
      }
    },
    [dadosSenha, atualizarPerfil, atualizarInformacoesSessao, twoFactorEnabled],
  );

  if (!user) return null;
  const cameraBloqueada = politicaBloqueiaCamera();

  return (
    <div className={estilos.containerPagina}>
      <h1 className={estilos.tituloPagina}>Meu Perfil</h1>

      <div className={estilos.gradeContainer}>
        <div className={estilos.colunaEsquerda}>
          <Cartao className={estilos.conteudoCartaoPerfil}>
            <div className={estilos.envoltorioAvatar}>
              <div
                className={`${estilos.circuloAvatar} ${urlFotoCompleta ? estilos.circuloAvatarClicavel : ""}`}
                onClick={() => {
                  if (urlFotoCompleta) setModalVisualizarFotoAberto(true);
                }}
                title={urlFotoCompleta ? "Clique para ampliar" : ""}
              >
                {enviandoFoto ? (
                  <Loader2 size={40} className={estilos.animarGiro} />
                ) : urlFotoCompleta ? (
                  <img
                    src={urlFotoCompleta}
                    alt="Perfil"
                    className={estilos.imagemAvatar}
                  />
                ) : (
                  <UserCircle size={100} />
                )}
              </div>

              <div className={estilos.botoesAcao}>
                <button
                  onClick={() => referenciaArquivoInput.current?.click()}
                  disabled={enviandoFoto}
                  className={estilos.botaoUpload}
                  title="Fazer Upload de Foto"
                  aria-label="Enviar foto de perfil"
                  aria-describedby={cameraBloqueada ? idAvisoCamera : undefined}
                  type="button"
                >
                  <Upload size={16} />
                </button>
                {!cameraBloqueada && (
                  <button
                    onClick={iniciarCamera}
                    disabled={enviandoFoto || cameraAberta}
                    className={estilos.botaoCamera}
                    title="Tirar Foto"
                    aria-label="Tirar foto de perfil"
                    type="button"
                  >
                    <Camera size={16} />
                  </button>
                )}
              </div>
              <input
                type="file"
                ref={referenciaArquivoInput}
                onChange={lidarComSelecaoArquivo}
                accept="image/png, image/jpeg, image/webp"
                aria-label="Selecionar foto de perfil"
                className={estilos.oculto}
              />
            </div>

            {cameraBloqueada && (
              <p id={idAvisoCamera} className={estilos.avisoCamera}>
                A câmera está bloqueada pela política de segurança. Use Enviar foto de perfil para escolher uma imagem.
              </p>
            )}
            <h2 className={estilos.nomeUsuario}>{user?.username || "—"}</h2>
            <div className={estilos.envoltorioPapeis}>
              <span className={estilos.emblemaPapel}>
                {rotuloPerfil(user)}
              </span>
              {user?.isRetroactiveUnlocked && (
                <span className={estilos.emblemaRetroativo} title="Indicador histórico; não libera lançamentos fora da janela vigente.">
                  Marcador legado
                </span>
              )}
            </div>

            <div className={estilos.envoltorioBotaoSeguranca}>
              <button
                onClick={() => setModalTwoFactorAberto(true)}
                className={`${estilos.botaoSeguranca} ${estilos.botaoProtecaoAvancada}`}
                type="button"
              >
                <Shield size={16} /> Proteção Avançada (2FA)
              </button>
              <button
                onClick={() => setModalSenhaAberto(true)}
                className={estilos.botaoSeguranca}
                type="button"
              >
                <Key size={16} /> Alterar Senha
              </button>
            </div>
          </Cartao>
        </div>

        <div className={estilos.colunaDireita}>
          <div className={estilos.gradeCartoesDireita}>
            <Cartao title="Informações Pessoais" className={estilos.alturaTotal}>
              <div className={estilos.containerDetalhes}>
                <div
                  className={`${estilos.itemDetalhe} ${estilos.itemDetalheComBorda}`}
                >
                  <Mail size={18} className={estilos.iconeDetalhe} />
                  <div className={estilos.grupoTextoDetalhe}>
                    <span className={estilos.rotuloDetalhe}>
                      Email Corporativo
                    </span>
                    <span className={estilos.valorDetalhe}>
                      {user?.email || "Não informado"}
                    </span>
                  </div>
                </div>
                <div
                  className={`${estilos.itemDetalhe} ${estilos.itemDetalheComBorda}`}
                >
                  <BadgeInfo size={18} className={estilos.iconeDetalhe} />
                  <div className={estilos.grupoTextoDetalhe}>
                    <span className={estilos.rotuloDetalhe}>Matrícula</span>
                    <span className={estilos.valorDetalhe}>
                      {user?.matricula || "Não informada"}
                    </span>
                  </div>
                </div>
                <div className={estilos.itemDetalhe}>
                  <Calendar size={18} className={estilos.iconeDetalhe} />
                  <div className={estilos.grupoTextoDetalhe}>
                    <span className={estilos.rotuloDetalhe}>
                      Data de Inclusão
                    </span>
                    <span className={estilos.valorDetalhe}>
                      {user?.createdAt
                        ? new Date(user.createdAt).toLocaleDateString("pt-BR")
                        : "Desconhecido"}
                    </span>
                  </div>
                </div>
              </div>
            </Cartao>

            <Cartao title="Vínculo Funcional" className={estilos.alturaTotal}>
              <div className={estilos.containerDetalhes}>
                <div
                  className={`${estilos.itemDetalhe} ${estilos.itemDetalheComBorda}`}
                >
                  <Building2 size={18} className={estilos.iconeDetalhe} />
                  <div className={estilos.grupoTextoDetalhe}>
                    <span className={estilos.rotuloDetalhe}>
                      Lotação Principal
                    </span>
                    <span className={estilos.valorDetalhe}>
                      {user?.lotacao || "Não definida"}
                    </span>
                  </div>
                </div>
                <div className={estilos.itemDetalhe}>
                  <Clock size={18} className={estilos.iconeDetalhe} />
                  <div className={estilos.grupoTextoDetalhe}>
                    <span className={estilos.rotuloDetalhe}>
                      Turno / Jornada
                    </span>
                    <span className={estilos.valorDetalhe}>
                      {user?.turno || "Não definido"}
                    </span>
                  </div>
                </div>
              </div>

              {user?.vinculosGestao?.length > 0 && (
                <div className={estilos.secaoEscopoGestao}>
                  <span className={estilos.tituloEscopoGestao}>
                    Escopo de Gestão Autorizado
                  </span>
                  <div className={estilos.listaEscopos}>
                    {user.vinculosGestao.map((vinculo, indiceLista) => (
                      <span key={indiceLista} className={estilos.emblemaEscopo}>
                        <MapPin size={10} className={estilos.iconeEscopo} />{" "}
                        {vinculo.lotacaoNome} • {vinculo.jornadaNome}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </Cartao>
          </div>

          <Cartao title="Segurança e Sessão Ativa">
            <div className={estilos.containerDetalhes}>
              <div
                className={`${estilos.itemDetalhe} ${estilos.itemDetalheComBorda}`}
              >
                <Globe size={18} className={estilos.iconeDetalhe} />
                <div className={estilos.grupoTextoDetalhe}>
                  <span className={estilos.rotuloDetalhe}>
                    Endereço IP Localizado
                  </span>
                  <span className={estilos.valorDetalhe}>
                    {detalhesSessao?.loginIp || "Desconhecido"}
                  </span>
                </div>
              </div>
              <div
                className={`${estilos.itemDetalhe} ${estilos.itemDetalheComBorda}`}
              >
                <MonitorSmartphone size={18} className={estilos.iconeDetalhe} />
                <div className={estilos.grupoTextoDetalhe}>
                  <span className={estilos.rotuloDetalhe}>
                    Dispositivo / Navegador
                  </span>
                  <span
                    className={estilos.valorDetalhe}
                    title={(detalhesSessao?.userAgent) ?? undefined}
                  >
                    {analisarAgenteUsuario(detalhesSessao?.userAgent)}
                  </span>
                </div>
              </div>
              <div className={estilos.itemDetalhe}>
                <Timer size={18} className={estilos.iconeDetalhe} />
                <div className={estilos.grupoTextoDetalhe}>
                  <span className={estilos.rotuloDetalhe}>
                    Expiração da Autenticação
                  </span>
                  <span className={estilos.valorDetalhe}>
                    {sessionExpiresAtEpochMs
                      ? new Date(
                          Number(sessionExpiresAtEpochMs),
                        ).toLocaleTimeString("pt-BR")
                      : "N/A"}
                  </span>
                </div>
              </div>
            </div>
          </Cartao>
        </div>
      </div>

      {modalVisualizarFotoAberto && urlFotoCompleta && (
        <JanelaModal
          isOpen={modalVisualizarFotoAberto}
          onClose={() => setModalVisualizarFotoAberto(false)}
          title="Foto de Perfil"
          maxWidth="max-w-lg"
        >
          <div className={estilos.envoltorioImagemAmpliada}>
            <img
              src={urlFotoCompleta}
              alt="Perfil Ampliado"
              className={estilos.imagemAmpliada}
            />
          </div>
          <div className={estilos.rodapeModalGeral}>
            <Botao
              variant="secondary"
              onClick={() => setModalVisualizarFotoAberto(false)}
            >
              Fechar
            </Botao>
          </div>
        </JanelaModal>
      )}

      {modalRecorteAberto && (
        <JanelaModal
          isOpen={modalRecorteAberto}
          onClose={fecharRecorte}
          title="Ajustar Foto"
          maxWidth="max-w-md"
        >
          {!imagemParaRecortar && <p className={estilos.textoInstrucaoRecorte} role="status">Preparando a prévia da foto…</p>}
          {imagemParaRecortar && <div className={estilos.conteudoModalRecorte}>
            <p className={estilos.textoInstrucaoRecorte}>
              <b>Clique e arraste</b> a imagem para centralizar o seu rosto
              dentro do círculo e utilize a barra para ajustar o zoom.
            </p>
            <div
              className={estilos.areaRecorte}
              onMouseDown={lidarComInicioArrasteImagem}
              onMouseMove={lidarComArrasteImagem}
              onMouseUp={lidarComFimArrasteImagem}
              onMouseLeave={lidarComFimArrasteImagem}
            >
              <canvas
                ref={referenciaCanvasRecorte}
                width={300}
                height={300}
                className={estilos.blocoCanvas}
              />
            </div>
            <div className={estilos.controlesZoom}>
              <Move
                size={16}
                className={`${estilos.iconeDeslizante} ${estilos.iconeDeslizanteCinza}`}
              />
              <input
                type="range"
                min="1"
                max="4"
                step="0.05"
                value={zoomRecorte}
                onChange={(eventoIntervalo) =>
                  setZoomRecorte(parseFloat(eventoIntervalo.target.value))
                }
                className={estilos.deslizanteZoom}
                aria-label="Zoom da foto de perfil"
              />
              <ZoomIn
                size={18}
                className={`${estilos.iconeDeslizante} ${estilos.iconeDeslizanteAzul}`}
              />
            </div>
          </div>}
          <div className={estilos.rodapeModalRecorte}>
            <Botao variant="secondary" onClick={fecharRecorte}>Cancelar</Botao>
            <Botao onClick={confirmarRecorteEEnviar} disabled={!imagemParaRecortar}>Salvar Foto</Botao>
          </div>
        </JanelaModal>
      )}

      <ModalSegurancaSegundoFator
        isOpen={modalTwoFactorAberto}
        onClose={() => setModalTwoFactorAberto(false)}
        onStatusChange={async (ativo) => {
          setTwoFactorEnabled(ativo);
          await atualizarPerfil();
          await atualizarInformacoesSessao({ touch: false, silentError: true });
        }}
      />

      {modalSenhaAberto && (
        <JanelaModal
          isOpen={modalSenhaAberto}
          onClose={() => setModalSenhaAberto(false)}
          title="Alterar Senha de Acesso"
          maxWidth="max-w-lg"
        >
          <div className={estilos.secaoTrocarSenha}>
            <div className={estilos.cabecalhoTrocaSenha}>
              <Key size={20} />
              <div>
                <h4>Defina uma nova senha de acesso</h4>
                <p>
                  Informe sua senha atual e escolha uma nova senha. Se o 2FA estiver
                  ativo, confirme também o código do aplicativo autenticador.
                </p>
              </div>
            </div>
            <form
              onSubmit={lidarComEnvioSenha}
              className={estilos.formularioSenha}
            >
              <CampoEntrada
                label="Senha Atual"
                type="password"
                name="current"
                value={dadosSenha.current}
                onChange={lidarComMudancaSenha}
                maxLength={SENHA_MAXIMA_UI}
                required
              />
              <div className={estilos.gradeSenhasNovas}>
                <CampoEntrada
                  label="Nova Senha"
                  type="password"
                  name="newPass"
                  value={dadosSenha.newPass}
                  onChange={lidarComMudancaSenha}
                  minLength={SENHA_MINIMA_UI}
                  maxLength={SENHA_MAXIMA_UI}
                  required
                />
                <CampoEntrada
                  label="Confirmar Nova Senha"
                  type="password"
                  name="confirmPass"
                  value={dadosSenha.confirmPass}
                  onChange={lidarComMudancaSenha}
                  minLength={SENHA_MINIMA_UI}
                  maxLength={SENHA_MAXIMA_UI}
                  required
                />
              </div>
              {twoFactorEnabled && (
                <div className={estilos.caixa2FA}>
                  <label htmlFor="perfil-token-2fa" className={estilos.rotulo2FA}>
                    Validação 2FA (6 dígitos)
                  </label>
                  <input
                    id="perfil-token-2fa"
                    type="text"
                    name="token"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    placeholder="000000"
                    className={estilos.entrada2FA}
                    value={dadosSenha.token}
                    onChange={lidarComMudancaSenha}
                    required
                    autoComplete="off"
                  />
                </div>
              )}
              <div className={estilos.rodapeModalGeral}>
                <Botao
                  variant="secondary"
                  onClick={() => setModalSenhaAberto(false)}
                  type="button"
                >
                  Fechar
                </Botao>
                <Botao type="submit" disabled={carregando}>
                  {carregando ? "Salvando..." : "Confirmar Nova Senha"}
                </Botao>
              </div>
            </form>
          </div>
        </JanelaModal>
      )}

      {cameraAberta && (
        <div className={estilos.sobreposicaoModalCamera}>
          <div className={estilos.conteudoModalCamera}>
            <div className={estilos.cabecalhoModalCamera}>
              <h3 className={estilos.tituloModalCamera}>
                <ScanFace size={20} className={estilos.iconeFace} /> Captura
                Inteligente
              </h3>
              <button
                onClick={pararCamera}
                type="button"
                className={estilos.botaoFecharCamera}
                aria-label="Fechar captura pela câmera"
              >
                <X size={18} />
              </button>
            </div>
            <div className={estilos.containerVideo}>
              <video
                ref={referenciaVideo}
                autoPlay
                playsInline
                muted
                className={estilos.videoCamera}
              />
              <div className={estilos.envoltorioAnel}>
                <div
                  className={`${estilos.anelCamera} ${estaAlinhado ? estilos.anelAlinhado : ""}`}
                >
                  {estaAlinhado && modelosCarregados && (
                    <svg className={estilos.svgProgresso} viewBox="0 0 100 100">
                      <circle
                        cx="50"
                        cy="50"
                        r="48"
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="4"
                        strokeDasharray="301.59"
                        strokeDashoffset={
                          301.59 - (progressoScan / 100) * 301.59
                        }
                        className={estilos.circuloProgresso}
                      />
                    </svg>
                  )}
                </div>
              </div>
              <div className={estilos.containerDicaScan}>
                <p
                  className={`${estilos.dicaScan} ${estaAlinhado ? estilos.dicaScanAlinhada : ""}`}
                >
                  {dicaScan}
                </p>
              </div>
            </div>
            <div className={estilos.rodapeModalCamera}>
              <button
                type="button"
                onClick={pararCamera}
                className={estilos.botaoSecundarioModal}
              >
                Cancelar Captura
              </button>
              {!modelosCarregados && dicaScan.includes("Falha") && (
                <button
                  type="button"
                  onClick={capturarFoto}
                  className={estilos.botaoCapturaManual}
                >
                  <Camera size={18} /> Capturar Manualmente
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
