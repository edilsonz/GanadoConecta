package pe.ganadoconecta.modulos.identidad.adaptadores.salida;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.IdentidadesGoogle;

import static pe.ganadoconecta.modulos.identidad.adaptadores.salida.CuentasIdentidadPostgres.*;

public final class GooglePostgres implements IdentidadesGoogle {
    private final JdbcTemplate jdbc;

    public GooglePostgres(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override public void guardar(Intento i) {
        jdbc.update("""
                INSERT INTO identidad.intento_google
                    (id,finalidad,nonce_huella,navegador_huella,usuario_id,sesion_id,version_seguridad,proposito,creado_en,vence_en)
                VALUES (?,?,?,?,?,?,?,?,?,?)
                """, i.id(), i.intencion().name(), i.nonce(), i.navegador(), i.usuario(), i.sesion(),
                i.version(), i.proposito(), fecha(i.creado()), fecha(i.vence()));
    }

    @Override public Optional<Intento> intento(UUID id) {
        return jdbc.query("""
                SELECT * FROM identidad.intento_google WHERE id=? AND consumido_en IS NULL
                """, (r,n) -> new Intento(id, Intencion.valueOf(r.getString("finalidad")), r.getBytes("nonce_huella"),
                r.getBytes("navegador_huella"), r.getObject("usuario_id", UUID.class), r.getObject("sesion_id", UUID.class),
                r.getObject("version_seguridad", Long.class), r.getString("proposito"),
                instante(r,"creado_en"), instante(r,"vence_en")), id).stream().findFirst();
    }

    @Override public boolean consumir(UUID id, Instant ahora) {
        return jdbc.update("""
                UPDATE identidad.intento_google SET consumido_en=? WHERE id=? AND consumido_en IS NULL AND vence_en>?
                """, fecha(ahora), id, fecha(ahora)) == 1;
    }

    @Override public Optional<UUID> usuario(String subject) {
        return jdbc.query("""
                SELECT usuario_id FROM identidad.identidad_externa WHERE proveedor='GOOGLE' AND subject=?
                """, (r,n) -> r.getObject(1, UUID.class), subject).stream().findFirst();
    }

    @Override public void crearUsuario(UUID usuario, String correo) {
        ejecutar(() -> jdbc.update("""
                INSERT INTO identidad.usuario (id,email_normalizado,requiere_verificacion) VALUES (?,?,true)
                """, usuario, correo));
    }

    @Override public void vincular(UUID usuario, String subject, Instant ahora) {
        ejecutar(() -> jdbc.update("""
                INSERT INTO identidad.identidad_externa (proveedor,subject,usuario_id,creado_en) VALUES ('GOOGLE',?,?,?)
                """, subject, usuario, fecha(ahora)));
    }

    @Override public boolean desvincular(UUID usuario) {
        return jdbc.update("DELETE FROM identidad.identidad_externa WHERE proveedor='GOOGLE' AND usuario_id=?", usuario) == 1;
    }

    private void ejecutar(Runnable operacion) {
        try {
            operacion.run();
        } catch (DuplicateKeyException e) {
            throw new ErrorCuenta(ErrorCuenta.Tipo.CONFLICTO);
        }
    }
}
