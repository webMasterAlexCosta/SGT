package com.example.siggtrat.servico;

import com.example.siggtrat.dominio.alocacao.EstadoNegocialAlocacao;
import com.example.siggtrat.dominio.vinculo.EstadoNegocialVinculo;
import com.example.siggtrat.dto.EmpregadoFrequenciaDTO;
import com.example.siggtrat.entidade.*;
import com.example.siggtrat.repositorio.AlocacaoVinculoRepositorio;
import com.example.siggtrat.repositorio.EventoVinculoContratualRepositorio;
import com.example.siggtrat.repositorio.FrequenciaRepositorio;
import com.example.siggtrat.repositorio.JornadaRepositorio;
import com.example.siggtrat.repositorio.VinculoContratualRepositorio;
import com.example.siggtrat.dominio.frequencia.ValidadeOperacionalFrequencia;
import com.example.siggtrat.repositorio.LotacaoRepositorio;
import com.example.siggtrat.utilitario.UtilitarioCpf;
import jakarta.persistence.criteria.CommonAbstractCriteria;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

/** Seleção operacional da grade e de Vínculos no mesmo recorte contratual D/K. */
@Service
@Transactional(readOnly = true)
public class GradeFrequenciaCanonicaServico implements com.example.siggtrat.diagnostico.DiagnosticoOperacao {
    private static final org.slf4j.Logger LOG_DIAGNOSTICO = org.slf4j.LoggerFactory.getLogger(GradeFrequenciaCanonicaServico.class);

    @Override public org.slf4j.Logger loggerDiagnostico() { return LOG_DIAGNOSTICO; }

    public record Consulta(Specification<Empregado> especificacao,
                           Specification<VinculoContratual> vinculos, Set<Long> contratos,
                           LocalDate data, Instant conhecidoAte, Long lotacaoId, Long jornadaId, Long gestaoId) {}

    private final AlocacaoVinculoRepositorio alocacoes;
    private final EventoVinculoContratualRepositorio eventos;
    private final MotorTemporalContratoServico contratos;
    private final MotorTemporalVinculoServico vinculos;
    private final AcessoOrganizacionalServico acesso;
    private final LotacaoRepositorio lotacoes;
    private final JornadaRepositorio jornadas;
    private final GestaoContratoTemporalServico gestaoTemporal;
    private final VinculoContratualRepositorio vinculoRepositorio;
    private final IdentidadeHistoricaServico identidadeHistorica;
    private final FrequenciaRepositorio frequencias;

    public interface IdVinculo {
        Long getId();
    }

    public GradeFrequenciaCanonicaServico(AlocacaoVinculoRepositorio alocacoes,
            EventoVinculoContratualRepositorio eventos, MotorTemporalContratoServico contratos,
            MotorTemporalVinculoServico vinculos, AcessoOrganizacionalServico acesso,
            LotacaoRepositorio lotacoes, JornadaRepositorio jornadas, GestaoContratoTemporalServico gestaoTemporal,
            VinculoContratualRepositorio vinculoRepositorio, IdentidadeHistoricaServico identidadeHistorica,
            FrequenciaRepositorio frequencias) {
        this.alocacoes = alocacoes; this.eventos = eventos; this.contratos = contratos;
        this.vinculos = vinculos; this.acesso = acesso; this.lotacoes = lotacoes; this.jornadas = jornadas;
        this.gestaoTemporal = gestaoTemporal;
        this.vinculoRepositorio = vinculoRepositorio;
        this.identidadeHistorica = identidadeHistorica;
        this.frequencias = frequencias;
    }

