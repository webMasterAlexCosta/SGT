package com.example.siggtrat.auditoria20261029;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

class PainelVisoesTaxasHttpIT extends ContratosHttpBase {
    private static final String VISOES = "/api/painel/visoes?granularidade=DIARIO&referencia=";

    @Test
    void taxasComplementaresDistinguemZeroDenominadorDeZeroEDeCemPorCento() throws Exception {
        Cenario c = criarCenario();
        frequencia(c, false, DATA.plusDays(1), "PRESENCA");
        frequencia(c, false, DATA.plusDays(2), "FALTA");
        em.flush();

        for (var leitor : List.of(c.localA, c.estadualA)) {
            var semBase = consultar(leitor, VISOES + DATA.minusDays(3), "Domingo sem previsto nem registro");
            var g = semBase.path("gestao");
            assertEquals(0, g.path("frequencia").path("empregadosEsperados").asInt());
            assertEquals(0, g.path("periodo").path("registrosOperacionais").asInt());
            assertTrue(g.path("frequencia").path("percentualCobertura").isNull());
            assertTrue(g.path("periodo").path("taxaPresenca").isNull());
            assertTrue(g.path("periodo").path("taxaAbsenteismo").isNull());
            assertTrue(g.path("comparativoPeriodo").path("variacaoTaxaPresencaPp").isNull());
            assertTrue(metaCobertura(semBase).isNull());

            var pendente = consultar(leitor, VISOES + DATA, "Dia trabalhável sem lançamento");
            assertEquals(1, pendente.at("/gestao/frequencia/empregadosEsperados").asInt());
            assertEquals(0, pendente.at("/gestao/frequencia/registrosEsperados").asInt());
            assertEquals(0.0, pendente.at("/gestao/frequencia/percentualCobertura").doubleValue());
            assertTrue(pendente.at("/gestao/periodo/taxaPresenca").isNull());

            var completo = consultar(leitor, VISOES + DATA.plusDays(1), "Presença no único posto completo");
            assertEquals(1, completo.at("/gestao/frequencia/registrosEsperados").asInt());
            assertEquals(100.0, completo.at("/gestao/frequencia/percentualCobertura").doubleValue());
            assertEquals(100.0, metaCobertura(completo).doubleValue());
            assertEquals(100.0, completo.at("/gestao/periodo/taxaPresenca").doubleValue());
            assertEquals(0.0, completo.at("/gestao/periodo/taxaAbsenteismo").doubleValue());
            assertTrue(completo.at("/gestao/comparativoPeriodo/taxaPresencaAnterior").isNull());
            assertTrue(completo.at("/gestao/comparativoPeriodo/variacaoTaxaAbsenteismoPp").isNull());

            var falta = consultar(leitor, VISOES + DATA.plusDays(2), "Falta conta como lançamento, com base positiva");
            assertEquals(100.0, falta.at("/gestao/frequencia/percentualCobertura").doubleValue());
            assertEquals(0.0, falta.at("/gestao/periodo/taxaPresenca").doubleValue());
            assertEquals(100.0, falta.at("/gestao/periodo/taxaAbsenteismo").doubleValue());
            assertEquals(-100.0, falta.at("/gestao/comparativoPeriodo/variacaoTaxaPresencaPp").doubleValue());
            assertEquals(100.0, falta.at("/gestao/comparativoPeriodo/variacaoTaxaAbsenteismoPp").doubleValue());
        }
        executar(c.operacionalA, get(VISOES + DATA), 403, "Operacional conserva o acesso próprio da frequência");
        executar(c.presidente, get(VISOES + DATA), 403, "Presidência conserva painel executivo agregado");
    }

    private JsonNode metaCobertura(JsonNode resposta) {
        for (var meta : resposta.at("/analitico/metas")) {
            if ("COBERTURA".equals(meta.path("codigo").textValue())) return meta.path("valor");
        }
        throw new AssertionError("Meta de cobertura ausente");
    }
}
