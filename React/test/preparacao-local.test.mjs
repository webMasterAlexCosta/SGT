import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync, copyFileSync,
  statSync, utimesSync, symlinkSync, rmSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { criarConfiguracaoFrontend } from '../src/core/configuracaoFrontend.ts';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const ambiente = Object.fromEntries(readFileSync(join(raiz,'.env.example'),'utf8').split(/\r?\n/)
  .map(l=>l.trim()).filter(l=>l && !l.startsWith('#') && l.includes('='))
  .map(l=>{const p=l.indexOf('=');return [l.slice(0,p),l.slice(p+1)];}));

test('configuração sanitizada passa nas validações e utiliza cinco registros por página',()=>{
  const config=criarConfiguracaoFrontend(ambiente, { producao:true,versao:'1.4.1D' });
  assert.equal(config.PAGINATION_DEFAULT_SIZE,5);
  assert.equal(config.SHOW_TEST_CREDENTIALS,false);
  assert.equal(config.TEST_GLOBAL_PASSWORD,'');
  assert.equal(config.TEST_GESTOR_PASSWORD,'');
  assert.equal(config.API_URL,'/api');
});

test('rejeita paginação incompatível sem relaxar invariantes',()=>{
  assert.throws(()=>criarConfiguracaoFrontend({...ambiente,VITE_PAGINATION_DEFAULT_SIZE:'200'}, {producao:true}),/exceder/);
});

test('pipeline autorizado verifica tipos, build e sincronização Java explícita',()=>{
  const pkg=JSON.parse(readFileSync(join(raiz,'package.json'),'utf8'));
  assert.match(pkg.scripts['typecheck'],/tsc --noEmit/);
  assert.match(pkg.scripts.build,/typecheck.*vite build/);
  assert.match(pkg.scripts['sync:java'],/sincronizar-java.*--execute/);
  assert.match(pkg.scripts['sync:java:check'],/sincronizar-java.*--dry-run/);
  const sync = readFileSync(join(raiz, 'scripts/sincronizar-java.mjs'), 'utf8');
  assert.match(sync, /if \(executar\)/);
  assert.doesNotMatch(sync, /rmSync|rm\(/);
});

test('não há importações de react-icons nos componentes corrigidos',()=>{
  const arquivos=[
    'src/modules/rh/pages/PaginaRelatorioAbsenteismo/index.tsx',
    'src/modules/rh/pages/PaginaRelatoriosTerceirizados/components/CabecalhoRelatorios/index.tsx',
    'src/modules/painel/components/IndicadorEfetivo/index.tsx',
    'src/modules/painel/components/GestaoExecutiva/index.tsx',
  ];
  for (const f of arquivos) {
    assert.ok(existsSync(join(raiz,f)));
    assert.doesNotMatch(readFileSync(join(raiz,f),'utf8'),/react-icons\/(?:fa|bi)/);
  }
});


// IND-10: o pin Vite 8.2.2 do teste recebido está preservado em auditoria-recebida.
// A atualização autorizada mantém as mesmas verificações de versão declarada e instalada.
test('pins do React e Vite refletem os módulos locais efetivamente recebidos', () => {
  const pkg = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'));
  for (const [nome, versao] of Object.entries({
    react: '19.2.5', 'react-dom': '19.2.5', vite: '8.2.4',
    '@vitejs/plugin-react': '6.1.1', 'lucide-react': '1.11.0',
  })) {
    const declarada = pkg.dependencies[nome] ?? pkg.devDependencies[nome];
    const instalada = JSON.parse(readFileSync(join(raiz, 'node_modules', nome, 'package.json'), 'utf8')).version;
    assert.equal(declarada, versao, `Pin incorreto: ${nome}`);
    assert.equal(instalada, versao, `Módulo incompatível: ${nome}`);
  }
});

test('documentação vigente distingue ambiente público, HMR e integração autorizada', () => {
  const pkg = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'));
  assert.match(pkg.scripts['dependencias:empacotar:fedora'], /gerar-pacote-dependencias-fedora/);
  const documento = readFileSync(join(raiz, 'documentacao/FRONTEND_TYPESCRIPT.md'), 'utf8');
  assert.match(documento, /127\.0\.0\.1:5173/);
  assert.match(documento, /127\.0\.0\.1:5000/);
  assert.match(documento, /cookies.*CSRF/);
  assert.match(documento, /sync:java:check/);
});


const ativosNovosTeste = {
  'index.html': '<script type="module" src="/assets/entrada-Cc380211.js"></script><link rel="stylesheet" href="/assets/entrada-Cc380211.css">',
  'assets/entrada-Cc380211.js': 'export const atual = 1;',
  'assets/entrada-Cc380211.css': 'h1 { color: blue; }',
  'models/fotografia-shard1': 'modelo-publico-da-fixture',
  'licenses/devicon.txt': 'licença de teste',
};
const ativosAnterioresTeste = {
  'index.html': '<script type="module" src="/assets/entrada-Aa281100.js"></script>',
  'assets/entrada-Aa281100.js': 'export const anterior = 1;',
  'assets/estilo-Aa281100.css': 'h1 { color: green; }',
  'models/fotografia-shard1': 'modelo-publico-da-fixture',
};
const estaticosJavaTeste = {
  'recursos-java/aviso.txt': 'material próprio do Java',
  'assets/arquivo-personalizado-Aa281100.js': 'mesmo formato de nome do Vite, sem origem Vite',
  'assets/personalizado/subpasta/estilo.css': 'não pertence ao build',
};

function gravar(base, arquivos) {
  for (const [caminho, texto] of Object.entries(arquivos)) {
    const destino = join(base, caminho);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, texto);
  }
}

