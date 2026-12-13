package pe.ganadoconecta.modulos.sanidad.aplicacion;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import pe.ganadoconecta.modulos.ganado.aplicacion.UnidadDeTrabajo;
import pe.ganadoconecta.modulos.identidad.aplicacion.AutorizarAccesoGanaderiaTransaccional;
import pe.ganadoconecta.modulos.identidad.aplicacion.PermisoGanaderia;
import pe.ganadoconecta.modulos.sanidad.dominio.ActividadSanitaria;
import pe.ganadoconecta.modulos.sanidad.dominio.DatoSanitarioInvalidoException;

public final class GestionarPlanificacion {
    private final UnidadDeTrabajo unidad;
    private final AutorizarAccesoGanaderiaTransaccional acceso;
    private final RepositorioAgendaSanitaria repo;
    private final Clock reloj;

    public GestionarPlanificacion(UnidadDeTrabajo unidad, AutorizarAccesoGanaderiaTransaccional acceso,
            RepositorioAgendaSanitaria repo, Clock reloj) {
        this.unidad = unidad;
        this.acceso = acceso;
        this.repo = repo;
        this.reloj = reloj;
    }

    public ActividadSanitaria cambiar(UUID actor, UUID sesion, UUID ganaderia, UUID id, CambioActividad cambio) {
        return unidad.ejecutar(() -> {
            Instant ahora = reloj.instant();
            acceso.autorizar(actor, sesion, ganaderia, PermisoGanaderia.ESCRIBIR, ahora);
            return repo.cambiar(ganaderia, id, actor, ahora, cambio);
        });
    }

    public int recordatorio(UUID actor, UUID sesion, UUID ganaderia, Integer dias) {
        if (dias != null && (dias < 0 || dias > 30)) throw new DatoSanitarioInvalidoException("dias");
        return unidad.ejecutar(() -> {
            acceso.autorizar(actor, sesion, ganaderia, PermisoGanaderia.LEER, reloj.instant());
            if (dias != null) {
                repo.guardarAnticipacion(actor, ganaderia, dias);
                return dias;
            }
            return repo.anticipacion(actor, ganaderia);
        });
    }
}