    public Consulta preparar(UsuarioAplicacao usuario, LocalDate data, Long lotacaoId, Long jornadaId,
                             Collection<Long> contratosSolicitados, String busca) {
        if (data == null || lotacaoId == null || jornadaId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Data, Lotação e Jornada são obrigatórias para selecionar frequência.");
        }
        Instant conhecimento = Instant.now();
        Lotacao lotacao = lotacoes.findById(lotacaoId).orElse(null);
        Jornada jornada = jornadas.findById(jornadaId).orElse(null);
        if (lotacao == null || jornada == null || !acesso.podeAcessarLotacao(usuario, lotacao)
                || !acesso.podeAcessarJornada(usuario, jornada)
                || acesso.ehOperacional(usuario) && !acesso.podeLancarFrequenciaDiaria(usuario, lotacao, jornada)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "A Lotação/Jornada não pertence ao seu escopo de frequência.");
        }
        Long gestaoId = lotacao.getGestaoLocal() == null ? null : lotacao.getGestaoLocal().getId();
        if (gestaoId == null || jornada.getGestaoLocal() == null
                || !Objects.equals(gestaoId, jornada.getGestaoLocal().getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "A Lotação/Jornada não possui Gestão Local coerente.");
        }
        Set<Long> solicitados = contratosSolicitados == null ? Set.of() : new LinkedHashSet<>(contratosSolicitados);
        Set<Long> permitidos = new LinkedHashSet<>();
        for (Contrato contrato : alocacoes.buscarContratosDaGradeCanonica(data, lotacaoId, jornadaId)) {
            if (!solicitados.isEmpty() && !solicitados.contains(contrato.getId())) continue;
            var posicao = contratos.reconstruirPosicao(contrato, data, conhecimento);
            if (posicao.estadoNegocial() != EstadoNegocialContrato.PUBLICADO
                    || posicao.situacaoTemporal() != SituacaoTemporalContrato.VIGENTE
                    || posicao.habilitacaoAdministrativa() != HabilitacaoAdministrativaContrato.ATIVO) continue;
            GestaoLocal historica = gestaoTemporal.gestaoEm(contrato, data, conhecimento);
            if (historica != null && Objects.equals(historica.getId(), gestaoId)) permitidos.add(contrato.getId());
        }
        String termo = busca == null || busca.isBlank() ? null : busca.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
        if (termo != null && termo.length() > 80) termo = termo.substring(0, 80);
        Set<Long> ids = Set.copyOf(permitidos);
        Specification<VinculoContratual> vinculosNoDia = (v, query, cb) -> {
            if (ids.isEmpty()) return cb.disjunction();
            Subquery<Long> sq = query.subquery(Long.class);
            Root<AlocacaoVinculo> a = sq.from(AlocacaoVinculo.class);
            List<Predicate> filtros = faixaNoDia(a, cb, data, lotacaoId, jornadaId, gestaoId);
            filtros.add(cb.equal(a.get("vinculo"), v));
            sq.select(a.get("id")).where(filtros.toArray(Predicate[]::new));
            return cb.and(cb.isNotNull(v.get("pessoa")), v.get("contrato").get("id").in(ids), cb.exists(sq));
        };
        String termoFinal = termo;
        var recorte = new RecorteNominal(data, conhecimento, lotacaoId, jornadaId, gestaoId);
        Set<Long> nomes = termoFinal == null || ids.isEmpty() ? Set.of() : buscarNomes(vinculosNoDia, recorte, termoFinal);
        Specification<Empregado> empregados = (empregado, query, cb) -> {
            if (ids.isEmpty()) return cb.disjunction();
            Subquery<Long> sq = query.subquery(Long.class);
            Root<AlocacaoVinculo> a = sq.from(AlocacaoVinculo.class);
            var v = a.get("vinculo");
            List<Predicate> filtros = faixaNoDia(a, cb, data, lotacaoId, jornadaId, gestaoId);
            filtros.add(cb.equal(v.get("pessoa").get("id"), empregado.get("pessoaCanonica").get("id")));
            filtros.add(v.get("contrato").get("id").in(ids));
            if (termoFinal != null) filtros.add(buscaPessoaVinculo(v, cb, termoFinal, nomes));
            sq.select(a.get("id")).where(filtros.toArray(Predicate[]::new));
            return cb.and(cb.isNotNull(empregado.get("pessoaCanonica")), cb.exists(sq));
        };
        Specification<VinculoContratual> selecaoVinculos = termoFinal == null ? vinculosNoDia
                : vinculosNoDia.and((v, query, cb) -> buscaPessoaVinculo(v, cb, termoFinal, nomes));
        return new Consulta(empregados, selecaoVinculos, ids, data, conhecimento, lotacaoId, jornadaId, gestaoId);
    }

    private List<Predicate> faixaNoDia(Path<?> a, CriteriaBuilder cb, LocalDate data,
                                       Long lotacaoId, Long jornadaId, Long gestaoId) {
        var v = a.get("vinculo");
        return new ArrayList<>(List.of(
                cb.equal(a.get("lotacao").get("id"), lotacaoId),
                cb.equal(a.get("jornada").get("id"), jornadaId),
                cb.equal(a.get("lotacao").get("gestaoLocal").get("id"), gestaoId),
                cb.equal(a.get("jornada").get("gestaoLocal").get("id"), gestaoId),
                cb.equal(a.get("cargo").get("gestaoLocal").get("id"), gestaoId),
                cb.equal(a.get("estadoNegocial"), EstadoNegocialAlocacao.REGISTRADA),
                cb.equal(v.get("estadoNegocial"), EstadoNegocialVinculo.REGISTRADO),
                cb.lessThanOrEqualTo(a.get("dataInicio"), data),
                cb.or(cb.isNull(a.get("dataFim")), cb.greaterThanOrEqualTo(a.get("dataFim"), data)),
                cb.lessThanOrEqualTo(v.get("dataInicio"), data),
                cb.or(cb.isNull(v.get("dataFim")), cb.greaterThanOrEqualTo(v.get("dataFim"), data))));
    }

    private Predicate buscaPessoaVinculo(Path<?> v, CriteriaBuilder cb, String termo, Set<Long> nomes) {
        List<Predicate> termos = new ArrayList<>(List.of(
                contemTexto(v.get("pessoa").get("cpf"), cb, termo), contemTexto(v.get("matricula"), cb, termo)));
        if (!nomes.isEmpty()) termos.add(v.get("id").in(nomes));
        String digitos = UtilitarioCpf.digitosParaBusca(termo);
        if (digitos != null && digitos.length() >= 4) {
            termos.add(cb.like(v.get("pessoa").get("cpf"), "%" + digitos + "%"));
        }
        return cb.or(termos.toArray(Predicate[]::new));
    }

    private record RecorteNominal(LocalDate data, Instant conhecidoAte, Long lotacao, Long jornada, Long gestao) {}

    private Set<Long> buscarNomes(Specification<VinculoContratual> elegiveis, RecorteNominal recorte, String termo) {
        List<String> termos = List.of(termo.split(" "));
        Set<Long> encontrados = new HashSet<>();
        Specification<VinculoContratual> candidatos = elegiveis.and(
                (v, query, cb) -> temFonteNominal(v, query, cb, recorte, termos));
        final int tamanhoLote = 256;
        long cursor = 0;
        while (true) {
            long anterior = cursor;
            List<Long> ids = vinculoRepositorio.findBy(candidatos.and(
                            (v, q, cb) -> cb.greaterThan(v.get("id"), anterior)),
                    q -> q.as(IdVinculo.class).sortBy(Sort.by("id")).limit(tamanhoLote).all())
                    .stream().map(IdVinculo::getId).toList();
            // O SQL pré-seleciona fontes candidatas. A precedência e a prova
            // efetiva são resolvidas pela mesma regra que dá nome à linha.
            nomesNoDia(ids, recorte).forEach((id, nome) -> {
                if (nome != null && termos.stream().allMatch(nome.toLowerCase(Locale.ROOT)::contains)) {
                    encontrados.add(id);
                }
            });
            if (ids.size() < tamanhoLote) return encontrados;
            cursor = ids.getLast();
        }
    }

    private Predicate temFonteNominal(Path<?> vinculo, CommonAbstractCriteria query, CriteriaBuilder cb,
            RecorteNominal recorte, List<String> termos) {
        Subquery<Long> provas = query.subquery(Long.class);
        var p = provas.from(ProvaNomePessoaHistorico.class);
        provas.select(p.get("id")).where(cb.equal(p.get("vinculo"), vinculo),
                cb.lessThanOrEqualTo(p.get("registradoEm"), recorte.conhecidoAte()),
                cb.lessThanOrEqualTo(p.get("dataInicioEfetiva"), recorte.data()),
                cb.or(cb.isNull(p.get("dataFimEfetiva")), cb.greaterThanOrEqualTo(p.get("dataFimEfetiva"), recorte.data())),
                termosNoNome(p.get("nomeComprovado"), cb, termos));

        Subquery<Long> eventos = query.subquery(Long.class);
        var e = eventos.from(EventoVinculoContratual.class);
        eventos.select(e.get("id")).where(cb.equal(e.get("vinculo"), vinculo),
                cb.lessThanOrEqualTo(e.get("registradoEm"), recorte.conhecidoAte()),
                termosNoNome(e.get("pessoaNomeFotografia"), cb, termos));

        Subquery<Long> fatos = query.subquery(Long.class);
        var f = fatos.from(Frequencia.class);
        fatos.select(f.get("id")).where(cb.equal(f.get("vinculoContratual"), vinculo),
                cb.equal(f.get("dataReferencia"), recorte.data()), cb.equal(f.get("lotacaoSnapshotId"), recorte.lotacao()),
                cb.equal(f.get("jornadaSnapshotId"), recorte.jornada()), cb.equal(f.get("gestaoLocalSnapshotId"), recorte.gestao()),
                cb.lessThanOrEqualTo(f.get("registradoEm"), recorte.conhecidoAte()),
                cb.equal(f.get("validadeOperacional"), ValidadeOperacionalFrequencia.VALIDA),
                termosNoNome(f.get("empregadoSnapshotNome"), cb, termos));
        return cb.or(cb.exists(provas), cb.exists(eventos), cb.exists(fatos));
    }

    private Predicate termosNoNome(Expression<String> nome, CriteriaBuilder cb, List<String> termos) {
        return cb.and(termos.stream().map(termo -> contemTexto(cb.lower(nome), cb, termo)).toArray(Predicate[]::new));
    }

    private Predicate contemTexto(Expression<String> campo, CriteriaBuilder cb, String termo) {
        String literal = termo.replace("!", "!!").replace("%", "!%").replace("_", "!_");
        return cb.like(campo, "%" + literal + "%", '!');
    }

    Map<Long, String> nomesNoDia(Collection<Long> ids, Consulta consulta) {
        return nomesNoDia(ids, new RecorteNominal(consulta.data(), consulta.conhecidoAte(),
                consulta.lotacaoId(), consulta.jornadaId(), consulta.gestaoId()));
    }

    private Map<Long, String> nomesNoDia(Collection<Long> ids, RecorteNominal recorte) {
        var identidades = identidadeHistorica.resolverNoDia(ids, recorte.data(), recorte.conhecidoAte());
        var semProva = ids.stream().filter(id -> !identidades.get(id).comprovado()).toList();
        Map<Long, String> fotografias = semProva.isEmpty() ? Map.of()
                : frequencias.buscarNomesFotografadosNoDia(semProva, recorte.data(), recorte.lotacao(), recorte.jornada(),
                        recorte.gestao(), recorte.conhecidoAte()).stream()
                        .collect(Collectors.toMap(FrequenciaRepositorio.NomeFotografado::getVinculoId,
                                FrequenciaRepositorio.NomeFotografado::getNome));
        Map<Long, String> nomes = new HashMap<>();
        identidades.forEach((id, identidade) ->
                nomes.put(id, IdentidadeHistoricaServico.nomeDoDia(identidade, fotografias.get(id))));
        return nomes;
    }

    public Page<EmpregadoFrequenciaDTO> projetar(Page<EmpregadoFrequenciaDTO> pagina, Consulta consulta) {
        if (pagina.isEmpty() || consulta.contratos().isEmpty()) return pagina;
        List<Long> empregadoIds = pagina.getContent().stream().map(EmpregadoFrequenciaDTO::id).toList();
        List<Object[]> contextos = alocacoes.buscarContextosDaGradeCanonica(empregadoIds, consulta.contratos(),
                consulta.data(), consulta.lotacaoId(), consulta.jornadaId());
        if (contextos.isEmpty()) throw contextoAlterado();
        Set<Long> vinculoIds = contextos.stream().map(linha -> ((AlocacaoVinculo) linha[1]).getVinculo().getId()).collect(Collectors.toSet());
        Map<Long, List<EventoVinculoContratual>> historicos = eventos.findByVinculoIdInOrderByRegistradoEmAscIdAsc(vinculoIds)
                .stream().filter(e -> e.getRegistradoEm() != null && !e.getRegistradoEm().isAfter(consulta.conhecidoAte()))
                .collect(Collectors.groupingBy(e -> e.getVinculo().getId()));
        Map<Long, String> nomes = nomesNoDia(vinculoIds, consulta);
        Map<Long, EmpregadoFrequenciaDTO> canonicos = new HashMap<>();
        for (Object[] linha : contextos) {
            Long empregadoId = (Long) linha[0];
            AlocacaoVinculo faixa = (AlocacaoVinculo) linha[1];
            VinculoContratual vinculo = faixa.getVinculo();
            Pessoa pessoa = vinculo.getPessoa();
            EmpregadoFrequenciaDTO dto = new EmpregadoFrequenciaDTO(empregadoId, nomes.get(vinculo.getId()),
                    vinculos.matriculaNaData(vinculo, consulta.data(), historicos.getOrDefault(vinculo.getId(), List.of())), pessoa.getCpf(),
                    rotuloFotografado(faixa.getLotacaoNomeFotografia()),
                    faixa.getLotacao().getId(),
                    rotuloFotografado(faixa.getJornadaDescricaoFotografia()),
                    faixa.getJornada().getId(),
                    rotuloFotografado(faixa.getCargoNomeFotografia()), vinculo.getId());
            if (canonicos.put(empregadoId, dto) != null) throw new IllegalStateException("Mais de um contexto canônico efetivo na grade para a Pessoa.");
        }
        return pagina.map(dto -> {
            EmpregadoFrequenciaDTO projetado = canonicos.get(dto.id());
            if (projetado == null) throw contextoAlterado();
            return projetado;
        });
    }

    private String rotuloFotografado(String fotografia) {
        return fotografia == null || fotografia.isBlank() ? null : fotografia;
    }
    private ResponseStatusException contextoAlterado() {
        return new ResponseStatusException(HttpStatus.CONFLICT,
                "O contexto da frequência mudou durante a consulta. Refaça a seleção.");
    }
}
