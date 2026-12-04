import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../src/contracts/auth';
import { PaginaPerfil } from '../src/modules/perfil/pages/PaginaPerfil';

type RostoSintetico = { box: { x: number; y: number; width: number; height: number } };

const { getUserMedia, notificar, carregarModelo, detectarRosto, enviarAvatar, auth } = vi.hoisted(() => {
  const user: AuthenticatedUser = {
    username: 'conta-sintetica', autoridade: 'PERFIL_OPERACIONAL', perfil: 'OPERACIONAL', vinculosGestao: [],
    lotacao: null, forceChangePassword: false, isRetroactiveUnlocked: false, twoFactorEnabled: false, twoFactorVerified: false,
  };
  return {
    getUserMedia: vi.fn<MediaDevices['getUserMedia']>(),
    notificar: vi.fn(),
    carregarModelo: vi.fn(async () => {}),
    detectarRosto: vi.fn<(video: HTMLVideoElement) => Promise<RostoSintetico | undefined>>(),
    enviarAvatar: vi.fn<(arquivo: File) => Promise<{ fotoUrl: string }>>(),
    auth: { user, atualizarPerfil: async () => {}, atualizarInformacoesSessao: async () => ({ session: null }) },
  };
});

vi.mock('../src/modules/auth/context', () => ({ useAutenticacao: () => auth }));
vi.mock('../src/core/events', () => ({ notificar }));
vi.mock('../src/modules/perfil/components/ModalSegurancaSegundoFator', () => ({ ModalSegurancaSegundoFator: () => null }));
vi.mock('../src/services/perfil/ServicoPerfil', () => ({ ServicoPerfil: { enviarAvatar } }));
vi.mock('@vladmandic/face-api', () => ({
  nets: { tinyFaceDetector: { loadFromUri: carregarModelo } },
  detectSingleFace: detectarRosto,
  TinyFaceDetectorOptions: class {},
}));

const propriedadesTemporarias = [
  [document, 'permissionsPolicy'],
  [document, 'featurePolicy'],
  [navigator, 'mediaDevices'],
] as const;
const originais = propriedadesTemporarias.map(([alvo, chave]) => Object.getOwnPropertyDescriptor(alvo, chave));

function definirPolitica(api: 'permissionsPolicy' | 'featurePolicy', permite: boolean) {
  const allowsFeature = vi.fn(() => permite);
  Object.defineProperty(document, api, { configurable: true, value: { allowsFeature } });
  return allowsFeature;
}

function abrirPerfil() {
  return render(<MemoryRouter><PaginaPerfil /></MemoryRouter>);
}

function fluxoDeTeste() {
  const parar = vi.fn();
  const fluxo = { getTracks: () => [{ stop: parar }] } as unknown as MediaStream;
  return { fluxo, parar };
}

beforeEach(() => {
  getUserMedia.mockReset();
  enviarAvatar.mockReset();
  carregarModelo.mockReset().mockResolvedValue(undefined);
  detectarRosto.mockReset().mockResolvedValue(undefined);
  notificar.mockClear();
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  propriedadesTemporarias.forEach(([alvo, chave], indice) => {
    const original = originais[indice];
    if (original) Object.defineProperty(alvo, chave, original);
    else Reflect.deleteProperty(alvo, chave);
  });
  vi.restoreAllMocks();
});

it.each(['permissionsPolicy', 'featurePolicy'] as const)('respeita o bloqueio informado por %s e mantém o envio do arquivo', async (api) => {
  if (api === 'permissionsPolicy') definirPolitica('featurePolicy', true);
  const permite = definirPolitica(api, false);
  abrirPerfil();
  expect(await screen.findByText(/câmera está bloqueada pela política de segurança/i)).toBeInTheDocument();
  expect(permite).toHaveBeenCalledWith('camera');
  expect(screen.queryByRole('button', { name: /tirar foto/i })).not.toBeInTheDocument();
  const seletor = screen.getByLabelText('Selecionar foto de perfil');
  const abrirArquivo = vi.spyOn(seletor, 'click').mockImplementation(() => {});
  const enviarFoto = screen.getByRole('button', { name: 'Enviar foto de perfil' });
  expect(enviarFoto).toHaveAccessibleDescription(/câmera está bloqueada pela política de segurança/i);
  fireEvent.click(enviarFoto);
  expect(abrirArquivo).toHaveBeenCalledOnce();
  expect(seletor).toHaveAttribute('accept', 'image/png, image/jpeg, image/webp');
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(carregarModelo).not.toHaveBeenCalled();
});

it('não solicita acesso sem ação da pessoa, mesmo quando o navegador não expõe a consulta da política', async () => {
  abrirPerfil();
  expect(await screen.findByRole('button', { name: /tirar foto/i })).toBeEnabled();
  expect(getUserMedia).not.toHaveBeenCalled();
});

