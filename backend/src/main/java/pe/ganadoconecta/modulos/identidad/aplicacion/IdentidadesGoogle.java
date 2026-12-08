package pe.ganadoconecta.modulos.identidad.aplicacion;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface IdentidadesGoogle {
    enum Intencion { ACCESO, ALTA, VINCULAR, REAUTENTICAR }
    record Intento(UUID id, Intencion intencion, byte[] nonce, byte[] navegador, UUID usuario, UUID sesion,
                   Long version, String proposito, Instant creado, Instant vence) {}
    void guardar(Intento intento);
    Optional<Intento> intento(UUID id);
    boolean consumir(UUID id, Instant ahora);
    Optional<UUID> usuario(String subject);
    void crearUsuario(UUID usuario, String correo);
    void vincular(UUID usuario, String subject, Instant ahora);
    boolean desvincular(UUID usuario);
}
