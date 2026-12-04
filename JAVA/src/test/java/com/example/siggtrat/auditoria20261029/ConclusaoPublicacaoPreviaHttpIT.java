package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.dominio.acesso.PerfilAcesso;
import com.example.siggtrat.entidade.ComposicaoContratual;
import com.example.siggtrat.entidade.Contrato;
import com.example.siggtrat.utilitario.RelogioSistema;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** CON-014: confirma a revalidação da preparação, não somente a emissão de um token. */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class ConclusaoPublicacaoPreviaHttpIT extends ContratosHttpBase {
    @ParameterizedTest
    @CsvSource({"-10,descricao", "-10,empresa", "-10,composicao", "0,descricao", "5,descricao"})
    void alteracaoDaPreparacaoDepoisDaPreviaExigeNovoTokenSemPublicacaoParcial(int diasAteInicio, String alteracao) throws Exception {
        var c = criarCenarioPersistido();
        var outroGestor = emTransacao(() -> usuario(PerfilAcesso.GESTOR_LOCAL, c.gestaoA));
        var hoje = RelogioSistema.hoje();
        var inicio = hoje.plusDays(diasAteInicio);
        var fim = hoje.plusDays(60);
        var corpo = rascunho(c, "PREVIA-PUB-" + UUID.randomUUID().toString().substring(0, 8), 5, inicio, fim);
        long id = enviar(c.localA, "/api/contratos", corpo, 201, "CON014 preparação original").path("id").asLong();
        long composicaoId = enviar(c.localA, base(id) + "/composicoes", composicao(c, c.cargoA.getId(), 5), 201,
                "CON014 composição original completa").path("id").asLong();
        var publicar = mapa("dataPublicacao", hoje, "referenciaSei", "SEI-PREVIA-PUBLICACAO",
                "justificativa", "Ato de publicação conferido", "confirmarImpacto", true);
        var previa = enviar(c.localA, base(id) + "/previas/publicar", publicar, 200,
                "CON014 prévia assina a primeira preparação válida");
        String tokenAntigo = previa.path("tokenPrevia").asText();
        assertThat(tokenAntigo).isNotBlank();
        publicar.put("tokenPrevia", tokenAntigo);

        switch (alteracao) {
            case "descricao" -> corpo.put("descricao", "Descrição documental corrigida antes de publicar");
            case "empresa" -> corpo.put("razaoSocialEmpresa", "Razão social conferida na fonte original");
            case "composicao" -> {
                corpo.put("efetivoPrevisto", 6);
                executar(outroGestor, put(base(id) + "/composicoes/" + composicaoId)
                        .contentType(MediaType.APPLICATION_JSON).content(json(composicao(c, c.cargoA.getId(), 6))), 200,
                        "CON014 quantitativo de preparação alterado após a prévia");
            }
            default -> throw new IllegalArgumentException(alteracao);
        }
        var leitura = consultar(outroGestor, base(id), "segundo gestor abre a revisão atual da preparação");
        executar(outroGestor, put(base(id)).contentType(MediaType.APPLICATION_JSON).content(json(edicaoRascunho(corpo, leitura))), 200,
                "CON014 segundo gestor salva uma preparação completa e consistente");
        var erro = enviar(c.localA, base(id) + "/publicar", publicar, 409,
                "CON014 o token anterior não autoriza publicar outra preparação");
        assertThat(erro.path("message").asText()).containsIgnoringCase("prévia");
        emTransacao(() -> {
            var contrato = em.find(Contrato.class, id);
            assertThat(contrato.getEstadoNegocial().name()).isEqualTo("RASCUNHO");
            assertThat(contrato.getPublicadoEm()).isNull();
            assertThat(contrato.getEfetivoOriginalPublicado()).isNull();
            assertThat(contrato.getDescricao()).isEqualTo(corpo.get("descricao"));
            assertThat(contrato.getRazaoSocialEmpresa()).isEqualTo(corpo.get("razaoSocialEmpresa"));
            assertThat(contrato.getEfetivoPrevisto()).isEqualTo(corpo.get("efetivoPrevisto"));
            assertThat(em.find(ComposicaoContratual.class, composicaoId).getEfetivoPrevisto())
                    .isEqualTo(corpo.get("efetivoPrevisto"));
            assertThat(contar(id, "EventoCicloVidaContrato")).isZero();
            assertThat(contar(id, "VersaoContratoNegocial")).isZero();
            return null;
        });

        var atualizada = enviar(c.localA, base(id) + "/previas/publicar", publicar, 200,
                "CON014 nova prévia descreve os dados de preparação atuais");
        assertThat(atualizada.path("tokenPrevia").asText()).isNotBlank().isNotEqualTo(tokenAntigo);
        publicar.put("tokenPrevia", atualizada.path("tokenPrevia").asText());
        if (diasAteInicio >= 0) {
            var semConfirmacao = new LinkedHashMap<>(publicar);
            semConfirmacao.remove("confirmarImpacto");
            enviar(c.localA, base(id) + "/publicar", semConfirmacao, 409,
                    "CON014 prévia enviada requer confirmação expressa também para hoje/futuro");
        }
        Instant antesDePublicar = com.example.siggtrat.utilitario.PrecisaoTemporal.agoraMicros();
        enviar(c.localA, base(id) + "/publicar", publicar, 200,
                "CON014 confirmação atualizada publica exatamente a nova preparação");
        var versoes = consultar(c.localA, base(id) + "/versoes", "HIS006 uma fotografia original após a confirmação válida");
        assertThat(versoes).hasSize(1);
        assertThat(versoes.get(0).path("descricao").asText()).isEqualTo(corpo.get("descricao"));
        assertThat(versoes.get(0).path("razaoSocialEmpresa").asText()).isEqualTo(corpo.get("razaoSocialEmpresa"));
        assertThat(versoes.get(0).path("efetivoPrevisto").asInt()).isEqualTo(corpo.get("efetivoPrevisto"));
        var eventos = consultar(c.localA, base(id) + "/eventos", "CON014 data real e registro permanecem distintos");
        assertThat(eventos).hasSize(1);
        assertThat(eventos.get(0).path("dataEfetiva").asText()).isEqualTo(inicio.toString());
        assertThat(Instant.parse(eventos.get(0).path("registradoEm").asText())).isAfter(antesDePublicar);
        assertThat(eventos.get(0).path("usuarioResponsavelId").asLong()).isEqualTo(c.localA.getId());
    }

    @ParameterizedTest
    @ValueSource(ints = {-10, 0, 5})
    void mudancaDaRegraDeMatriculaDoTipoInvalidaPreviaSemAlterarRevisaoDoRascunho(int diasAteInicio) throws Exception {
        var c = criarCenarioPersistido();
        var outroGestor = emTransacao(() -> usuario(PerfilAcesso.GESTOR_LOCAL, c.gestaoA));
        var hoje = RelogioSistema.hoje();
        var inicio = hoje.plusDays(diasAteInicio);
        var corpo = rascunho(c, "PREVIA-TIPO-" + UUID.randomUUID(), 5, inicio, inicio.plusDays(60));
        var criado = enviar(c.localA, "/api/contratos", corpo, 201, "rascunho com regra de matrícula herdada");
        long id = criado.path("id").asLong();
        assertThat(criado.path("matriculaVinculoObrigatoria").isNull()).isTrue();
        enviar(c.localA, base(id) + "/composicoes", composicao(c, c.cargoA.getId(), 5), 201, "compor rascunho");
        var revisao = consultar(c.localA, base(id), "revisão do rascunho antes da edição no catálogo").path("version");
        assertThat(revisao.isIntegralNumber()).isTrue();
        var publicar = mapa("dataPublicacao", hoje, "referenciaSei", "SEI-PREVIA-TIPO-MATRICULA", "confirmarImpacto", true);
        var primeira = enviar(c.localA, base(id) + "/previas/publicar", publicar, 200, "prévia antes da alteração do Tipo");
        String tokenAnterior = primeira.path("tokenPrevia").asText();
        assertThat(tokenAnterior).isNotBlank();

        String rotaTipo = "/api/tipos-contratacao/" + c.tipoA.getId();
        var tipo = consultar(outroGestor, rotaTipo, "segundo gestor lê o tipo atual");
        assertThat(tipo.path("matriculaVinculoObrigatoria").asBoolean(true)).isFalse();
        var edicaoTipo = mapa("descricao", tipo.path("descricao").asText(), "ativo", true, "matriculaVinculoObrigatoria", true);
        var novoTipo = dados(executar(outroGestor, put(rotaTipo).contentType(MediaType.APPLICATION_JSON).content(json(edicaoTipo)),
                200, "segundo gestor altera a regra pelo catálogo normal"));
        assertThat(novoTipo.path("version").asLong(-1)).isGreaterThan(tipo.path("version").asLong(-1));
        assertThat(novoTipo.path("matriculaVinculoObrigatoria").asBoolean()).isTrue();
        assertThat(consultar(c.localA, base(id), "a revisão do próprio rascunho não mudou").path("version")).isEqualTo(revisao);

        publicar.put("tokenPrevia", tokenAnterior);
        var erro = enviar(c.localA, base(id) + "/publicar", publicar, 409, "prévia anterior não autoriza outra regra herdada");
        assertThat(erro.path("message").asText()).containsIgnoringCase("prévia");
        assertThat(consultar(c.localA, base(id), "contrato permanece rascunho").path("estadoNegocial").asText()).isEqualTo("RASCUNHO");
        assertThat(consultar(c.localA, base(id) + "/versoes", "a recusa não produz publicação")).isEmpty();

        var segunda = enviar(c.localA, base(id) + "/previas/publicar", publicar, 200, "nova prévia considera a regra atual do Tipo");
        String tokenAtual = segunda.path("tokenPrevia").asText();
        assertThat(tokenAtual).isNotBlank().isNotEqualTo(tokenAnterior);
        publicar.put("tokenPrevia", tokenAtual);
        enviar(c.localA, base(id) + "/publicar", publicar, 200, "publicação após confirmação da nova prévia");
        var versoes = consultar(c.localA, base(id) + "/versoes", "regra efetiva registrada na fotografia original");
        assertThat(versoes).hasSize(1);
        assertThat(versoes.get(0).path("matriculaVinculoObrigatoria").isNull()).isTrue();
        assertThat(versoes.get(0).path("matriculaTipoContratacaoObrigatoria").asBoolean()).isTrue();
        assertThat(versoes.get(0).path("matriculaVinculoObrigatoriaEfetiva").asBoolean()).isTrue();
    }

    @ParameterizedTest
    @ValueSource(ints = {-10, 0, 5})
    void publicacaoSemTokenMantemCompatibilidadeDeHojeEFuturoSemLiberarRetroativo(int diasAteInicio) throws Exception {
        var c = criarCenarioPersistido();
        var hoje = RelogioSistema.hoje();
        var inicio = hoje.plusDays(diasAteInicio);
        var corpo = rascunho(c, "PREVIA-SEM-" + UUID.randomUUID(), 5, inicio, inicio.plusDays(60));
        long id = enviar(c.localA, "/api/contratos", corpo, 201, "criar rascunho para a regra de compatibilidade").path("id").asLong();
        enviar(c.localA, base(id) + "/composicoes", composicao(c, c.cargoA.getId(), 5), 201, "compor rascunho válido");
        var publicacao = mapa("dataPublicacao", hoje, "referenciaSei", "SEI-PUBLICACAO-COMPATIVEL");

        if (diasAteInicio < 0) {
            var erro = enviar(c.localA, base(id) + "/publicar", publicacao, 409, "publicação retroativa sem prévia recusada");
            assertThat(erro.path("message").asText()).containsIgnoringCase("prévia");
            assertThat(consultar(c.localA, base(id), "rascunho retroativo preservado").path("estadoNegocial").asText())
                    .isEqualTo("RASCUNHO");
            assertThat(consultar(c.localA, base(id) + "/versoes", "nenhuma publicação retroativa confirmada")).isEmpty();
        } else {
            var publicado = enviar(c.localA, base(id) + "/publicar", publicacao, 200, "compatibilidade sem prévia para hoje/futuro");
            assertThat(publicado.path("estadoNegocial").asText()).isEqualTo("PUBLICADO");
        }
    }

    private long contar(long contratoId, String entidade) {
        return em.createQuery("select count(e) from " + entidade + " e where e.contrato.id=:id", Long.class)
                .setParameter("id", contratoId).getSingleResult();
    }
}