it('não repete uma solicitação negada pelo navegador', async () => {
  definirPolitica('featurePolicy', true);
  getUserMedia.mockRejectedValue(new DOMException('Negada', 'NotAllowedError'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  abrirPerfil();
  const tirarFoto = await screen.findByRole('button', { name: /tirar foto/i });
  expect(getUserMedia).not.toHaveBeenCalled();
  fireEvent.click(tirarFoto);
  await waitFor(() => expect(notificar).toHaveBeenCalledWith('error', expect.stringMatching(/Acesso negado à câmera/)));
  expect(getUserMedia).toHaveBeenCalledOnce();
  expect(screen.queryByText('Captura Inteligente')).not.toBeInTheDocument();
  expect(carregarModelo).not.toHaveBeenCalled();
});

it('encerra um fluxo que só foi concedido após o cancelamento, antes de abrir câmera ou carregar modelos', async () => {
  definirPolitica('featurePolicy', true);
  const { fluxo, parar } = fluxoDeTeste();
  let conceder!: (fluxo: MediaStream) => void;
  getUserMedia.mockReturnValue(new Promise((resolve) => { conceder = resolve; }));
  abrirPerfil();
  fireEvent.click(await screen.findByRole('button', { name: /tirar foto/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar Captura' }));
  await act(async () => conceder(fluxo));
  expect(parar).toHaveBeenCalledOnce();
  expect(carregarModelo).not.toHaveBeenCalled();
  expect(screen.queryByText('Captura Inteligente')).not.toBeInTheDocument();
});

it('honra o consentimento e encerra a captura após usar o fallback de restrições', async () => {
  definirPolitica('permissionsPolicy', true);
  const { fluxo, parar } = fluxoDeTeste();
  getUserMedia.mockRejectedValueOnce(new DOMException('Restrição não atendida', 'OverconstrainedError'));
  getUserMedia.mockResolvedValueOnce(fluxo);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  abrirPerfil();
  fireEvent.click(await screen.findByRole('button', { name: /tirar foto/i }));
  expect(await screen.findByText(/modelos carregados/i)).toBeInTheDocument();
  expect(getUserMedia).toHaveBeenCalledTimes(2);
  expect(getUserMedia).toHaveBeenLastCalledWith({ video: true });
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar Captura' }));
  expect(parar).toHaveBeenCalledOnce();
  expect(screen.queryByText('Captura Inteligente')).not.toBeInTheDocument();
});

function controlarQuadrosDaCamera() {
  let identificador = 0;
  const agenda = new Map<number, FrameRequestCallback>();
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
    identificador += 1;
    agenda.set(identificador, callback);
    return identificador;
  });
  vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => { agenda.delete(id); });
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(2);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480);
  return {
    pendentes: () => Array.from(agenda.keys()),
    rodarProximo() {
      const primeiro = agenda.entries().next().value;
      if (!primeiro) throw new Error('A câmera não agendou a verificação esperada.');
      const [id, callback] = primeiro;
      agenda.delete(id);
      callback(0);
    },
  };
}

it('não executa a detecção quando o ciclo antigo é fechado durante a importação do módulo', async () => {
  definirPolitica('featurePolicy', true);
  const { fluxo, parar } = fluxoDeTeste();
  getUserMedia.mockResolvedValueOnce(fluxo);
  const quadros = controlarQuadrosDaCamera();
  abrirPerfil();
  fireEvent.click(await screen.findByRole('button', { name: 'Tirar foto de perfil' }));
  await screen.findByText(/modelos carregados/i);
  const cancelar = screen.getByRole('button', { name: 'Cancelar Captura' });
  expect(quadros.pendentes()).toHaveLength(1);
  await act(async () => {
    quadros.rodarProximo();
    fireEvent.click(cancelar);
    await vi.dynamicImportSettled();
  });
  expect(parar).toHaveBeenCalledOnce();
  expect(detectarRosto).not.toHaveBeenCalled();
  expect(quadros.pendentes()).toEqual([]);
});

it('ignora uma detecção antiga após reabrir a câmera, sem capturar foto nem deixar outro quadro pendente', async () => {
  definirPolitica('permissionsPolicy', true);
  const primeira = fluxoDeTeste();
  const segunda = fluxoDeTeste();
  getUserMedia.mockResolvedValueOnce(primeira.fluxo).mockResolvedValueOnce(segunda.fluxo);
  const quadros = controlarQuadrosDaCamera();
  const relogio = vi.spyOn(Date, 'now').mockReturnValue(1_000);
  const tocarCanvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const rostoCentrado = { box: { x: 200, y: 120, width: 240, height: 240 } };
  let concluirDeteccao!: (valor: RostoSintetico) => void;
  detectarRosto
    .mockResolvedValueOnce(rostoCentrado)
    .mockReturnValueOnce(new Promise((resolve) => { concluirDeteccao = resolve; }));
  const { container } = abrirPerfil();
  fireEvent.click(await screen.findByRole('button', { name: 'Tirar foto de perfil' }));
  await screen.findByText(/modelos carregados/i);
  await act(async () => {
    quadros.rodarProximo();
    await vi.dynamicImportSettled();
  });
  expect(screen.getByText('Perfeito! Segure...')).toBeInTheDocument();
  await act(async () => quadros.rodarProximo());
  expect(detectarRosto).toHaveBeenCalledTimes(2);
  const videoAntigo = detectarRosto.mock.calls[1][0];
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar Captura' }));
  expect(primeira.parar).toHaveBeenCalledOnce();
  expect(quadros.pendentes()).toEqual([]);

  fireEvent.click(screen.getByRole('button', { name: 'Tirar foto de perfil' }));
  await screen.findByText(/^Enquadre o rosto no círculo$/);
  expect(container.querySelector('video')).not.toBe(videoAntigo);
  const quadrosAtuais = quadros.pendentes();
  expect(quadrosAtuais).toHaveLength(1);
  relogio.mockReturnValue(3_501);
  await act(async () => concluirDeteccao(rostoCentrado));
  expect(tocarCanvas).not.toHaveBeenCalled();
  expect(screen.queryByText('Perfeito! Segure...')).not.toBeInTheDocument();
  expect(quadros.pendentes()).toEqual(quadrosAtuais);
  expect(segunda.parar).not.toHaveBeenCalled();
  // A proteção não deixa o novo ciclo preso; ele deve usar seu próprio vídeo.
  await act(async () => {
    quadros.rodarProximo();
    await vi.dynamicImportSettled();
  });
  expect(detectarRosto).toHaveBeenCalledTimes(3);
  expect(detectarRosto.mock.calls[2][0]).toBe(container.querySelector('video'));
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar Captura' }));
  expect(segunda.parar).toHaveBeenCalledOnce();
  expect(quadros.pendentes()).toEqual([]);
});

it('não sinaliza modelos prontos para uma segunda câmera por causa do carregamento antigo', async () => {
  definirPolitica('featurePolicy', true);
  getUserMedia.mockResolvedValueOnce(fluxoDeTeste().fluxo).mockResolvedValueOnce(fluxoDeTeste().fluxo);
  const quadros = controlarQuadrosDaCamera();
  let concluirPrimeiro!: () => void;
  let concluirSegundo!: () => void;
  carregarModelo
    .mockReturnValueOnce(new Promise((resolve) => { concluirPrimeiro = resolve; }))
    .mockReturnValueOnce(new Promise((resolve) => { concluirSegundo = resolve; }));
  abrirPerfil();
  fireEvent.click(await screen.findByRole('button', { name: 'Tirar foto de perfil' }));
  await waitFor(() => expect(carregarModelo).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar Captura' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tirar foto de perfil' }));
  await waitFor(() => expect(carregarModelo).toHaveBeenCalledTimes(2));

  await act(async () => concluirPrimeiro());
  expect(screen.queryByText(/modelos carregados/i)).not.toBeInTheDocument();
  expect(quadros.pendentes()).toEqual([]);
  await act(async () => concluirSegundo());
  expect(screen.getByText(/modelos carregados/i)).toBeInTheDocument();
  expect(quadros.pendentes()).toHaveLength(1);
});

