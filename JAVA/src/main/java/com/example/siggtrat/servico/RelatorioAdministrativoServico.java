package com.example.siggtrat.servico;

import com.example.siggtrat.dominio.relatorio.*;
import com.example.siggtrat.dominio.acesso.NivelExposicaoDadosPessoais;
import com.example.siggtrat.dto.*;
import com.example.siggtrat.entidade.EmissaoRelatorioAdministrativo;
import com.example.siggtrat.entidade.SuperintendenciaEstadual;
import com.example.siggtrat.entidade.UsuarioAplicacao;
import com.example.siggtrat.repositorio.EmissaoRelatorioAdministrativoRepositorio;
import com.example.siggtrat.utilitario.RelogioSistema;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.web.server.ResponseStatusException;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

/**
 * Emissões administrativas imutáveis. O conteúdo conhecido no instante da
 * emissão é comprimido e preservado; somente seu estado vigente/superado muda.
 */
@Service
public class RelatorioAdministrativoServico implements com.example.siggtrat.diagnostico.DiagnosticoOperacao {
    private static final org.slf4j.Logger LOG_DIAGNOSTICO = org.slf4j.LoggerFactory.getLogger(RelatorioAdministrativoServico.class);

    @Override public org.slf4j.Logger loggerDiagnostico() { return LOG_DIAGNOSTICO; }

    private static final int TAMANHO_MAXIMO_PAGINA = 200;

    private final EmissaoRelatorioAdministrativoRepositorio repositorio;
    private final RelatorioFrequenciaConsolidadoServico relatorioFrequencia;
    private final PendenciaAdministrativaServico pendencias;
    private final AcessoOrganizacionalServico acesso;
    private final RegistroAuditoriaServico auditoria;
    private final ObjectMapper objectMapper;
    private final MinimizadorDadosPessoaisServico minimizador;
    private final InvalidacaoCacheServico invalidacaoCache;
    private static final String IDENTIDADE_CONTRATO_DOCUMENTO = "identidadeContratoDocumento";
    private static final String IDENTIFICACAO_CONTRATOS = "identificacaoContratos";

    private final Clock relogio;

    @Autowired
    public RelatorioAdministrativoServico(
            EmissaoRelatorioAdministrativoRepositorio repositorio,
            RelatorioFrequenciaConsolidadoServico relatorioFrequencia,
            PendenciaAdministrativaServico pendencias,
            AcessoOrganizacionalServico acesso,
            RegistroAuditoriaServico auditoria,
            ObjectMapper objectMapper,
            MinimizadorDadosPessoaisServico minimizador,
            InvalidacaoCacheServico invalidacaoCache
    ) {
        this(repositorio, relatorioFrequencia, pendencias, acesso, auditoria, objectMapper, minimizador,
                invalidacaoCache, Clock.system(RelogioSistema.ZONA));
    }

    public RelatorioAdministrativoServico(
            EmissaoRelatorioAdministrativoRepositorio repositorio,
            RelatorioFrequenciaConsolidadoServico relatorioFrequencia,
            PendenciaAdministrativaServico pendencias, AcessoOrganizacionalServico acesso,
            RegistroAuditoriaServico auditoria, ObjectMapper objectMapper, MinimizadorDadosPessoaisServico minimizador,
            InvalidacaoCacheServico invalidacaoCache, Clock relogio
    ) {
        this.repositorio = repositorio;
        this.relatorioFrequencia = relatorioFrequencia;
        this.pendencias = pendencias;
        this.acesso = acesso;
        this.auditoria = auditoria;
        this.objectMapper = objectMapper;
        this.minimizador = minimizador;
        this.invalidacaoCache = invalidacaoCache;
        this.relogio = relogio;
    }

