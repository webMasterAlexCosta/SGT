package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.entidade.Contrato;
import com.example.siggtrat.entidade.TipoContratacao;
import com.example.siggtrat.entidade.UsuarioAplicacao;
import com.example.siggtrat.utilitario.RelogioSistema;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

@Transactional(propagation = Propagation.NOT_SUPPORTED)
class IntegridadeMatriculaRascunhoContratoHttpIT extends ContratosHttpBase {
    @Test
    void omissaoPreservaHerancaOuOverrideENuloExplicitoVoltaAHerdarAtePublicacao() throws Exception {
        var c = criarCenarioPersistido();
        emTransacao(() -> {
            em.find(TipoContratacao.class, c.tipoA.getId()).setMatriculaVinculoObrigatoria(true);
            return null;
        });
        var inicio = RelogioSistema.hoje().plusDays(2);
        var corpo = rascunho(c, "MATRICULA-" + UUID.randomUUID(), 10, inicio, inicio.plusDays(60));
        corpo.put("matriculaVinculoObrigatoria", null);
        var criado = enviar(c.localA, "/api/contratos", corpo, 201, "criação pela interface envia null para herdar a exigência do tipo");
        long id = criado.path("id").asLong();
        assertThat(criado.path("matriculaVinculoObrigatoria").isNull()).isTrue();
        conferirRegraPersistida(id, null, true);

        corpo.remove("matriculaVinculoObrigatoria");
        corpo.put("descricao", "Descrição alterada sem modificar o que vem do tipo");
        var herdado = atualizar(c.localA, id, corpo, criado);
        assertThat(herdado.path("matriculaVinculoObrigatoria").isNull()).isTrue();
        conferirRegraPersistida(id, null, true);

        corpo.put("matriculaVinculoObrigatoria", false);
        var dispensado = atualizar(c.localA, id, corpo, herdado);
        assertThat(dispensado.path("matriculaVinculoObrigatoria").isBoolean()).isTrue();
        assertThat(dispensado.path("matriculaVinculoObrigatoria").asBoolean(true)).isFalse();
        conferirRegraPersistida(id, false, false);

        corpo.remove("matriculaVinculoObrigatoria");
        corpo.put("descricao", "Descrição atualizada sem tocar a dispensa já gravada");
        var mantido = atualizar(c.localA, id, corpo, dispensado);
        assertThat(mantido.path("matriculaVinculoObrigatoria").isBoolean()).isTrue();
        assertThat(mantido.path("matriculaVinculoObrigatoria").asBoolean(true)).isFalse();
        conferirRegraPersistida(id, false, false);

        corpo.put("matriculaVinculoObrigatoria", null);
        var restaurado = atualizar(c.localA, id, corpo, mantido);
        assertThat(restaurado.path("matriculaVinculoObrigatoria").isNull()).isTrue();
        conferirRegraPersistida(id, null, true);

        enviar(c.localA, base(id) + "/composicoes", composicao(c, c.cargoA.getId(), 10), 201, "preparar composição");
        enviar(c.localA, base(id) + "/publicar", mapa("referenciaSei", "SEI-MATRICULA-SINTETICA",
                "dataPublicacao", RelogioSistema.hoje()), 200, "publicar a regra herdada");
        var versoes = consultar(c.localA, base(id) + "/versoes", "herança registrada na publicação");
        assertThat(versoes).hasSize(1);
        assertThat(versoes.get(0).path("matriculaVinculoObrigatoria").isNull()).isTrue();
        assertThat(versoes.get(0).path("matriculaTipoContratacaoObrigatoria").asBoolean()).isTrue();
        assertThat(versoes.get(0).path("matriculaVinculoObrigatoriaEfetiva").asBoolean()).isTrue();
    }

    private JsonNode atualizar(UsuarioAplicacao gestor, long id, Map<String, Object> corpo, JsonNode revisao) throws Exception {
        return dados(executar(gestor, put(base(id)).contentType(MediaType.APPLICATION_JSON)
                .content(json(edicaoRascunho(corpo, revisao))), 200, "revisar a regra de matrícula do rascunho"));
    }

    private void conferirRegraPersistida(long id, Boolean override, boolean exigida) {
        emTransacao(() -> {
            var contrato = em.find(Contrato.class, id);
            assertThat(contrato.getMatriculaVinculoObrigatoria()).isEqualTo(override);
            assertThat(contrato.exigeMatriculaNoVinculo()).isEqualTo(exigida);
            return null;
        });
    }
}
