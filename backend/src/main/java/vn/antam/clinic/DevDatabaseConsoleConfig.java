package vn.antam.clinic;

import org.springframework.boot.autoconfigure.security.servlet.PathRequest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;

import java.util.Set;

@Configuration(proxyBeanMethods = false)
@Profile("dev & !prod")
public class DevDatabaseConsoleConfig {
    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    SecurityFilterChain databaseConsoleSecurity(HttpSecurity http) throws Exception {
        http.securityMatcher(PathRequest.toH2Console())
            .authorizeHttpRequests(rules -> rules.anyRequest().access((authentication, context) ->
                new AuthorizationDecision(Set.of("127.0.0.1", "::1", "0:0:0:0:0:0:0:1")
                    .contains(context.getRequest().getRemoteAddr()))))
            .csrf(csrf -> csrf.disable())
            .headers(headers -> headers.frameOptions(frames -> frames.sameOrigin()));
        return http.build();
    }
}
