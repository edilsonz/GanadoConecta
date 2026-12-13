package pe.ganadoconecta.modulos.identidad.aplicacion;

import java.time.Instant;
import java.util.UUID;

public interface CorreoCuenta {
    enum Plantilla {
        VERIFICACION, RECUPERACION, CONTRASENA_CAMBIADA,
        CORREO_ANTERIOR, CORREO_NUEVO, CORREO_CAMBIADO, BIENVENIDA, AUTORIZAR_CLAVE_INICIAL, PRUEBA_SMTP
    }
    boolean disponible();
    default boolean admiteDestinatario(String direccion) { return true; }
    void encolar(Plantilla plantilla, String destinatario, String token, UUID pruebaId, Instant venceEn);
}
