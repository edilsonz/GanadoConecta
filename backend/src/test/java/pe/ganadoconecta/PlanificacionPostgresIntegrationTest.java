package pe.ganadoconecta;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;
import pe.ganadoconecta.modulos.identidad.aplicacion.TokensAcceso;

@SpringBootTest(properties = "ganadoconecta.seguridad.origen-permitido=https://127.0.0.1:5173")
@AutoConfigureMockMvc(print=MockMvcPrint.NONE)
@ActiveProfiles("postgres")
@EnabledIfSystemProperty(named="ganadoconecta.postgres.integration-test", matches="true")
@Transactional
class PlanificacionPostgresIntegrationTest extends SoporteJwtPostgres {
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired TokensAcceso tokens;
    UUID animal;
    UUID ganaderia;
    String ruta;
    String autorizacion;
    private static final String ORIGEN = "https://127.0.0.1:5173";

    @BeforeEach void preparar() {
        var usuario = UUID.randomUUID();
        var sesion = UUID.randomUUID();
        ganaderia = UUID.randomUUID();
        animal = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.usuario(id,email_normalizado,password_hash,estado) VALUES (?,?,'$argon2id$fixture','ACTIVO')",
                usuario, usuario + "@planificacion.invalid");
        jdbc.update("""
                INSERT INTO identidad.sesion_dispositivo(id,usuario_id,creado_en,vence_en)
                VALUES (?,?,now(),now()+interval '1 hour')
                """, sesion, usuario);
        jdbc.update("INSERT INTO identidad.ganaderia(id,nombre,propietario_usuario_id) VALUES (?,'Prueba aislada',?)",
                ganaderia, usuario);
        jdbc.update("INSERT INTO identidad.membresia(id,ganaderia_id,usuario_id,rol) VALUES (?,?,?,'PROPIETARIO')",
                UUID.randomUUID(), ganaderia, usuario);
        jdbc.update("INSERT INTO ganado.animal(id,ganaderia_id,sexo,creado_por,creado_en) VALUES (?,?,'HEMBRA',?,now())",
                animal, ganaderia, usuario);
        var ahora = Instant.now();
        autorizacion = "Bearer " + tokens.emitir(usuario,sesion,ahora,ahora.plusSeconds(600)).valor();
        ruta = "/api/v1/ganaderias/" + ganaderia + "/agenda-sanitaria";
    }

    @Test void editaYCancelaConVersionYConfiguraAvisosPorCuenta() throws Exception {
        UUID id = UUID.randomUUID();
        var futuro = java.time.LocalDate.now(java.time.ZoneId.of("America/Lima")).plusDays(7).toString();
        var cuerpo = Map.of("actividadId", id, "animalId", animal, "tipo", "REVISION_VETERINARIA",
                "fechaPrevista", futuro, "descripcion", "Control futuro informado");
        escribir(ruta, cuerpo).andExpect(status().isCreated());
        var cambio = ruta + "/" + id + "/cambio";
        var editar = Map.of("version", 1, "fechaPrevista", futuro, "descripcion", "Reprogramada");
        escribir(cambio, editar).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(2));
        escribir(cambio, editar).andExpect(status().isConflict());
        mvc.perform(get(ruta).header("Authorization", autorizacion).param("desde", futuro).param("hasta", futuro)
                .param("limite", "1")).andExpect(status().isOk()).andExpect(jsonPath("$[0].descripcion").value("Reprogramada"));
        escribir(cambio, Map.of("version", 2, "cancelar", true))
                .andExpect(status().isOk()).andExpect(jsonPath("$.estadoVisible").value("CANCELADA"));
        mvc.perform(post(ruta + "/" + id + "/completar").header("Authorization", autorizacion)
                .header("Origin", ORIGEN).with(csrf().asHeader())).andExpect(status().isConflict());

        var aviso = ruta + "/recordatorio";
        mvc.perform(get(aviso).header("Authorization", autorizacion))
                .andExpect(status().isOk()).andExpect(jsonPath("$.dias").value(0));
        escribir(aviso, Map.of("dias", 5)).andExpect(status().isOk()).andExpect(jsonPath("$.dias").value(5));
        mvc.perform(get(aviso).header("Authorization", autorizacion))
                .andExpect(status().isOk()).andExpect(jsonPath("$.dias").value(5));
        escribir(aviso, Map.of("dias", 31)).andExpect(status().isUnprocessableEntity());

        var lector = UUID.randomUUID();
        var sesionLector = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.usuario(id,email_normalizado,password_hash,estado) VALUES (?,?,'$argon2id$fixture','ACTIVO')",
                lector, lector + "@planificacion.invalid");
        jdbc.update("INSERT INTO identidad.sesion_dispositivo(id,usuario_id,creado_en,vence_en) VALUES (?,?,now(),now()+interval '1 hour')",
                sesionLector, lector);
        jdbc.update("INSERT INTO identidad.membresia(id,ganaderia_id,usuario_id,rol) VALUES (?,?,?,'LECTOR')",
                UUID.randomUUID(), ganaderia, lector);
        var ahora = Instant.now();
        String tokenLector = "Bearer " + tokens.emitir(lector,sesionLector,ahora,ahora.plusSeconds(600)).valor();
        mvc.perform(get(aviso).header("Authorization", tokenLector))
                .andExpect(status().isOk()).andExpect(jsonPath("$.dias").value(0));
        escribir(aviso, Map.of("dias", 2), tokenLector).andExpect(status().isOk()).andExpect(jsonPath("$.dias").value(2));
        escribir(cambio, editar, tokenLector).andExpect(status().isForbidden());
        mvc.perform(get(aviso).header("Authorization", autorizacion))
                .andExpect(status().isOk()).andExpect(jsonPath("$.dias").value(5));
    }

    private ResultActions escribir(String destino, Object cuerpo) throws Exception {
        return escribir(destino, cuerpo, autorizacion);
    }

    private ResultActions escribir(String destino, Object cuerpo, String token) throws Exception {
        return mvc.perform(post(destino).header("Authorization", token).header("Origin", ORIGEN)
                .with(csrf().asHeader()).contentType("application/json").content(json.writeValueAsBytes(cuerpo)));
    }
}
