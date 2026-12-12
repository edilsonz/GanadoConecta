package pe.ganadoconecta.modulos.catalogo.aplicacion;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import pe.ganadoconecta.modulos.catalogo.aplicacion.CatalogoAnuncios.Error;
import pe.ganadoconecta.modulos.catalogo.aplicacion.CatalogoAnuncios.Fallo;
import pe.ganadoconecta.modulos.ganado.aplicacion.UnidadDeTrabajo;
import pe.ganadoconecta.modulos.identidad.aplicacion.ReautenticacionAdministrativa;

public final class ModeracionCatalogo {
    public enum Decision { DESESTIMADO, RETIRADO }
    public record Reporte(UUID id, UUID anuncioId, String titulo, String estadoAnuncio, String motivo,
            String estado, Instant recibidoEn, Instant revisadoEn, UUID revisadoPor) {}
    public enum EstadoAnuncio { BORRADOR, PUBLICADO, PAUSADO, RETIRADO, CERRADO_VENTA }
    public record Anuncio(UUID id, String titulo, EstadoAnuncio estado, Instant actualizadoEn) {}
    public record Inventario(List<Anuncio> anuncios, UUID siguienteCursor, boolean reportesHabilitados) {}
    public static final class AccesoDenegado extends RuntimeException {}
    public interface Repositorio {
        boolean cuentaVigente(UUID actor, UUID sesion, Instant ahora);
        boolean permisoVigente(UUID actor);
        void reportar(UUID id, UUID anuncio, UUID actor, String motivo, Instant ahora);
        List<Reporte> bandeja();
        List<Anuncio> anuncios(EstadoAnuncio estado, UUID cursor, int limite);
        void revisar(UUID reporte, UUID actor, Decision decision, Instant ahora);
    }
    private final UnidadDeTrabajo unidad;
    private final Repositorio repo;
    private final Clock reloj;
    private final boolean recepcionExperimental;

    private final ReautenticacionAdministrativa reautenticacion;

    public ModeracionCatalogo(UnidadDeTrabajo unidad, Repositorio repo, Clock reloj, boolean recepcionExperimental,
            ReautenticacionAdministrativa reautenticacion) {
        this.unidad=unidad; this.repo=repo; this.reloj=reloj; this.recepcionExperimental=recepcionExperimental;
        this.reautenticacion=reautenticacion;
    }

    public boolean recepcionExperimental() { return recepcionExperimental; }

    public UUID reportar(UUID anuncio, UUID actor, UUID sesion, String motivo) {
        if (!recepcionExperimental) throw new Fallo(Error.AUSENTE);
        String texto = CatalogoAnuncios.texto(motivo,1000,true);
        if (texto.codePointCount(0,texto.length()) < 5) throw new Fallo(Error.INVALIDO);
        return unidad.ejecutar(() -> {
            Instant ahora = reloj.instant();
            if (!repo.cuentaVigente(actor,sesion,ahora)) throw new AccesoDenegado();
            UUID id=UUID.randomUUID();
            repo.reportar(id,anuncio,actor,texto,ahora);
            return id;
        });
    }

    public List<Reporte> bandeja(UUID actor,UUID sesion) {
        return unidad.ejecutar(() -> { autorizar(actor,sesion); return repo.bandeja(); });
    }

    public Inventario anuncios(UUID actor, UUID sesion, EstadoAnuncio estado, UUID cursor) {
        return unidad.ejecutar(() -> {
            autorizar(actor, sesion);
            var filas = repo.anuncios(estado, cursor, 21);
            var elementos = List.copyOf(filas.subList(0, Math.min(filas.size(), 20)));
            return new Inventario(elementos, filas.size() > 20 ? elementos.getLast().id() : null, recepcionExperimental);
        });
    }

    public ReautenticacionAdministrativa.Autorizacion reautenticar(UUID id, UUID actor, UUID sesion, String clave, String ip) {
        reautenticacion.limitar(actor, ip);
        return unidad.ejecutar(() -> {
            autorizar(actor, sesion);
            return reautenticacion.emitir(actor, sesion, reautenticacion.propositoRetiro(id), clave);
        });
    }

    public void revisar(UUID id,UUID actor,UUID sesion,Decision decision,String prueba) {
        if (decision == null) throw new Fallo(Error.INVALIDO);
        unidad.ejecutar(() -> {
            autorizar(actor,sesion);
            if (decision == Decision.RETIRADO) {
                reautenticacion.consumir(actor, sesion, reautenticacion.propositoRetiro(id), prueba);
            }
            repo.revisar(id,actor,decision,reloj.instant());
            return true;
        });
    }

    private void autorizar(UUID actor,UUID sesion) {
        if (!repo.cuentaVigente(actor,sesion,reloj.instant()) || !repo.permisoVigente(actor)) throw new AccesoDenegado();
    }
}
