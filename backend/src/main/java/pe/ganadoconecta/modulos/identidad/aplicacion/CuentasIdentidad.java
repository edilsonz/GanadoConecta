package pe.ganadoconecta.modulos.identidad.aplicacion;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/** Persistencia de cuenta y frontera de transacción del módulo identidad. */
public interface CuentasIdentidad {
    <T> T transaccion(Supplier<T> operacion);
    Optional<Cuenta> porCorreo(String correo, boolean bloquear);
    Optional<Cuenta> porId(UUID id, boolean bloquear);
    void guardarPerfil(UUID id, String nombres, String apellidos, String telefono, Instant ahora);
    void verificar(UUID id, Instant ahora);
    void guardarClave(UUID id, String hash, Instant ahora);
    void guardarCorreo(UUID id, String correo, Instant ahora);
    void exigirVerificacion(UUID id);
    void guardarPrueba(Prueba prueba, Instant ahora);
    Optional<Prueba> prueba(byte[] huella, Finalidad finalidad);
    boolean consumir(UUID id, Instant ahora);
    void revocarPruebas(UUID usuarioId, Finalidad finalidad, Instant ahora);
    boolean permitir(String operacion, byte[] clave, Instant ahora, int maximo, int pausaSegundos);
    long segundosParaReintentar(String operacion, byte[] clave, Instant ahora, int maximo, int pausaSegundos);
    void iniciarCambio(CambioCorreo cambio, Instant ahora);
    Optional<CambioCorreo> confirmarLado(UUID id, UUID usuario, Finalidad lado, Instant ahora);
    void cerrarCambio(UUID id, Instant ahora);
    List<Sesion> sesiones(UUID usuario, Instant ahora);
    boolean revocarSesion(UUID usuario, UUID sesion, Instant ahora);
    void revocarTodas(UUID usuario, Instant ahora);
    boolean tieneGoogle(UUID usuario);
    Optional<String> subjectGoogle(UUID usuario);
    Optional<Instant> finTransicion();

    enum Finalidad { VERIFICAR, RECUPERAR, CORREO_ANTERIOR, CORREO_NUEVO, REAUTENTICAR, CLAVE_INICIAL_CORREO }

    record Cuenta(UUID id, String correo, String hash, boolean activa, boolean verificada,
                  boolean pendiente, long version, String nombres, String apellidos, String telefono) {
        @Override public String toString() { return "Cuenta[id=" + id + "]"; }
    }
    record Prueba(UUID id, UUID usuario, Finalidad finalidad, byte[] huella, long version,
                  String correo, UUID operacion, Instant venceEn) {
        @Override public String toString() { return "Prueba[finalidad=" + finalidad + "]"; }
    }
    record CambioCorreo(UUID id, UUID usuario, long version, String anterior, String nuevo,
                        Instant venceEn, boolean confirmoAnterior, boolean confirmoNuevo) { }
    record Sesion(UUID id, Instant creadaEn, Instant venceEn, Instant actividadEn, String dispositivo) { }
}
