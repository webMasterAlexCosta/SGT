package com.example.siggtrat.configuracao;

import com.example.siggtrat.servico.CacheDiagnosticoServico;
import com.example.siggtrat.servico.ConsultaCacheRedisServico;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.beans.factory.support.RootBeanDefinition;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.cache.autoconfigure.CacheAutoConfiguration;
import org.springframework.boot.convert.ApplicationConversionService;
import org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.support.NoOpCacheManager;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.Mockito.mock;

class CacheModoConfiguracaoTest {

    @TempDir
    Path isolado;

    @Test
    void producaoPorPadraoIniciaSemDefinirSenhaRedis() {
        contextoProd().run(ctx -> {
            assertThat(ctx).hasNotFailed();
            assertThat(ctx.getEnvironment().getProperty("spring.cache.type")).isEqualTo("none");
            assertThat(ctx.getBean(CacheManager.class)).isInstanceOf(NoOpCacheManager.class);
        });
    }

    @Test
    void semCacheNaoCriaFabricaNemVinculaConfiguracaoRedis() {
        contextoProd().withPropertyValues(
                "CACHE_TYPE=none", "REDIS_PORT=nao-configurada", "REDIS_PASSWORD=redis-sintetico-exclusivo",
                "spring.data.redis.url=rediss://cache-sintetico.example.invalid:6380/0"
        ).run(ctx -> {
            assertThat(ctx).hasNotFailed();
            assertThat(ctx).doesNotHaveBean(RedisConnectionFactory.class);
        });
    }

    @Test
    void semCacheNaoRegistraFiltroHttpMesmoComFlagLigada() {
        contextoProd().withPropertyValues(
                "CACHE_TYPE=none", "REDIS_PASSWORD=redis-sintetico-exclusivo", "REDIS_HTTP_GET_ENABLED=true"
        ).run(ctx -> {
            assertThat(ctx).hasNotFailed();
            assertThat(ctx).doesNotHaveBean(FiltroCacheConsultaHttpRedis.class);
        });
    }

    @Test
    void semCacheConsultaFonteACadaChamada() {
        contextoProd().withPropertyValues("CACHE_TYPE=none", "REDIS_PASSWORD=redis-sintetico-exclusivo").run(ctx -> {
            assertThat(ctx).hasNotFailed();
            var cache = ctx.getBean(ConsultaCacheRedisServico.class);
            assertThat(cache.empregadosResumoTotal("mesma-chave", () -> 12L)).isEqualTo(12L);
            assertThat(cache.empregadosResumoTotal("mesma-chave", () -> 13L)).isEqualTo(13L);
        });
    }

    @Test
    void diagnosticoDesligadoNaoResolveConexaoNemRelataFalha() {
        var beans = new DefaultListableBeanFactory();
        beans.registerBeanDefinition("sentinela", new RootBeanDefinition(RedisConnectionFactory.class, () -> {
            throw new AssertionError("Não pode instanciar a conexão Redis com cache desligado");
        }));
        var servico = new CacheDiagnosticoServico(new NoOpCacheManager(), beans.getBeanProvider(RedisConnectionFactory.class));

        var status = assertDoesNotThrow(servico::status);
        assertThat(status.redisConfigurado()).isFalse();
        assertThat(status.conectado()).isFalse();
        assertThat(status.ping()).isNull();
        assertThat(status.erro()).isNull();
        assertThat(status.caches()).isEmpty();
    }

