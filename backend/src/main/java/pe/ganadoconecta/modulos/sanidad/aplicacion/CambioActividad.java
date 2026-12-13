package pe.ganadoconecta.modulos.sanidad.aplicacion;

import java.time.LocalDate;
import pe.ganadoconecta.modulos.sanidad.dominio.DatoSanitarioInvalidoException;

public record CambioActividad(long version, LocalDate fechaPrevista, String descripcion, String observaciones,
        boolean cancelar) {
    public CambioActividad {
        if (version < 1) throw new DatoSanitarioInvalidoException("version");
        if (cancelar && (fechaPrevista != null || descripcion != null || observaciones != null)) {
            throw new DatoSanitarioInvalidoException("cancelar");
        }
    }
}