function registroSincronizacao(arquivos) {
  return JSON.stringify({
    schema: 1,
    arquivos: Object.entries(arquivos).map(([caminho, texto]) => ({
      caminho, bytes: Buffer.byteLength(texto), sha256: createHash('sha256').update(texto).digest('hex'),
    })),
  }, null, 2) + '\n';
}

function workspaceSincronizacao(t) {
  const base = mkdtempSync(join(tmpdir(), 'sgt-sync-fixture-'));
  // Somente a fixture criada por este teste, nunca uma árvore do projeto.
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const react = join(base, 'React');
  const scripts = join(react, 'scripts');
  const java = join(base, 'JAVA');
  const origem = join(react, 'dist');
  const destino = join(java, 'src', 'main', 'resources', 'static');
  const registro = join(java, 'static-vite-manifest.json');
  mkdirSync(scripts, { recursive: true });
  copyFileSync(join(raiz, 'scripts/sincronizar-java.mjs'), join(scripts, 'sincronizar-java.mjs'));
  gravar(origem, ativosNovosTeste);
  gravar(destino, { ...ativosAnterioresTeste, ...estaticosJavaTeste });
  mkdirSync(join(destino, 'assets/personalizado/subpasta-vazia'), { recursive: true });
  writeFileSync(registro, registroSincronizacao(ativosAnterioresTeste));
  const chamar = (modo) => spawnSync(process.execPath, [join(scripts, 'sincronizar-java.mjs'), modo], {
    cwd: react, timeout: 8000, encoding: 'utf8',
  });
  return { base, origem, destino, registro, chamar };
}

function conteudoDaFixture(base, arquivos) {
  return Object.fromEntries(Object.keys(arquivos)
    .map((caminho) => [caminho, readFileSync(join(base, caminho), 'utf8')]));
}

test('dry-run aponta somente os obsoletos registrados e não escreve no destino nem no registro', (t) => {
  const { destino, registro, chamar } = workspaceSincronizacao(t);
  const antes = readFileSync(registro,'utf8');
  const mtimeAntes = statSync(registro).mtimeMs;
  const execucao = chamar('--dry-run');
  assert.equal(execucao.status, 0, execucao.stderr);
  const plano = JSON.parse(execucao.stdout);
  assert.deepEqual(plano.remover, ['assets/entrada-Aa281100.js','assets/estilo-Aa281100.css']);
  assert.deepEqual(conteudoDaFixture(destino, ativosAnterioresTeste), ativosAnterioresTeste);
  assert.deepEqual(conteudoDaFixture(destino, estaticosJavaTeste), estaticosJavaTeste);
  assert.equal(existsSync(join(destino,'assets/entrada-Cc380211.js')), false);
  assert.equal(readFileSync(registro,'utf8'), antes);
  assert.equal(statSync(registro).mtimeMs, mtimeAntes);
});

test('sincronização substitui só a geração anterior e é idempotente; arquivos e pastas do Java permanecem', (t) => {
  const { destino, registro, chamar } = workspaceSincronizacao(t);
  const primeira = chamar('--execute');
  assert.equal(primeira.status, 0, primeira.stderr);
  assert.equal(existsSync(join(destino, 'assets/entrada-Aa281100.js')), false);
  assert.equal(existsSync(join(destino, 'assets/estilo-Aa281100.css')), false);
  assert.deepEqual(conteudoDaFixture(destino, ativosNovosTeste), ativosNovosTeste);
  assert.deepEqual(conteudoDaFixture(destino, estaticosJavaTeste), estaticosJavaTeste);
  assert.equal(statSync(join(destino, 'assets/personalizado/subpasta-vazia')).isDirectory(), true);
  const state = JSON.parse(readFileSync(registro,'utf8'));
  assert.deepEqual(state.arquivos.map(({caminho})=>caminho).sort(), Object.keys(ativosNovosTeste).sort());
  const controlados = [registro, join(destino, 'index.html'), join(destino, 'assets/entrada-Cc380211.js'),
    join(destino, 'models/fotografia-shard1')];
  for (const arquivo of controlados) utimesSync(arquivo, 123456789, 123456789);
  const segunda = chamar('--execute');
  assert.equal(segunda.status, 0, segunda.stderr);
  assert.deepEqual(JSON.parse(segunda.stdout).remover, []);
  assert.deepEqual(JSON.parse(segunda.stdout).copiar, []);
  assert.deepEqual(conteudoDaFixture(destino, ativosNovosTeste), ativosNovosTeste);
  for (const arquivo of controlados) assert.equal(statSync(arquivo).mtimeMs, 123456789000);
});

