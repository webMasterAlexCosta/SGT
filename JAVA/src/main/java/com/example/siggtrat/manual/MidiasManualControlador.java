package com.example.siggtrat.manual;

import com.example.siggtrat.diagnostico.DiagnosticoOperacao;
import com.example.siggtrat.dominio.acesso.PerfilAcesso;
import com.example.siggtrat.seguranca.DetalhesUsuarioAutenticado;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRange;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.EOFException;
import java.io.IOException;
import java.nio.channels.Channels;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.StandardOpenOption;
import java.util.Collections;
import java.util.List;

@RestController
@RequestMapping("/api/manual/midias")
public class MidiasManualControlador implements DiagnosticoOperacao {
    private static final Logger LOG_DIAGNOSTICO = LoggerFactory.getLogger(MidiasManualControlador.class);
    private static final int BLOCO_BYTES = 64 * 1024;
    private final CatalogoMidiasManual catalogo;

    @Override
    public Logger loggerDiagnostico() {
        return LOG_DIAGNOSTICO;
    }

    public MidiasManualControlador(CatalogoMidiasManual catalogo) {
        this.catalogo = catalogo;
    }

    @GetMapping
    public ResponseEntity<List<CatalogoMidiasManual.Manifesto>> catalogo(Authentication autenticacao) {
        var acesso = acesso(autenticacao);
        if (acesso.perfil == null) return resposta(acesso.status).build();
        return resposta(HttpStatus.OK).body(catalogo.disponiveis(acesso.perfil));
    }

    @GetMapping("/{jornada}/{nome}")
    public ResponseEntity<StreamingResponseBody> obter(Authentication autenticacao, HttpServletRequest requisicao,
            @PathVariable String jornada, @PathVariable String nome) {
        var acesso = acesso(autenticacao);
        if (acesso.perfil == null) return resposta(acesso.status).build();

        var arquivo = catalogo.localizar(acesso.perfil, jornada, nome).orElse(null);
        if (arquivo == null) return resposta(HttpStatus.NOT_FOUND).build();

        boolean cabecalho = "HEAD".equals(requisicao.getMethod());
        List<String> ranges = cabecalho || !arquivo.aceitaIntervalo() ? List.of()
            : Collections.list(requisicao.getHeaders(HttpHeaders.RANGE));
        var intervalo = intervalo(ranges, arquivo.tamanho());
        if (intervalo == null) {
            return resposta(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .header(HttpHeaders.CONTENT_RANGE, "bytes */" + arquivo.tamanho()).build();
        }

        var resposta = resposta(intervalo.parcial ? HttpStatus.PARTIAL_CONTENT : HttpStatus.OK)
            .contentType(arquivo.tipo()).contentLength(intervalo.tamanho());
        if (arquivo.aceitaIntervalo()) resposta.header(HttpHeaders.ACCEPT_RANGES, "bytes");
        if (intervalo.parcial) resposta.header(HttpHeaders.CONTENT_RANGE,
            "bytes " + intervalo.inicio + "-" + intervalo.fim + "/" + arquivo.tamanho());
        return cabecalho ? resposta.build() : resposta.body(transmitir(arquivo, intervalo));
    }

    private static ResponseEntity.BodyBuilder resposta(HttpStatus status) {
        return ResponseEntity.status(status).header(HttpHeaders.CACHE_CONTROL, "private, no-store")
            .header("Cross-Origin-Resource-Policy", "same-origin")
            .header("X-Content-Type-Options", "nosniff");
    }

    private record Acesso(PerfilAcesso perfil, HttpStatus status) {}
    private static Acesso acesso(Authentication autenticacao) {
        if (autenticacao == null || !autenticacao.isAuthenticated()) {
            return new Acesso(null, HttpStatus.UNAUTHORIZED);
        }
        if (autenticacao.getPrincipal() instanceof DetalhesUsuarioAutenticado principal
            && principal.isEnabled() && principal.isAccountNonLocked() && !principal.isTrocaSenhaObrigatoria()
            && principal.getAuthorities().size() == 1 && autenticacao.getAuthorities().size() == 1) {
            String autoridade = autenticacao.getAuthorities().iterator().next().getAuthority();
            if (principal.getAuthorities().iterator().next().getAuthority().equals(autoridade)) {
                for (PerfilAcesso perfil : PerfilAcesso.values()) {
                    if (perfil.autoridade().equals(autoridade)) return new Acesso(perfil, HttpStatus.OK);
                }
            }
        }
        return new Acesso(null, HttpStatus.FORBIDDEN);
    }

    private record Intervalo(long inicio, long fim, boolean parcial) {
        long tamanho() { return fim - inicio + 1; }
    }

    private static Intervalo intervalo(List<String> cabecalhos, long tamanho) {
        if (cabecalhos.isEmpty()) return new Intervalo(0, tamanho - 1, false);
        if (cabecalhos.size() != 1 || cabecalhos.getFirst().length() > 128) return null;
        try {
            List<HttpRange> intervalos = HttpRange.parseRanges(cabecalhos.getFirst());
            if (intervalos.size() != 1) return null;
            long inicio = intervalos.getFirst().getRangeStart(tamanho);
            long fim = intervalos.getFirst().getRangeEnd(tamanho);
            return inicio < 0 || inicio >= tamanho || fim >= tamanho || fim < inicio
                ? null : new Intervalo(inicio, fim, true);
        } catch (IllegalArgumentException invalido) {
            return null;
        }
    }

    private static StreamingResponseBody transmitir(CatalogoMidiasManual.Arquivo arquivo, Intervalo intervalo) {
        return destino -> {
            try (var canal = Files.newByteChannel(arquivo.caminho(), StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS)) {
                if (canal.size() != arquivo.tamanho()) throw new EOFException("Mídia indisponível.");
                canal.position(intervalo.inicio);
                var entrada = Channels.newInputStream(canal);
                var bloco = new byte[BLOCO_BYTES];
                long restante = intervalo.tamanho();
                while (restante > 0) {
                    int lidos = entrada.read(bloco, 0, (int) Math.min(restante, bloco.length));
                    if (lidos < 0) throw new EOFException("Mídia indisponível.");
                    destino.write(bloco, 0, lidos);
                    restante -= lidos;
                }
            } catch (IOException falha) {
                // O fluxo já ocorre fora do aspecto do controller. Saltos no vídeo
                // podem encerrar uma transferência anterior; não usar mensagem ou stack.
                LOG_DIAGNOSTICO.debug("operacao=MidiasManualControlador.transmitir fase=interrompida tipo={}",
                    falha.getClass().getSimpleName());
                throw falha;
            }
        };
    }
}
