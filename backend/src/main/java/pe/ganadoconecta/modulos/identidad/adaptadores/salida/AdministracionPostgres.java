package pe.ganadoconecta.modulos.identidad.adaptadores.salida;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import pe.ganadoconecta.modulos.identidad.aplicacion.ConsultarAdministracion.*;

public final class AdministracionPostgres implements Repositorio {
    private static final String CUENTAS = """
            SELECT u.id,u.email_normalizado,u.estado,u.creado_en,coalesce(p.habilitado,false) administrador
            FROM identidad.usuario u LEFT JOIN identidad.permiso_administracion p ON p.usuario_id=u.id
            """;
    private final JdbcTemplate jdbc;

    public AdministracionPostgres(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override public boolean permisoVigente(UUID actor, UUID sesion, Instant ahora) {
        return !jdbc.queryForList("""
                SELECT p.usuario_id
                FROM identidad.permiso_administracion p
                JOIN identidad.usuario u ON u.id=p.usuario_id
                JOIN identidad.sesion_dispositivo s ON s.usuario_id=u.id
                WHERE p.usuario_id=? AND s.id=? AND p.habilitado
                  AND u.estado='ACTIVO' AND s.revocado_en IS NULL AND s.vence_en>?
                FOR SHARE OF s,u,p
                """, UUID.class, actor, sesion, ahora.atOffset(ZoneOffset.UTC)).isEmpty();
    }

    @Override public List<Usuario> listar(Filtro filtro, int limite) {
        var sql = new StringBuilder(CUENTAS).append(" WHERE true");
        var parametros = new ArrayList<>();
        agregar(sql, parametros, " AND u.id=?", filtro.id());
        agregar(sql, parametros, " AND u.email_normalizado=?", filtro.correo());
        agregar(sql, parametros, " AND u.estado=?", filtro.estado() == null ? null : filtro.estado().name());
        agregar(sql, parametros, " AND u.id>?", filtro.cursor());
        sql.append(" ORDER BY u.id LIMIT ?");
        parametros.add(limite);
        return jdbc.query(sql.toString(), AdministracionPostgres::mapearUsuario, parametros.toArray());
    }

    @Override public void serializarCambios() {
        jdbc.query("SELECT pg_advisory_xact_lock(4971105)", (rs, fila) -> true);
    }

    @Override public Usuario usuarioParaCambiar(UUID objetivo) {
        return jdbc.query(CUENTAS + " WHERE u.id=? FOR UPDATE OF u",
                AdministracionPostgres::mapearUsuario, objetivo).stream().findFirst().orElse(null);
    }

    @Override public boolean existeOtroAdministradorActivo(UUID objetivo) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1 FROM identidad.permiso_administracion p
                    JOIN identidad.usuario u ON u.id=p.usuario_id
                    WHERE p.habilitado AND u.estado='ACTIVO' AND u.id<>?
                )
                """, Boolean.class, objetivo));
    }

    @Override public void aplicar(UUID objetivo, Accion accion, Instant ahora) {
        switch (accion) {
            case CONCEDER_ADMIN, REVOCAR_ADMIN -> jdbc.update("""
                    INSERT INTO identidad.permiso_administracion(usuario_id,habilitado) VALUES (?,?)
                    ON CONFLICT (usuario_id) DO UPDATE SET habilitado=EXCLUDED.habilitado
                    """, objetivo, accion == Accion.CONCEDER_ADMIN);
            case REACTIVAR -> jdbc.update("UPDATE identidad.usuario SET estado='ACTIVO' WHERE id=?", objetivo);
            case SUSPENDER -> {
                jdbc.update("UPDATE identidad.usuario SET estado='INACTIVO' WHERE id=?", objetivo);
                jdbc.update("""
                        UPDATE identidad.sesion_dispositivo SET revocado_en=GREATEST(?,creado_en)
                        WHERE usuario_id=? AND revocado_en IS NULL
                        """, ahora.atOffset(ZoneOffset.UTC), objetivo);
            }
        }
    }

    @Override public void auditarCambio(UUID actor, UUID objetivo, Cambio cambio, Instant ahora) {
        jdbc.update("""
                INSERT INTO identidad.auditoria_ciclo_cuenta(actor_id,usuario_id,accion,motivo,aplicado_en)
                VALUES (?,?,?,?,?)
                """, actor, objetivo, cambio.accion().name(), cambio.motivo(), ahora.atOffset(ZoneOffset.UTC));
    }

    @Override public List<AccionAplicada> historial(Long antesDe, int limite) {
        return jdbc.query("""
                SELECT a.id,a.actor_id,a.usuario_id,a.accion,a.motivo,a.aplicado_en,
                       actor.email_normalizado AS actor_correo, objetivo.email_normalizado AS usuario_correo
                FROM identidad.auditoria_ciclo_cuenta a
                JOIN identidad.usuario actor ON actor.id=a.actor_id
                JOIN identidad.usuario objetivo ON objetivo.id=a.usuario_id
                WHERE CAST(? AS BIGINT) IS NULL OR a.id<? ORDER BY a.id DESC LIMIT ?
                """, (r,n) -> new AccionAplicada(r.getLong("id"), r.getObject("actor_id", UUID.class),
                r.getObject("usuario_id", UUID.class), Accion.valueOf(r.getString("accion")), r.getString("motivo"),
                r.getObject("aplicado_en", OffsetDateTime.class).toInstant(), r.getString("actor_correo"),
                r.getString("usuario_correo")), antesDe, antesDe, limite);
    }

    private static Usuario mapearUsuario(java.sql.ResultSet r, int fila) throws java.sql.SQLException {
        return new Usuario(r.getObject("id", UUID.class), r.getString("email_normalizado"),
                Estado.valueOf(r.getString("estado")), r.getObject("creado_en", OffsetDateTime.class).toInstant(),
                r.getBoolean("administrador"));
    }

    private static void agregar(StringBuilder sql, List<Object> valores, String clausula, Object valor) {
        if (valor != null) {
            sql.append(clausula);
            valores.add(valor);
        }
    }

    @Override public Estadisticas estadisticas() {
        return jdbc.queryForObject("""
                SELECT u.total, u.activas, g.total, g.activas
                FROM (SELECT count(*) total,count(*) FILTER (WHERE estado='ACTIVO') activas
                      FROM identidad.usuario) u
                CROSS JOIN (SELECT count(*) total,count(*) FILTER (WHERE estado='ACTIVA') activas
                            FROM identidad.ganaderia) g
                """, (r,n) -> new Estadisticas(r.getLong(1), r.getLong(2), r.getLong(3), r.getLong(4)));
    }

    @Override public void auditar(UUID actor, Operacion operacion, Instant ahora) {
        jdbc.update("""
                INSERT INTO identidad.auditoria_administracion(actor_id,operacion,consultado_en)
                VALUES (?,?,?)
                """, actor, operacion.name(), ahora.atOffset(ZoneOffset.UTC));
    }
}
