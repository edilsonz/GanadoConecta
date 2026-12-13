package pe.ganadoconecta.modulos.identidad.adaptadores.salida;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.support.TransactionTemplate;
import pe.ganadoconecta.modulos.identidad.aplicacion.CuentasIdentidad;
import pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta;

public final class CuentasIdentidadPostgres implements CuentasIdentidad {
    private static final String PROXIMO_INTENTO = """
            CASE WHEN l.envios >= ? THEN l.ventana + interval '1 hour'
                ELSE LEAST(l.ventana + interval '1 hour', l.ultimo_en + make_interval(secs => ? +
                    LEAST(GREATEST(l.envios - 4, 0) * 2, 20)))
            END
            """;
    private static final String CUENTA = """
            SELECT id, email_normalizado, password_hash, estado, correo_verificado_en, requiere_verificacion,
                   version_seguridad, nombres, apellidos, telefono
            FROM identidad.usuario WHERE
            """;
    private static final RowMapper<Cuenta> CUENTA_FILA = (r, n) -> new Cuenta(
            r.getObject("id", UUID.class), r.getString("email_normalizado"), r.getString("password_hash"),
            "ACTIVO".equals(r.getString("estado")), r.getObject("correo_verificado_en") != null,
            r.getBoolean("requiere_verificacion"), r.getLong("version_seguridad"),
            r.getString("nombres"), r.getString("apellidos"), r.getString("telefono"));
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transacciones;

    public CuentasIdentidadPostgres(JdbcTemplate jdbc, TransactionTemplate transacciones) {
        this.jdbc = jdbc;
        this.transacciones = transacciones;
    }

    @Override public <T> T transaccion(Supplier<T> operacion) {
        return transacciones.execute(estado -> operacion.get());
    }

    @Override public Optional<Cuenta> porId(UUID id, boolean bloquear) {
        return buscar("id = ?", id, bloquear);
    }

    @Override public Optional<Cuenta> porCorreo(String correo, boolean bloquear) {
        return buscar("email_normalizado = ?", correo, bloquear);
    }

    private Optional<Cuenta> buscar(String filtro, Object valor, boolean bloquear) {
        return una(jdbc.query(CUENTA + " " + filtro + (bloquear ? " FOR UPDATE" : ""), CUENTA_FILA, valor));
    }

    @Override public void guardarPerfil(UUID id, String nombres, String apellidos, String telefono, Instant ahora) {
        jdbc.update("""
                UPDATE identidad.usuario SET nombres=?, apellidos=?, telefono=?, actualizado_en=GREATEST(actualizado_en,?)
                WHERE id=?
                """, nombres, apellidos, telefono, fecha(ahora), id);
    }

    @Override public void verificar(UUID id, Instant ahora) {
        jdbc.update("""
                UPDATE identidad.usuario SET correo_verificado_en=?, requiere_verificacion=false,
                    actualizado_en=GREATEST(actualizado_en,?) WHERE id=?
                """, fecha(ahora), fecha(ahora), id);
    }

    @Override public void guardarClave(UUID id, String hash, Instant ahora) {
        jdbc.update("""
                UPDATE identidad.usuario SET password_hash=?, version_seguridad=version_seguridad+1,
                    actualizado_en=GREATEST(actualizado_en,?) WHERE id=?
                """, hash, fecha(ahora), id);
    }

    @Override public void guardarCorreo(UUID id, String correo, Instant ahora) {
        try {
            jdbc.update("""
                    UPDATE identidad.usuario SET email_normalizado=?, correo_verificado_en=?,
                        version_seguridad=version_seguridad+1, actualizado_en=GREATEST(actualizado_en,?) WHERE id=?
                    """, correo, fecha(ahora), fecha(ahora), id);
        } catch (DuplicateKeyException e) {
            throw new ErrorCuenta(ErrorCuenta.Tipo.CONFLICTO);
        }
    }

    @Override public void exigirVerificacion(UUID id) {
        jdbc.update("UPDATE identidad.usuario SET requiere_verificacion=true WHERE id=?", id);
    }

