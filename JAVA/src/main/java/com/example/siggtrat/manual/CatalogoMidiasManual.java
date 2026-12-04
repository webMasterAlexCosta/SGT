package com.example.siggtrat.manual;

import com.example.siggtrat.dominio.acesso.PerfilAcesso;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

@Component
public final class CatalogoMidiasManual {
    private static final int LIMITE_MANIFESTO_BYTES = 24 * 1024;
    private static final int LIMITE_DURACAO_MS = 20 * 60 * 1000;
    private static final long MIB = 1024L * 1024;
    private static final Formato CAPTURA = new Formato(MediaType.IMAGE_PNG, 24 * MIB, false);
    private static final Formato VIDEO = new Formato(MediaType.valueOf("video/mp4"), 700 * MIB, true);
    private static final Formato LEGENDAS = new Formato(MediaType.valueOf("text/vtt;charset=UTF-8"), 512 * 1024L, false);
    private static final String ARQUIVO_VIDEO = "jornada.mp4";
    private static final String ARQUIVO_LEGENDAS = "legendas.vtt";

    // Este escopo de mídia é independente da permissão de uma operação do SGT.
    // Publicar arquivos não permite criar IDs novos ou trocar a audiência.
    private enum Jornada {
        OPERACIONAL(PerfilAcesso.OPERACIONAL, "frequencia-operacional", 5),
        LOCAL(PerfilAcesso.GESTOR_LOCAL, "contrato-publicacao-local", 5),
        ESTADUAL(PerfilAcesso.GESTOR_ESTADUAL, "frequencia-leitura-estadual", 4),
        NACIONAL(PerfilAcesso.GESTOR_NACIONAL, "frequencia-mensal-nacional", 3),
        PRESIDENTE(PerfilAcesso.PRESIDENTE, "previa-administrativa-presidente", 3),
        ADMINISTRADOR(PerfilAcesso.ADMINISTRADOR, "parametros-consulta-admin", 3),
        SOLICITAR_REVISAO(PerfilAcesso.OPERACIONAL, "revisao-solicitar-operacional", 4),
        DECIDIR_REVISAO(PerfilAcesso.GESTOR_LOCAL, "revisao-decidir-local", 4);

        private final PerfilAcesso perfil;
        private final String id;
        private final int passos;

        Jornada(PerfilAcesso perfil, String id, int passos) {
            this.perfil = perfil;
            this.id = id;
            this.passos = passos;
        }
    }

    private record Formato(MediaType tipo, long limiteBytes, boolean aceitaIntervalo) {}
    record Arquivo(Path caminho, long tamanho, MediaType tipo, boolean aceitaIntervalo) {}
    public record Marcador(String id, int inicioMs) {}
    public record Manifesto(String idJornada, int duracaoMs, List<Marcador> passos) {}
    private record Publicacao(Manifesto manifesto, Map<String, Arquivo> arquivos) {}

    private final String diretorio;
    private final ObjectReader leitor;

