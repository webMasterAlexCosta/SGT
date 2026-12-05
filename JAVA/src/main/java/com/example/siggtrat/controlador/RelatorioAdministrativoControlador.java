package com.example.siggtrat.controlador;

import com.example.siggtrat.dominio.relatorio.EstadoEmissaoRelatorio;
import com.example.siggtrat.dominio.relatorio.FormatoEmissaoRelatorio;
import com.example.siggtrat.dominio.relatorio.TipoRelatorioAdministrativo;
import com.example.siggtrat.dto.*;
import com.example.siggtrat.servico.RelatorioAdministrativoServico;
import com.example.siggtrat.servico.RelatorioExportacaoServico;
import com.example.siggtrat.servico.ArmazenamentoTemporarioRelatorioServico;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.IOException;
import java.nio.file.Files;
import java.time.Instant;
import java.time.LocalDate;

@RestController
@RequestMapping("/api/relatorios/administrativos")
@PreAuthorize("hasAnyAuthority(" +
        "T(com.example.siggtrat.constante.ConstantesDominio).PERFIL_ADMINISTRADOR, " +
        "T(com.example.siggtrat.constante.ConstantesDominio).PERFIL_GESTOR_NACIONAL, " +
        "T(com.example.siggtrat.constante.ConstantesDominio).PERFIL_GESTOR_ESTADUAL, " +
        "T(com.example.siggtrat.constante.ConstantesDominio).PERFIL_GESTOR_LOCAL)")
public class RelatorioAdministrativoControlador implements com.example.siggtrat.diagnostico.DiagnosticoOperacao {
    private static final org.slf4j.Logger LOG_DIAGNOSTICO = org.slf4j.LoggerFactory.getLogger(RelatorioAdministrativoControlador.class);

    @Override public org.slf4j.Logger loggerDiagnostico() { return LOG_DIAGNOSTICO; }

    private final RelatorioAdministrativoServico servico;

    private final RelatorioExportacaoServico exportacao;
    private final ArmazenamentoTemporarioRelatorioServico armazenamento;

    public RelatorioAdministrativoControlador(RelatorioAdministrativoServico servico,
            RelatorioExportacaoServico exportacao, ArmazenamentoTemporarioRelatorioServico armazenamento) {
        this.servico = servico;
        this.exportacao = exportacao;
        this.armazenamento = armazenamento;
    }

    /** Visão atual, ainda não formalizada, já marcada com a situação de revisão. */
    @PostMapping("/previa")
    public ResponseEntity<RelatorioAdministrativoDTO> previa(
            @RequestBody EmissaoRelatorioRequisicao requisicao) {
        return ResponseEntity.ok(servico.previsualizar(requisicao));
    }

    /** Cria uma versão administrativa imutável e idempotente. */
    @PostMapping("/emissoes")
    public ResponseEntity<RelatorioAdministrativoDTO> emitir(
            @Valid @RequestBody EmissaoRelatorioRequisicao requisicao) {
        return ResponseEntity.status(HttpStatus.CREATED).body(servico.emitir(requisicao));
    }

    @GetMapping("/emissoes/{id}")
    public ResponseEntity<RelatorioAdministrativoDTO> obter(@PathVariable Long id) {
        return ResponseEntity.ok(servico.obter(id));
    }

    @GetMapping("/emissoes/{id}/arquivo")
    public ResponseEntity<StreamingResponseBody> arquivo(@PathVariable Long id) throws IOException {
        var documento = servico.obterDocumento(id);
        var meta = documento.metadados();
        boolean pdf = meta.formato() == FormatoEmissaoRelatorio.PDF;
        var tipo = pdf ? MediaType.APPLICATION_PDF
                : MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        var nome = "Emissao_" + id + "_v" + meta.versao() + (pdf ? ".pdf" : ".xlsx");
        var arquivo = exportacao.prepararArquivoFormal(documento);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
                .contentType(tipo)
                .contentLength(Files.size(arquivo))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(nome).build().toString())
                .header("X-Content-Type-Options", "nosniff")
                .body(saida -> armazenamento.transferirEExcluir(arquivo, saida));
    }

    /** Recupera exatamente o que estava formalmente conhecido até o instante informado. */
    @PostMapping("/emissoes/conhecimento")
    public ResponseEntity<RelatorioAdministrativoDTO> conhecidaAte(
            @RequestParam Instant conhecidoAte,
            @RequestBody EmissaoRelatorioRequisicao requisicao) {
        return ResponseEntity.ok(servico.conhecidaAte(requisicao, conhecidoAte));
    }

    @GetMapping("/emissoes/{id}/comparacao-vigente")
    public ResponseEntity<ComparacaoEmissaoRelatorioDTO> comparar(@PathVariable Long id) {
        return ResponseEntity.ok(servico.compararComVigente(id));
    }

    @GetMapping("/emissoes")
    public ResponseEntity<Page<MetadadosEmissaoRelatorioDTO>> listar(
            @RequestParam(required = false) TipoRelatorioAdministrativo tipo,
            @RequestParam(required = false) EstadoEmissaoRelatorio estado,
            @RequestParam(required = false) LocalDate inicio,
            @RequestParam(required = false) LocalDate fim,
            @RequestParam(defaultValue = "0") Integer pagina,
            @RequestParam(defaultValue = "50") Integer tamanho) {
        return ResponseEntity.ok(servico.listar(tipo, estado, inicio, fim, pagina, tamanho));
    }
}