function simularDecodificacao(falhar = false) {
  const enderecos: string[] = [];
  vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement, url) {
    enderecos.push(url);
    this.width = 400;
    this.height = 300;
    queueMicrotask(() => this.dispatchEvent(new Event(falhar ? 'error' : 'load')));
  });
  const contexto = {
    clearRect: vi.fn(), drawImage: vi.fn(), fillStyle: '', beginPath: vi.fn(), rect: vi.fn(), arc: vi.fn(),
    fill: vi.fn(), strokeStyle: '', lineWidth: 0, stroke: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(contexto as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, tipo) => {
    callback(new Blob(['JPEG sintético do recorte'], { type: tipo }));
  });
  return { enderecos, contexto };
}

function escolherFoto(nome = 'sintetica.webp', tipo = 'image/webp'): void {
  const arquivo = new File([new Uint8Array([1, 2, 3])], nome, { type: tipo });
  fireEvent.change(screen.getByLabelText('Selecionar foto de perfil'), { target: { files: [arquivo] } });
}

it('com câmera bloqueada, prepara a prévia por data URL permitida e só envia o JPEG recortado após confirmação', async () => {
  definirPolitica('featurePolicy', false);
  const { enderecos, contexto } = simularDecodificacao();
  enviarAvatar.mockResolvedValueOnce({ fotoUrl: '/api/perfil/avatares/sintetica.jpg' });
  abrirPerfil();
  await screen.findByRole('button', { name: 'Enviar foto de perfil' });
  escolherFoto();
  expect(screen.getByRole('dialog', { name: 'Ajustar Foto' })).toBeInTheDocument();
  const salvar = screen.getByRole('button', { name: 'Salvar Foto' });
  expect(salvar).toBeDisabled();
  expect(screen.getByText(/preparando a prévia/i)).toBeInTheDocument();

  await waitFor(() => expect(salvar).toBeEnabled());
  expect(enderecos).toEqual(['data:image/webp;base64,AQID']);
  expect(contexto.drawImage).toHaveBeenCalledWith(expect.any(HTMLImageElement), -50, 0, 400, 300);
  expect(enviarAvatar).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('slider', { name: 'Zoom da foto de perfil' }), { target: { value: '2' } });
  fireEvent.click(salvar);
  await waitFor(() => expect(enviarAvatar).toHaveBeenCalledOnce());
  expect(contexto.drawImage).toHaveBeenLastCalledWith(expect.any(HTMLImageElement), -250, -150, 800, 600);
  const arquivo = enviarAvatar.mock.calls[0][0];
  expect(arquivo).toBeInstanceOf(File);
  expect(arquivo.type).toBe('image/jpeg');
  expect(arquivo.name).toMatch(/^avatar_recortado_\d+\.jpg$/);
  expect(getUserMedia).not.toHaveBeenCalled();
});

