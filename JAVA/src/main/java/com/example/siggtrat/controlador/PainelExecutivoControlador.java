package com.example.siggtrat.controlador;

import com.example.siggtrat.constante.ConstantesDominio;
import com.example.siggtrat.diagnostico.DiagnosticoOperacao;
import com.example.siggtrat.dto.PainelExecutivoDTO;
import com.example.siggtrat.servico.PainelExecutivoServico;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/painel-executivo")
@PreAuthorize("hasAuthority('" + ConstantesDominio.PERFIL_PRESIDENTE + "')")
public class PainelExecutivoControlador implements DiagnosticoOperacao {
    private static final Logger LOG = LoggerFactory.getLogger(PainelExecutivoControlador.class);
    private final PainelExecutivoServico servico;

    public PainelExecutivoControlador(PainelExecutivoServico servico) {
        this.servico = servico;
    }

    @Override
    public Logger loggerDiagnostico() {
        return LOG;
    }

    @GetMapping
    public ResponseEntity<PainelExecutivoDTO> consultar(
            @RequestParam(required = false) String competencia,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dataCorte,
            @RequestParam(required = false) String uf) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
                .body(servico.consultar(competencia, dataCorte, uf));
    }
}