    @Override public void guardarPrueba(Prueba p, Instant ahora) {
        jdbc.update("""
                INSERT INTO identidad.prueba_cuenta
                  (id, usuario_id, finalidad, huella, version_seguridad, correo, operacion_id, creado_en, vence_en)
                VALUES (?,?,?,?,?,?,?,?,?)
                """, p.id(), p.usuario(), p.finalidad().name(), p.huella(), p.version(), p.correo(),
                p.operacion(), fecha(ahora), fecha(p.venceEn()));
    }

    @Override public Optional<Prueba> prueba(byte[] huella, Finalidad finalidad) {
        return una(jdbc.query("""
                SELECT * FROM identidad.prueba_cuenta WHERE huella=? AND finalidad=?
                """, (r,n) -> new Prueba(r.getObject("id", UUID.class), r.getObject("usuario_id", UUID.class),
                finalidad, r.getBytes("huella"), r.getLong("version_seguridad"), r.getString("correo"),
                r.getObject("operacion_id", UUID.class), instante(r,"vence_en")), huella, finalidad.name()));
    }

    @Override public boolean consumir(UUID id, Instant ahora) {
        return jdbc.update("""
                UPDATE identidad.prueba_cuenta SET consumido_en=?
                WHERE id=? AND consumido_en IS NULL AND revocado_en IS NULL AND vence_en>?
                """, fecha(ahora), id, fecha(ahora)) == 1;
    }

    @Override public void revocarPruebas(UUID usuario, Finalidad finalidad, Instant ahora) {
        if (finalidad == null) {
            jdbc.update("""
                    UPDATE identidad.prueba_cuenta SET revocado_en=GREATEST(?,creado_en)
                    WHERE usuario_id=? AND consumido_en IS NULL AND revocado_en IS NULL
                    """, fecha(ahora), usuario);
        } else {
            jdbc.update("""
                    UPDATE identidad.prueba_cuenta SET revocado_en=GREATEST(?,creado_en)
                    WHERE usuario_id=? AND finalidad=? AND consumido_en IS NULL AND revocado_en IS NULL
                    """, fecha(ahora), usuario, finalidad.name());
        }
    }

    @Override public boolean permitir(String operacion, byte[] clave, Instant ahora, int maximo, int pausaSegundos) {
        var tiempo = fecha(ahora);
        var inicio = fecha(ahora.minusSeconds(3600));
        return jdbc.update("""
                INSERT INTO identidad.limite_cuenta AS l (operacion, clave, ventana, envios, ultimo_en)
                VALUES (?,?,?,1,?)
                ON CONFLICT (operacion, clave) DO UPDATE SET
                    ventana=CASE WHEN l.ventana<=? THEN excluded.ventana ELSE l.ventana END,
                    envios=CASE WHEN l.ventana<=? THEN 1 ELSE l.envios+1 END,
                    ultimo_en=excluded.ultimo_en
                WHERE (%s) <= excluded.ultimo_en
                """.formatted(PROXIMO_INTENTO), operacion, clave, tiempo, tiempo, inicio, inicio, maximo, pausaSegundos) == 1;
    }

    @Override public long segundosParaReintentar(String operacion, byte[] clave, Instant ahora, int maximo,
            int pausaSegundos) {
        return jdbc.query("""
                SELECT GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((%s) - ?))))::bigint
                FROM identidad.limite_cuenta l WHERE l.operacion=? AND l.clave=?
                """.formatted(PROXIMO_INTENTO), rs -> rs.next() ? rs.getLong(1) : 1L,
                maximo, pausaSegundos, fecha(ahora), operacion, clave);
    }

    @Override public void iniciarCambio(CambioCorreo c, Instant ahora) {
        jdbc.update("UPDATE identidad.cambio_correo SET cerrado_en=? WHERE usuario_id=? AND cerrado_en IS NULL",
                fecha(ahora), c.usuario());
        jdbc.update("""
                INSERT INTO identidad.cambio_correo
                (id,usuario_id,version_seguridad,anterior,nuevo,creado_en,vence_en)
                VALUES (?,?,?,?,?,?,?)
                """, c.id(), c.usuario(), c.version(), c.anterior(), c.nuevo(), fecha(ahora), fecha(c.venceEn()));
    }

