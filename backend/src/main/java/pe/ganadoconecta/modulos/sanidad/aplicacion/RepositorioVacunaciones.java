package pe.ganadoconecta.modulos.sanidad.aplicacion;

import java.util.List;
import java.util.UUID;
import pe.ganadoconecta.modulos.sanidad.dominio.Vacunacion;

public interface RepositorioVacunaciones {
    ResultadoVacunacion registrar(Vacunacion vacunacion, UUID operationId,
            byte[] huella, int schemaVersion);
    default ResultadoVacunacion consultarRecibo(Vacunacion evento, UUID operacion, byte[] huella) {
        return null;
    }

    List<Vacunacion> listar(UUID ganaderiaId, UUID animalId);
}
