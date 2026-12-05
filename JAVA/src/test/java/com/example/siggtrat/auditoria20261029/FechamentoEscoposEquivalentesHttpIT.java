package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.entidade.*;
import com.example.siggtrat.servico.FechamentoFrequenciaServico;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.stream.StreamSupport;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@Transactional(propagation = Propagation.NOT_SUPPORTED)
class FechamentoEscoposEquivalentesHttpIT extends AuditoriaHttpSuporte {
    private static final String ROTA = "/api/frequencias/fechamentos";

    @Test
    void doisVinculosDoUnicoContratoMostramOMesmoFechamentoConcluido() throws Exception {
        Cenario c = criarCenarioPersistido();
        LocalDate dia = DataJornadaSintetica.ultimoDiaDeTrabalhoAnterior(c.jornadaA);
        long outro = incluirVinculo(c, false).vinculoId();
        List<Long> esperado = List.of(c.vinculoA.getId(), outro).stream().sorted().toList();
        assertEquals(esperado, grade(c, dia, null));
        assertEquals(esperado, grade(c, dia, c.contratoA.getId()));

        executar(c.operacionalA, atual(c, dia), 204, "A grade ainda não tem fechamento");
        JsonNode aceito = dados(executar(c.operacionalA, post(ROTA).contentType(APPLICATION_JSON)
                .content(json(Map.of("dataReferencia", dia, "lotacaoId", c.lotacaoA.getId(),
                        "jornadaId", c.jornadaA.getId(), "contratoIds", List.of(c.contratoA.getId()),
                        "alteracoes", List.of(Map.of("empregado", Map.of("id", c.empregadoA.getId()),
                                "status", "FALTA"))))), 202, "Fechamento normal pelo Operacional"));
        long id = aceito.path("id").asLong();
        JsonNode fim = aguardarConclusao(c.operacionalA, id);
        assertEquals("CONCLUIDO", fim.path("status").asText(), fim.toString());
        assertEquals(2, fim.path("totalPrevisto").asInt());
        assertEquals(2, fim.path("totalProcessado").asInt());
        assertEquals(2, fim.path("totalInserido").asInt());

        List<String> registros = registros(esperado, dia);
        assertEquals(List.of(esperado.getFirst() + ":FALTA", outro + ":PRESENCA"), registros);
        JsonNode selecionado = dados(executar(c.operacionalA, atual(c, dia, c.contratoA.getId()),
                200, "Consulta pelo contrato explícito"));
        JsonNode todos = dados(executar(c.operacionalA, atual(c, dia),
                200, "Todos os contratos resolvem exatamente os mesmos dois vínculos"));
        assertEquals(selecionado, todos);
        assertEquals(fim, todos);
        for (UsuarioAplicacao gestor : List.of(c.localA, c.estadualA)) {
            assertEquals(fim, dados(executar(gestor, atual(c, dia), 200,
                    "A consulta equivalente respeita o âmbito do gestor")));
        }
        assertEquals(registros, registros(esperado, dia), "Consultar aliases não inicia outro fechamento");
    }

    @Test
    void fechamentoPendenteDeTodosTambemApareceParaSelecaoQueCobreOsDoisContratos() throws Exception {
        Cenario c = criarCenarioPersistido();
        LocalDate dia = DataJornadaSintetica.ultimoDiaDeTrabalhoAnterior(c.jornadaA);
        VinculoDoPosto segundo = incluirVinculo(c, true);

        long id = pendente(c, dia, List.of());
        JsonNode todos = dados(executar(c.operacionalA, atual(c, dia), 200, "Consulta direta do pendente"));
        assertEquals(id, todos.path("id").asLong());
        assertEquals("PENDENTE", todos.path("status").asText());
        JsonNode equivalentes = dados(executar(c.operacionalA, atual(c, dia, segundo.contratoId(), c.contratoA.getId()),
                200, "A seleção explícita cobre toda a grade do posto"));
        assertEquals(todos, equivalentes);

        executar(c.operacionalA, atual(c, dia, c.contratoA.getId()), 204,
                "Fechamento de todos não é atribuído a um subconjunto");
        executar(c.operacionalB, atual(c, dia, c.contratoA.getId(), segundo.contratoId()), 204,
                "A equivalência não revela fechamento de outro posto");
    }

    @Test
    void subconjuntoComVinculosDistintosNaoPreencheConsultaMaiorOuVazia() throws Exception {
        Cenario c = criarCenarioPersistido();
        LocalDate dia = DataJornadaSintetica.ultimoDiaDeTrabalhoAnterior(c.jornadaA);
        VinculoDoPosto segundo = incluirVinculo(c, true);

        long id = pendente(c, dia, List.of(c.contratoA.getId()));
        assertEquals(id, dados(executar(c.operacionalA, atual(c, dia, c.contratoA.getId()),
                200, "O primeiro contrato tem processamento próprio")).path("id").asLong());
        executar(c.operacionalA, atual(c, dia), 204, "Todos incluem vínculos de dois contratos");
        executar(c.operacionalA, atual(c, dia, c.contratoA.getId(), segundo.contratoId()), 204,
                "A seleção dos dois não é equivalente ao processamento do primeiro");
        executar(c.operacionalA, atual(c, dia, segundo.contratoId()), 204, "O segundo contrato tem outro vínculo");
        executar(c.operacionalA, atual(c, dia.minusDays(1)), 204, "A data é parte do recorte");
        executar(c.operacionalA, atual(c, dia).param("contratoIds", c.contratoB.getId().toString()),
                204, "Contrato de outra gestão não cobre o posto consultado");

        LocalDate semElegiveis = INICIO.minusDays(1);
        pendente(c, semElegiveis, List.of());
        executar(c.operacionalA, atual(c, semElegiveis, c.contratoA.getId()), 204,
                "Um recorte sem vínculos elegíveis não justifica equivalência");
    }

