package com.example.siggtrat.controlador;

import com.example.siggtrat.diagnostico.DiagnosticoOperacao;
import com.example.siggtrat.dto.AcompanhamentoFrequenciaPostoDTO;
import com.example.siggtrat.servico.RelatorioFrequenciaConsolidadoServico;
import com.example.siggtrat.servico.ResolvedorPeriodoPainel.Granularidade;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
public class AcompanhamentoFrequenciaPostoControlador implements DiagnosticoOperacao {
    private static final Logger LOG = LoggerFactory.getLogger(AcompanhamentoFrequenciaPostoControlador.class);

    @Override public Logger loggerDiagnostico() { return LOG; }

    private final RelatorioFrequenciaConsolidadoServico frequencia;

    public AcompanhamentoFrequenciaPostoControlador(RelatorioFrequenciaConsolidadoServico frequencia) {
        this.frequencia = frequencia;
    }

    @GetMapping("/api/frequencias/acompanhamento-posto")
    @PreAuthorize("hasAuthority(T(com.example.siggtrat.constante.ConstantesDominio).PERFIL_OPERACIONAL)")
    public AcompanhamentoFrequenciaPostoDTO consultar(
            @RequestParam Granularidade granularidade, @RequestParam LocalDate referencia,
            @RequestParam Long lotacaoId, @RequestParam Long jornadaId) {
        return frequencia.acompanharPosto(granularidade, referencia, lotacaoId, jornadaId);
    }
}