    @Override public Optional<CambioCorreo> confirmarLado(UUID id, UUID usuario, Finalidad lado, Instant ahora) {
        String columna = lado == Finalidad.CORREO_ANTERIOR ? "anterior_confirmado_en" : "nuevo_confirmado_en";
        return una(jdbc.query("""
                UPDATE identidad.cambio_correo SET %s=?
                WHERE id=? AND usuario_id=? AND cerrado_en IS NULL AND vence_en>? AND %s IS NULL
                RETURNING *
                """.formatted(columna, columna), (r,n) -> new CambioCorreo(
                id, usuario, r.getLong("version_seguridad"), r.getString("anterior"), r.getString("nuevo"),
                instante(r,"vence_en"), r.getObject("anterior_confirmado_en") != null,
                r.getObject("nuevo_confirmado_en") != null), fecha(ahora), id, usuario, fecha(ahora)));
    }

    @Override public void cerrarCambio(UUID id, Instant ahora) {
        jdbc.update("UPDATE identidad.cambio_correo SET cerrado_en=? WHERE id=?", fecha(ahora), id);
    }

    @Override public List<Sesion> sesiones(UUID usuario, Instant ahora) {
        return jdbc.query("""
                SELECT id, creado_en, vence_en, actividad_en, dispositivo
                FROM identidad.sesion_dispositivo
                WHERE usuario_id=? AND revocado_en IS NULL AND vence_en>?
                ORDER BY creado_en DESC LIMIT 100
                """, (r,n) -> new Sesion(r.getObject("id", UUID.class), instante(r,"creado_en"),
                instante(r,"vence_en"), instante(r,"actividad_en"), r.getString("dispositivo")), usuario, fecha(ahora));
    }

    @Override public boolean revocarSesion(UUID usuario, UUID sesion, Instant ahora) {
        return revocar(ahora, "usuario_id=? AND id=?", usuario, sesion) > 0;
    }

    @Override public void revocarTodas(UUID usuario, Instant ahora) {
        revocar(ahora, "usuario_id=?", usuario);
    }

    private int revocar(Instant ahora, String condicion, Object... ids) {
        List<Object> argumentos = new java.util.ArrayList<>();
        argumentos.add(fecha(ahora));
        argumentos.addAll(List.of(ids));
        argumentos.add(fecha(ahora));
        return jdbc.queryForObject("""
                WITH sesiones AS (
                    UPDATE identidad.sesion_dispositivo SET revocado_en=GREATEST(?,creado_en)
                    WHERE revocado_en IS NULL AND %s RETURNING id
                ), verificadores AS (
                    UPDATE identidad.verificador_renovacion SET estado='REVOCADO', revocado_en=GREATEST(?,creado_en)
                    WHERE sesion_id IN (SELECT id FROM sesiones) AND estado <> 'REVOCADO'
                )
                SELECT count(*)::integer FROM sesiones
                """.formatted(condicion), Integer.class, argumentos.toArray());
    }

    @Override public boolean tieneGoogle(UUID usuario) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM identidad.identidad_externa WHERE proveedor='GOOGLE' AND usuario_id=?)
                """, Boolean.class, usuario));
    }

    @Override public Optional<String> subjectGoogle(UUID usuario) {
        return una(jdbc.query("""
                SELECT subject FROM identidad.identidad_externa WHERE proveedor='GOOGLE' AND usuario_id=?
                """, (r, n) -> r.getString(1), usuario));
    }

    @Override public Optional<Instant> finTransicion() {
        return una(jdbc.query("SELECT transicion_vence_en FROM identidad.activacion_correo",
                (r,n) -> instante(r,"transicion_vence_en")));
    }

    public static OffsetDateTime fecha(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }

    public static Instant instante(ResultSet r, String columna) throws SQLException {
        var valor = r.getObject(columna, OffsetDateTime.class);
        return valor == null ? null : valor.toInstant();
    }

    private static <T> Optional<T> una(List<T> filas) {
        return filas.stream().findFirst();
    }
}