    @Transactional
    public RelatorioAdministrativoDTO previsualizar(EmissaoRelatorioRequisicao requisicao) {
        UsuarioAplicacao usuario = usuarioLeitor();
        FiltroNormalizado filtro = normalizar(requisicao, false);
        Instant agora = relogio.instant();
        PeriodoFrequenciaDTO periodo = apurarPeriodo(filtro, agora);
        ConteudoGerado conteudo = gerarConteudo(filtro, periodo, usuario, null, null, null, null, agora);
        MetadadosEmissaoRelatorioDTO meta = new MetadadosEmissaoRelatorioDTO(
                null, filtro.tipo(), filtro.formato(), 0, NaturezaEmissaoRelatorio.ORIGINAL,
                null, "PREVIA", filtro.inicio(), filtro.fim(), agora,
                usuario.getId(), usuario.getUsername(), usuario.getPerfil().name(),
                conteudo.aviso().sujeitoARevisao(), conteudo.aviso().quantidadePendencias(),
                conteudo.aviso().mensagem(), conteudo.hash(), conteudo.bytes().length,
                null, null, null, null, agora, periodo,
                new MetadadosEmissaoRelatorioDTO.FiltroContratos(filtro.contratoIds(), conteudo.identificacaoContratos()));
        return new RelatorioAdministrativoDTO(meta, projetarConteudo(conteudo.json(), filtro.tipo(), usuario));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    @org.springframework.retry.annotation.Retryable(
            retryFor = {DataIntegrityViolationException.class,
                    org.springframework.dao.PessimisticLockingFailureException.class,
                    org.springframework.orm.ObjectOptimisticLockingFailureException.class},
            maxAttempts = 3,
            backoff = @org.springframework.retry.annotation.Backoff(delay = 25, multiplier = 2, maxDelay = 100))
    public RelatorioAdministrativoDTO emitir(EmissaoRelatorioRequisicao requisicao) {
        UsuarioAplicacao usuario = usuarioLeitor();
        FiltroNormalizado filtro = normalizar(requisicao, true);
        EscopoSerie escopo = escopo(usuario);
        String filtrosJson = json(filtro.paraPersistencia());
        String chaveSerie = sha256(filtro.tipo() + "|" + filtro.formato() + "|" + filtrosJson + "|" + escopo.chave());
        String hashIntencao = sha256(chaveSerie + "|" + filtro.chaveIdempotencia());

        Optional<EmissaoRelatorioAdministrativo> repetida = repositorio
                .findByUsuarioIdAndChaveIdempotencia(usuario.getId(), filtro.chaveIdempotencia());
        if (repetida.isPresent()) {
            // O reenvio também devolve dados pessoais. Neste ramo não haverá
            // aquisição posterior de raiz negocial, mantendo a ordem dos locks.
            acesso.revalidarAposEspera(usuario);
            usuarioLeitor();
            EmissaoRelatorioAdministrativo existente = repetida.get();
            if (!Objects.equals(existente.getHashIntencao(), hashIntencao)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "A chave de idempotência já foi usada para outra emissão.");
            }
            exigirAcesso(usuario, existente);
            return completo(existente, usuario);
        }

        PeriodoFrequenciaDTO periodo = apurarPeriodo(filtro, relogio.instant());
        if (periodo.semDiasConcluidos()) {
            relatorioFrequencia.validarEscopoFrequenciaSemDias(filtro.contratoIds());
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Sem base: nenhum dia concluído em Brasília no período solicitado.");
        }

        // Mesma ordem das alterações de fonte: Contratos antes das emissões.
        // READ_COMMITTED impede que as consultas anteriores ao lock fixem uma
        // visão antiga quando foi necessário esperar por outra transação.
        List<Long> contratosBloqueados = relatorioFrequencia.bloquearFontesParaEmissao(filtro.contratoIds());
        acesso.revalidarAposEspera(usuario);
        usuarioLeitor();
        Instant fonteConhecidaAte = relogio.instant();
        ConteudoGerado conteudo = gerarConteudo(filtro, periodo, usuario, contratosBloqueados, null, null,
                null, fonteConhecidaAte);
        EmissaoRelatorioAdministrativo anterior = repositorio
                .findTopByChaveSerieOrderByNumeroVersaoDescIdDesc(chaveSerie).orElse(null);
        boolean fonteRetificada = anterior != null
                && anterior.getEstado() == EstadoEmissaoRelatorio.SUPERADA
                && anterior.getCausaSuperacao() == CausaSuperacaoRelatorio.RETIFICACAO_FONTE;
        NaturezaEmissaoRelatorio natureza = anterior == null
                ? NaturezaEmissaoRelatorio.ORIGINAL
                : fonteRetificada ? NaturezaEmissaoRelatorio.RETIFICADA : anterior.getNatureza();

        if (anterior != null && anterior.getEstado() == EstadoEmissaoRelatorio.VIGENTE) {
            superar(anterior, CausaSuperacaoRelatorio.NOVA_EMISSAO,
                    "Nova emissão administrativa da mesma série.");
        }

        Instant agora = relogio.instant();
        EmissaoRelatorioAdministrativo emissao = new EmissaoRelatorioAdministrativo();
        emissao.setChaveSerie(chaveSerie);
        emissao.setNumeroVersao(anterior == null ? 1 : anterior.getNumeroVersao() + 1);
        emissao.setTipo(filtro.tipo());
        emissao.setFormato(filtro.formato());
        emissao.setNatureza(natureza);
        emissao.setEstado(EstadoEmissaoRelatorio.VIGENTE);
        emissao.setInicio(filtro.inicio());
        emissao.setFim(filtro.fim());
        emissao.setDataCorte(periodo.dataCorte());
        emissao.setGeradoEm(agora);
        emissao.setFonteConhecidaAte(fonteConhecidaAte);
        emissao.setUsuarioId(usuario.getId());
        emissao.setUsuarioUsername(usuario.getUsername());
        emissao.setPerfilUsuario(usuario.getPerfil().name());
        emissao.setSujeitoRevisao(conteudo.aviso().sujeitoARevisao());
        emissao.setQuantidadePendencias(conteudo.aviso().quantidadePendencias());
        emissao.setAvisoRevisao(conteudo.aviso().mensagem());
        emissao.setConteudoSnapshotGzip(gzip(conteudo.bytes()));
        emissao.setHashConteudo(conteudo.hash());
        emissao.setTamanhoConteudoBytes(conteudo.bytes().length);
        ObjectNode filtroGravado = objectMapper.valueToTree(filtro.paraPersistencia());
        filtroGravado.put(IDENTIFICACAO_CONTRATOS, conteudo.identificacaoContratos());
        emissao.setFiltrosJson(json(filtroGravado));
        emissao.setContratoIdsCsv(csv(filtro.contratoIds()));
        emissao.setLotacaoId(filtro.lotacaoId());
        emissao.setJornadaId(filtro.jornadaId());
        emissao.setGestaoLocalEscopoId(escopo.gestaoLocalId());
        emissao.setSuperintendenciaEscopoId(escopo.superintendenciaId());
        emissao.setEmissaoAnteriorId(anterior == null ? null : anterior.getId());
        emissao.setChaveIdempotencia(filtro.chaveIdempotencia());
        emissao.setHashIntencao(hashIntencao);

        // Violação concorrente deve sair desta transação. O interceptor de retry
        // executa o método novamente após rollback, com uma nova unidade de trabalho.
        emissao = repositorio.saveAndFlush(emissao);
        auditoria.registrarAcaoComoUsuario("RELATORIO_EMITIDO", "EmissaoRelatorioAdministrativo",
                emissao.getId(), emissao.getTipo() + " v" + emissao.getNumeroVersao(),
                RegistroAuditoriaServico.detalhes("natureza", emissao.getNatureza(), "estado", emissao.getEstado(),
                        "inicio", emissao.getInicio(), "fim", emissao.getFim(),
                        "dataCorte", emissao.getDataCorte(),
                        "sujeitoRevisao", emissao.isSujeitoRevisao(),
                        "quantidadePendencias", emissao.getQuantidadePendencias(),
                        "hashConteudo", emissao.getHashConteudo()), usuario);
        // Cada tentativa de emissão possui sua própria transação. A revisão
        // participa dela; o controller não envolve o retry numa transação já
        // comprometida por uma violação de unicidade concorrente.
        invalidacaoCache.invalidarCachesDeNegocioAposCommit();
        return completo(emissao, usuario);
    }