    @Test
    void redisExplicitoRegistraCacheTipadoFiltroEEndpointConfigurado() {
        // Não consulta o Redis neste teste; a conexão real pertence ao laboratório.
        contextoProd().withPropertyValues(
                "CACHE_TYPE=redis", "REDIS_PASSWORD=redis-sintetico-exclusivo", "REDIS_HTTP_GET_ENABLED=true"
        ).run(ctx -> {
            assertThat(ctx).hasNotFailed().hasSingleBean(FiltroCacheConsultaHttpRedis.class);
            var cache = ctx.getBean(CacheManager.class);
            assertThat(cache).isInstanceOf(RedisCacheManager.class);
            assertThat(cache.getCacheNames()).contains(NomesCache.API_GET_RESPONSES, NomesCache.FREQUENCIAS_CONSULTA);
            assertThat(ctx.getBean(LettuceConnectionFactory.class).getPort()).isEqualTo(1);
        });
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/permissoes-excepcionais", "/api/permissoes-excepcionais/42/usos"})
    void consultasDePermissoesExcepcionaisNaoSaoElegiveisParaCacheHttp(String rota) {
        var request = new MockHttpServletRequest("GET", rota);
        assertThat(filtroHttpAtivo().shouldNotFilter(request)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "/api/manual/midias",
        "/api/manual/midias/frequencia-operacional/jornada.mp4",
        "/api/manual/midias/frequencia-operacional/p01.png",
        "/api/manual/midias/frequencia-operacional/legendas.vtt"
    })
    void midiasManualNaoSaoEnvolvidasPeloCacheHttp(String rota) {
        var request = new MockHttpServletRequest("GET", rota);
        assertThat(filtroHttpAtivo().shouldNotFilter(request)).isTrue();
    }

    @Test
    void nomeSemelhanteNaoAcionaExclusaoDaRotaDeMidias() {
        var request = new MockHttpServletRequest("GET", "/api/manual/midias-exemplo");
        assertThat(filtroHttpAtivo().shouldNotFilter(request)).isFalse();
    }

    @Test
    void consultaComumContinuaElegivelParaCacheHttp() {
        var request = new MockHttpServletRequest("GET", "/api/gestoes-locais");
        assertThat(filtroHttpAtivo().shouldNotFilter(request)).isFalse();
    }

    private FiltroCacheConsultaHttpRedis filtroHttpAtivo() {
        return new FiltroCacheConsultaHttpRedis(new NoOpCacheManager(), mock(ServicoChaveCacheRedis.class),
                true, 32_768);
    }

    private ApplicationContextRunner contextoProd() {
        return new ApplicationContextRunner()
                .withPropertyValues(
                        "spring.profiles.active=prod",
                        "spring.config.location=classpath:/application.properties",
                        "env-file=" + isolado.resolve("sem-dotenv.properties"),
                        "CORS_ALLOWED_ORIGINS=https://sgt.example.invalid",
                        "PASSWORD_RESET_FRONTEND_URL=https://sgt.example.invalid",
                        "REDIS_HOST=127.0.0.1",
                        "REDIS_PORT=1",
                        "JWT_SECRET=" + "chave-sintetica-de-teste-".repeat(4),
                        "AUDIT_SECRET=" + "auditoria-sintetica-de-teste-".repeat(3))
                .withInitializer(context -> {
                    var fontes = context.getEnvironment().getPropertySources();
                    fontes.remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
                    fontes.remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
                })
                .withInitializer(new ConfigDataApplicationContextInitializer())
                .withInitializer(context -> context.getBeanFactory().setConversionService(
                        ApplicationConversionService.getSharedInstance()))
                .withBean(ObjectMapper.class, ObjectMapper::new)
                // O cálculo da chave consulta o repositório e não é exercitado neste contexto de configuração.
                .withBean(ServicoChaveCacheRedis.class, () -> mock(ServicoChaveCacheRedis.class))
                .withUserConfiguration(ModulosCache.class);
    }

    @TestConfiguration(proxyBeanMethods = false)
    @EnableCaching(proxyTargetClass = true)
    @ImportAutoConfiguration({CacheAutoConfiguration.class, DataRedisAutoConfiguration.class})
    @Import({ConfiguracaoCacheRedis.class, FiltroCacheConsultaHttpRedis.class, CacheDiagnosticoServico.class,
            ConsultaCacheRedisServico.class, VerificadorConfiguracaoProducao.class})
    static class ModulosCache { }
}
