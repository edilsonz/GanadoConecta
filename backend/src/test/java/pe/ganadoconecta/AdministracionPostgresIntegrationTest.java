package pe.ganadoconecta;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.HashSet;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import pe.ganadoconecta.modulos.identidad.aplicacion.TokensAcceso;

@SpringBootTest
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ActiveProfiles("postgres")
@EnabledIfSystemProperty(named = "ganadoconecta.postgres.integration-test", matches = "true")
@Transactional
class AdministracionPostgresIntegrationTest extends SoporteJwtPostgres {
    private static final String RUTA = "/api/v1/administracion";
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired TokensAcceso tokens;
    @Autowired pe.ganadoconecta.modulos.identidad.aplicacion.CodificadorContrasena codificador;
    private static final String CLAVE = "credencial de ensayo administrativo " + UUID.randomUUID();
    private static final String MOTIVO = "Comprobación sintética";

    @Test void exigePermisoDePlataformaIndependienteYVigente() throws Exception {
        var usuario = usuario("ACTIVO");
        var propietario = usuario("ACTIVO");
        var moderador = usuario("ACTIVO");
        ganaderia(propietario);
        jdbc.update("INSERT INTO identidad.permiso_moderacion(usuario_id, habilitado) VALUES (?,true)", moderador);
        mvc.perform(get(RUTA + "/usuarios")).andExpect(status().isUnauthorized());
        for (UUID actor : new UUID[]{usuario, propietario, moderador}) {
            String bearer = sesion(actor);
            for (String recurso : new String[]{"/acceso", "/usuarios", "/estadisticas"}) {
                mvc.perform(get(RUTA + recurso).header("Authorization", bearer)).andExpect(status().isForbidden());
            }
        }
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM identidad.auditoria_administracion WHERE actor_id IN (?,?,?)
                """, Long.class, usuario, propietario, moderador)).isZero();
        var admin = conceder();
        String autorizado = sesion(admin);
        mvc.perform(get(RUTA + "/acceso").header("Authorization", autorizado))
                .andExpect(status().isOk()).andExpect(jsonPath("$.permitido").value(true));
        mvc.perform(get("/api/v1/moderacion/reportes").header("Authorization", autorizado))
                .andExpect(status().isForbidden());
        jdbc.update("UPDATE identidad.permiso_administracion SET habilitado=false WHERE usuario_id=?", admin);
        mvc.perform(get(RUTA + "/usuarios").header("Authorization", autorizado)).andExpect(status().isForbidden());
    }

    @Test void paginaFiltraExponeSoloCamposMinimosYAudita() throws Exception {
        UUID administrador = conceder();
        String token = sesion(administrador);
        UUID inactivo = usuario("INACTIVO");
        for (int i = 0; i < 23; i++) usuario("ACTIVO");
        var primera = mvc.perform(get(RUTA + "/usuarios").header("Authorization", token))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.items.length()").value(20)).andReturn().getResponse();
        var pagina = json.readTree(primera.getContentAsString());
        var ids = new HashSet<String>();
        pagina.get("items").forEach(item -> ids.add(item.get("id").asText()));
        var siguiente = mvc.perform(get(RUTA + "/usuarios").header("Authorization", token)
                .param("cursor", pagina.get("siguienteCursor").asText())).andExpect(status().isOk())
                .andReturn().getResponse();
        var items = json.readTree(siguiente.getContentAsString()).get("items");
        assertThat(items.isEmpty()).isFalse();
        items.forEach(item -> assertThat(ids).doesNotContain(item.get("id").asText()));
        var encontrado = mvc.perform(get(RUTA + "/usuarios").header("Authorization", token)
                .param("estado", "INACTIVO").param("buscar", inactivo + "@administracion.invalid"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].id").value(inactivo.toString()))
                .andReturn().getResponse();
        var campos = json.readTree(encontrado.getContentAsString()).get("items").get(0).properties();
        assertThat(campos.stream().map(java.util.Map.Entry::getKey)).containsExactlyInAnyOrder("id", "correo", "estado", "creadoEn", "administrador");
        mvc.perform(get(RUTA + "/usuarios").header("Authorization", token).param("buscar", inactivo.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].id").value(inactivo.toString()));
        mvc.perform(get(RUTA + "/usuarios").header("Authorization", token).param("estado", "PENDIENTE"))
                .andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM identidad.auditoria_administracion WHERE actor_id=? AND operacion='CONSULTAR_USUARIOS'",
                Long.class, administrador)).isEqualTo(4);
    }

    @Test void agregaCuentasYGanaderiasRealesYRegistraConsulta() throws Exception {
        var admin = conceder();
        usuario("INACTIVO");
        ganaderia(admin);
        long activas = jdbc.queryForObject("SELECT count(*) FROM identidad.usuario WHERE estado='ACTIVO'", Long.class);
        long cuentas = jdbc.queryForObject("SELECT count(*) FROM identidad.usuario", Long.class);
        long ganaderias = jdbc.queryForObject("SELECT count(*) FROM identidad.ganaderia", Long.class);
        long ganaderiasActivas = jdbc.queryForObject("SELECT count(*) FROM identidad.ganaderia WHERE estado='ACTIVA'", Long.class);
        mvc.perform(get(RUTA + "/estadisticas").header("Authorization", sesion(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.cuentas").value((int) cuentas))
                .andExpect(jsonPath("$.cuentasActivas").value((int) activas))
                .andExpect(jsonPath("$.ganaderias").value((int) ganaderias))
                .andExpect(jsonPath("$.ganaderiasActivas").value((int) ganaderiasActivas));
        assertThat(jdbc.queryForObject("SELECT operacion FROM identidad.auditoria_administracion WHERE actor_id=?", String.class, admin))
                .isEqualTo("CONSULTAR_ESTADISTICAS");
    }

    @Test void protegeAlUltimoAdministradorAunqueExistaUnaPrueba() throws Exception {
        UUID admin = conceder();
        String autorizado = sesion(admin);
        accion(admin, autorizado, "SUSPENDER", 409);
        accion(admin, autorizado, "REVOCAR_ADMIN", 409);
    }

    @Test void suspendeRevocaSesionesYReactivaSinCambiarMembresias() throws Exception {
        UUID admin = conceder(), miembro = usuario("ACTIVO");
        String autorizado = sesion(admin), afectado = sesion(miembro);
        ganaderia(miembro);
        accion(admin, afectado, "CONCEDER_ADMIN", 403);
        mvc.perform(post(RUTA + "/usuarios/" + miembro + "/acciones").header("Authorization", autorizado)
                .contentType("application/json").content("""
                        {"accion":"SUSPENDER","motivo":"Prueba sintética"}
                        """)).andExpect(status().isForbidden());

        accion(miembro, autorizado, "CONCEDER_ADMIN", 204);
        mvc.perform(get(RUTA + "/acceso").header("Authorization", afectado)).andExpect(status().isOk());
        accion(miembro, autorizado, "SUSPENDER", 204);
        mvc.perform(get("/api/v1/auth/me").header("Authorization", afectado)).andExpect(status().isUnauthorized());
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM identidad.sesion_dispositivo WHERE usuario_id=? AND revocado_en IS NULL
                """, Long.class, miembro)).isZero();
        accion(miembro, autorizado, "REVOCAR_ADMIN", 204);
        accion(miembro, autorizado, "REACTIVAR", 204);
        mvc.perform(get("/api/v1/auth/me").header("Authorization", afectado)).andExpect(status().isUnauthorized());
        String nueva = sesion(miembro);
        mvc.perform(get(RUTA + "/acceso").header("Authorization", nueva)).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/ganaderias").header("Authorization", nueva))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].rol").value("PROPIETARIO"));
        mvc.perform(get(RUTA + "/acciones").header("Authorization", autorizado))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].accion").value("REACTIVAR"))
                .andExpect(jsonPath("$[0].actorId").value(admin.toString()));
    }

    @Test void vinculaLaPruebaACuentaSesionYOperacionYLaConsumeUnaVez() throws Exception {
        UUID admin = conceder(), objetivo = usuario("ACTIVO"), otro = usuario("ACTIVO");
        String principal = sesion(admin), segundaSesion = sesion(admin);
        cambiar(objetivo, principal, "SUSPENDER", MOTIVO, null)
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.codigo").value("PRUEBA_ADMIN_REQUERIDA"));
        preparar(objetivo, principal, "SUSPENDER", "incorrecta")
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.codigo").value("CLAVE_ACTUAL_INCORRECTA"));
        String prueba = emitir(objetivo, principal, "SUSPENDER");
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM identidad.prueba_cuenta WHERE usuario_id=?
                 AND vence_en - creado_en = interval '5 minutes' AND octet_length(huella)=32
                """, Long.class, admin)).isEqualTo(1);
        cambiar(objetivo, segundaSesion, "SUSPENDER", MOTIVO, prueba).andExpect(status().isForbidden());
        cambiar(otro, principal, "SUSPENDER", MOTIVO, prueba).andExpect(status().isForbidden());
        cambiar(objetivo, principal, "CONCEDER_ADMIN", MOTIVO, prueba).andExpect(status().isForbidden());
        cambiar(objetivo, principal, "SUSPENDER", "Motivo diferente", prueba).andExpect(status().isForbidden());
        String otroAdmin = sesion(conceder());
        cambiar(objetivo, otroAdmin, "SUSPENDER", MOTIVO, prueba).andExpect(status().isForbidden());
        cambiar(objetivo, principal, "SUSPENDER", MOTIVO, prueba).andExpect(status().isNoContent());
        cambiar(objetivo, principal, "SUSPENDER", MOTIVO, prueba)
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.codigo").value("PRUEBA_ADMIN_REQUERIDA"));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM identidad.auditoria_ciclo_cuenta WHERE usuario_id=?",
                Long.class, objetivo)).isEqualTo(1);
    }

    @Test void rechazaPruebaVencidaPermisoRevocadoYAdministradorSinClaveLocal() throws Exception {
        UUID admin = conceder(), objetivo = usuario("ACTIVO");
        String principal = sesion(admin);
        String vencida = emitir(objetivo, principal, "SUSPENDER");
        jdbc.update("""
                UPDATE identidad.prueba_cuenta SET creado_en=now()-interval '6 minutes', vence_en=now()-interval '1 minute'
                WHERE usuario_id=?
                """, admin);
        cambiar(objetivo, principal, "SUSPENDER", MOTIVO, vencida).andExpect(status().isForbidden());
        String vigente = emitir(objetivo, principal, "SUSPENDER");
        jdbc.update("UPDATE identidad.permiso_administracion SET habilitado=false WHERE usuario_id=?", admin);
        cambiar(objetivo, principal, "SUSPENDER", MOTIVO, vigente).andExpect(status().isForbidden());
        assertThat(jdbc.queryForObject("SELECT estado FROM identidad.usuario WHERE id=?", String.class, objetivo)).isEqualTo("ACTIVO");

        UUID google = conceder();
        jdbc.update("INSERT INTO identidad.identidad_externa(proveedor,subject,usuario_id,creado_en) VALUES ('GOOGLE',?,?,now())",
                "sintetico-" + google, google);
        jdbc.update("UPDATE identidad.usuario SET password_hash=NULL WHERE id=?", google);
        preparar(objetivo, sesion(google), "SUSPENDER", CLAVE)
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.codigo").value("CLAVE_LOCAL_REQUERIDA"));
    }

    private void accion(UUID usuario, String autorizado, String operacion, int esperado) throws Exception {
        String prueba = esperado == 403 ? null : emitir(usuario, autorizado, operacion);
        cambiar(usuario, autorizado, operacion, MOTIVO, prueba).andExpect(status().is(esperado));
    }

    private String emitir(UUID usuario, String autorizado, String operacion) throws Exception {
        var respuesta = preparar(usuario, autorizado, operacion, CLAVE).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store")).andReturn().getResponse();
        return json.readTree(respuesta.getContentAsByteArray()).required("autorizacion").asText();
    }

    private org.springframework.test.web.servlet.ResultActions preparar(UUID usuario, String token,
            String operacion, String clave) throws Exception {
        return enviar(usuario, "/reautenticacion", token, java.util.Map.of(
                "accion", operacion, "motivo", MOTIVO, "contrasenaActual", clave));
    }

    private org.springframework.test.web.servlet.ResultActions cambiar(UUID usuario, String token,
            String operacion, String motivo, String prueba) throws Exception {
        var datos = new java.util.HashMap<String, String>(java.util.Map.of("accion", operacion, "motivo", motivo));
        if (prueba != null) datos.put("autorizacion", prueba);
        return enviar(usuario, "", token, datos);
    }

    private org.springframework.test.web.servlet.ResultActions enviar(UUID usuario, String sufijo,
            String token, java.util.Map<String, String> datos) throws Exception {
        return mvc.perform(post(RUTA + "/usuarios/" + usuario + "/acciones" + sufijo).with(csrf().asHeader())
                .header("Authorization", token).header("Origin","https://127.0.0.1:5173").contentType("application/json")
                .content(json.writeValueAsBytes(datos)));
    }

    private UUID usuario(String estado) {
        var id = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.usuario(id,email_normalizado,password_hash,estado) VALUES (?,?,'$argon2id$fixture',?)",
                id, id + "@administracion.invalid", estado);
        return id;
    }

    private UUID conceder() {
        var id = usuario("ACTIVO");
        jdbc.update("UPDATE identidad.usuario SET password_hash=? WHERE id=?", codificador.codificar(CLAVE), id);
        jdbc.update("INSERT INTO identidad.permiso_administracion(usuario_id,habilitado) VALUES (?,true)", id);
        return id;
    }

    private void ganaderia(UUID propietario) {
        var id = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.ganaderia(id,nombre,propietario_usuario_id) VALUES (?,'Prueba sintética',?)", id, propietario);
        jdbc.update("INSERT INTO identidad.membresia(id,ganaderia_id,usuario_id,rol) VALUES (?,?,?,'PROPIETARIO')",
                UUID.randomUUID(), id, propietario);
    }

    private String sesion(UUID usuario) {
        var id = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.sesion_dispositivo(id,usuario_id,creado_en,vence_en) VALUES (?,?,now(),now()+interval '1 hour')", id, usuario);
        var ahora = Instant.now();
        return "Bearer " + tokens.emitir(usuario, id, ahora, ahora.plusSeconds(600)).valor();
    }
}
