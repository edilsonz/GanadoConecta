package pe.ganadoconecta;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import pe.ganadoconecta.modulos.identidad.aplicacion.TokensAcceso;

@SpringBootTest
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ActiveProfiles("postgres")
@EnabledIfSystemProperty(named = "ganadoconecta.postgres.integration-test", matches = "true")
@Transactional
class ReportesPostgresIntegrationTest extends SoporteJwtPostgres {
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired TokensAcceso tokens;
    UUID propietario, ganaderia, animal;

    @BeforeEach void preparar() {
        propietario = usuario();
        ganaderia = ganaderia(propietario);
        animal = animal(ganaderia, propietario);
    }

    @Test void cuentaSoloHechosFiltradosConCampanasYPartosSinDuplicacion() throws Exception {
        UUID segundo = animal(ganaderia, propietario);
        UUID vacuna = sanitario(animal, "VACUNACION", "2026-09-01");
        sanitario(segundo, "DESPARASITACION", "2026-09-30");
        sanitario(animal, "VACUNACION", "2026-08-31");
        var campana = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO sanidad.actividad_agenda(id,ganaderia_id,tipo,fecha_prevista,descripcion,estado,version,
                    creado_por,creado_en,completado_por,completado_en,fecha_atencion,nombre_vacuna)
                VALUES (?,?,'CAMPANA_VACUNACION',DATE '2026-09-01','Sintética','COMPLETADA',2,?,now(),?,now(),DATE '2026-09-01','Sintética')
                """, campana, ganaderia, propietario, propietario);
        jdbc.update("INSERT INTO sanidad.participante_agenda VALUES (?,?,?,?),(?,?,?,NULL)",
                campana, ganaderia, animal, vacuna, campana, ganaderia, segundo);
        eventoReproductivo("MONTA", null);
        eventoReproductivo("INSEMINACION", null);
        eventoReproductivo("EVALUACION_GESTACION", "CONFIRMADA");
        eventoReproductivo("EVALUACION_GESTACION", "NO_CONFIRMADA");
        var parto = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO reproduccion.parto(id,ganaderia_id,madre_id,fecha_parto,resultado,creado_por,creado_en)
                VALUES (?,?,?,DATE '2026-09-30','CON_CRIAS_REGISTRADAS',?,now())
                """, parto, ganaderia, animal, propietario);
        jdbc.update("INSERT INTO reproduccion.parto_cria(ganaderia_id,parto_id,cria_id) VALUES (?,?,?)", ganaderia, parto, segundo);
        String token = sesion(propietario);
        mvc.perform(periodo(ganaderia, token)).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.sanidad.total").value(2))
                .andExpect(jsonPath("$.actividades.campanas").value(1))
                .andExpect(jsonPath("$.actividades.estadosCampanas[0].tipo").value("COMPLETADA"))
                .andExpect(jsonPath("$.inventario.total").value(2))
                .andExpect(jsonPath("$.sanidad.porTipo[0].tipo").value("DESPARASITACION"))
                .andExpect(jsonPath("$.sanidad.porTipo[0].total").value(1))
                .andExpect(jsonPath("$.sanidad.porTipo[1].tipo").value("VACUNACION"))
                .andExpect(jsonPath("$.sanidad.porTipo[1].total").value(1))
                .andExpect(jsonPath("$.reproduccion.montas").value(1))
                .andExpect(jsonPath("$.reproduccion.inseminaciones").value(1))
                .andExpect(jsonPath("$.reproduccion.evaluaciones").value(2))
                .andExpect(jsonPath("$.reproduccion.confirmadas").value(1))
                .andExpect(jsonPath("$.reproduccion.noConfirmadas").value(1))
                .andExpect(jsonPath("$.reproduccion.partos").value(1))
                .andExpect(jsonPath("$.reproduccion.crias").value(1))
                .andExpect(jsonPath("$.peso.mediciones").isEmpty());
        mvc.perform(periodo(ganaderia, token).param("animalId", segundo.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sanidad.total").value(1))
                .andExpect(jsonPath("$.reproduccion.evaluaciones").value(0))
                .andExpect(jsonPath("$.reproduccion.partos").value(0))
                .andExpect(jsonPath("$.reproduccion.crias").value(0));
    }

    @Test void permiteRolesVigentesExcluyeAjenosYRevocados() throws Exception {
        var lector = usuario();
        var editor = usuario();
        var externo = usuario();
        var ajena = ganaderia(externo);
        var animalAjeno = animal(ajena, externo);
        miembro(ganaderia, lector, "LECTOR");
        miembro(ganaderia, editor, "EDITOR");
        mvc.perform(get(ruta(ganaderia))).andExpect(status().isUnauthorized());
        for (UUID actor : new UUID[]{propietario, lector, editor}) {
            mvc.perform(periodo(ganaderia, sesion(actor))).andExpect(status().isOk())
                    .andExpect(jsonPath("$.sanidad.total").value(0));
        }
        var acceso = sesion(lector);
        mvc.perform(periodo(ganaderia, acceso).param("animalId", animalAjeno.toString())).andExpect(status().isForbidden());
        mvc.perform(periodo(ganaderia, acceso).param("animalId", UUID.randomUUID().toString())).andExpect(status().isForbidden());
        mvc.perform(periodo(ajena, acceso)).andExpect(status().isForbidden());
        mvc.perform(periodo(ganaderia, sesion(externo))).andExpect(status().isForbidden());
        jdbc.update("UPDATE identidad.membresia SET estado='REVOCADA',revocado_en=now() WHERE usuario_id=? AND ganaderia_id=?", lector, ganaderia);
        mvc.perform(periodo(ganaderia, acceso)).andExpect(status().isForbidden());
    }

    @Test void calculaPesoPorAnimalConLimiteYDeltaDentroDelPeriodo() throws Exception {
        jdbc.update("""
                INSERT INTO ganado.medicion_peso(id,ganaderia_id,animal_id,kilos,fecha,actor_id,registrado_en)
                SELECT gen_random_uuid(),?,?,100+n,DATE '2026-09-01',?,now()+n*interval '1 second'
                FROM generate_series(1,52) n
                """, ganaderia, animal, propietario);
        jdbc.update("""
                INSERT INTO ganado.medicion_peso(id,ganaderia_id,animal_id,kilos,fecha,actor_id,registrado_en)
                VALUES (gen_random_uuid(),?,?,999,DATE '2026-08-31',?,now())
                """, ganaderia, animal, propietario);
        var token = sesion(propietario);
        mvc.perform(periodo(ganaderia, token).param("animalId", animal.toString())).andExpect(status().isOk())
                .andExpect(jsonPath("$.peso.total").value(52)).andExpect(jsonPath("$.peso.mediciones.length()").value(50))
                .andExpect(jsonPath("$.peso.mediciones[0].kilos").value(103))
                .andExpect(jsonPath("$.peso.mediciones[0].variacion").value(1))
                .andExpect(jsonPath("$.peso.ultimo.kilos").value(152))
                .andExpect(jsonPath("$.peso.ultimo.fecha").value("2026-09-01"));
        mvc.perform(periodo(ganaderia, token)).andExpect(status().isOk()).andExpect(jsonPath("$.peso.total").value(0));
    }

    @Test void rechazaFechasOParametrosInvalidosYRepresentaPesoVacio() throws Exception {
        var token = sesion(propietario);
        mvc.perform(get(ruta(ganaderia)).header("Authorization", token)
                .param("desde", "2026-09-30").param("hasta", "2026-09-01")).andExpect(status().isBadRequest());
        mvc.perform(get(ruta(ganaderia)).header("Authorization", token)
                .param("desde", "mal").param("hasta", "2026-09-30")).andExpect(status().isBadRequest());
        mvc.perform(periodo(ganaderia, token).param("privado", "true")).andExpect(status().isBadRequest());
        mvc.perform(periodo(ganaderia, token).param("animalId", animal.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.peso.mediciones").isEmpty())
                .andExpect(jsonPath("$.reproduccion.crias").value(0));
    }

    @Test void resumenAgregaCategoriasYPrimerosPasosSinCruzarGanaderias() throws Exception {
        var externo = usuario();
        var otra = ganaderia(externo);
        animal(otra, externo);
        var editor = usuario();
        miembro(ganaderia, editor, "EDITOR");
        String objetivo = ruta(ganaderia) + "/resumen";
        mvc.perform(get(objetivo)).andExpect(status().isUnauthorized());
        mvc.perform(get(objetivo).header("Authorization", sesion(externo))).andExpect(status().isForbidden());
        mvc.perform(get(objetivo).header("Authorization", sesion(editor)))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.totalBovinos").value(1))
                .andExpect(jsonPath("$.activos").value(1))
                .andExpect(jsonPath("$.vendidos").value(0))
                .andExpect(jsonPath("$.categorias[0].total").value(1))
                .andExpect(jsonPath("$.tieneSanidad").value(false))
                .andExpect(jsonPath("$.animalConPeso").isEmpty());
        sanitario(animal, "VACUNACION", "2026-09-01");
        var vendido = animal(ganaderia, propietario);
        jdbc.update("UPDATE ganado.animal SET estado='VENDIDO' WHERE id=?", vendido);
        jdbc.update("""
                INSERT INTO ganado.medicion_peso(id,ganaderia_id,animal_id,kilos,fecha,actor_id,registrado_en)
                VALUES (gen_random_uuid(),?,?,340,DATE '2026-09-01',?,now())
                """, ganaderia, animal, propietario);
        mvc.perform(get(objetivo).header("Authorization", sesion(propietario)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.tieneSanidad").value(true))
                .andExpect(jsonPath("$.totalBovinos").value(2))
                .andExpect(jsonPath("$.activos").value(1))
                .andExpect(jsonPath("$.vendidos").value(1))
                .andExpect(jsonPath("$.animalConPeso.animalId").value(animal.toString()));
        var vacia = ganaderia(propietario);
        mvc.perform(get(ruta(vacia) + "/resumen").header("Authorization", sesion(propietario)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalBovinos").value(0))
                .andExpect(jsonPath("$.activos").value(0))
                .andExpect(jsonPath("$.vendidos").value(0)).andExpect(jsonPath("$.categorias").isEmpty());
        jdbc.update("UPDATE identidad.membresia SET estado='REVOCADA',revocado_en=now() WHERE usuario_id=? AND ganaderia_id=?",
                editor, ganaderia);
        mvc.perform(get(objetivo).header("Authorization", sesion(editor))).andExpect(status().isForbidden());
    }

    @Test void exportaLosFiltrosPrivadosYNoEvaluaFormulasExcel() throws Exception {
        jdbc.update("UPDATE identidad.ganaderia SET nombre=? WHERE id=?", "=1+1", ganaderia);
        sanitario(animal, "VACUNACION", "2026-09-01");
        sanitario(animal, "VACUNACION", "2026-08-31");
        sanitario(animal, "BANO_ANTIPARASITARIO", "2026-09-01");
        jdbc.update("""
                INSERT INTO ganado.medicion_peso(id,ganaderia_id,animal_id,kilos,fecha,actor_id,registrado_en)
                SELECT gen_random_uuid(),?,?,200+n,DATE '2026-09-01',?,now()+n*interval '1 second'
                FROM generate_series(1,2) n
                """, ganaderia, animal, propietario);
        String acceso = sesion(propietario);
        var xlsx = mvc.perform(get(ruta(ganaderia) + "/exportaciones/xlsx").header("Authorization", acceso)
                .param("desde","2026-09-01").param("hasta","2026-09-01").param("animalId",animal.toString()))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store, private"))
                .andReturn().getResponse().getContentAsByteArray();
        try (var libro = new org.apache.poi.xssf.usermodel.XSSFWorkbook(new java.io.ByteArrayInputStream(xlsx))) {
            var nombre = libro.getSheet("GanadoConecta").getRow(0).getCell(0);
            assertThat(nombre.getCellType()).isEqualTo(org.apache.poi.ss.usermodel.CellType.STRING);
            assertThat(nombre.getStringCellValue()).isEqualTo("=1+1");
            assertThat(libro.getSheet("Sanidad").getRow(1).getCell(1).getNumericCellValue()).isEqualTo(2);
            var bano = libro.getSheet("Sanidad").getRow(2);
            assertThat(bano.getCell(0).getStringCellValue()).isEqualTo("Baño antiparasitario");
            assertThat(bano.getCell(1).getNumericCellValue()).isEqualTo(1);
            var vacunacion = libro.getSheet("Sanidad").getRow(3);
            assertThat(vacunacion.getCell(0).getStringCellValue()).isEqualTo("Vacunación");
            assertThat(vacunacion.getCell(1).getNumericCellValue()).isEqualTo(1);
            assertThat(libro.getNumberOfSheets()).isEqualTo(7);
            assertThat(libro.getStylesSource().getCTStylesheet().xmlText()).contains("name=\"Normal\"");
            var pesaje = libro.getSheet("Pesajes").getRow(1);
            assertThat(pesaje.getCell(0).getLocalDateTimeCellValue().toLocalDate())
                    .isEqualTo(java.time.LocalDate.of(2026, 9, 1));
            assertThat(pesaje.getCell(1).getNumericCellValue()).isEqualTo(201);
        }
        var pdf = mvc.perform(get(ruta(ganaderia) + "/exportaciones/pdf").header("Authorization", acceso)
                .param("desde","2026-09-01").param("hasta","2026-09-01").param("animalId",animal.toString()))
                .andExpect(status().isOk()).andExpect(content().contentType("application/pdf"))
                .andReturn().getResponse().getContentAsByteArray();
        try (var documento = org.apache.pdfbox.Loader.loadPDF(pdf)) {
            assertThat(new org.apache.pdfbox.text.PDFTextStripper().getText(documento))
                    .contains("GanadoConecta", "01/09/2026", "Eventos confirmados", "Vacunación", "Baño antiparasitario", "Evolución de peso (kg)", "202 kg");
        }
        String url = ruta(ganaderia) + "/exportaciones/pdf";
        mvc.perform(get(url)).andExpect(status().isUnauthorized());
        mvc.perform(get(url).header("Authorization", sesion(usuario()))
                .param("desde","2026-09-01").param("hasta","2026-09-01")).andExpect(status().isForbidden());
        var lector = usuario();
        miembro(ganaderia, lector, "LECTOR");
        var comoLector = sesion(lector);
        mvc.perform(get(url).header("Authorization", comoLector)
                .param("desde","2026-09-01").param("hasta","2026-09-01")).andExpect(status().isOk());
        jdbc.update("""
                UPDATE identidad.membresia SET estado='REVOCADA',revocado_en=now() WHERE usuario_id=? AND ganaderia_id=?
                """, lector, ganaderia);
        mvc.perform(get(url).header("Authorization", comoLector)
                .param("desde","2026-09-01").param("hasta","2026-09-01")).andExpect(status().isForbidden());
    }

    @Test void exportaElInventarioVacioYLaSerieHistoricaAcotadaDeUnAnimalVendido() throws Exception {
        String acceso = sesion(propietario);
        UUID vacia = ganaderia(propietario);
        var datosVacios = mvc.perform(descarga(vacia, acceso, "pdf"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        try (var pdf = org.apache.pdfbox.Loader.loadPDF(datosVacios)) {
            var texto = new org.apache.pdfbox.text.PDFTextStripper().getText(pdf);
            assertThat(texto).contains("Todos los animales", "Sin registros para este filtro.");
            assertThat(texto).doesNotContain("Rango observado");
        }
        String nombre = "Ganadería Ñawi de María del Río · Comunidad de Santa Lucía, Ayacucho";
        jdbc.update("UPDATE identidad.ganaderia SET nombre=? WHERE id=?", nombre, ganaderia);
        jdbc.update("UPDATE ganado.animal SET estado='VENDIDO' WHERE id=?", animal);
        jdbc.update("""
                INSERT INTO ganado.medicion_peso(id,ganaderia_id,animal_id,kilos,fecha,actor_id,registrado_en)
                SELECT gen_random_uuid(),?,?,390,DATE '2026-09-01' + (n/2),?,now()+n*interval '1 second'
                FROM generate_series(1,52) n
                """, ganaderia, animal, propietario);
        mvc.perform(periodo(ganaderia, acceso).param("animalId", animal.toString())).andExpect(status().isOk())
                .andExpect(jsonPath("$.inventario.vendidos").value(1)).andExpect(jsonPath("$.peso.total").value(52));
        byte[] xlsx = mvc.perform(descarga(ganaderia, acceso, "xlsx").param("animalId",animal.toString()))
                .andExpect(status().isOk()).andExpect(header().string("Content-Disposition",
                        "attachment; filename=\"GanadoConecta-reporte-2026-09-01-2026-09-30.xlsx\""))
                .andReturn().getResponse().getContentAsByteArray();
        try (var libro = new org.apache.poi.xssf.usermodel.XSSFWorkbook(new java.io.ByteArrayInputStream(xlsx))) {
            assertThat(libro.getSheet("GanadoConecta").getRow(0).getCell(0).getStringCellValue()).isEqualTo(nombre);
            assertThat(libro.getSheet("Pesajes").getLastRowNum()).isEqualTo(50);
            assertThat(libro.getSheet("Pesajes").getRow(50).getCell(1).getNumericCellValue()).isEqualTo(390);
        }
        byte[] pdf = mvc.perform(descarga(ganaderia, acceso, "pdf").param("animalId",animal.toString()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        assertThat(pdf).hasSizeLessThan(250_000);
        try (var documento = org.apache.pdfbox.Loader.loadPDF(pdf)) {
            assertThat(documento.getNumberOfPages()).isBetween(2,5);
            var texto = new org.apache.pdfbox.text.PDFTextStripper().getText(documento);
            assertThat(texto).contains("Ganadería Ñawi de María del Río", "Rango observado: 390 kg - 390 kg", "Página 2");
        }
    }

    private MockHttpServletRequestBuilder descarga(UUID finca, String token, String formato) {
        return get(ruta(finca) + "/exportaciones/" + formato).header("Authorization",token)
                .param("desde","2026-09-01").param("hasta","2026-09-30");
    }

    private UUID sanitario(UUID animal, String tipo, String fecha) {
        var id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO sanidad.evento_sanitario(id,ganaderia_id,animal_id,tipo,fecha_evento,nombre,descripcion,creado_por,creado_en)
                VALUES (?,?,?,?,?::date,?,'Sintético',?,now())
                """, id, ganaderia, animal, tipo, fecha, "VACUNACION".equals(tipo) ? "Vacuna sintética" : null, propietario);
        return id;
    }

    private void eventoReproductivo(String tipo, String estado) {
        jdbc.update("""
                INSERT INTO reproduccion.evento_reproductivo(id,ganaderia_id,animal_id,tipo,fecha_evento,estado_gestacion,creado_por,creado_en)
                VALUES (?,?,?,?,DATE '2026-09-01',?,?,now())
                """, UUID.randomUUID(), ganaderia, animal, tipo, estado, propietario);
    }

    private UUID usuario() {
        var id = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.usuario(id,email_normalizado,password_hash) VALUES (?,?,'$argon2id$fixture')",
                id, id + "@reportes.invalid");
        return id;
    }

    private UUID ganaderia(UUID propietario) {
        var id = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.ganaderia(id,nombre,propietario_usuario_id) VALUES (?,'Sintética',?)", id, propietario);
        miembro(id, propietario, "PROPIETARIO");
        return id;
    }

    private void miembro(UUID finca, UUID usuario, String rol) {
        jdbc.update("INSERT INTO identidad.membresia(id,ganaderia_id,usuario_id,rol) VALUES (?,?,?,?)",
                UUID.randomUUID(), finca, usuario, rol);
    }

    private UUID animal(UUID finca, UUID actor) {
        var id = UUID.randomUUID();
        jdbc.update("INSERT INTO ganado.animal(id,ganaderia_id,sexo,creado_por,creado_en,observaciones) VALUES (?,?,'HEMBRA',?,now(),'Nota privada sintética')",
                id, finca, actor);
        return id;
    }

    private String sesion(UUID usuario) {
        var id = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.sesion_dispositivo(id,usuario_id,creado_en,vence_en) VALUES (?,?,now(),now()+interval '1 hour')", id, usuario);
        var ahora = Instant.now();
        return "Bearer " + tokens.emitir(usuario, id, ahora, ahora.plusSeconds(600)).valor();
    }
    private String ruta(UUID finca) { return "/api/v1/ganaderias/" + finca + "/reportes"; }
    private MockHttpServletRequestBuilder periodo(UUID finca, String token) {
        return get(ruta(finca)).header("Authorization", token).param("desde", "2026-09-01").param("hasta", "2026-09-30");
    }
}
