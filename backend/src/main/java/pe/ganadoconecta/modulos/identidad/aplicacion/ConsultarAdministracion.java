package pe.ganadoconecta.modulos.identidad.aplicacion;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import pe.ganadoconecta.modulos.ganado.aplicacion.UnidadDeTrabajo;

public final class ConsultarAdministracion {
    private static final int TAMANO = 20;

    public enum Estado { ACTIVO, INACTIVO }
    public enum Operacion { CONSULTAR_USUARIOS, CONSULTAR_ESTADISTICAS }
    public record Usuario(UUID id, String correo, Estado estado, Instant creadoEn, boolean administrador) {}
    public record Pagina(List<Usuario> items, UUID siguienteCursor) {}
    public record Estadisticas(long cuentas, long cuentasActivas, long ganaderias, long ganaderiasActivas) {}
    public record Filtro(UUID id, String correo, Estado estado, UUID cursor) {
        public static Filtro de(String buscar, Estado estado, UUID cursor) {
            if (buscar == null || buscar.isBlank()) return new Filtro(null, null, estado, cursor);
            String valor = buscar.strip().toLowerCase(Locale.ROOT);
            if (valor.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")) {
                return new Filtro(UUID.fromString(valor), null, estado, cursor);
            }
            if (valor.length() > 254 || !valor.matches("[^@\\s\\p{Cntrl}]+@[^@\\s\\p{Cntrl}]+")) {
                throw new IllegalArgumentException();
            }
            return new Filtro(null, valor, estado, cursor);
        }
    }

    public enum Accion { SUSPENDER, REACTIVAR, CONCEDER_ADMIN, REVOCAR_ADMIN }
    public record Cambio(Accion accion, String motivo) {
        public Cambio {
            if (accion == null || motivo == null || motivo.isBlank() || motivo.length() > 240
                    || motivo.codePoints().anyMatch(Character::isISOControl)) throw new IllegalArgumentException();
            motivo = motivo.strip();
        }

        @Override public String toString() { return "Cambio[datos=PROTEGIDOS]"; }
    }
    public record AccionAplicada(long id, UUID actorId, UUID usuarioId, Accion accion, String motivo, Instant aplicadoEn,
            String actorCorreo, String usuarioCorreo) {}
    public static final class CambioNoDisponible extends RuntimeException {}
    public static final class AccesoDenegado extends RuntimeException {}
    public interface Repositorio {
        boolean permisoVigente(UUID actor, UUID sesion, Instant ahora);
        List<Usuario> listar(Filtro filtro, int limite);
        Estadisticas estadisticas();
        void auditar(UUID actor, Operacion operacion, Instant ahora);
        void serializarCambios();
        Usuario usuarioParaCambiar(UUID objetivo);
        boolean existeOtroAdministradorActivo(UUID objetivo);
        void aplicar(UUID objetivo, Accion accion, Instant ahora);
        void auditarCambio(UUID actor, UUID objetivo, Cambio cambio, Instant ahora);
        List<AccionAplicada> historial(Long antesDe, int limite);
    }

    private final Repositorio repo;
    private final UnidadDeTrabajo unidad;
    private final Clock reloj;

    private final ReautenticacionAdministrativa reautenticacion;

    public ConsultarAdministracion(Repositorio repo, UnidadDeTrabajo unidad, Clock reloj,
            ReautenticacionAdministrativa reautenticacion) {
        this.repo = repo;
        this.unidad = unidad;
        this.reloj = reloj;
        this.reautenticacion = reautenticacion;
    }

    public boolean acceso(UUID actor, UUID sesion) {
        return unidad.ejecutar(() -> { autorizar(actor, sesion); return true; });
    }

    public Pagina usuarios(UUID actor, UUID sesion, Filtro filtro) {
        return unidad.ejecutar(() -> {
            Instant ahora = autorizar(actor, sesion);
            var filas = repo.listar(filtro, TAMANO + 1);
            var items = List.copyOf(filas.subList(0, Math.min(filas.size(), TAMANO)));
            var siguiente = filas.size() > TAMANO ? items.getLast().id() : null;
            repo.auditar(actor, Operacion.CONSULTAR_USUARIOS, ahora);
            return new Pagina(items, siguiente);
        });
    }

    public Estadisticas estadisticas(UUID actor, UUID sesion) {
        return unidad.ejecutar(() -> {
            Instant ahora = autorizar(actor, sesion);
            var datos = repo.estadisticas();
            repo.auditar(actor, Operacion.CONSULTAR_ESTADISTICAS, ahora);
            return datos;
        });
    }

    public ReautenticacionAdministrativa.Autorizacion reautenticar(UUID actor, UUID sesion, UUID objetivo,
            Cambio cambio, String clave, String ip) {
        reautenticacion.limitar(actor, ip);
        return unidad.ejecutar(() -> {
            autorizar(actor, sesion);
            return reautenticacion.emitir(actor, sesion, reautenticacion.propositoCuenta(objetivo, cambio), clave);
        });
    }

    public void cambiar(UUID actor, UUID sesion, UUID objetivo, Cambio cambio, String prueba) {
        unidad.ejecutar(() -> {
            repo.serializarCambios();
            Instant ahora = autorizar(actor, sesion);
            reautenticacion.consumir(actor, sesion, reautenticacion.propositoCuenta(objetivo, cambio), prueba);
            Usuario cuenta = repo.usuarioParaCambiar(objetivo);
            if (cuenta == null) throw new CambioNoDisponible();
            boolean activa = cuenta.estado() == Estado.ACTIVO;
            boolean admin = cuenta.administrador();
            boolean valido = switch (cambio.accion()) {
                case SUSPENDER -> activa;
                case REACTIVAR -> !activa;
                case CONCEDER_ADMIN -> activa && !admin;
                case REVOCAR_ADMIN -> admin;
            };
            if (!valido) throw new CambioNoDisponible();
            if (activa && admin && (cambio.accion() == Accion.SUSPENDER || cambio.accion() == Accion.REVOCAR_ADMIN)
                    && !repo.existeOtroAdministradorActivo(objetivo)) throw new CambioNoDisponible();
            repo.aplicar(objetivo, cambio.accion(), ahora);
            repo.auditarCambio(actor, objetivo, cambio, ahora);
            return true;
        });
    }

    public List<AccionAplicada> historial(UUID actor, UUID sesion, Long antesDe) {
        if (antesDe != null && antesDe < 1) throw new IllegalArgumentException();
        return unidad.ejecutar(() -> {
            autorizar(actor, sesion);
            return repo.historial(antesDe, TAMANO);
        });
    }

    private Instant autorizar(UUID actor, UUID sesion) {
        Instant ahora = reloj.instant();
        if (!repo.permisoVigente(actor, sesion, ahora)) throw new AccesoDenegado();
        return ahora;
    }
}