    @Test
    void coberturaAmpliadaAposAEncomendaNaoViraResultadoDaSelecaoNova() throws Exception {
        Cenario c = criarCenarioPersistido();
        LocalDate dia = DataJornadaSintetica.ultimoDiaDeTrabalhoAnterior(c.jornadaA);
        long anterior = pendente(c, dia, List.of());
        VinculoDoPosto incorporadoDepois = incluirVinculo(c, true);
        assertEquals(anterior, dados(executar(c.operacionalA, atual(c, dia),
                200, "Histórico do filtro original permanece acessível")).path("id").asLong());
        executar(c.operacionalA, atual(c, dia, c.contratoA.getId(), incorporadoDepois.contratoId()), 204,
                "A tentativa anterior não demonstra cobertura do contrato incorporado depois");
    }

    private record VinculoDoPosto(long vinculoId, long contratoId) {}

    private VinculoDoPosto incluirVinculo(Cenario c, boolean outroContrato) {
        return emTransacao(() -> {
            Contrato contrato = outroContrato ? contrato(c.gestaoA, c.tipoA, "FECHA-" + c.contratoA.getId())
                    : em.find(Contrato.class, c.contratoA.getId());
            ComposicaoContratual composicao = outroContrato
                    ? composicao(contrato, c.lotacaoA, c.jornadaA, c.cargoA, 3)
                    : em.find(ComposicaoContratual.class, c.composicaoA.getId());
            Pessoa pessoa = pessoa("Pessoa sintética do mesmo posto", cpf(Math.toIntExact(820000000L + c.gestaoA.getId())));
            VinculoContratual vinculo = vinculo(pessoa, contrato);
            projecao.projetar(vinculo, alocacao(vinculo, composicao));
            return new VinculoDoPosto(vinculo.getId(), contrato.getId());
        });
    }

    private List<Long> grade(Cenario c, LocalDate dia, Long contrato) throws Exception {
        var consulta = get("/api/empregados/filtrados-frequencia")
                .param("dataRef", dia.toString()).param("lotacaoId", c.lotacaoA.getId().toString())
                .param("turnoId", c.jornadaA.getId().toString()).param("size", "20");
        if (contrato != null) consulta.param("contratoId", contrato.toString());
        JsonNode pagina = dados(executar(c.operacionalA, consulta, 200, "Grade autorizada do posto"));
        assertEquals(2, pagina.path("totalElements").asInt());
        return StreamSupport.stream(pagina.path("content").spliterator(), false)
                .map(linha -> linha.path("vinculoContratualId").asLong()).sorted().toList();
    }

    private List<String> registros(List<Long> vinculos, LocalDate dia) {
        return emTransacao(() -> em.createQuery("""
                select f.vinculoContratual.id, f.status from Frequencia f
                where f.vinculoContratual.id in :ids and f.dataReferencia = :dia
                order by f.vinculoContratual.id
                """, Object[].class).setParameter("ids", vinculos).setParameter("dia", dia)
                .getResultList().stream().map(linha -> linha[0] + ":" + linha[1]).toList());
    }

    private MockHttpServletRequestBuilder atual(Cenario c, LocalDate dia, Long... contratos) {
        var consulta = get(ROTA + "/atual").param("data", dia.toString())
                .param("lotacaoId", c.lotacaoA.getId().toString())
                .param("jornadaId", c.jornadaA.getId().toString());
        for (Long contrato : contratos) consulta.param("contratoIds", contrato.toString());
        return consulta;
    }

    private long pendente(Cenario c, LocalDate dia, List<Long> contratos) {
        return emTransacao(() -> {
            FechamentoFrequencia f = new FechamentoFrequencia();
            f.setDataReferencia(dia);
            f.setLotacao(em.getReference(Lotacao.class, c.lotacaoA.getId()));
            f.setJornada(em.getReference(Jornada.class, c.jornadaA.getId()));
            f.setUsuarioCriador(em.getReference(UsuarioAplicacao.class, c.operacionalA.getId()));
            f.setContratoIds(FechamentoFrequenciaServico.serializarIds(contratos));
            f.setChaveEscopo(FechamentoFrequenciaServico.montarChaveEscopo(dia, c.lotacaoA.getId(), c.jornadaA.getId(), contratos));
            f.setStatus(FechamentoFrequenciaStatus.PENDENTE);
            em.persist(f);
            em.flush();
            return f.getId();
        });
    }

    private JsonNode aguardarConclusao(UsuarioAplicacao usuario, long id) throws Exception {
        long limite = System.nanoTime() + TimeUnit.SECONDS.toNanos(25);
        JsonNode estado;
        do {
            estado = dados(executar(usuario, get(ROTA + "/{id}", id), 200, "Progresso da operação"));
            if (Set.of("CONCLUIDO", "ERRO", "CANCELADO").contains(estado.path("status").asText())) return estado;
            Thread.sleep(100);
        } while (System.nanoTime() < limite);
        return fail("O fechamento sintético não terminou em 25 segundos: " + estado);
    }
}
