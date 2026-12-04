package com.example.siggtrat.configuracao;

import java.util.Arrays;
import org.springframework.boot.autoconfigure.AutoConfigurationImportFilter;
import org.springframework.boot.autoconfigure.AutoConfigurationMetadata;
import org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration;
import org.springframework.context.EnvironmentAware;
import org.springframework.core.env.Environment;

/** O CacheManager no-op não desliga por si só a infraestrutura Redis do Boot. */
public final class RedisSomenteComCacheAtivo implements AutoConfigurationImportFilter, EnvironmentAware {
    private Environment ambiente;

    @Override
    public void setEnvironment(Environment environment) {
        this.ambiente = environment;
    }

    @Override
    public boolean[] match(String[] candidatos, AutoConfigurationMetadata metadata) {
        boolean[] importar = new boolean[candidatos.length];
        Arrays.fill(importar, true);
        if ("none".equalsIgnoreCase(ambiente.getProperty("spring.cache.type"))) {
            String infraestruturaRedis = DataRedisAutoConfiguration.class.getName();
            for (int i = 0; i < candidatos.length; i++) {
                if (infraestruturaRedis.equals(candidatos[i])) importar[i] = false;
            }
        }
        return importar;
    }
}
