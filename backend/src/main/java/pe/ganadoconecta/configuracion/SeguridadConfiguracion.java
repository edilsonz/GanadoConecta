package pe.ganadoconecta.configuracion;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.csrf.InvalidCsrfTokenException;
import org.springframework.security.web.csrf.MissingCsrfTokenException;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import pe.ganadoconecta.modulos.identidad.adaptadores.entrada.http.AutenticacionJwtFiltro;
import pe.ganadoconecta.modulos.identidad.adaptadores.entrada.http.ProteccionRegistroFiltro;

/** Aísla las rutas de la aplicación y habilita la documentación mediante un perfil explícito. */
@Configuration(proxyBeanMethods = false)
public class SeguridadConfiguracion {
    public static final String PERFIL_OPENAPI = "openapi & !prod & !production";

    @Bean
    SecurityFilterChain apiSecurity(HttpSecurity http,
            ProteccionRegistroFiltro proteccionRegistro,
            ObjectProvider<AutenticacionJwtFiltro> autenticacionJwt,
            ObjectMapper objectMapper, Environment entorno) throws Exception {
        CookieCsrfTokenRepository csrfRepository = new CookieCsrfTokenRepository();
        csrfRepository.setCookieName("__Host-GC-CSRF");
        csrfRepository.setHeaderName("X-CSRF-TOKEN");
        csrfRepository.setCookieCustomizer(cookie -> cookie
                .path("/")
                .httpOnly(true)
                .secure(true)
                .sameSite("Strict"));

        CsrfTokenRequestAttributeHandler csrfHandler = new CsrfTokenRequestAttributeHandler();
        csrfHandler.setCsrfRequestAttributeName("_csrf");
        AccessDeniedHandler deniedHandler = (request, response, exception) -> {
            boolean csrf = exception instanceof MissingCsrfTokenException
                    || exception instanceof InvalidCsrfTokenException;
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    csrf ? "CSRF_INVALIDO" : "ACCESO_DENEGADO",
                    csrf ? "La protección de la solicitud no es válida."
                            : "No tiene acceso a este recurso.",
                    objectMapper);
        };

