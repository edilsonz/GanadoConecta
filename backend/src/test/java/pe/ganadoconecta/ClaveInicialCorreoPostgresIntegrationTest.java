package pe.ganadoconecta;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;
import pe.ganadoconecta.modulos.identidad.aplicacion.IniciarSesion;
import pe.ganadoconecta.modulos.identidad.aplicacion.VerificarGoogle;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "ganadoconecta.cuentas.modo=mailpit",
    "ganadoconecta.cuentas.clave-inicial-por-correo=true",
    "ganadoconecta.cuentas.smtp-host=127.0.0.1",
    "ganadoconecta.cuentas.smtp-port=${ETAPA_MAILPIT_SMTP_PORT:11025}",
    "ganadoconecta.cuentas.base-publica=https://127.0.0.1:15186",
    "ganadoconecta.cuentas.remitente=notificaciones@ganadoconecta.invalid",
    "ganadoconecta.seguridad.origen-permitido=https://127.0.0.1:15186",
    "server.address=127.0.0.1",
    "logging.level.root=WARN"
})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ActiveProfiles("postgres")
@EnabledIfSystemProperty(named = "ganadoconecta.postgres.integration-test", matches = "true")
@EnabledIfEnvironmentVariable(named = "POSTGRES_DB", matches = "ganadoconecta_(?:etapa2_pruebas|e2e_etapa2_[a-f0-9]+)")
class ClaveInicialCorreoPostgresIntegrationTest extends SoporteJwtPostgres {
    private static final String BASE = "/api/v1/cuenta/contrasena/establecer";
    private static final String ORIGEN = "https://127.0.0.1:15186";
    private static final String MAILPIT = "http://127.0.0.1:"
            + System.getenv().getOrDefault("ETAPA_MAILPIT_HTTP_PORT", "18025");
    private static final Pattern ENLACE = Pattern.compile(
            Pattern.quote(ORIGEN) + "/#clave-inicial-correo[?]token=([A-Za-z0-9_-]{43})");

    @LocalServerPort private int puerto;
    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate transacciones;
    @Autowired private ObjectMapper json;
    @Autowired private IniciarSesion inicio;
    @Autowired private Clock reloj;
    @MockitoBean private VerificarGoogle verificador;

    @DynamicPropertySource
    static void cifradoEfimero(DynamicPropertyRegistry propiedades) {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        String clave = Base64.getEncoder().encodeToString(bytes);
        propiedades.add("ganadoconecta.cuentas.clave-cifrado", () -> clave);
    }

