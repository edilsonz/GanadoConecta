package pe.ganadoconecta;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import pe.ganadoconecta.modulos.ganado.adaptadores.salida.UnidadDeTrabajoPostgres;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.AdministracionPostgres;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.CodificadorContrasenaArgon2;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.CriptografiaCuenta;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.CuentasIdentidadPostgres;
import pe.ganadoconecta.modulos.identidad.aplicacion.CorreoCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.GestionCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.ReautenticacionAdministrativa;
import pe.ganadoconecta.modulos.identidad.aplicacion.RepositorioSesiones;
import static org.mockito.Mockito.mock;
import pe.ganadoconecta.modulos.identidad.aplicacion.ConsultarAdministracion;
import pe.ganadoconecta.modulos.identidad.aplicacion.ConsultarAdministracion.Accion;
import pe.ganadoconecta.modulos.identidad.aplicacion.ConsultarAdministracion.Cambio;

@EnabledIfEnvironmentVariable(named = "ETAPA2_MIGRACION_URL",
        matches = "jdbc:postgresql://127[.]0[.]0[.]1:[0-9]+/ganadoconecta_etapa2_migracion(?:_[a-f0-9]+)?")
class CuentasMigracionPostgresTest {
    @Test
    void conservaIdentidadMembresiaYAnimalAlActualizarDesdeV19() throws Exception {
        var ds = new DriverManagerDataSource(System.getenv("ETAPA2_MIGRACION_URL"),
                System.getenv("POSTGRES_USER"), System.getenv("POSTGRES_PASSWORD"));
        var v19 = Flyway.configure().dataSource(ds).target("19").cleanDisabled(true).load();
        v19.migrate();
        assertThat(v19.info().current().getVersion().getVersion()).isEqualTo("19");

        var jdbc = new JdbcTemplate(ds);
        var propietario = UUID.randomUUID();
        var ganaderia = UUID.randomUUID();
        var animal = UUID.randomUUID();
        var membresia = UUID.randomUUID();
        var hash = "$argon2id$v=19$m=16384,t=2,p=1$c2FsdA$Zml4dHVyZQ";
        new TransactionTemplate(new DataSourceTransactionManager(ds)).executeWithoutResult(status -> {
            jdbc.update("INSERT INTO identidad.usuario(id,email_normalizado,password_hash) VALUES (?,?,?)",
                    propietario, "legado-" + propietario + "@example.invalid", hash);
            jdbc.update("INSERT INTO identidad.ganaderia(id,nombre,propietario_usuario_id) VALUES (?,?,?)",
                    ganaderia, "Ganadería sintética anterior", propietario);
            jdbc.update("INSERT INTO identidad.membresia(id,ganaderia_id,usuario_id,rol) VALUES (?,?,?,'PROPIETARIO')",
                    membresia, ganaderia, propietario);
            jdbc.update("""
                    INSERT INTO ganado.animal(id,ganaderia_id,sexo,nombre,creado_por,creado_en)
                    VALUES (?,?,'HEMBRA','Animal sintético anterior',?,CURRENT_TIMESTAMP)
                    """, animal, ganaderia, propietario);
        });

        var v24 = Flyway.configure().dataSource(ds).target("24").cleanDisabled(true).load();
        v24.migrate();
        assertThat(v24.info().current().getVersion().getVersion()).isEqualTo("24");

        var anuncio = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO catalogo.anuncio
                (id,ganaderia_id,animal_id,titulo,caracteristicas,ubicacion_general,precio_pen,
                 genealogia_autorizada,estado,publicado_en,actualizado_en)
                VALUES (?,?,?,'Anuncio anterior','Dato sintético','Zona sintética',1200,false,
                        'PUBLICADO',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
                """, anuncio, ganaderia, animal);
        var foto = UUID.randomUUID();
        jdbc.update("INSERT INTO catalogo.foto (id,anuncio_id,bytes,creada_en) VALUES (?,?,128,CURRENT_TIMESTAMP)",
                foto, anuncio);

        var vigente = Flyway.configure().dataSource(ds).target("25").cleanDisabled(true).load();
        vigente.migrate();
        vigente.validate();
        assertThat(vigente.info().current().getVersion().getVersion()).isEqualTo("25");
        assertThat(jdbc.queryForObject("""
                SELECT f.id FROM catalogo.anuncio a JOIN catalogo.foto f ON f.anuncio_id=a.id
                WHERE a.id=? AND a.estado='PUBLICADO' AND a.animal_id=?
                """, UUID.class, anuncio, animal)).isEqualTo(foto);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM catalogo.favorito", Long.class)).isZero();
        jdbc.update("INSERT INTO catalogo.favorito(usuario_id,anuncio_id) VALUES (?,?)", propietario, anuncio);
        assertThat(jdbc.queryForObject("SELECT anuncio_id FROM catalogo.favorito WHERE usuario_id=?", UUID.class,
                propietario)).isEqualTo(anuncio);
        assertThat(jdbc.queryForObject("SELECT password_hash FROM identidad.usuario WHERE id=?", String.class,
                propietario)).isEqualTo(hash);
        assertThat(jdbc.queryForObject("SELECT correo_verificado_en IS NULL FROM identidad.usuario WHERE id=?",
                Boolean.class, propietario)).isTrue();
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM identidad.membresia m JOIN ganado.animal a ON a.ganaderia_id=m.ganaderia_id
                WHERE m.id=? AND a.id=? AND m.usuario_id=? AND a.creado_por=? AND m.rol='PROPIETARIO'
                  AND m.estado='ACTIVA' AND a.nombre='Animal sintético anterior'
                """, Integer.class, membresia, animal, propietario, propietario)).isEqualTo(1);

