package com.example.siggtrat.excecao;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** O formulário foi aberto sobre outra revisão do mesmo rascunho. */
public final class ExcecaoVersaoRascunhoContrato extends ResponseStatusException {
    public static final String CODIGO = "CONTRACT_DRAFT_VERSION_CONFLICT";

    public ExcecaoVersaoRascunhoContrato() {
        super(HttpStatus.CONFLICT, "Uma versão mais recente do rascunho já foi salva. Reabra o rascunho para conferir os dados atuais.");
    }
}