    @Test
    void autorizaSoloDesdeLaSesionOriginalYGuardaLaPrimeraClaveConRevocacionCompleta() throws Exception {
        var cuenta = cuentaSintetica();
        UUID usuario = cuenta.usuario();
        String subject = cuenta.subject();
        String correo = cuenta.correo();
        String nueva = UUID.randomUUID().toString();
        var original = inicio.emitir(usuario, correo, reloj.instant());
        var otra = inicio.emitir(usuario, correo, reloj.instant());

        mvc.perform(post(BASE + "/autorizar").with(csrf().asHeader()).header(HttpHeaders.ORIGIN, ORIGEN))
                .andExpect(status().isUnauthorized());
        mvc.perform(post(BASE + "/autorizar").header(HttpHeaders.ORIGIN, ORIGEN)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + original.tokenAcceso().valor()))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/v1/cuenta/google").with(csrf().asHeader()).header(HttpHeaders.ORIGIN, ORIGEN)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + original.tokenAcceso().valor())
                .contentType(MediaType.APPLICATION_JSON).content("{\"contrasenaActual\":\"sin-clave-local\"}"))
                .andExpect(status().isForbidden());

        mvc.perform(solicitud("/autorizar", original)).andExpect(status().isAccepted());
        mvc.perform(solicitud("/autorizar", original)).andExpect(status().isTooManyRequests());
        String token = tokenEnMailpit(correo);
        String cuerpo = json.writeValueAsString(Map.of("token", token, "nuevaContrasena", nueva));

        mvc.perform(solicitud("/confirmar-correo", otra).content(cuerpo)).andExpect(status().isBadRequest());
        mvc.perform(solicitud("", original).content(cuerpo)).andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT password_hash IS NULL FROM identidad.usuario WHERE id=?",
                Boolean.class, usuario)).isTrue();

        jdbc.update("UPDATE identidad.identidad_externa SET subject=? WHERE usuario_id=?",
                UUID.randomUUID().toString(), usuario);
        mvc.perform(solicitud("/confirmar-correo", original).content(cuerpo)).andExpect(status().isBadRequest());
        jdbc.update("UPDATE identidad.identidad_externa SET subject=? WHERE usuario_id=?", subject, usuario);

        jdbc.update("""
                UPDATE identidad.prueba_cuenta SET creado_en=CURRENT_TIMESTAMP - interval '2 minutes',
                    vence_en=CURRENT_TIMESTAMP - interval '1 second'
                WHERE usuario_id=? AND finalidad='CLAVE_INICIAL_CORREO'
                """, usuario);
        mvc.perform(solicitud("/confirmar-correo", original).content(cuerpo)).andExpect(status().isBadRequest());
        jdbc.update("""
                UPDATE identidad.prueba_cuenta SET vence_en=CURRENT_TIMESTAMP + interval '1 minute'
                WHERE usuario_id=? AND finalidad='CLAVE_INICIAL_CORREO'
                """, usuario);

        mvc.perform(solicitud("/confirmar-correo", original).content(cuerpo))
                .andExpect(status().isNoContent()).andExpect(cookie().maxAge("__Host-GC-Refresh", 0));
        mvc.perform(solicitud("/confirmar-correo", original).content(cuerpo)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + otra.tokenAcceso().valor()))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/renovar").with(csrf().asHeader()).header(HttpHeaders.ORIGIN, ORIGEN)
                .cookie(new Cookie("__Host-GC-Refresh", otra.tokenRenovacion()))).andExpect(status().isUnauthorized());
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM identidad.prueba_cuenta
                WHERE usuario_id=? AND finalidad='CLAVE_INICIAL_CORREO' AND consumido_en IS NOT NULL
                """, Integer.class, usuario)).isEqualTo(1);
        assertThat(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM identidad.identidad_externa WHERE proveedor='GOOGLE'
                AND usuario_id=? AND subject=?)
                """, Boolean.class, usuario, subject)).isTrue();
        JsonNode accesoPorClave = iniciarConClave(correo, nueva);
        JsonNode accesoGoogle = iniciarConGoogle(cuenta);
        assertThat(accesoPorClave.path("usuarioId").asText()).isEqualTo(usuario.toString());
        assertThat(accesoGoogle.path("usuarioId").asText()).isEqualTo(usuario.toString());
        var jwtGoogle = accesoGoogle.path("accessToken").asText();
        assertThat(jwtGoogle).isNotBlank();
        mvc.perform(desvincular(jwtGoogle, "contrasena-no-valida")).andExpect(status().isForbidden());
        mvc.perform(desvincular(jwtGoogle, nueva)).andExpect(status().isNoContent())
                .andExpect(cookie().maxAge("__Host-GC-Refresh", 0));
        mvc.perform(get("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtGoogle))
                .andExpect(status().isUnauthorized());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM identidad.identidad_externa WHERE usuario_id=?",
                Integer.class, usuario)).isZero();
        assertThat(iniciarConClave(correo, nueva).path("usuarioId").asText()).isEqualTo(usuario.toString());
        comprobarDatos(cuenta);
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "ETAPA2_CHROME_CLAVE", matches = "true")
    void completaLaPrimeraContrasenaEnChromeConMailpitReal() throws Exception {
        var cuenta = cuentaSintetica();
        var original = inicio.emitir(cuenta.usuario(), cuenta.correo(), reloj.instant());
        var otra = inicio.emitir(cuenta.usuario(), cuenta.correo(), reloj.instant());
        Path proyecto = Path.of("..").toAbsolutePath().normalize();
        var proceso = new ProcessBuilder("node.exe", "--use-system-ca", "tests/e2e/clave-inicial-etapa2.mjs",
                Integer.toString(puerto)).directory(proyecto.toFile()).inheritIO()
                .redirectInput(ProcessBuilder.Redirect.PIPE).start();
        try {
            try (var entrada = proceso.getOutputStream()) {
                json.writeValue(entrada, Map.of("correo", cuenta.correo(), "nueva", UUID.randomUUID().toString(),
                        "sesionOriginal", original.tokenRenovacion(), "otraSesion", otra.tokenRenovacion()));
            }
            assertThat(proceso.waitFor(90, TimeUnit.SECONDS)).as("Chrome terminó el caso dirigido").isTrue();
            assertThat(proceso.exitValue()).as("Caso de primera contraseña en Chrome").isZero();
        } finally {
            if (proceso.isAlive()) proceso.destroy();
        }
        mvc.perform(get("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + otra.tokenAcceso().valor()))
                .andExpect(status().isUnauthorized());
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM identidad.identidad_externa WHERE usuario_id=? AND subject=?
                """, Integer.class, cuenta.usuario(), cuenta.subject())).isEqualTo(1);
        comprobarDatos(cuenta);
    }

    private record CuentaSintetica(UUID usuario, String correo, String subject, UUID ganaderia, UUID animal) {}

    private CuentaSintetica cuentaSintetica() {
        var usuario = UUID.randomUUID();
        var cuenta = new CuentaSintetica(usuario, "clave-inicial-" + usuario + "@example.invalid",
                UUID.randomUUID().toString(), UUID.randomUUID(), UUID.randomUUID());
        transacciones.executeWithoutResult(estado -> {
            jdbc.update("""
                    INSERT INTO identidad.usuario
                    (id,email_normalizado,requiere_verificacion,correo_verificado_en,nombres,apellidos)
                    VALUES (?,?,true,CURRENT_TIMESTAMP,'Titular','Sintético')
                    """, usuario, cuenta.correo());
            jdbc.update("""
                    INSERT INTO identidad.identidad_externa(proveedor,subject,usuario_id,creado_en)
                    VALUES ('GOOGLE',?,?,CURRENT_TIMESTAMP)
                    """, cuenta.subject(), usuario);
            jdbc.update("INSERT INTO identidad.ganaderia(id,nombre,propietario_usuario_id) VALUES (?,'Ganadería sintética',?)",
                    cuenta.ganaderia(), usuario);
            jdbc.update("INSERT INTO identidad.membresia(id,ganaderia_id,usuario_id,rol) VALUES (?,?,?,'PROPIETARIO')",
                    UUID.randomUUID(), cuenta.ganaderia(), usuario);
            jdbc.update("""
                    INSERT INTO ganado.animal(id,ganaderia_id,sexo,nombre,creado_por,creado_en)
                    VALUES (?,?,'HEMBRA','Animal sintético',?,CURRENT_TIMESTAMP)
                    """, cuenta.animal(), cuenta.ganaderia(), usuario);
        });
        return cuenta;
    }

    private void comprobarDatos(CuentaSintetica cuenta) {
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM identidad.usuario u
                JOIN identidad.membresia m ON m.usuario_id=u.id
                JOIN ganado.animal a ON a.ganaderia_id=m.ganaderia_id
                WHERE u.id=? AND u.nombres='Titular' AND u.apellidos='Sintético'
                AND u.email_normalizado=? AND u.correo_verificado_en IS NOT NULL
                AND m.rol='PROPIETARIO' AND m.estado='ACTIVA'
                AND a.id=? AND a.ganaderia_id=? AND a.nombre='Animal sintético'
                """, Integer.class, cuenta.usuario(), cuenta.correo(), cuenta.animal(),
                cuenta.ganaderia())).isEqualTo(1);
    }

    private JsonNode iniciarConClave(String correo, String clave) throws Exception {
        var resultado = mvc.perform(post("/api/v1/auth/login").with(csrf().asHeader())
                .header(HttpHeaders.ORIGIN, ORIGEN).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("correo", correo, "contrasena", clave))))
                .andExpect(status().isOk()).andReturn().getResponse();
        return json.readTree(resultado.getContentAsByteArray());
    }

    private JsonNode iniciarConGoogle(CuentaSintetica cuenta) throws Exception {
        when(verificador.clientId()).thenReturn("cliente-sintetico");
        var desafio = mvc.perform(post("/api/v1/auth/google/desafio").with(csrf().asHeader())
                .header(HttpHeaders.ORIGIN, ORIGEN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"intencion\":\"ACCESO\"}")).andExpect(status().isCreated()).andReturn().getResponse();
        JsonNode datos = json.readTree(desafio.getContentAsByteArray());
        String credencial = UUID.randomUUID().toString();
        when(verificador.verificar(credencial)).thenReturn(new VerificarGoogle.Identidad(
                cuenta.subject(), cuenta.correo(), true, false, datos.path("nonce").asText(),
                reloj.instant(), null, false));
        var resultado = mvc.perform(post("/api/v1/auth/google").with(csrf().asHeader())
                .header(HttpHeaders.ORIGIN, ORIGEN).cookie(desafio.getCookie("__Host-GC-Google"))
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of(
                        "intentoId", datos.path("intentoId").asText(), "credential", credencial))))
                .andExpect(status().isOk()).andReturn().getResponse();
        return json.readTree(resultado.getContentAsByteArray());
    }

    private MockHttpServletRequestBuilder desvincular(String jwt, String clave) throws Exception {
        return delete("/api/v1/cuenta/google").with(csrf().asHeader()).header(HttpHeaders.ORIGIN, ORIGEN)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("contrasenaActual", clave)));
    }

    private static MockHttpServletRequestBuilder solicitud(String operacion, IniciarSesion.Resultado sesion) {
        return post(BASE + operacion).with(csrf().asHeader()).header(HttpHeaders.ORIGIN, ORIGEN)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + sesion.tokenAcceso().valor())
                .contentType(MediaType.APPLICATION_JSON);
    }

    private String tokenEnMailpit(String correo) throws Exception {
        var cliente = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
        String consulta = URLEncoder.encode("to:" + correo, StandardCharsets.UTF_8);
        for (int intento = 0; intento < 40; intento++) {
            for (JsonNode mensaje : leer(cliente, "/api/v1/search?query=" + consulta).path("messages")) {
                if (!"Autoriza tu primera contraseña".equals(mensaje.path("Subject").asText())) continue;
                var detalle = leer(cliente, "/api/v1/message/" + mensaje.path("ID").asText());
                var enlace = ENLACE.matcher(detalle.path("Text").asText());
                assertThat(enlace.find()).as("El correo contiene el enlace local de un solo uso").isTrue();
                return enlace.group(1);
            }
            Thread.sleep(250);
        }
        throw new AssertionError("Mailpit no recibió el correo sintético de autorización");
    }

    private JsonNode leer(HttpClient cliente, String ruta) throws Exception {
        var peticion = HttpRequest.newBuilder(URI.create(MAILPIT + ruta)).timeout(Duration.ofSeconds(3)).build();
        var respuesta = cliente.send(peticion, HttpResponse.BodyHandlers.ofString());
        assertThat(respuesta.statusCode()).isEqualTo(200);
        return json.readTree(respuesta.body());
    }
}
