package com.example.siggtrat.servico;

import com.example.siggtrat.configuracao.NomesCache;
import com.example.siggtrat.dto.CacheDiagnosticoDTO;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.cache.CacheManager;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.stereotype.Service;

import java.util.Arrays;
import java.util.List;

@Service
public class CacheDiagnosticoServico implements com.example.siggtrat.diagnostico.DiagnosticoOperacao {
    private static final org.slf4j.Logger LOG_DIAGNOSTICO = org.slf4j.LoggerFactory.getLogger(CacheDiagnosticoServico.class);

    @Override public org.slf4j.Logger loggerDiagnostico() { return LOG_DIAGNOSTICO; }


    private final CacheManager cacheManager;
    private final ObjectProvider<RedisConnectionFactory> redisConnectionFactoryProvider;

    public CacheDiagnosticoServico(
            CacheManager cacheManager,
            ObjectProvider<RedisConnectionFactory> redisConnectionFactoryProvider
    ) {
        this.cacheManager = cacheManager;
        this.redisConnectionFactoryProvider = redisConnectionFactoryProvider;
    }

    public CacheDiagnosticoDTO status() {
        String cacheManagerNome = cacheManager.getClass().getSimpleName();
        if (!(cacheManager instanceof RedisCacheManager)) {
            // Cache desativado não significa Redis inacessível. Nem resolvemos
            // o provider: diagnóstico não deve abrir a conexão nesse modo.
            return new CacheDiagnosticoDTO(cacheManagerNome, false, List.of(), false, null, null);
        }
        var caches = Arrays.asList(NomesCache.CACHES_NEGOCIO);

        RedisConnectionFactory factory = redisConnectionFactoryProvider.getIfAvailable();
        if (factory == null) {
            return new CacheDiagnosticoDTO(
                    cacheManagerNome,
                    true,
                    caches,
                    false,
                    null,
                    "RedisConnectionFactory não disponível."
            );
        }

        RedisConnection connection = null;
        try {
            connection = factory.getConnection();
            String ping = connection.ping();
            return new CacheDiagnosticoDTO(
                    cacheManagerNome,
                    true,
                    caches,
                    "PONG".equalsIgnoreCase(ping),
                    ping,
                    null
            );
        } catch (RuntimeException exception) {
            return new CacheDiagnosticoDTO(
                    cacheManagerNome,
                    true,
                    caches,
                    false,
                    null,
                    exception.getClass().getSimpleName() + ": " + exception.getMessage()
            );
        } finally {
            if (connection != null) {
                try {
                    connection.close();
                } catch (RuntimeException ignored) {
                    // O diagnóstico já foi produzido; falha no close não deve mascará-lo.
                }
            }
        }
    }
}