    @Transactional(readOnly = true)
    public RelatorioAdministrativoDTO obter(Long id) {
        UsuarioAplicacao usuario = usuarioLeitor();
        EmissaoRelatorioAdministrativo emissao = repositorio.findById(id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Emissão de relatório não encontrada."));
        exigirAcesso(usuario, emissao);
        return completo(emissao, usuario);
    }

    @Transactional(readOnly = true)
    public DocumentoEmissao obterDocumento(Long id) {
        UsuarioAplicacao usuario = usuarioLeitor();
        var emissao = repositorio.findById(id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Emissão de relatório não encontrada."));
        exigirAcesso(usuario, emissao);
        if (emissao.getDataCorte() == null || emissao.getFormato() == FormatoEmissaoRelatorio.VISUALIZACAO) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Esta emissão está disponível em visualização.");
        }
        JsonNode snapshot = minimizarConteudo(conteudo(emissao), usuario);
        JsonNode documento = snapshot.path("documento");
        JsonNode registros = snapshot.path("registros");
        List<RelatorioFrequenciaConsolidadoDTO.Linha> frequencia = List.of();
        List<RelatorioAbsenteismoDTO> absenteismo = List.of();
        if (emissao.getTipo() == TipoRelatorioAdministrativo.FREQUENCIA_CONSOLIDADA) {
            List<RelatorioFrequenciaConsolidadoDTO.Linha> linhas = new ArrayList<>();
            for (var registro : registros) {
                var linha = objectMapper.convertValue(registro, RelatorioFrequenciaConsolidadoDTO.Linha.class);
                JsonNode referencias = documento.path("vinculos").path(linha.chaveAlocacao());
                List<String> vinculos = new ArrayList<>();
                referencias.forEach(item -> vinculos.add(item.asText()));
                linhas.add(linha.comDocumento(vinculos, registro.path(IDENTIDADE_CONTRATO_DOCUMENTO).asText(null)));
            }
            frequencia = List.copyOf(linhas);
        } else {
            List<RelatorioAbsenteismoDTO> linhas = new ArrayList<>();
            for (var registro : registros) {
                var linha = objectMapper.convertValue(registro, RelatorioAbsenteismoDTO.class);
                linhas.add(linha.comIdentidadeContratoDocumento(registro.path(IDENTIDADE_CONTRATO_DOCUMENTO).asText(null)));
            }
            absenteismo = List.copyOf(linhas);
        }
        var metadados = paraMetadados(emissao, usuario, null, snapshot);
        String contratos = frequencia.isEmpty() && absenteismo.isEmpty()
                ? rotuloFiltroHistorico(metadados.filtroContratos())
                : documento.path("contratos").asText(IdentificacaoContratualDocumento.TODOS_AUTORIZADOS);
        return new DocumentoEmissao(metadados,
                documento.path("lotacao").asText("Todas as lotações"),
                documento.path("turno").asText("Todos os turnos"), contratos,
                documento.path("contratosComExercicio").asBoolean(),
                documento.path("identidadeTemporal").asBoolean(), frequencia, absenteismo);
    }

    @Transactional(readOnly = true)
    public RelatorioAdministrativoDTO conhecidaAte(EmissaoRelatorioRequisicao requisicao, Instant conhecidoAte) {
        if (conhecidoAte == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Instante de conhecimento é obrigatório.");
        UsuarioAplicacao usuario = usuarioLeitor();
        FiltroNormalizado filtro = normalizar(requisicao, false);
        String chave = sha256(filtro.tipo() + "|" + filtro.formato() + "|"
                + json(filtro.paraPersistencia()) + "|" + escopo(usuario).chave());
        EmissaoRelatorioAdministrativo emissao = repositorio
                .findTopByChaveSerieAndGeradoEmLessThanEqualOrderByGeradoEmDescIdDesc(chave, conhecidoAte)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Não existe emissão conhecida até o instante informado para este recorte."));
        JsonNode snapshot = conteudo(emissao);
        return new RelatorioAdministrativoDTO(paraMetadados(emissao, usuario, conhecidoAte, snapshot),
                projetarConteudo(snapshot, emissao.getTipo(), usuario));
    }

    @Transactional
    public ComparacaoEmissaoRelatorioDTO compararComVigente(Long id) {
        UsuarioAplicacao usuario = usuarioLeitor();
        EmissaoRelatorioAdministrativo emissao = repositorio.findById(id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Emissão de relatório não encontrada."));
        exigirAcesso(usuario, emissao);
        FiltroNormalizado filtro = filtroDaEmissao(emissao);
        JsonNode historico = minimizarConteudo(conteudo(emissao), usuario);
        ConteudoGerado vigente = gerarConteudo(filtro, periodoDaEmissao(emissao), usuario, null,
                emissao.getGestaoLocalEscopoId(), emissao.getSuperintendenciaEscopoId(), historico, relogio.instant());
        boolean alterado = !conteudosEquivalentes(historico, vigente.json());
        return new ComparacaoEmissaoRelatorioDTO(paraMetadados(emissao, usuario, null, historico), vigente.aviso(),
                emissao.getHashConteudo(), vigente.hash(), alterado,
                projetarConteudo(historico, filtro.tipo(), usuario), projetarConteudo(vigente.json(), filtro.tipo(), usuario));
    }

    private boolean conteudosEquivalentes(JsonNode historico, JsonNode vigente) {
        // readTree do snapshot usa IntNode para IDs pequenos; valueToTree de um
        // DTO preserva LongNode. Essa diferença interna não altera o número JSON.
        // A comparação percorre as árvores existentes, sem duplicar o relatório
        // nem alterar seus bytes/hash, e continua detectando valores diferentes.
        return historico.equals((a, b) -> {
            if (a.isNumber() && b.isNumber()) return a.decimalValue().compareTo(b.decimalValue());
            return a.equals(b) ? 0 : 1;
        }, vigente);
    }

    @Transactional(readOnly = true)
    public Page<MetadadosEmissaoRelatorioDTO> listar(TipoRelatorioAdministrativo tipo,
                                                      EstadoEmissaoRelatorio estado,
                                                      LocalDate inicio, LocalDate fim,
                                                      Integer pagina, Integer tamanho) {
        UsuarioAplicacao usuario = usuarioLeitor();
        Pageable pageable = PageRequest.of(Math.max(0, pagina == null ? 0 : pagina),
                Math.min(TAMANHO_MAXIMO_PAGINA, Math.max(1, tamanho == null ? 50 : tamanho)),
                Sort.by(Sort.Direction.DESC, "geradoEm").and(Sort.by(Sort.Direction.DESC, "id")));
        Specification<EmissaoRelatorioAdministrativo> spec = (root, query, cb) -> {
            List<jakarta.persistence.criteria.Predicate> itens = new ArrayList<>();
            if (acesso.ehGestorEstadual(usuario)) {
                SuperintendenciaEstadual se = acesso.superintendenciaEfetiva(usuario);
                itens.add(cb.equal(root.get("superintendenciaEscopoId"), se == null ? -1L : se.getId()));
            } else if (acesso.ehGestaoLocal(usuario)) {
                itens.add(cb.equal(root.get("gestaoLocalEscopoId"), usuario.getGestaoLocal().getId()));
            }
            if (tipo != null) itens.add(cb.equal(root.get("tipo"), tipo));
            if (estado != null) itens.add(cb.equal(root.get("estado"), estado));
            if (inicio != null) itens.add(cb.greaterThanOrEqualTo(root.get("fim"), inicio));
            if (fim != null) itens.add(cb.lessThanOrEqualTo(root.get("inicio"), fim));
            return cb.and(itens.toArray(jakarta.persistence.criteria.Predicate[]::new));
        };
        return repositorio.findAll(spec, pageable).map(emissao -> paraMetadados(emissao, usuario));
    }

    private PeriodoFrequenciaDTO apurarPeriodo(FiltroNormalizado filtro, Instant instante) {
        return PeriodoFrequenciaDTO.apurar(filtro.inicio(), filtro.fim(),
                Clock.fixed(instante, RelogioSistema.ZONA));
    }

    private PeriodoFrequenciaDTO periodoDaEmissao(EmissaoRelatorioAdministrativo emissao) {
        return emissao.getDataCorte() == null ? null
                : new PeriodoFrequenciaDTO(emissao.getInicio(), emissao.getFim(), emissao.getDataCorte());
    }

    private ConteudoGerado gerarConteudo(FiltroNormalizado filtro, PeriodoFrequenciaDTO periodo,
            UsuarioAplicacao usuario, List<Long> contratosBloqueados, Long gestaoLocalId, Long superintendenciaId,
            JsonNode historico, Instant conhecidoAte) {
        JsonNode documentoAnterior = historico == null ? null : historico.path("documento");
        boolean identidadeTemporal = historico == null || documentoAnterior.path("identidadeTemporal").asBoolean();
        boolean recortePublicado = gestaoLocalId != null || superintendenciaId != null;
        LocalDate inicio = filtro.inicio();
        LocalDate fimApurado = periodo == null ? filtro.fim() : periodo.dataCorte();
        AvisoRevisaoRelatorioDTO aviso = AvisoRevisaoRelatorioDTO.definitivo();
        if (fimApurado == null) {
            relatorioFrequencia.validarEscopoFrequenciaSemDias(filtro.contratoIds());
        } else {
            aviso = recortePublicado
                    ? pendencias.avisoRelatorioNoEscopo(inicio, fimApurado, filtro.contratoIds(),
                            filtro.lotacaoId(), filtro.jornadaId(), gestaoLocalId, superintendenciaId)
                    : pendencias.avisoRelatorio(inicio, fimApurado, filtro.contratoIds(),
                            filtro.lotacaoId(), filtro.jornadaId());
        }
        String identificacao = identidadeTemporal
                ? relatorioFrequencia.rotuloContratosSelecionados(filtro.contratoIds(), inicio, filtro.fim(), fimApurado,
                        gestaoLocalId, superintendenciaId, conhecidoAte)
                : documentoAnterior.path("contratos").asText(null);
        List<Long> contratos = contratosBloqueados == null ? filtro.contratoIds() : contratosBloqueados;
        Object valor;
        if (fimApurado == null || contratosBloqueados != null && contratosBloqueados.isEmpty()) {
            // Lista travada vazia representa ausência de fontes.
            valor = filtro.tipo() == TipoRelatorioAdministrativo.ABSENTEISMO ? List.of()
                    : new RelatorioFrequenciaConsolidadoDTO(true, CalculoFrequenciaServico.CALCULO_VERSAO,
                    inicio, fimApurado == null ? filtro.fim() : fimApurado, List.of(), List.of(),
                    new RelatorioFrequenciaConsolidadoDTO.Totais(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), aviso);
        } else {
            valor = switch (filtro.tipo()) {
                case FREQUENCIA_CONSOLIDADA -> recortePublicado
                        ? relatorioFrequencia.gerarNoEscopo(inicio, fimApurado, contratos,
                                filtro.lotacaoId(), filtro.jornadaId(), gestaoLocalId, superintendenciaId)
                        : relatorioFrequencia.gerar(inicio, fimApurado, contratos,
                                filtro.lotacaoId(), filtro.jornadaId());
                case ABSENTEISMO -> recortePublicado
                        ? relatorioFrequencia.gerarAbsenteismoNoEscopo(inicio, fimApurado, contratos,
                                filtro.lotacaoId(), filtro.jornadaId(), gestaoLocalId, superintendenciaId)
                        : relatorioFrequencia.gerarAbsenteismo(inicio, fimApurado, contratos,
                                filtro.lotacaoId(), filtro.jornadaId());
            };
        }
        JsonNode projecao = objectMapper.valueToTree(valor);
        if (filtro.tipo() == TipoRelatorioAdministrativo.ABSENTEISMO && projecao.isArray()) {
            if (periodo == null) {
                for (JsonNode linha : projecao) if (linha instanceof ObjectNode item) item.remove("diasComLancamento");
            } else {
                ObjectNode conteudo = objectMapper.createObjectNode();
                conteudo.set("registros", projecao);
                projecao = conteudo;
            }
        }
        if (periodo != null && projecao instanceof ObjectNode conteudo) {
            conteudo.set("periodo", objectMapper.valueToTree(periodo));
            boolean binario = filtro.formato() != FormatoEmissaoRelatorio.VISUALIZACAO;
            boolean linhasNominaisNaVisualizacao = !binario && filtro.tipo() == TipoRelatorioAdministrativo.FREQUENCIA_CONSOLIDADA
                    && (historico == null || documentoAnterior.path("identidadesLinhasFrequencia").asBoolean());
            if (!periodo.semDiasConcluidos() && (binario || identidadeTemporal)) {
                ObjectNode documento = conteudo.putObject("documento");
                // Nas versões anteriores, a aparência gravada é a base da comparação.
                documento.put("contratos", identificacao);
                if (identidadeTemporal || documentoAnterior.path("contratosComExercicio").asBoolean()) {
                    documento.put("contratosComExercicio", true);
                }
                if (identidadeTemporal) documento.put("identidadeTemporal", true);
                if (binario) {
                    if (filtro.lotacaoId() != null) {
                        documento.put("lotacao", relatorioFrequencia.rotuloLotacaoSelecionada(filtro.lotacaoId()));
                    }
                    if (filtro.jornadaId() != null) {
                        documento.put("turno", relatorioFrequencia.rotuloJornadaSelecionada(filtro.jornadaId()));
                    }
                    if (valor instanceof RelatorioFrequenciaConsolidadoDTO frequencia) {
                        ObjectNode referencias = documento.putObject("vinculos");
                        for (var linha : frequencia.registros()) {
                            referencias.set(linha.chaveAlocacao(), objectMapper.valueToTree(linha.vinculosDocumento()));
                        }
                    }
                }
                if (linhasNominaisNaVisualizacao) documento.put("identidadesLinhasFrequencia", true);
                if (identidadeTemporal && (binario || linhasNominaisNaVisualizacao)) {
                    fotografarIdentidadesDasLinhas(conteudo, valor);
                }
            }
        }
        JsonNode arvore = minimizarConteudo(projecao, usuario);
        // A comparação de uma emissão legada precisa da mesma representação
        // numérica que gerou o seu hash. O contrato de leitura usa taxa nula.
        if (periodo == null) representarTaxas(arvore, true);
        byte[] bytes;
        try {
            bytes = objectMapper.writeValueAsBytes(arvore);
        } catch (IOException e) {
            throw new IllegalStateException("Falha ao serializar o relatório administrativo.", e);
        }
        return new ConteudoGerado(arvore, bytes, sha256(bytes), aviso, identificacao);
    }

    private void fotografarIdentidadesDasLinhas(ObjectNode conteudo, Object valor) {
        JsonNode registros = conteudo.path("registros");
        if (valor instanceof RelatorioFrequenciaConsolidadoDTO dto) {
            for (int i = 0; i < dto.registros().size(); i++) {
                ((ObjectNode) registros.get(i)).put(IDENTIDADE_CONTRATO_DOCUMENTO,
                        dto.registros().get(i).identidadeContratoDocumento());
            }
        } else if (valor instanceof List<?> linhas) {
            for (int i = 0; i < linhas.size(); i++) {
                var item = (RelatorioAbsenteismoDTO) linhas.get(i);
                ((ObjectNode) registros.get(i)).put(IDENTIDADE_CONTRATO_DOCUMENTO, item.identidadeContratoDocumento());
            }
        }
    }

    private RelatorioAdministrativoDTO completo(EmissaoRelatorioAdministrativo emissao, UsuarioAplicacao usuario) {
        JsonNode snapshot = conteudo(emissao);
        return new RelatorioAdministrativoDTO(paraMetadados(emissao, usuario, null, snapshot),
                projetarConteudo(snapshot, emissao.getTipo(), usuario));
    }

    private JsonNode projetarConteudo(JsonNode arvore, TipoRelatorioAdministrativo tipo, UsuarioAplicacao usuario) {
        if (arvore instanceof ObjectNode conteudo) conteudo.remove("documento");
        JsonNode registros = arvore.isArray() ? arvore : arvore.path("registros");
        registros.forEach(item -> {
            if (!(item instanceof ObjectNode linha)) return;
            JsonNode identidade = linha.remove(IDENTIDADE_CONTRATO_DOCUMENTO);
            if (tipo != TipoRelatorioAdministrativo.FREQUENCIA_CONSOLIDADA) return;
            String rotulo = identidade == null ? null : identidade.asText(null);
            if (rotulo == null || rotulo.isBlank()) {
                var id = linha.path("contratoId");
                rotulo = id.isIntegralNumber() ? IdentificacaoContratualDocumento.rotulo(
                        id.longValue(), linha.path("contrato").asText(null), null) : "Identificação não registrada";
            }
            linha.put("contrato", rotulo);
        });
        JsonNode resultado = representarTaxas(minimizarConteudo(arvore, usuario), false);
        // O absenteísmo conserva a lista no contrato da API. A versão guarda
        // sua estrutura completa, e o recorte também consta em metadados.
        return tipo == TipoRelatorioAdministrativo.ABSENTEISMO && resultado.isObject()
                ? resultado.path("registros") : resultado;
    }

    private JsonNode representarTaxas(JsonNode arvore, boolean legado) {
        JsonNode registros = arvore.isArray() ? arvore : arvore.path("registros");
        if (registros.isArray()) {
            for (JsonNode registro : registros) {
                if (registro instanceof ObjectNode item && item.has("taxaIndividual")
                        && item.path("diasTrabalhaveis").asInt(-1) == 0) {
                    if (legado) item.put("taxaIndividual", 0.0);
                    else item.putNull("taxaIndividual");
                }
            }
        }
        return arvore;
    }

    /**
     * A árvore é criada nesta leitura; somente a representação autorizada muda.
     * O blob comprimido, o hash e o tamanho da emissão continuam intocados.
     */
    private JsonNode minimizarConteudo(JsonNode arvore, UsuarioAplicacao usuario) {
        NivelExposicaoDadosPessoais nivel = minimizador.nivelPadrao(usuario);
        if (minimizador.completo(nivel)) return arvore;
        JsonNode registros = arvore.isArray() ? arvore : arvore.path("registros");
        if (!registros.isArray()) return arvore;
        for (JsonNode registro : registros) {
            if (!(registro instanceof ObjectNode linha)) continue;
            if (linha.has("nome")) linha.put("nome", minimizador.nome(linha.path("nome").asText(null), nivel));
            if (linha.has("cpf")) linha.put("cpf", minimizador.cpf(linha.path("cpf").asText(null), nivel));
            if (linha.has("matricula")) linha.put("matricula", minimizador.matricula(linha.path("matricula").asText(null), nivel));
        }
        if (nivel == NivelExposicaoDadosPessoais.INSTITUCIONAL_SEM_DADOS_PESSOAIS) {
            // Ordenar por identidade técnica evita depender do nome suprimido e
            // torna comparáveis a prova local e a apuração institucional atual.
            List<JsonNode> ordenados = new ArrayList<>();
            registros.forEach(ordenados::add);
            ordenados.sort(Comparator.comparingLong((JsonNode r) -> r.path("empregadoId").asLong())
                    .thenComparing(r -> r.path("chaveAlocacao").asText(""))
                    .thenComparing(r -> r.path("lotacao").asText(""))
                    .thenComparing(r -> r.path("cargo").asText(""))
                    .thenComparing(r -> r.path("turno").asText("")));
            ((ArrayNode) registros).removeAll().addAll(ordenados);
        }
        return arvore;
    }

    private JsonNode conteudo(EmissaoRelatorioAdministrativo emissao) {
        try {
            return objectMapper.readTree(gunzip(emissao.getConteudoSnapshotGzip()));
        } catch (IOException e) {
            throw new IllegalStateException("Snapshot da emissão está corrompido.", e);
        }
    }

    private MetadadosEmissaoRelatorioDTO paraMetadados(EmissaoRelatorioAdministrativo e, UsuarioAplicacao usuario) {
        return paraMetadados(e, usuario, null, null);
    }

    private MetadadosEmissaoRelatorioDTO paraMetadados(EmissaoRelatorioAdministrativo e, UsuarioAplicacao usuario,
                                                      Instant conhecidoAte, JsonNode snapshot) {
        // A emissão preservada pode ter sido superada depois do corte pedido.
        // Somente sua representação histórica muda; a entidade atual e o blob
        // continuam intocados, inclusive nas consultas dentro de uma transação.
        boolean superacaoPosterior = conhecidoAte != null && e.getSuperadaEm() != null
                && e.getSuperadaEm().isAfter(conhecidoAte);
        EstadoEmissaoRelatorio estado = superacaoPosterior ? EstadoEmissaoRelatorio.VIGENTE : e.getEstado();
        String situacao = estado == EstadoEmissaoRelatorio.SUPERADA
                ? "SUPERADA" : e.getNatureza().name();
        return new MetadadosEmissaoRelatorioDTO(e.getId(), e.getTipo(), e.getFormato(), e.getNumeroVersao(),
                e.getNatureza(), estado, situacao, e.getInicio(), e.getFim(), e.getGeradoEm(),
                e.getUsuarioId(), e.getUsuarioUsername(), e.getPerfilUsuario(), e.isSujeitoRevisao(),
                e.getQuantidadePendencias(), e.getAvisoRevisao(), e.getHashConteudo(),
                e.getTamanhoConteudoBytes(), e.getEmissaoAnteriorId(), superacaoPosterior ? null : e.getSuperadaEm(),
                superacaoPosterior ? null : e.getCausaSuperacao(),
                // Justificativa livre pode conter dados pessoais/restritos. A
                // política do leitor vale também para metadados, preservando a
                // causa tipada, a prova persistida, o blob e o hash originais.
                superacaoPosterior ? null : minimizador.restrito(e.getMotivoSuperacao(),
                        minimizador.nivelPadrao(usuario)), e.getFonteConhecidaAte(), periodoDaEmissao(e),
                filtroContratos(e, snapshot));
    }

    private MetadadosEmissaoRelatorioDTO.FiltroContratos filtroContratos(
            EmissaoRelatorioAdministrativo emissao, JsonNode snapshot) {
        JsonNode filtro = lerFiltros(emissao);
        List<Long> ids = idsDoFiltro(emissao, filtro);
        String identificacao = identificacaoGravada(filtro.path(IDENTIFICACAO_CONTRATOS), ids);
        if (identificacao == null) {
            JsonNode fotografia = snapshot == null ? conteudo(emissao) : snapshot;
            identificacao = identificacaoGravada(fotografia.path("documento").path("contratos"), ids);
        }
        JsonNode idsGravados = filtro.path("contratoIds");
        if (identificacao == null && ids.isEmpty() && idsGravados.isArray() && idsGravados.isEmpty()) {
            identificacao = IdentificacaoContratualDocumento.TODOS_AUTORIZADOS;
        }
        return ids.isEmpty() && identificacao == null ? null
                : new MetadadosEmissaoRelatorioDTO.FiltroContratos(ids, identificacao);
    }

    private JsonNode lerFiltros(EmissaoRelatorioAdministrativo emissao) {
        String filtrosJson = emissao.getFiltrosJson();
        if (filtrosJson == null || filtrosJson.isBlank()) return objectMapper.createObjectNode();
        try {
            return objectMapper.readTree(filtrosJson);
        } catch (IOException e) {
            throw new IllegalStateException("Filtros da emissão estão corrompidos.", e);
        }
    }

    private static String identificacaoGravada(JsonNode no, List<Long> ids) {
        String texto = no.textValue();
        if (texto == null || texto.isBlank()) return null;
        return !ids.isEmpty() && IdentificacaoContratualDocumento.TODOS_AUTORIZADOS.equals(texto.strip())
                ? null : texto;
    }

    private static String rotuloFiltroHistorico(MetadadosEmissaoRelatorioDTO.FiltroContratos filtro) {
        if (filtro == null) return "Identificação não registrada";
        if (filtro.identificacao() != null) return filtro.identificacao();
        return filtro.ids().stream().map(id -> "Contrato #" + id).collect(java.util.stream.Collectors.joining(", "))
                + " (número e exercício não registrados)";
    }

    private List<Long> idsDoFiltro(EmissaoRelatorioAdministrativo emissao, JsonNode filtro) {
        List<Long> ids = idsCsv(emissao.getContratoIdsCsv());
        JsonNode idsGravados = filtro.path("contratoIds");
        if (!ids.isEmpty() || !idsGravados.isArray()) return ids;
        List<Long> preservados = new ArrayList<>();
        for (var id : idsGravados) {
            if (id.isIntegralNumber()) preservados.add(id.longValue());
        }
        return List.copyOf(preservados);
    }

    private UsuarioAplicacao usuarioLeitor() {
        UsuarioAplicacao usuario = acesso.usuarioAtual();
        if (acesso.ehPresidente(usuario) || !acesso.podeAcessarRelatoriosGestao(usuario)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Seu perfil não possui acesso aos relatórios administrativos.");
        }
        return usuario;
    }

    private void exigirAcesso(UsuarioAplicacao usuario, EmissaoRelatorioAdministrativo emissao) {
        if (acesso.ehAdministrador(usuario) || acesso.ehGestorNacional(usuario)) return;
        if (acesso.ehGestorEstadual(usuario)) {
            SuperintendenciaEstadual se = acesso.superintendenciaEfetiva(usuario);
            if (se != null && Objects.equals(se.getId(), emissao.getSuperintendenciaEscopoId())) return;
        } else if (acesso.ehGestaoLocal(usuario) && usuario.getGestaoLocal() != null
                && Objects.equals(usuario.getGestaoLocal().getId(), emissao.getGestaoLocalEscopoId())) return;
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Emissão de relatório não encontrada no seu escopo.");
    }

    private FiltroNormalizado normalizar(EmissaoRelatorioRequisicao r, boolean exigirIdempotencia) {
        if (r == null || r.tipo() == null || r.formato() == null || r.inicio() == null || r.fim() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Tipo, formato, início e fim são obrigatórios.");
        }
        if (r.inicio().isAfter(r.fim()) || ChronoUnit.DAYS.between(r.inicio(), r.fim()) > 366) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Período inválido; a emissão aceita no máximo 367 dias inclusivos.");
        }
        String chave = normalizarTexto(r.chaveIdempotencia());
        if (exigirIdempotencia && chave == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Chave de idempotência é obrigatória para uma emissão formal.");
        }
        List<Long> contratos = r.contratoIds() == null ? List.of()
                : r.contratoIds().stream().filter(Objects::nonNull).distinct().sorted().toList();
        return new FiltroNormalizado(r.tipo(), r.formato(), r.inicio(), r.fim(), contratos,
                r.lotacaoId(), r.jornadaId(), chave);
    }

    private FiltroNormalizado filtroDaEmissao(EmissaoRelatorioAdministrativo e) {
        return new FiltroNormalizado(e.getTipo(), e.getFormato(), e.getInicio(), e.getFim(),
                idsDoFiltro(e, lerFiltros(e)), e.getLotacaoId(), e.getJornadaId(), null);
    }

    private EscopoSerie escopo(UsuarioAplicacao usuario) {
        if (acesso.ehGestaoLocal(usuario)) {
            Long id = usuario.getGestaoLocal() == null ? null : usuario.getGestaoLocal().getId();
            Long se = usuario.getGestaoLocal() == null || usuario.getGestaoLocal().getSuperintendencia() == null
                    ? null : usuario.getGestaoLocal().getSuperintendencia().getId();
            return new EscopoSerie("GL:" + id, id, se);
        }
        if (acesso.ehGestorEstadual(usuario)) {
            SuperintendenciaEstadual se = acesso.superintendenciaEfetiva(usuario);
            Long id = se == null ? null : se.getId();
            return new EscopoSerie("SE:" + id, null, id);
        }
        return new EscopoSerie("NACIONAL", null, null);
    }

    private void superar(EmissaoRelatorioAdministrativo e, CausaSuperacaoRelatorio causa, String motivo) {
        if (e.getEstado() == EstadoEmissaoRelatorio.SUPERADA) return;
        e.setEstado(EstadoEmissaoRelatorio.SUPERADA);
        e.setSuperadaEm(relogio.instant());
        e.setCausaSuperacao(causa);
        e.setMotivoSuperacao(motivo);
        repositorio.save(e);
    }

    private String json(Object valor) {
        try { return objectMapper.writeValueAsString(valor); }
        catch (IOException e) { throw new IllegalStateException("Falha ao serializar filtros do relatório.", e); }
    }

    private static byte[] gzip(byte[] dados) {
        try (ByteArrayOutputStream saida = new ByteArrayOutputStream();
             GZIPOutputStream gzip = new GZIPOutputStream(saida)) {
            gzip.write(dados);
            gzip.finish();
            return saida.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Falha ao comprimir snapshot do relatório.", e);
        }
    }

    private static byte[] gunzip(byte[] dados) throws IOException {
        try (GZIPInputStream gzip = new GZIPInputStream(new ByteArrayInputStream(dados));
             ByteArrayOutputStream saida = new ByteArrayOutputStream()) {
            gzip.transferTo(saida);
            return saida.toByteArray();
        }
    }

    private static String sha256(String valor) { return sha256(valor.getBytes(StandardCharsets.UTF_8)); }
    private static String sha256(byte[] valor) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(valor));
        } catch (Exception e) { throw new IllegalStateException("SHA-256 indisponível.", e); }
    }
    private static String normalizarTexto(String valor) {
        if (valor == null) return null;
        String n = valor.trim();
        return n.isBlank() ? null : n;
    }
    private static String csv(List<Long> ids) {
        return ids == null || ids.isEmpty() ? null : String.join(",", ids.stream().map(String::valueOf).toList());
    }
    private static List<Long> idsCsv(String csv) {
        if (csv == null || csv.isBlank()) return List.of();
        return Arrays.stream(csv.split(",")).map(String::trim).filter(s -> !s.isBlank()).map(Long::valueOf).toList();
    }

    public record DocumentoEmissao(MetadadosEmissaoRelatorioDTO metadados, String lotacao, String turno,
            String contratos, boolean contratosComExercicio, boolean identidadeTemporal,
            List<RelatorioFrequenciaConsolidadoDTO.Linha> frequencia,
            List<RelatorioAbsenteismoDTO> absenteismo) { }

    private record ConteudoGerado(JsonNode json, byte[] bytes, String hash, AvisoRevisaoRelatorioDTO aviso,
                                  String identificacaoContratos) { }
    private record EscopoSerie(String chave, Long gestaoLocalId, Long superintendenciaId) { }
    private record FiltroPersistido(TipoRelatorioAdministrativo tipo, FormatoEmissaoRelatorio formato,
                                    LocalDate inicio, LocalDate fim, List<Long> contratoIds,
                                    Long lotacaoId, Long jornadaId) { }
    private record FiltroNormalizado(TipoRelatorioAdministrativo tipo, FormatoEmissaoRelatorio formato,
                                     LocalDate inicio, LocalDate fim, List<Long> contratoIds,
                                     Long lotacaoId, Long jornadaId, String chaveIdempotencia) {
        private FiltroPersistido paraPersistencia() {
            return new FiltroPersistido(tipo, formato, inicio, fim, contratoIds, lotacaoId, jornadaId);
        }
    }
}
