package com.example.siggtrat.servico;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

/** Identidades comprovadas durante a seleção, na ordem da apuração. */
public final class IdentificacaoContratualDocumento {
    static final String TODOS_AUTORIZADOS = "Todos os contratos autorizados";
    private static final DateTimeFormatter DATA = DateTimeFormatter.ofPattern("dd/MM/uuuu");
    private final List<Faixa> faixas = new ArrayList<>();

    public static String rotulo(Long id, String numero, Integer exercicio) {
        if (numero == null || numero.isBlank()) return "Contrato #" + id + " (identidade não comprovada)";
        return exercicio == null ? numero + " (contrato #" + id + ", exercício não comprovado)"
                : numero + "/" + exercicio;
    }

    static String rotuloFuturo(String rotulo, LocalDate inicioVigencia) {
        return rotulo + " (futuro no recorte, início da vigência em " + DATA.format(inicioVigencia) + ")";
    }

    public void adicionar(String rotulo, LocalDate inicio, LocalDate fim) {
        if (!faixas.isEmpty()) {
            Faixa anterior = faixas.getLast();
            if (anterior.rotulo().equals(rotulo) && anterior.fim().plusDays(1).equals(inicio)) {
                faixas.set(faixas.size() - 1, new Faixa(rotulo, anterior.inicio(), fim));
                return;
            }
        }
        faixas.add(new Faixa(rotulo, inicio, fim));
    }

    public String texto() {
        if (faixas.isEmpty()) return null;
        if (faixas.size() == 1) return faixas.getFirst().rotulo();
        return textoComDatas();
    }

    public String textoComDatas() {
        return faixas.stream().map(Faixa::texto).collect(Collectors.joining(" | "));
    }

    private record Faixa(String rotulo, LocalDate inicio, LocalDate fim) {
        private String texto() {
            String datas = DATA.format(inicio);
            if (!inicio.equals(fim)) datas += " a " + DATA.format(fim);
            return rotulo + " (" + datas + ")";
        }
    }
}