        UUID medida = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO ganado.medicion_peso(id,ganaderia_id,animal_id,kilos,fecha,actor_id,registrado_en)
                VALUES (?,?,?,200,'2026-01-01',?,CURRENT_TIMESTAMP)
                """, medida, ganaderia, animal, propietario);
        var v26 = Flyway.configure().dataSource(ds).target("26").cleanDisabled(true).load();
        v26.migrate();
        assertThat(v26.info().current().getVersion().getVersion()).isEqualTo("26");
        UUID invitacion = UUID.randomUUID(), actividad = UUID.randomUUID(), campana = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO identidad.invitacion(id,ganaderia_id,correo,rol,huella,creada_en,vence_en,estado)
                VALUES (?,?,'familiar@example.invalid','LECTOR',decode(repeat('ab',32),'hex'),
                    now(),now()+interval '48 hours','PENDIENTE')
                """, invitacion, ganaderia);
        jdbc.update("""
                INSERT INTO sanidad.actividad_agenda(id,ganaderia_id,animal_id,tipo,fecha_prevista,
                  descripcion,creado_por,creado_en)
                VALUES (?,?,?,'PRODUCTIVA',current_date,'Actividad anterior',?,now())
                """, actividad, ganaderia, animal, propietario);
        jdbc.update("""
                INSERT INTO sanidad.actividad_agenda(id,ganaderia_id,tipo,fecha_prevista,descripcion,creado_por,creado_en)
                VALUES (?,?,'CAMPANA_VACUNACION',current_date,'Campaña anterior',?,now())
                """, campana, ganaderia, propietario);
        jdbc.update("""
                INSERT INTO sanidad.participante_agenda(actividad_id,ganaderia_id,animal_id) VALUES (?,?,?)
                """, campana, ganaderia, animal);
        var actual = Flyway.configure().dataSource(ds).cleanDisabled(true).load();
        actual.migrate();
        actual.validate();
        assertThat(actual.info().current().getVersion().getVersion()).isEqualTo("28");
        assertThat(jdbc.queryForObject("SELECT estado FROM identidad.invitacion WHERE id=?", String.class, invitacion))
                .isEqualTo("PENDIENTE");
        assertThat(jdbc.queryForObject("SELECT version FROM sanidad.actividad_agenda WHERE id=?", Long.class, actividad))
                .isEqualTo(1L);
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM sanidad.participante_agenda p JOIN sanidad.actividad_agenda a ON a.id=p.actividad_id
                WHERE a.id=? AND p.animal_id=? AND a.estado='PENDIENTE'
                """, Long.class, campana, animal)).isEqualTo(1L);
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM ganado.animal a
                JOIN identidad.membresia m ON m.ganaderia_id=a.ganaderia_id
                JOIN identidad.usuario u ON u.id=m.usuario_id
                JOIN catalogo.anuncio an ON an.animal_id=a.id
                JOIN catalogo.foto f ON f.anuncio_id=an.id
                JOIN ganado.medicion_peso p ON p.animal_id=a.id
                WHERE a.id=? AND m.id=? AND u.id=? AND f.id=? AND p.id=? AND a.version=1
                """, Long.class, animal, membresia, propietario, foto, medida)).isEqualTo(1L);

        new TransactionTemplate(new DataSourceTransactionManager(ds)).executeWithoutResult(status -> {
            assertThat(acceso(jdbc, propietario)).isTrue();
            jdbc.update("""
                    INSERT INTO identidad.activacion_correo(activado_en,transicion_vence_en)
                    VALUES (CURRENT_TIMESTAMP - interval '1 day', CURRENT_TIMESTAMP + interval '29 days')
                    """);
            assertThat(acceso(jdbc, propietario)).isTrue();
            jdbc.update("""
                    UPDATE identidad.activacion_correo SET activado_en=CURRENT_TIMESTAMP - interval '30 days',
                    transicion_vence_en=CURRENT_TIMESTAMP
                    """);
            assertThat(acceso(jdbc, propietario)).isFalse();
            jdbc.update("UPDATE identidad.usuario SET correo_verificado_en=CURRENT_TIMESTAMP WHERE id=?", propietario);
            assertThat(acceso(jdbc, propietario)).isTrue();
            status.setRollbackOnly();
        });

        // La base de migración se crea exclusivamente para esta prueba.
        comprobarRevocacionesSimultaneas(jdbc, new TransactionTemplate(new DataSourceTransactionManager(ds)), propietario);
    }

    private static void comprobarRevocacionesSimultaneas(JdbcTemplate jdbc, TransactionTemplate transacciones,
            UUID primero) throws Exception {
        UUID segundo = UUID.randomUUID();
        UUID sesionPrimero = UUID.randomUUID(), sesionSegundo = UUID.randomUUID();
        jdbc.update("INSERT INTO identidad.usuario(id,email_normalizado,password_hash) VALUES (?,?,'$argon2id$fixture')",
                segundo, segundo + "@example.invalid");
        jdbc.update("INSERT INTO identidad.permiso_administracion(usuario_id,habilitado) VALUES (?,true),(?,true)",
                primero, segundo);
        jdbc.update("""
                INSERT INTO identidad.sesion_dispositivo(id,usuario_id,creado_en,vence_en)
                VALUES (?,?,now(),now()+interval '1 hour'),(?,?,now(),now()+interval '1 hour')
                """, sesionPrimero, primero, sesionSegundo, segundo);
        var reloj = Clock.systemUTC();
        var secretos = new CriptografiaCuenta("", false);
        var codificador = new CodificadorContrasenaArgon2();
        String clave = "Contraseña de prueba " + UUID.randomUUID();
        jdbc.update("UPDATE identidad.usuario SET password_hash=? WHERE id IN (?,?)",
                codificador.codificar(clave), primero, segundo);
        var politica = new GestionCuenta.Politica(false, true, Duration.ofHours(24), Duration.ofMinutes(30),
                Duration.ofHours(24), Duration.ofMinutes(5), Duration.ofMinutes(5), 60, 3, 5, 20, false);
        var gestion = new GestionCuenta(new CuentasIdentidadPostgres(jdbc, transacciones), codificador,
                mock(CorreoCuenta.class), secretos, mock(RepositorioSesiones.class), reloj, politica);
        var servicio = new ConsultarAdministracion(new AdministracionPostgres(jdbc),
                new UnidadDeTrabajoPostgres(transacciones), reloj, new ReautenticacionAdministrativa(gestion, secretos));
        var cambio = new Cambio(Accion.REVOCAR_ADMIN, "Prueba concurrente");
        String pruebaA = servicio.reautenticar(primero, sesionPrimero, primero, cambio, clave, "127.0.0.1").autorizacion();
        String pruebaB = servicio.reautenticar(segundo, sesionSegundo, segundo, cambio, clave, "127.0.0.1").autorizacion();
        var barrera = new CyclicBarrier(2);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var a = executor.submit(revocar(servicio, barrera, primero, sesionPrimero, cambio, pruebaA));
            var b = executor.submit(revocar(servicio, barrera, segundo, sesionSegundo, cambio, pruebaB));
            assertThat(java.util.List.of(a.get(15, TimeUnit.SECONDS), b.get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(true, false);
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM identidad.permiso_administracion WHERE habilitado",
                Long.class)).isEqualTo(1L);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM identidad.auditoria_ciclo_cuenta",
                Long.class)).isEqualTo(1L);
    }

    private static Callable<Boolean> revocar(ConsultarAdministracion servicio, CyclicBarrier barrera,
            UUID usuario, UUID sesion, Cambio cambio, String prueba) {
        return () -> {
            barrera.await(5, TimeUnit.SECONDS);
            try {
                servicio.cambiar(usuario, sesion, usuario, cambio, prueba);
                return true;
            } catch (ConsultarAdministracion.CambioNoDisponible esperado) {
                return false;
            }
        };
    }

    private static Boolean acceso(JdbcTemplate jdbc, UUID usuario) {
        return jdbc.queryForObject("SELECT permitido FROM identidad.estado_acceso_cuenta WHERE id=?",
                Boolean.class, usuario);
    }
}
