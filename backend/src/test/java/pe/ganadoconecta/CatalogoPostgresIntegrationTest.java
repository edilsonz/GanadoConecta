package pe.ganadoconecta;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Path;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.*;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import pe.ganadoconecta.modulos.identidad.aplicacion.TokensAcceso;

@SpringBootTest(properties={"ganadoconecta.seguridad.origen-permitido=https://127.0.0.1:5173",
        "GANADOCONECTA_REPORTES_PRUEBA_AUTENTICADA=true"})
@AutoConfigureMockMvc(print=MockMvcPrint.NONE)
@ActiveProfiles("postgres")
@EnabledIfSystemProperty(named="ganadoconecta.postgres.integration-test",matches="true")
@Transactional
class CatalogoPostgresIntegrationTest extends SoporteJwtPostgres {
    private static final String PUBLICO="/api/v1/catalogo";
    @TempDir static Path fotos;
    @DynamicPropertySource static void fotos(DynamicPropertyRegistry registro) {
        registro.add("GANADOCONECTA_FOTOS_DIRECTORIO", () -> fotos.toString());
    }
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired TokensAcceso tokens;
    @Autowired pe.ganadoconecta.modulos.identidad.aplicacion.CodificadorContrasena codificador;
    @Autowired PlatformTransactionManager transacciones;
    UUID g = UUID.randomUUID(), animal = UUID.randomUUID(), usuario = UUID.randomUUID();
    String jwt;

