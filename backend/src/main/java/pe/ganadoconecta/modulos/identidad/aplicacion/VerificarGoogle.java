package pe.ganadoconecta.modulos.identidad.aplicacion;

import java.time.Instant;

public interface VerificarGoogle {
    record Identidad(String subject, String correo, boolean verificado, boolean autoritativo,
                     String nonce, Instant emitido, Instant autenticado, boolean declaraTiempoAutenticacion) {
        @Override public String toString() { return "IdentidadGoogle[protegida]"; }
    }
    String clientId();
    Identidad verificar(String credencial);
}