    public CatalogoMidiasManual(@Value("${SGT_MANUAL_MEDIA_DIR:}") String diretorio, ObjectMapper mapper) {
        this.diretorio = diretorio;
        this.leitor = mapper.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY);
    }

    public List<Manifesto> disponiveis(PerfilAcesso perfil) {
        var resultado = new ArrayList<Manifesto>();
        for (var jornada : Jornada.values()) {
            if (jornada.perfil == perfil) publicar(jornada).map(Publicacao::manifesto).ifPresent(resultado::add);
        }
        return List.copyOf(resultado);
    }

    Optional<Arquivo> localizar(PerfilAcesso perfil, String id, String arquivo) {
        for (var jornada : Jornada.values()) {
            if (jornada.perfil == perfil && jornada.id.equals(id) && arquivoDeclarado(jornada, arquivo)) {
                return publicar(jornada).map(publicacao -> publicacao.arquivos.get(arquivo));
            }
        }
        return Optional.empty();
    }

    private static boolean arquivoDeclarado(Jornada jornada, String nome) {
        if (ARQUIVO_VIDEO.equals(nome) || ARQUIVO_LEGENDAS.equals(nome)) return true;
        for (int passo = 1; passo <= jornada.passos; passo++) {
            if ((idPasso(passo) + ".png").equals(nome)) return true;
        }
        return false;
    }

    private Optional<Publicacao> publicar(Jornada jornada) {
        if (diretorio.isBlank()) return Optional.empty();
        try {
            Path configurado = Path.of(diretorio);
            if (!configurado.isAbsolute() || !Files.isDirectory(configurado, LinkOption.NOFOLLOW_LINKS)) {
                return Optional.empty();
            }
            Path raiz = configurado.toRealPath();
            Path porPerfil = subdiretorio(raiz, raiz, jornada.perfil.name());
            Path pasta = subdiretorio(raiz, porPerfil, jornada.id);
            Path metadados = arquivoRegular(raiz, pasta, "jornada.json");
            if (Files.size(metadados) > LIMITE_MANIFESTO_BYTES) return Optional.empty();

            final JsonNode no;
            try (var entrada = Files.newInputStream(metadados, LinkOption.NOFOLLOW_LINKS)) {
                byte[] bytes = entrada.readNBytes(LIMITE_MANIFESTO_BYTES + 1);
                if (bytes.length > LIMITE_MANIFESTO_BYTES) return Optional.empty();
                no = leitor.readTree(bytes);
            }
            Manifesto manifesto = validarManifesto(no, jornada);
            if (manifesto == null) return Optional.empty();

            Map<String, Arquivo> arquivos = new LinkedHashMap<>();
            arquivos.put(ARQUIVO_VIDEO, abrirArquivo(raiz, pasta, ARQUIVO_VIDEO, VIDEO));
            arquivos.put(ARQUIVO_LEGENDAS, abrirArquivo(raiz, pasta, ARQUIVO_LEGENDAS, LEGENDAS));
            for (Marcador marcador : manifesto.passos) {
                String imagem = marcador.id + ".png";
                arquivos.put(imagem, abrirArquivo(raiz, pasta, imagem, CAPTURA));
            }
            return Optional.of(new Publicacao(manifesto, Map.copyOf(arquivos)));
        } catch (IOException | InvalidPathException | SecurityException indisponivel) {
            // Sem conteúdo, nunca incluir nomes de arquivos ou caminhos locais na resposta.
            return Optional.empty();
        }
    }

    private static Path subdiretorio(Path raiz, Path pai, String nome) throws IOException {
        Path caminho = pai.resolve(nome);
        if (!Files.isDirectory(caminho, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Diretório de mídia indisponível.");
        return dentroDaRaiz(raiz, caminho);
    }

    private static Path arquivoRegular(Path raiz, Path pasta, String nome) throws IOException {
        Path caminho = pasta.resolve(nome);
        if (!Files.isRegularFile(caminho, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Arquivo de mídia indisponível.");
        return dentroDaRaiz(raiz, caminho);
    }

    private static Path dentroDaRaiz(Path raiz, Path candidato) throws IOException {
        Path real = candidato.toRealPath();
        if (!real.startsWith(raiz)) throw new IOException("Mídia fora da publicação.");
        return real;
    }

    private static Arquivo abrirArquivo(Path raiz, Path pasta, String nome, Formato formato) throws IOException {
        Path caminho = arquivoRegular(raiz, pasta, nome);
        long bytes = Files.size(caminho);
        if (bytes <= 0 || bytes > formato.limiteBytes) throw new IOException("Tamanho da mídia não aceito.");
        return new Arquivo(caminho, bytes, formato.tipo, formato.aceitaIntervalo);
    }

    private static Manifesto validarManifesto(JsonNode no, Jornada jornada) {
        if (no == null || !no.isObject() || no.size() != 3
            || !no.path("idJornada").isTextual() || !jornada.id.equals(no.path("idJornada").textValue())) return null;
        var duracao = no.path("duracaoMs");
        var passos = no.path("passos");
        if (!duracao.isIntegralNumber() || !duracao.canConvertToInt()
            || duracao.intValue() <= 0 || duracao.intValue() > LIMITE_DURACAO_MS
            || !passos.isArray() || passos.size() != jornada.passos) return null;

        var marcadores = new ArrayList<Marcador>();
        int anterior = -1;
        for (int indice = 0; indice < passos.size(); indice++) {
            JsonNode passo = passos.get(indice);
            String idEsperado = idPasso(indice + 1);
            var inicio = passo.path("inicioMs");
            if (!passo.isObject() || passo.size() != 2 || !idEsperado.equals(passo.path("id").textValue())
                || !inicio.isIntegralNumber() || !inicio.canConvertToInt()) return null;
            int instante = inicio.intValue();
            if ((indice == 0 && instante != 0) || instante <= anterior || instante >= duracao.intValue()) return null;
            marcadores.add(new Marcador(idEsperado, instante));
            anterior = instante;
        }
        return new Manifesto(jornada.id, duracao.intValue(), List.copyOf(marcadores));
    }

    private static String idPasso(int numero) {
        return String.format(Locale.ROOT, "p%02d", numero);
    }
}
