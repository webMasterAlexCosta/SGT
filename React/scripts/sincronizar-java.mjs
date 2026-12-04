import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import {
  copyFile, link, lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rename, rmdir, unlink, writeFile,
} from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raiz = resolve(frontend, '..');
const java = join(raiz, 'JAVA');
const origem = join(frontend, 'dist');
const destino = join(java, 'src', 'main', 'resources', 'static');
const registro = join(java, 'static-vite-manifest.json');
const trava = join(java, '.static-vite-sync.lock');
const argumentos = process.argv.slice(2);
const executar = argumentos.length === 1 && argumentos[0] === '--execute';
const dryRun = argumentos.length === 1 && argumentos[0] === '--dry-run';

if (!executar && !dryRun) throw new Error('Escolha --dry-run para conferir ou --execute para sincronizar o build aprovado.');
for (const pasta of [frontend, java, origem, dirname(destino)]) {
  if (await realpath(pasta) !== pasta) {
    throw new Error('A sincronização exige React, dist e recursos Java sem redirecionamento por link simbólico.');
  }
}

function segmentos(caminho) {
  if (typeof caminho !== 'string' || !/^[A-Za-z0-9_][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/.test(caminho)
    || caminho.split('/').some((parte) => parte.endsWith('.'))) {
    throw new Error('Caminho relativo inválido no registro de assets Vite.');
  }
  return caminho.split('/');
}

async function lstatOpcional(caminho) {
  try { return await lstat(caminho); }
  catch (falha) {
    if (falha.code !== 'ENOENT') throw falha;
    return null;
  }
}

function validarTipo(item, diretorio, contexto) {
  if (item.isSymbolicLink()) throw new Error('Link simbólico no caminho de ' + contexto + '.');
  if (diretorio ? !item.isDirectory() : !item.isFile()) {
    throw new Error('Tipo de arquivo inesperado no caminho de ' + contexto + '.');
  }
}

async function metadados(arquivo, tamanho) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const bloco of createReadStream(arquivo, { flags: constants.O_RDONLY | constants.O_NOFOLLOW })) {
    bytes += bloco.length;
    hash.update(bloco);
  }
  if (bytes !== tamanho) throw new Error('Arquivo mudou durante a leitura do inventário Vite.');
  return { bytes, sha256: hash.digest('hex') };
}

const iguais = (a, b) => a?.bytes === b?.bytes && a?.sha256 === b?.sha256;