it('cancela a leitura antiga ao trocar o arquivo e ao fechar, sem reabrir a prévia por eventos tardios', async () => {
  const { enderecos } = simularDecodificacao();
  const leitores: FileReader[] = [];
  const abortados: FileReader[] = [];
  vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
    leitores.push(this);
    Object.defineProperty(this, 'readyState', { configurable: true, value: FileReader.LOADING });
  });
  vi.spyOn(FileReader.prototype, 'abort').mockImplementation(function (this: FileReader) {
    abortados.push(this);
    Object.defineProperty(this, 'readyState', { configurable: true, value: FileReader.DONE });
  });
  abrirPerfil();
  await screen.findByRole('button', { name: 'Enviar foto de perfil' });
  escolherFoto('primeira.png', 'image/png');
  escolherFoto('segunda.jpg', 'image/jpeg');
  expect(abortados).toEqual([leitores[0]]);
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(abortados).toEqual(leitores);
  await act(async () => {
    for (const leitor of leitores) {
      Object.defineProperty(leitor, 'result', { value: 'data:image/png;base64,AA==' });
      leitor.dispatchEvent(new ProgressEvent('load'));
      leitor.dispatchEvent(new ProgressEvent('loadend'));
    }
  });
  expect(enderecos).toHaveLength(0);
  expect(screen.queryByRole('dialog', { name: 'Ajustar Foto' })).not.toBeInTheDocument();
  expect(enviarAvatar).not.toHaveBeenCalled();
});

it.each(['leitura', 'decodificação'])('uma falha de %s fecha a prévia sem envio nem carregamento pendente', async (etapa) => {
  simularDecodificacao(etapa === 'decodificação');
  if (etapa === 'leitura') {
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      queueMicrotask(() => this.dispatchEvent(new ProgressEvent('error')));
    });
  }
  abrirPerfil();
  await screen.findByRole('button', { name: 'Enviar foto de perfil' });
  escolherFoto();
  await waitFor(() => expect(notificar).toHaveBeenCalledWith('error', expect.stringMatching(/não foi possível abrir a foto/i)));
  expect(screen.queryByRole('dialog', { name: 'Ajustar Foto' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Enviar foto de perfil' })).toBeEnabled();
  expect(enviarAvatar).not.toHaveBeenCalled();
});

it('libera nova tentativa e não envia nada se o canvas não puder gerar o JPEG', async () => {
  simularDecodificacao();
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(null));
  abrirPerfil();
  await screen.findByRole('button', { name: 'Enviar foto de perfil' });
  escolherFoto();
  const salvar = screen.getByRole('button', { name: 'Salvar Foto' });
  await waitFor(() => expect(salvar).toBeEnabled());
  fireEvent.click(salvar);
  expect(notificar).toHaveBeenCalledWith('error', expect.stringMatching(/não foi possível gerar o recorte/i));
  expect(screen.getByRole('button', { name: 'Enviar foto de perfil' })).toBeEnabled();
  expect(enviarAvatar).not.toHaveBeenCalled();
});
