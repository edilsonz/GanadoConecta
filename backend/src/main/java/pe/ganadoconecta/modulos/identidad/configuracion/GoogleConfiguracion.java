package pe.ganadoconecta.modulos.identidad.configuracion;

import java.time.Clock;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.web.client.RestTemplate;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.CriptografiaCuenta;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.GoogleIdToken;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.GooglePostgres;
import pe.ganadoconecta.modulos.identidad.aplicacion.*;

@Configuration(proxyBeanMethods = false)
@Profile("postgres")
public class GoogleConfiguracion {
    @Bean
    VerificarGoogle verificarGoogle(Clock reloj,
            @Value("${ganadoconecta.cuentas.google-client-id:}") String cliente,
            @Value("${ganadoconecta.cuentas.google-activo:false}") boolean activo) {
        if (!activo || !cliente.matches("[A-Za-z0-9_-]{8,180}\\.apps\\.googleusercontent\\.com")) {
            return new GoogleIdToken(null, null, reloj);
        }
        var http = new SimpleClientHttpRequestFactory();
        http.setConnectTimeout(2000);
        http.setReadTimeout(2000);
        var decoder = NimbusJwtDecoder.withJwkSetUri("https://www.googleapis.com/oauth2/v3/certs")
                .jwsAlgorithm(SignatureAlgorithm.RS256).restOperations(new RestTemplate(http)).build();
        return new GoogleIdToken(cliente, decoder, reloj);
    }

    @Bean
    AutenticacionGoogle autenticacionGoogle(JdbcTemplate jdbc, CuentasIdentidad cuentas, GestionCuenta gestion,
            CriptografiaCuenta secretos, VerificarGoogle verificar, IniciarSesion inicio,
            RepositorioSesiones sesiones, Clock reloj) {
        return new AutenticacionGoogle(new GooglePostgres(jdbc), cuentas, gestion, secretos, verificar, inicio,
                sesiones, reloj);
    }
}