async function lerDist() {
  const arquivos = new Map();
  const nomes = new Set();
  async function listar(pasta, prefixo = '') {
    for (const nome of (await readdir(pasta)).sort()) {
      const relativo = prefixo + nome;
      segmentos(relativo);
      const local = join(pasta, nome);
      const item = await lstat(local);
      const dobrado = relativo.toLowerCase();
      if (nomes.has(dobrado)) throw new Error('Nomes ambíguos no dist Vite: ' + relativo + '.');
      nomes.add(dobrado);
      if (item.isDirectory()) {
        await listar(local, relativo + '/');
      } else {
        validarTipo(item, false, 'dist/' + relativo);
        arquivos.set(relativo, await metadados(local, item.size));
      }
    }
  }
  await listar(origem);
  if (!arquivos.has('index.html')) throw new Error('dist/index.html ausente. Execute npm run build.');
  const html = await readFile(join(origem, 'index.html'), 'utf8');
  const referencias = [...html.matchAll(/\b(src|href)\s*=\s*["']\/(assets\/[^"'?#]+)(?:[?#][^"']*)?["']/g)];
  if (!referencias.some(([, atributo, caminho]) => atributo === 'src' && caminho.endsWith('.js'))) {
    throw new Error('dist/index.html não contém a entrada JavaScript compilada em assets/.');
  }
  for (const [, , caminho] of referencias) {
    if (!arquivos.has(caminho)) throw new Error('Referência de asset inexistente em dist/index.html: ' + caminho + '.');
  }
  return arquivos;
}

async function lerRegistro() {
  const item = await lstatOpcional(registro);
  if (!item) return { texto: null, arquivos: new Map() };
  validarTipo(item, false, 'registro de assets Vite');
  const texto = await readFile(registro, 'utf8');
  const dados = JSON.parse(texto);
  if (dados?.schema !== 1 || !Array.isArray(dados.arquivos)) throw new Error('Manifesto de assets Vite inválido.');
  const arquivos = new Map();
  const nomes = new Set();
  for (const item of dados.arquivos) {
    segmentos(item?.caminho);
    if (!Number.isSafeInteger(item.bytes) || item.bytes < 0 || !/^[a-f0-9]{64}$/.test(item.sha256 ?? '')
      || nomes.has(item.caminho.toLowerCase())) throw new Error('Entrada inválida ou repetida no manifesto de assets Vite.');
    nomes.add(item.caminho.toLowerCase());
    arquivos.set(item.caminho, { bytes: item.bytes, sha256: item.sha256 });
  }
  return { texto, arquivos };
}

async function destinoDe(caminho) {
  const partes = segmentos(caminho);
  const arquivo = join(destino, ...partes);
  let atual = destino;
  for (const [nivel, parte] of ['', ...partes].entries()) {
    atual = join(atual, parte);
    const item = await lstatOpcional(atual);
    if (!item) return { arquivo, dados: null };
    validarTipo(item, nivel < partes.length, 'static/' + caminho);
    if (nivel === partes.length) return { arquivo, dados: await metadados(atual, item.size) };
  }
  throw new Error('Não foi possível identificar o destino de um asset Vite.');
}

async function planejar() {
  const novos = await lerDist();
  const anterior = await lerRegistro();
  const copiar = [];
  const remover = [];
  const todos = [...new Set([...novos.keys(), ...anterior.arquivos.keys()])].sort();
  for (const caminho of todos) {
    const antes = anterior.arquivos.get(caminho);
    const novo = novos.get(caminho);
    const { dados } = await destinoDe(caminho);
    if (dados && !antes) throw new Error('Colisão com arquivo Java não registrado: ' + caminho + '. Nenhum arquivo foi sincronizado.');
    if (dados && !iguais(dados, antes)) throw new Error('Hash de arquivo registrado foi alterado: ' + caminho + '. Preserve e confira a edição local.');
    if (novo && !iguais(dados, novo)) copiar.push(caminho);
    if (!novo && dados) remover.push(caminho);
  }
  const arquivos = [...novos.keys()].sort();
  const texto = JSON.stringify({
    schema: 1,
    arquivos: arquivos.map((caminho) => ({ caminho, ...novos.get(caminho) })),
  }, null, 2) + '\n';
  return { arquivos, novos, anterior, texto, copiar, remover };
}

async function criarPais(caminho) {
  let atual = destino;
  for (const parte of ['', ...segmentos(caminho).slice(0, -1)]) {
    atual = join(atual, parte);
    if (!await lstatOpcional(atual)) {
      try { await mkdir(atual); }
      catch (falha) { if (falha.code !== 'EEXIST') throw falha; }
    }
    validarTipo(await lstat(atual), true, 'static/' + caminho);
  }
}

async function apagarTemporario(arquivo) {
  try { await unlink(arquivo); }
  catch (falha) { if (falha.code !== 'ENOENT') throw falha; }
}

async function aplicar(plano) {
  if (!plano.copiar.length && !plano.remover.length && plano.texto === plano.anterior.texto) return;

  // Estágio no módulo Java, mas fora de resources/static; nada é servido/empacotado aqui.
  const estagio = await mkdtemp(join(java, '.static-vite-stage-'));
  const temporarios = [];
  try {
    const ordem = [...plano.copiar.filter((nome) => nome !== 'index.html'), ...plano.copiar.filter((nome) => nome === 'index.html')];
    const preparados = [];
    for (const [indice, caminho] of ordem.entries()) {
      const temporario = join(estagio, 'asset-' + indice);
      temporarios.push(temporario);
      await copyFile(join(origem, ...segmentos(caminho)), temporario, constants.COPYFILE_EXCL);
      const dado = await metadados(temporario, (await lstat(temporario)).size);
      if (!iguais(dado, plano.novos.get(caminho))) throw new Error('O dist mudou durante o estágio da sincronização.');
      preparados.push({ caminho, temporario });
    }
    const novoRegistro = join(estagio, 'registro.json');
    temporarios.push(novoRegistro);
    await writeFile(novoRegistro, plano.texto, { flag: 'wx' });

    // Confere de novo depois do estágio e antes da primeira alteração no static.
    const atual = await planejar();
    if (atual.texto !== plano.texto || atual.anterior.texto !== plano.anterior.texto
      || JSON.stringify(atual.copiar) !== JSON.stringify(plano.copiar)
      || JSON.stringify(atual.remover) !== JSON.stringify(plano.remover)) {
      throw new Error('Dist ou static mudou durante o estágio. Refaça a conferência.');
    }

    // Instala os chunks antes de trocar a entrada; só então remove a geração obsoleta.
    for (const { caminho, temporario } of preparados) {
      await criarPais(caminho);
      const { arquivo, dados } = await destinoDe(caminho);
      if (!dados) {
        await link(temporario, arquivo); // instalação exclusiva, sem sobrescrever arquivo recém-criado
      } else {
        if (!iguais(dados, plano.anterior.arquivos.get(caminho))) {
          throw new Error('A sincronização encontrou uma edição local concorrente: ' + caminho + '.');
        }
        await rename(temporario, arquivo);
      }
    }
    for (const caminho of plano.remover) {
      const { arquivo, dados } = await destinoDe(caminho);
      if (!iguais(dados, plano.anterior.arquivos.get(caminho))) {
        throw new Error('Arquivo obsoleto mudou durante a sincronização: ' + caminho + '.');
      }
      await unlink(arquivo);
    }
    if ((await lerRegistro()).texto !== plano.anterior.texto) throw new Error('O manifesto mudou durante a sincronização.');
    await rename(novoRegistro, registro);
  } finally {
    for (const arquivo of temporarios) await apagarTemporario(arquivo);
    await rmdir(estagio);
  }
}

function apresentar(plano) {
  console.log(JSON.stringify({
    modo: executar ? 'execute' : 'dry-run', origem, destino, registro, arquivos: plano.arquivos,
    anteriores: plano.anterior.arquivos.size, copiar: plano.copiar, remover: plano.remover,
  }));
}

if (executar) {
  const lock = await open(trava, 'wx', 0o600);
  try {
    const plano = await planejar();
    await aplicar(plano);
    apresentar(plano);
  } finally {
    await lock.close();
    await unlink(trava);
  }
} else {
  apresentar(await planejar());
}