test('destino editado após o registro é bloqueado antes de apagar ou copiar qualquer arquivo', (t) => {
  const { destino, registro, chamar } = workspaceSincronizacao(t);
  const anterior = readFileSync(registro,'utf8');
  const alterado = 'edição local que não pertence ao Vite';
  gravar(destino, {'assets/entrada-Aa281100.js':alterado});
  const execucao = chamar('--execute');
  assert.notEqual(execucao.status, 0, 'deve recusar arquivo auditado cujos bytes foram alterados');
  assert.match(execucao.stderr, /hash|alterado/i);
  assert.equal(readFileSync(join(destino,'assets/entrada-Aa281100.js'),'utf8'), alterado);
  assert.equal(readFileSync(join(destino, 'index.html'),'utf8'), ativosAnterioresTeste['index.html']);
  assert.equal(existsSync(join(destino, 'assets/entrada-Cc380211.js')), false);
  assert.equal(readFileSync(registro,'utf8'), anterior);
});

test('arquivo Java não registrado não é sobrescrito nem adotado, mesmo se os bytes coincidirem', (t) => {
  const { destino, registro, chamar } = workspaceSincronizacao(t);
  const anterior = readFileSync(registro,'utf8');
  const caminho = 'assets/entrada-Cc380211.css';
  gravar(destino, {[caminho]:ativosNovosTeste[caminho]});
  const execucao = chamar('--execute');
  assert.notEqual(execucao.status, 0, 'não pode tomar posse de arquivo não registrado');
  assert.match(execucao.stderr, /não registrado|colisão/i);
  assert.equal(readFileSync(join(destino,caminho),'utf8'), ativosNovosTeste[caminho]);
  assert.equal(readFileSync(join(destino,'index.html'),'utf8'), ativosAnterioresTeste['index.html']);
  assert.deepEqual(conteudoDaFixture(destino, estaticosJavaTeste), estaticosJavaTeste);
  assert.equal(readFileSync(registro,'utf8'), anterior);
});

test('referência principal inexistente invalida o dist antes de alterar a geração anterior', (t) => {
  const { origem, destino, registro, chamar } = workspaceSincronizacao(t);
  const anterior = readFileSync(registro, 'utf8');
  gravar(origem, {'index.html':'<script type="module" src="/assets/inexistente-ZZ99000.js"></script>'});
  const execucao = chamar('--execute');
  assert.notEqual(execucao.status, 0);
  assert.match(execucao.stderr, /inexistente|referência/i);
  assert.deepEqual(conteudoDaFixture(destino, ativosAnterioresTeste), ativosAnterioresTeste);
  assert.equal(readFileSync(registro, 'utf8'), anterior);
});

test('manifesto sem comprovação não apaga o static existente', (t) => {
  const { destino, registro, chamar } = workspaceSincronizacao(t);
  writeFileSync(registro, '{"schema": 0, "arquivos": []}');
  const execucao = chamar('--execute');
  assert.notEqual(execucao.status, 0);
  assert.match(execucao.stderr, /manifesto|registro/i);
  assert.deepEqual(conteudoDaFixture(destino, ativosAnterioresTeste), ativosAnterioresTeste);
});

test('link simbólico dentro do destino não redireciona a publicação para fora de static', (t) => {
  if (process.platform === 'win32') return t.skip('links de diretório exigem privilégio específico no Windows');
  const { base, origem, destino, registro, chamar } = workspaceSincronizacao(t);
  const externo = join(base, 'diretorio-da-fixture-fora-de-static');
  gravar(externo, {'conservar.txt':'não é parte do build'});
  symlinkSync(externo, join(destino,'mirrored'), 'dir');
  gravar(origem, {'mirrored/recurso.txt':'cópia que não pode seguir o link'});
  const anterior = readFileSync(registro,'utf8');
  const execucao = chamar('--execute');
  assert.notEqual(execucao.status, 0);
  assert.match(execucao.stderr, /link simbólico|symlink/i);
  assert.equal(existsSync(join(externo,'recurso.txt')), false);
  assert.equal(readFileSync(join(externo,'conservar.txt'),'utf8'), 'não é parte do build');
  assert.deepEqual(conteudoDaFixture(destino, ativosAnterioresTeste), ativosAnterioresTeste);
  assert.equal(readFileSync(registro,'utf8'), anterior);
});