        http.authorizeHttpRequests(authorize -> {
            if (entorno.acceptsProfiles(Profiles.of(PERFIL_OPENAPI))) {
                authorize.requestMatchers(HttpMethod.GET, "/swagger-ui.html", "/swagger-ui/**",
                        "/v3/api-docs", "/v3/api-docs.yaml", "/v3/api-docs/swagger-config").permitAll();
            }
            authorize.requestMatchers(HttpMethod.GET, "/api/health").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/catalogo", "/api/v1/catalogo/*", "/api/v1/catalogo/*/fotos/*",
                                "/api/v1/catalogo/reportes-disponibles").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/moderacion/reportes", "/api/v1/moderacion/anuncios").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/administracion/acceso",
                                "/api/v1/administracion/usuarios", "/api/v1/administracion/estadisticas",
                                "/api/v1/administracion/acciones").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/administracion/usuarios/*/acciones",
                                "/api/v1/administracion/usuarios/*/acciones/reautenticacion",
                                "/api/v1/moderacion/reportes/*/revision/reautenticacion").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/ganaderias/*/animales/*/venta",
                                "/api/v1/catalogo/*/reportes", "/api/v1/moderacion/reportes/*/revision").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/ganaderias/*/animales/*/anuncios").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/ganaderias/*/animales/*/anuncios",
                                "/api/v1/ganaderias/*/animales/*/anuncios/*/estado",
                                "/api/v1/ganaderias/*/animales/*/anuncios/*/fotos").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/cuenta/favoritos-catalogo",
                                "/api/v1/cuenta/favoritos-catalogo/estado",
                                "/api/v1/ganaderias/*/animales/*/anuncios/*/vista-previa",
                                "/api/v1/ganaderias/*/animales/*/anuncios/*/fotos/*").authenticated()
                        .requestMatchers(HttpMethod.PUT, "/api/v1/cuenta/favoritos-catalogo/*",
                                "/api/v1/ganaderias/*/animales/*/anuncios/*").authenticated()
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/cuenta/favoritos-catalogo/*").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/csrf").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/capacidades").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/correo/verificacion/solicitar",
                                "/api/v1/auth/correo/verificacion/confirmar", "/api/v1/auth/correo/cambio/confirmar",
                                "/api/v1/auth/contrasena/recuperar", "/api/v1/auth/contrasena/restablecer",
                                "/api/v1/auth/google/desafio", "/api/v1/auth/google").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/cuenta/perfil", "/api/v1/cuenta/sesiones").authenticated()
                        .requestMatchers(HttpMethod.PUT, "/api/v1/cuenta/perfil").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/cuenta/correo/verificacion/solicitar",
                                "/api/v1/cuenta/correo/cambio", "/api/v1/cuenta/contrasena/cambio",
                                "/api/v1/cuenta/contrasena/establecer", "/api/v1/cuenta/contrasena/establecer/autorizar",
                                "/api/v1/cuenta/contrasena/establecer/confirmar-correo").authenticated()
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/cuenta/sesiones",
                                "/api/v1/cuenta/sesiones/*", "/api/v1/cuenta/google").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/registro").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/login").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/renovar").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/logout").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/me").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/ganaderias").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/ganaderias/*/animales/recibo",
                                "/api/v1/ganaderias/*/animales/*/vacunaciones/recibo",
                                "/api/v1/ganaderias/*/animales/*/eventos-sanitarios/recibo").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/ganaderias/*/animales/*/pesos",
                                "/api/v1/ganaderias/*/reportes", "/api/v1/ganaderias/*/reportes/resumen",
                                "/api/v1/ganaderias/*/reportes/exportaciones/*",
                                "/api/v1/ganaderias/*/analisis",
                                "/api/v1/ganaderias/*/alertas").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/ganaderias/*/asistente").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/ganaderias/*/animales/*/pesos",
                                "/api/v1/ganaderias/*/animales/*/pesos/recibo").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/ganaderias/*/familia").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/invitaciones/aceptar",
                                "/api/v1/ganaderias/*/familia/invitaciones").authenticated()
                        .requestMatchers(HttpMethod.DELETE,
                                "/api/v1/ganaderias/*/familia/invitaciones/*").authenticated()
                        .requestMatchers(HttpMethod.PUT,
                                "/api/v1/ganaderias/*/familia/integrantes/*").authenticated()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/ganaderias/*/acceso").authenticated()
                        .requestMatchers(HttpMethod.DELETE,
                                "/api/v1/ganaderias/*/membresias/*").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/ganaderias").authenticated()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/ganaderias/*/animales").authenticated()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/ganaderias/*/animales").authenticated()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/ganaderias/*/animales/*").authenticated()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/ganaderias/*/animales/*/vacunaciones").authenticated()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/ganaderias/*/animales/*/vacunaciones").authenticated()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/ganaderias/*/animales/*/eventos-sanitarios").authenticated()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/ganaderias/*/animales/*/eventos-sanitarios").authenticated()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/ganaderias/*/animales/*/eventos-reproductivos").authenticated()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/ganaderias/*/animales/*/eventos-reproductivos").authenticated()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/ganaderias/*/animales/*/partos").authenticated()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/ganaderias/*/animales/*/partos").authenticated()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/ganaderias/*/animales/*/genealogia").authenticated()
                        .requestMatchers(HttpMethod.PUT,
                                "/api/v1/ganaderias/*/animales/*/genealogia/*").authenticated()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/ganaderias/*/agenda-sanitaria", "/api/v1/ganaderias/*/agenda-sanitaria/recordatorio").authenticated()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/ganaderias/*/agenda-sanitaria").authenticated()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/ganaderias/*/agenda-sanitaria/*/completar", "/api/v1/ganaderias/*/agenda-sanitaria/*/cambio",
                                "/api/v1/ganaderias/*/agenda-sanitaria/recordatorio").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/animales/localizacion/*",
                                "/api/v1/ganaderias/*/animales/*/resumen",
                                "/api/v1/ganaderias/*/animales/*/qr",
                                "/api/v1/ganaderias/*/animales/*/fotos",
                                "/api/v1/ganaderias/*/animales/*/fotos/*").authenticated()
                        .requestMatchers(HttpMethod.PUT, "/api/v1/ganaderias/*/animales/*",
                                "/api/v1/ganaderias/*/animales/*/fotos/*/principal").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/ganaderias/*/animales/*/fotos").authenticated()
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/ganaderias/*/animales/*/fotos/*").authenticated()
                        .anyRequest().denyAll();
        })
                .csrf(csrf -> csrf
                        .csrfTokenRepository(csrfRepository)
                        .csrfTokenRequestHandler(csrfHandler))
                .exceptionHandling(exceptions -> exceptions
                        .accessDeniedHandler(deniedHandler)
                        .authenticationEntryPoint((request, response, exception) -> writeError(
                                response,
                                HttpServletResponse.SC_UNAUTHORIZED,
                                "AUTENTICACION_REQUERIDA",
                                "Se requiere una sesión válida.",
                                objectMapper)))
                .addFilterBefore(proteccionRegistro, CsrfFilter.class)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable);
        autenticacionJwt.ifAvailable(filter ->
                http.addFilterBefore(filter, UsernamePasswordAuthenticationFilter.class));
        return http.build();
    }

    @Bean
    ProteccionRegistroFiltro proteccionRegistroFiltro(ObjectMapper objectMapper,
            @Value("${ganadoconecta.seguridad.origen-permitido}") String origenPermitido,
            @Value("${ganadoconecta.seguridad.registro.max-intentos}") int maxIntentos,
            @Value("${ganadoconecta.seguridad.registro.ventana}") java.time.Duration ventana,
            @Value("${ganadoconecta.seguridad.registro.max-origenes}") int maxOrigenes) {
        return new ProteccionRegistroFiltro(
                origenPermitido, maxIntentos, ventana, maxOrigenes, objectMapper);
    }

    private static void writeError(HttpServletResponse response, int status, String code,
            String message, ObjectMapper objectMapper) throws IOException {
        response.setStatus(status);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setHeader("Cache-Control", "no-store");
        objectMapper.writeValue(response.getOutputStream(), Map.of(
                "codigo", code,
                "mensajeSeguro", message,
                "correlacionId", UUID.randomUUID().toString()));
    }
}
