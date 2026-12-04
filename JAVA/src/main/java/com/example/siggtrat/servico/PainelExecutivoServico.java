package com.example.siggtrat.servico;

import com.example.siggtrat.constante.ConstantesDominio;
import com.example.siggtrat.diagnostico.DiagnosticoOperacao;
import com.example.siggtrat.dto.PainelExecutivoDTO;
import com.example.siggtrat.dto.PeriodoAbsenteismoDTO;
import com.example.siggtrat.dto.PainelExecutivoDTO.Indicadores;
import com.example.siggtrat.dto.PainelExecutivoDTO.PorDia;
import com.example.siggtrat.dto.PainelExecutivoDTO.PorEstado;
import com.example.siggtrat.utilitario.RelogioSistema;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

@Service
public class PainelExecutivoServico implements DiagnosticoOperacao {
    private static final Logger LOG = LoggerFactory.getLogger(PainelExecutivoServico.class);
    private final RelatorioFrequenciaConsolidadoServico frequencias;
    private final Clock relogio;

    @Autowired
    public PainelExecutivoServico(RelatorioFrequenciaConsolidadoServico frequencias) {
        this(frequencias, Clock.system(RelogioSistema.ZONA));
    }

    PainelExecutivoServico(RelatorioFrequenciaConsolidadoServico frequencias, Clock relogio) {
        this.frequencias = frequencias;
        this.relogio = relogio.withZone(RelogioSistema.ZONA);
    }

    @Override
    public Logger loggerDiagnostico() {
        return LOG;
    }

    /** Uma fotografia de leitura, limitada à competência, para total, série e estados. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PainelExecutivoDTO consultar(String competencia, LocalDate corteSolicitado, String ufSolicitada) {
        Clock agora = Clock.fixed(relogio.instant(), RelogioSistema.ZONA);
        YearMonth mesCorrente = YearMonth.now(agora);
        YearMonth mes;
        try {
            mes = competencia == null || competencia.isBlank() ? mesCorrente : YearMonth.parse(competencia);
        } catch (DateTimeParseException e) {
            throw invalido("Informe uma competência no formato AAAA-MM.");
        }
        if (mes.getYear() < 1900 || mes.isAfter(mesCorrente)) {
            throw invalido("Escolha uma competência válida, sem data futura.");
        }
        if (corteSolicitado != null && !YearMonth.from(corteSolicitado).equals(mes)) {
            throw invalido("A data de corte deve pertencer à competência selecionada.");
        }
        String uf = ufSolicitada == null || ufSolicitada.isBlank() ? null : normalizarUf(ufSolicitada);
        if (uf == null && ufSolicitada != null && !ufSolicitada.isBlank()) {
            throw invalido("Selecione uma unidade federativa válida.");
        }

        var periodo = PeriodoAbsenteismoDTO.apurar(mes.atDay(1), mes.atEndOfMonth(), corteSolicitado, agora);
        var total = new Acumulador();
        Map<String, Acumulador> estados = new TreeMap<>(Comparator.nullsLast(String::compareTo));
        Map<LocalDate, Acumulador> datas = new TreeMap<>();
        // Inclui dias civis completos sem grade para a evolução mostrar a falta
        // de base, em vez de representar ausência de base como taxa zero.
        if (periodo.temDiasApurados()) {
            for (LocalDate dia = periodo.inicio(); !dia.isAfter(periodo.dataCorte()); dia = dia.plusDays(1)) {
                datas.put(dia, new Acumulador());
            }
            frequencias.processarDiasExecutivos(periodo, dia -> {
                String estado = normalizarUf(dia.uf());
                if (uf != null && !uf.equals(estado)) return;
                total.somar(dia);
                estados.computeIfAbsent(estado, ignorado -> new Acumulador()).somar(dia);
                datas.get(dia.data()).somar(dia);
            });
        }
        Indicadores agregados = total.paraDto(periodo);
        return new PainelExecutivoDTO(periodo, uf, LocalDateTime.now(agora),
                periodo.periodoParcial() || agregados.pendencias() > 0,
                agregados, estados.entrySet().stream().map(e -> new PorEstado(e.getKey(), e.getValue().paraDto(periodo))).toList(),
                datas.entrySet().stream().map(e -> new PorDia(e.getKey(), e.getValue().paraDto(periodo))).toList());
    }

    private static String normalizarUf(String uf) {
        if (uf == null) return null;
        String normalizada = uf.trim().toUpperCase(Locale.ROOT);
        return ConstantesDominio.UFS_BRASIL.contains(normalizada) ? normalizada : null;
    }

    private static ResponseStatusException invalido(String mensagem) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, mensagem);
    }

    private static final class Acumulador {
        private long diasPrevistos, diasComLancamento, presencas, presencasParciais, ausencias;
        private long minutosFisicos, minutosPagaveis;

        private void somar(RelatorioFrequenciaConsolidadoServico.DiaExecutivo dia) {
            if (dia.previsto()) {
                diasPrevistos++;
                if (dia.lancado()) diasComLancamento++;
            }
            if (dia.presenca()) presencas++;
            if (dia.presencaParcial()) presencasParciais++;
            if (dia.falta() || dia.atestado()) ausencias++;
            minutosFisicos += dia.minutosFisicos();
            minutosPagaveis += dia.minutosPagaveis();
        }

        private Indicadores paraDto(PeriodoAbsenteismoDTO periodo) {
            var cobertura = periodo.cobertura(diasPrevistos, diasComLancamento);
            Double taxa = diasPrevistos == 0 ? null : Math.round((ausencias * 100.0 / diasPrevistos) * 100.0) / 100.0;
            return new Indicadores(diasPrevistos, diasComLancamento, cobertura.diasPendentes(),
                    presencas, presencasParciais, ausencias, minutosFisicos, minutosPagaveis,
                    cobertura.percentual(), taxa);
        }
    }
}
