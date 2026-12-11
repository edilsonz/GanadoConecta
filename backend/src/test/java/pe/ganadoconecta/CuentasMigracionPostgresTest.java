package pe.ganadoconecta;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@EnabledIfEnvironmentVariable(named = "ETAPA2_MIGRACION_URL",
        matches = "jdbc:postgresql://127[.]0[.]0[.]1:[0-9]+/ganadoconecta_etapa2_migracion(?:_[a-f0-9]+)?")
class CuentasMigracionPostgresTest {
    @Test
    void conservaIdentidadMembresiaYAnimalAlActualizarDesdeV19() {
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
        var actual = Flyway.configure().dataSource(ds).cleanDisabled(true).load();
        actual.migrate();
        actual.validate();
        assertThat(actual.info().current().getVersion().getVersion()).isEqualTo("26");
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
    }

    private static Boolean acceso(JdbcTemplate jdbc, UUID usuario) {
        return jdbc.queryForObject("SELECT permitido FROM identidad.estado_acceso_cuenta WHERE id=?",
                Boolean.class, usuario);
    }
}