    @BeforeEach void preparar() {
        var sesion = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.usuario(id,email_normalizado,password_hash) VALUES (?,?,'$argon2id$fixture')",
                usuario,usuario+"@catalogo.invalid");
        jdbc.update("INSERT INTO identidad.sesion_dispositivo(id,usuario_id,creado_en,vence_en) VALUES (?,?,now(),now()+interval '1 hour')",sesion,usuario);
        jdbc.update("INSERT INTO identidad.ganaderia(id,nombre,propietario_usuario_id) VALUES (?,'Ganadería sintética',?)",g,usuario);
        jdbc.update("INSERT INTO identidad.membresia(id,ganaderia_id,usuario_id,rol) VALUES (?,?,?,'PROPIETARIO')",UUID.randomUUID(),g,usuario);
        jdbc.update("""
                INSERT INTO ganado.animal(id,ganaderia_id,sexo,categoria,raza,arete_frente,observaciones,creado_por,creado_en)
                VALUES (?,?,'HEMBRA','VACA','Cruce','PRIVADO','NO PUBLICAR',?,now())
                """,animal,g,usuario);
        Instant ahora=Instant.now();
        jwt="Bearer "+tokens.emitir(usuario,sesion,ahora,ahora.plusSeconds(600)).valor();
    }

    @Test void autorizacionPublicacionProyeccionFiltrosYPausa() throws Exception {
        UUID id=UUID.randomUUID(), madre=UUID.randomUUID();
        jdbc.update("""
                INSERT INTO ganado.animal(id,ganaderia_id,sexo,categoria,raza,nombre,creado_por,creado_en)
                VALUES (?,?,'HEMBRA','VACA','Raza sintética','Nombre privado',?,now())
                """,madre,g,usuario);
        jdbc.update("""
                INSERT INTO reproduccion.parentesco(ganaderia_id,animal_id,tipo,progenitor_animal_id,origen,actualizado_por,actualizado_en)
                VALUES (?,?,'MADRE',?,'CORRECCION',?,now())
                """,g,animal,madre,usuario);
        enviar(post(ruta().replace(g.toString(),UUID.randomUUID().toString())),datos(id,0L,false))
                .andExpect(status().isForbidden());
        enviar(post(ruta()),datos(id,0L,false)).andExpect(status().isCreated());
        mvc.perform(get(PUBLICO)).andExpect(jsonPath("$.items.length()").value(0));
        estado(id,1,"PUBLICAR").andExpect(status().isOk());
        mvc.perform(get(PUBLICO).param("categoria","VACA").param("sexo","HEMBRA").param("raza","cruce")
                .param("ubicacion","lima").param("minimo","110").param("maximo","130"))
                .andExpectAll(status().isOk(),jsonPath("$.items.length()").value(1),
                        jsonPath("$.items[0].contacto").doesNotExist(),jsonPath("$.items[0].genealogia.length()").value(0),
                        jsonPath("$.items[0].animalId").doesNotExist(),jsonPath("$.items[0].ganaderiaId").doesNotExist());
        enviar(put(ruta()+"/"+id),datos(id,2L,true)).andExpect(status().isOk());
        var respuesta=mvc.perform(get(PUBLICO)).andExpectAll(status().isOk(),
                jsonPath("$.items[0].contacto").value("contacto@ejemplo.invalid"),
                jsonPath("$.items[0].genealogia[0].raza").value("Raza sintética")).andReturn();
        assertThat(respuesta.getResponse().getContentAsString()).doesNotContain("Nombre privado","NO PUBLICAR","PRIVADO");
        mvc.perform(get(PUBLICO).param("minimo","121")).andExpect(jsonPath("$.items.length()").value(0));
        estado(id,2,"PAUSAR").andExpect(status().isConflict());
        estado(id,3,"PAUSAR").andExpect(status().isOk());
        mvc.perform(get(PUBLICO)).andExpect(jsonPath("$.items.length()").value(0));
    }

    @Test void fotoSeReencodificaYQuedaInaccesibleAlRetirar() throws Exception {
        UUID id=UUID.randomUUID();
        enviar(post(ruta()),datos(id,0L,false)).andExpect(status().isCreated());
        foto(id,new byte[]{10,20,30}).andExpect(status().isUnprocessableEntity());
        var salida = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(4,4,BufferedImage.TYPE_INT_RGB),"png",salida);
        var carga=foto(id,salida.toByteArray()).andExpect(status().isCreated()).andReturn();
        String imagen=json.readTree(carga.getResponse().getContentAsByteArray()).required("fotos").get(0).asText();
        String publica=PUBLICO+"/"+id+"/fotos/"+imagen;
        mvc.perform(get(publica)).andExpect(status().isNotFound());
        var protegida = ruta()+"/"+id+"/fotos/"+imagen;
        mvc.perform(get(protegida)).andExpect(status().isUnauthorized());
        mvc.perform(get(protegida).header("Authorization",jwt)).andExpect(status().isOk());
        estado(id,2,"PUBLICAR").andExpect(status().isOk());
        var respuesta=mvc.perform(get(publica)).andExpectAll(status().isOk(),content().contentType("image/jpeg"),
                header().string("Cache-Control","no-store")).andReturn();
        assertThat(respuesta.getResponse().getContentAsByteArray()).startsWith((byte)0xff,(byte)0xd8);
        estado(id,3,"RETIRAR").andExpect(status().isOk());
        mvc.perform(get(publica)).andExpect(status().isNotFound());
        mvc.perform(get(PUBLICO+"/"+id)).andExpect(status().isNotFound());
        comprobarAusenciaDeSelecciones(id);
    }

    @Test void ventaCierraAnuncioConservaLaFichaYReprocesa() throws Exception {
        UUID id=UUID.randomUUID(), op=UUID.randomUUID();
        enviar(post(ruta()),datos(id,0L,false)).andExpect(status().isCreated());
        UUID imagen = agregarFotoSintetica(id);
        estado(id,2,"PUBLICAR").andExpect(status().isOk());
        guardarFavorito(id);
        String ficha=ruta().replace("/anuncios",""), venta=ficha+"/venta";
        enviar(post(venta),Map.of("operationId",op)).andExpectAll(status().isCreated(),
                jsonPath("$.anunciosCerrados").value(1));
        enviar(post(venta),Map.of("operationId",op)).andExpectAll(status().isOk(),
                jsonPath("$.reprocesada").value(true));
        enviar(post(venta),Map.of("operationId",UUID.randomUUID())).andExpect(status().isConflict());
        mvc.perform(get(PUBLICO)).andExpect(jsonPath("$.items.length()").value(0));
        mvc.perform(get(ficha).header("Authorization",jwt)).andExpectAll(status().isOk(),
                jsonPath("$.estado").value("VENDIDO"),jsonPath("$.animalId").value(animal.toString()),
                jsonPath("$.areteFrente").value("PRIVADO"));
        assertThat(jdbc.queryForObject("SELECT estado FROM catalogo.anuncio WHERE id=?",String.class,id))
                .isEqualTo("CERRADO_VENTA");
        comprobarNoPublico(id, imagen);
        estado(id,4,"PUBLICAR").andExpect(status().isConflict());
    }

    @Test void moderacionIndependienteAutorizaAuditaYRetira() throws Exception {
        UUID id=UUID.randomUUID();
        enviar(post(ruta()),datos(id,0L,false)).andExpect(status().isCreated());
        UUID imagen = agregarFotoSintetica(id);
        estado(id,2,"PUBLICAR").andExpect(status().isOk());
        guardarFavorito(id);
        enviar(post(PUBLICO+"/"+id+"/reportes"),Map.of("motivo","a")).andExpect(status().isUnprocessableEntity());
        var alta=enviar(post(PUBLICO+"/"+id+"/reportes"),Map.of("motivo","Reporte sintético de prueba"))
                .andExpect(status().isCreated()).andReturn();
        UUID reporte=UUID.fromString(json.readTree(alta.getResponse().getContentAsByteArray()).required("reporteId").asText());
        String bandeja="/api/v1/moderacion/reportes";
        mvc.perform(get(bandeja).header("Authorization",jwt)).andExpect(status().isForbidden());
        jdbc.update("INSERT INTO identidad.permiso_moderacion(usuario_id) VALUES (?)",usuario);
        jdbc.update("UPDATE identidad.membresia SET estado='REVOCADA',revocado_en=now() WHERE usuario_id=?",usuario);
        mvc.perform(get(ruta().replace("/anuncios","")).header("Authorization",jwt)).andExpect(status().isForbidden());
        mvc.perform(get(bandeja).header("Authorization",jwt)).andExpectAll(status().isOk(),
                jsonPath("$[0].motivo").value("Reporte sintético de prueba"),
                jsonPath("$[0].animalId").doesNotExist(),jsonPath("$[0].reportadoPor").doesNotExist());
        String revision = bandeja + "/" + reporte + "/revision";
        String clave = "Clave sintética de moderación " + UUID.randomUUID();
        jdbc.update("UPDATE identidad.usuario SET password_hash=? WHERE id=?", codificador.codificar(clave), usuario);
        enviar(post(revision),Map.of("decision","RETIRADO")).andExpect(status().isForbidden());
        var autorizada = enviar(post(revision + "/reautenticacion"), Map.of("contrasenaActual", clave))
                .andExpect(status().isOk()).andReturn().getResponse();
        String prueba = json.readTree(autorizada.getContentAsByteArray()).required("autorizacion").asText();
        jdbc.update("UPDATE identidad.permiso_moderacion SET habilitado=false WHERE usuario_id=?",usuario);
        enviar(post(revision),Map.of("decision","RETIRADO","autorizacion",prueba)).andExpect(status().isForbidden());
        jdbc.update("UPDATE identidad.permiso_moderacion SET habilitado=true WHERE usuario_id=?",usuario);
        enviar(post(revision),Map.of("decision","RETIRADO","autorizacion",prueba)).andExpect(status().isNoContent());
        enviar(post(revision),Map.of("decision","RETIRADO","autorizacion",prueba)).andExpect(status().isForbidden());
        mvc.perform(get(PUBLICO)).andExpect(jsonPath("$.items.length()").value(0));
        assertThat(jdbc.queryForObject("SELECT revisado_por FROM catalogo.reporte WHERE id=?",UUID.class,reporte))
                .isEqualTo(usuario);
        comprobarNoPublico(id, imagen);
        jdbc.update("UPDATE identidad.permiso_moderacion SET habilitado=false WHERE usuario_id=?",usuario);
        mvc.perform(get(bandeja).header("Authorization",jwt)).andExpect(status().isForbidden());
    }

    @Test void unFalloAlCerrarAnunciosRevierteLaVentaYConservaElHistorial() throws Exception {
        UUID anuncio = UUID.randomUUID(), operacion = UUID.randomUUID();
        // Instalar la condición antes de encolar los triggers diferidos de la fixture.
        jdbc.execute("""
                ALTER TABLE catalogo.anuncio ADD CONSTRAINT prueba_ec05_cierre
                CHECK (id <> '%s'::uuid OR estado <> 'CERRADO_VENTA')
                """.formatted(anuncio));
        enviar(post(ruta()), datos(anuncio, 0L, false)).andExpect(status().isCreated());
        estado(anuncio, 1, "PUBLICAR").andExpect(status().isOk());

        // El punto de restauración aísla la venta de los datos iniciales de la prueba.
        TransactionTemplate intento = new TransactionTemplate(transacciones);
        intento.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
        assertThatThrownBy(() -> intento.executeWithoutResult(estado -> {
            try {
                enviar(post(ruta().replace("/anuncios", "/venta")), Map.of("operationId", operacion));
            } catch (Exception fallo) {
                throw new IllegalStateException(fallo);
            }
        })).hasRootCauseInstanceOf(SQLException.class).hasStackTraceContaining("prueba_ec05_cierre");

        assertThat(jdbc.queryForObject("SELECT estado FROM ganado.animal WHERE id=?", String.class, animal))
                .isEqualTo("ACTIVO");
        assertThat(jdbc.queryForObject("SELECT observaciones FROM ganado.animal WHERE id=?", String.class, animal))
                .isEqualTo("NO PUBLICAR");
        assertThat(jdbc.queryForObject("SELECT estado FROM catalogo.anuncio WHERE id=?", String.class, anuncio))
                .isEqualTo("PUBLICADO");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM ganado.venta WHERE operacion_id=?", Long.class, operacion))
                .isZero();
    }

    @Test void detallePreviaYFavoritosRespetanVisibilidadYCuenta() throws Exception {
        var id = UUID.randomUUID();
        var guardados = "/api/v1/cuenta/favoritos-catalogo";
        enviar(post(ruta()), datos(id,0L,true)).andExpect(status().isCreated());
        var privada = ruta()+"/"+id+"/vista-previa";
        var detalle = PUBLICO+"/"+id;
        mvc.perform(get(detalle)).andExpect(status().isNotFound());
        mvc.perform(get(privada)).andExpect(status().isUnauthorized());
        mvc.perform(get(privada).header("Authorization",jwt))
                .andExpectAll(status().isOk(), header().string("Cache-Control","no-store"));
        enviar(put(guardados+"/"+id),Map.of()).andExpect(status().isNotFound());
        estado(id,1,"PUBLICAR").andExpect(status().isOk());
        var proyeccion = mvc.perform(get(detalle))
                .andExpectAll(status().isOk(), jsonPath("$.anuncio.id").value(id.toString()),
                    jsonPath("$.anuncio.animalId").doesNotExist(), jsonPath("$.anuncio.ganaderiaId").doesNotExist(),
                    jsonPath("$.relacionados.length()").value(0)).andReturn();
        assertThat(proyeccion.getResponse().getContentAsString()).doesNotContain("NO PUBLICAR","PRIVADO");
        mvc.perform(put(guardados+"/"+id).header("Authorization",jwt)
                .header("Origin","https://127.0.0.1:5173")).andExpect(status().isForbidden());
        enviar(put(guardados+"/"+id),Map.of()).andExpect(status().isNoContent());
        enviar(put(guardados+"/"+id),Map.of()).andExpect(status().isNoContent());
        mvc.perform(get(guardados+"/estado").param("anuncios",id.toString()).header("Authorization",jwt))
                .andExpectAll(status().isOk(),jsonPath("$[0]").value(id.toString()));
        mvc.perform(get(guardados).header("Authorization",jwt))
                .andExpectAll(status().isOk(),jsonPath("$.total").value(1));
        var otro = UUID.randomUUID();
        var sesion = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.usuario(id,email_normalizado,password_hash) VALUES (?,?,'$argon2id$fixture')",
                otro,otro+"@catalogo.invalid");
        jdbc.update("INSERT INTO identidad.sesion_dispositivo(id,usuario_id,creado_en,vence_en) VALUES (?,?,now(),now()+interval '1 hour')",
                sesion,otro);
        var ahora = Instant.now();
        var ajeno = "Bearer "+tokens.emitir(otro,sesion,ahora,ahora.plusSeconds(600)).valor();
        mvc.perform(get(guardados).header("Authorization",ajeno))
                .andExpectAll(status().isOk(),jsonPath("$.total").value(0));
        mvc.perform(get(privada).header("Authorization",ajeno)).andExpect(status().isForbidden());
        estado(id,2,"PAUSAR").andExpect(status().isOk());
        mvc.perform(get(detalle)).andExpect(status().isNotFound());
        mvc.perform(get(PUBLICO+"/seleccion").param("anuncios",id.toString()))
                .andExpectAll(status().isOk(),jsonPath("$.length()").value(0));
        mvc.perform(get(guardados).header("Authorization",jwt)).andExpect(jsonPath("$.total").value(0));
        enviar(delete(guardados+"/"+id),Map.of()).andExpect(status().isNoContent());
        enviar(delete(guardados+"/"+id),Map.of()).andExpect(status().isNoContent());
    }

    @Test void rolesFamiliaresNoPuedenGestionarNiVerUnBorrador() throws Exception {
        var id = UUID.randomUUID();
        enviar(post(ruta()),datos(id,0L,false)).andExpect(status().isCreated());
        for (String rol : new String[]{"EDITOR", "LECTOR"}) {
            var miembro = UUID.randomUUID();
            var sesion = UUID.randomUUID();
            jdbc.update("INSERT INTO identidad.usuario(id,email_normalizado,password_hash) VALUES (?,?,'$argon2id$fixture')",
                    miembro,miembro+"@catalogo.invalid");
            jdbc.update("INSERT INTO identidad.sesion_dispositivo(id,usuario_id,creado_en,vence_en) VALUES (?,?,now(),now()+interval '1 hour')",
                    sesion,miembro);
            jdbc.update("INSERT INTO identidad.membresia(id,ganaderia_id,usuario_id,rol) VALUES (?,?,?,?)",
                    UUID.randomUUID(),g,miembro,rol);
            Instant ahora = Instant.now();
            var credencial = "Bearer "+tokens.emitir(miembro,sesion,ahora,ahora.plusSeconds(600)).valor();
            mvc.perform(get(ruta()+"/"+id+"/vista-previa").header("Authorization",credencial))
                    .andExpect(status().isForbidden());
            mvc.perform(post(ruta()+"/"+id+"/estado").header("Authorization",credencial)
                    .header("Origin","https://127.0.0.1:5173").with(csrf().asHeader())
                    .contentType("application/json").content("{\"version\":1,\"accion\":\"PUBLICAR\"}"))
                    .andExpect(status().isForbidden());
        }
        jdbc.update("UPDATE identidad.membresia SET estado='REVOCADA',revocado_en=now() WHERE usuario_id=?",usuario);
        mvc.perform(get(ruta()+"/"+id+"/vista-previa").header("Authorization",jwt)).andExpect(status().isForbidden());
        mvc.perform(get(PUBLICO+"/seleccion").param("anuncios",id.toString()))
                .andExpectAll(status().isOk(),jsonPath("$.length()").value(0));
    }

    @Test void buscaSubcadenaLiteralYOrdenaConTotalInclusoFueraDeRango() throws Exception {
        UUID[] ids = {UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID()};
        for (int i = 0; i < ids.length; i++) {
            var datos = datos(ids[i],0L,false);
            datos.put("titulo", i == 2 ? "Distinto" : "Candidata 100% Sierra");
            datos.put("precioPen",120+i);
            enviar(post(ruta()),datos).andExpect(status().isCreated());
            estado(ids[i],1,"PUBLICAR").andExpect(status().isOk());
        }
        mvc.perform(get(PUBLICO).param("q","100% SIERRA").param("orden","PRECIO_DESC").param("sexo","HEMBRA"))
                .andExpectAll(status().isOk(), jsonPath("$.total").value(2),
                    jsonPath("$.items[0].id").value(ids[1].toString()));
        mvc.perform(get(PUBLICO).param("q","100% sierra").param("orden","PRECIO_ASC"))
                .andExpectAll(status().isOk(), jsonPath("$.items[0].id").value(ids[0].toString()));
        mvc.perform(get(PUBLICO).param("q","100_")).andExpect(jsonPath("$.total").value(0));
        mvc.perform(get(PUBLICO).param("pagina","500"))
                .andExpectAll(status().isOk(),jsonPath("$.total").value(3),jsonPath("$.items.length()").value(0));
        mvc.perform(get(PUBLICO).param("orden","arbitrario")).andExpect(status().isBadRequest());
        mvc.perform(get(PUBLICO).param("q","a".repeat(121))).andExpect(status().isUnprocessableEntity());
        mvc.perform(get(PUBLICO+"/"+ids[0])).andExpect(jsonPath("$.relacionados.length()").value(2));
    }

    private UUID agregarFotoSintetica(UUID anuncio) throws Exception {
        var salida = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(8,12,BufferedImage.TYPE_INT_RGB),"png",salida);
        var respuesta = foto(anuncio, salida.toByteArray()).andExpect(status().isCreated()).andReturn();
        return UUID.fromString(json.readTree(respuesta.getResponse().getContentAsByteArray()).get("fotos").get(0).asText());
    }

    private void guardarFavorito(UUID anuncio) throws Exception {
        enviar(put("/api/v1/cuenta/favoritos-catalogo/"+anuncio),Map.of()).andExpect(status().isNoContent());
    }

    private void comprobarNoPublico(UUID anuncio, UUID imagen) throws Exception {
        mvc.perform(get(PUBLICO+"/"+anuncio)).andExpect(status().isNotFound());
        mvc.perform(get(PUBLICO+"/"+anuncio+"/fotos/"+imagen)).andExpect(status().isNotFound());
        comprobarAusenciaDeSelecciones(anuncio);
    }

    private void comprobarAusenciaDeSelecciones(UUID anuncio) throws Exception {
        mvc.perform(get(PUBLICO+"/seleccion").param("anuncios",anuncio.toString()))
                .andExpectAll(status().isOk(),jsonPath("$.length()").value(0));
        mvc.perform(get("/api/v1/cuenta/favoritos-catalogo").header("Authorization",jwt))
                .andExpectAll(status().isOk(),jsonPath("$.total").value(0));
    }

    String ruta() { return "/api/v1/ganaderias/"+g+"/animales/"+animal+"/anuncios"; }
    ResultActions enviar(MockHttpServletRequestBuilder req,Object cuerpo) throws Exception {
        return mvc.perform(autorizar(req).contentType("application/json").content(json.writeValueAsBytes(cuerpo)));
    }
    MockHttpServletRequestBuilder autorizar(MockHttpServletRequestBuilder req) {
        return req.header("Authorization",jwt).header("Origin","https://127.0.0.1:5173").with(csrf().asHeader());
    }
    ResultActions estado(UUID id,long version,String accion) throws Exception {
        return enviar(post(ruta()+"/"+id+"/estado"),Map.of("version",version,"accion",accion));
    }
    ResultActions foto(UUID id,byte[] bytes) throws Exception {
        return mvc.perform(autorizar(post(ruta()+"/"+id+"/fotos")).param("version","1").contentType("image/png").content(bytes));
    }
    Map<String,Object> datos(UUID id,long version,boolean autorizar) {
        var datos=new java.util.LinkedHashMap<String,Object>(Map.of("id",id,"version",version,"titulo","Anuncio sintético",
                "caracteristicas","Información autorizada","ubicacionGeneral","Lima","precioPen",120,
                "autorizaContacto",autorizar,"genealogiaAutorizada",autorizar));
        if (autorizar) datos.put("contacto","contacto@ejemplo.invalid");
        return datos;
    }
}
