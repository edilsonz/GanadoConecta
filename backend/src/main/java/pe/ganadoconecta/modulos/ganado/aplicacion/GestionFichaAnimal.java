package pe.ganadoconecta.modulos.ganado.aplicacion;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import pe.ganadoconecta.modulos.ganado.dominio.*;
import pe.ganadoconecta.modulos.identidad.aplicacion.AccesoGanaderiaDenegadoException;
import pe.ganadoconecta.modulos.identidad.aplicacion.AutorizarAccesoGanaderiaTransaccional;
import pe.ganadoconecta.modulos.identidad.aplicacion.PermisoGanaderia;

public final class GestionFichaAnimal {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    public static final int LIMITE_FOTOS = 5;

    public record Actor(UUID usuario, UUID sesion) {}
    public record Ficha(GanaderiaId ganaderia, AnimalId animal) {}
    public record Edicion(long version, String nombre, String areteFrente, String areteReverso,
            String coloresIdentificacionTextil, UbicacionIdentificacionTextil ubicacionIdentificacionTextil,
            String raza, LocalDate fechaNacimiento, Boolean nacimientoEstimado,
            Categoria categoria, String observaciones) {
        DatosAnimal aplicar(Sexo sexo) {
            return new DatosAnimal(sexo, nombre, areteFrente, areteReverso, coloresIdentificacionTextil,
                    ubicacionIdentificacionTextil, raza, fechaNacimiento, nacimientoEstimado, categoria, observaciones);
        }
    }
    public record Confirmacion(long version, List<String> advertencias) {}
    public record Foto(UUID id, boolean principal, int posicion) {}
    public record Peso(BigDecimal kilos, LocalDate fecha) {}
    public record Hecho(String tipo, LocalDate fecha, String detalle) {}
    public record Resumen(List<Peso> pesos, List<Hecho> sanidad, List<Hecho> reproduccion,
            List<Hecho> agenda, List<Hecho> parentescos, List<Hecho> actividad) {}
    public interface Repositorio {
        Optional<GanaderiaId> localizar(AnimalId animal);
        Animal bloquear(Ficha ficha);
        Confirmacion editar(Ficha ficha, Animal anterior, DatosAnimal nuevos, UUID actor, Instant ahora);
        Resumen resumen(Ficha ficha);
        List<Foto> fotos(Ficha ficha);
        void agregar(Ficha ficha, Foto foto, UUID actor, Instant ahora);
        void elegir(Ficha ficha, UUID foto);
        void retirar(Ficha ficha, UUID foto);
    }
    public interface Archivos {
        byte[] preparar(byte[] datos, String tipo);
        void guardar(UUID id, byte[] jpg);
        byte[] leer(UUID id, boolean miniatura);
        void procesarRetiros();
    }
    public enum Motivo { VERSION, FOTO_INVALIDA, LIMITE_FOTOS, ALMACEN }
    public static final class Fallo extends RuntimeException {
        private final Motivo motivo;
        public Fallo(Motivo motivo) { this.motivo = motivo; }
        public Motivo motivo() { return motivo; }
    }

    private final Repositorio repo;
    private final Archivos archivos;
    private final AutorizarLecturaGanaderia leer;
    private final AutorizarAccesoGanaderiaTransaccional escribir;
    private final UnidadDeTrabajo unidad;
    private final ConsultasAnimales consultas;
    private final Clock reloj;

    public GestionFichaAnimal(Repositorio repo, Archivos archivos, AutorizarLecturaGanaderia leer,
            AutorizarAccesoGanaderiaTransaccional escribir, UnidadDeTrabajo unidad,
            ConsultasAnimales consultas, Clock reloj) {
        this.repo = repo;
        this.archivos = archivos;
        this.leer = leer;
        this.escribir = escribir;
        this.unidad = unidad;
        this.consultas = consultas;
        this.reloj = reloj;
    }

    public Ficha localizar(AnimalId id, UUID actor) {
        Ficha ficha = new Ficha(repo.localizar(id).orElseThrow(AnimalNoEncontradoException::new), id);
        try {
            leer.autorizar(actor, ficha.ganaderia().valor());
            return ficha;
        } catch (AccesoGanaderiaDenegadoException ex) {
            throw new AnimalNoEncontradoException();
        }
    }

    public Confirmacion editar(Ficha ficha, Actor actor, Edicion edicion) {
        if (edicion.version() < 1) throw new DatoAnimalInvalidoException("version");
        return unidad.ejecutar(() -> {
            Animal anterior = autorizarEscritura(ficha, actor);
            if (anterior.version() != edicion.version()) throw new Fallo(Motivo.VERSION);
            DatosAnimal datos = edicion.aplicar(anterior.datos().sexo());
            datos.validarFechaNoFutura(LocalDate.now(reloj.withZone(LIMA)));
            return repo.editar(ficha, anterior, datos, actor.usuario(), reloj.instant());
        });
    }

    public Resumen resumen(Ficha ficha, UUID actor) {
        autorizarLectura(ficha, actor);
        return repo.resumen(ficha);
    }

    public List<Foto> fotos(Ficha ficha, UUID actor) {
        autorizarLectura(ficha, actor);
        return repo.fotos(ficha);
    }

    public byte[] imagen(Ficha ficha, UUID actor, UUID foto, boolean miniatura) {
        autorizarLectura(ficha, actor);
        comprobarFoto(repo.fotos(ficha), foto);
        return archivos.leer(foto, miniatura);
    }

    public Foto agregarFoto(Ficha ficha, Actor actor, byte[] contenido, String tipo) {
        // Filtrar peticiones ajenas antes de decodificar. La transacción comprueba nuevamente el permiso.
        autorizarLectura(ficha, actor.usuario());
        byte[] jpeg = archivos.preparar(contenido, tipo);
        Foto creada = unidad.ejecutar(() -> {
            autorizarEscritura(ficha, actor);
            List<Foto> fotos = repo.fotos(ficha);
            if (fotos.size() >= LIMITE_FOTOS) throw new Fallo(Motivo.LIMITE_FOTOS);
            int posicion = 1;
            for (Foto foto : fotos) {
                if (foto.posicion() != posicion) break;
                posicion++;
            }
            Foto nueva = new Foto(UUID.randomUUID(), fotos.isEmpty(), posicion);
            repo.agregar(ficha, nueva, actor.usuario(), reloj.instant());
            archivos.guardar(nueva.id(), jpeg);
            return nueva;
        });
        archivos.procesarRetiros();
        return creada;
    }

    public void elegirFoto(Ficha ficha, Actor actor, UUID foto) {
        unidad.ejecutar(() -> {
            autorizarEscritura(ficha, actor);
            comprobarFoto(repo.fotos(ficha), foto);
            repo.elegir(ficha, foto);
            return Boolean.TRUE;
        });
    }

    public void retirarFoto(Ficha ficha, Actor actor, UUID foto) {
        unidad.ejecutar(() -> {
            autorizarEscritura(ficha, actor);
            List<Foto> fotos = repo.fotos(ficha);
            Foto anterior = comprobarFoto(fotos, foto);
            repo.retirar(ficha, foto);
            if (anterior.principal() && fotos.size() > 1) {
                repo.elegir(ficha, fotos.stream().filter(f -> !f.id().equals(foto)).findFirst().orElseThrow().id());
            }
            return Boolean.TRUE;
        });
        archivos.procesarRetiros();
    }

    private Animal autorizarEscritura(Ficha ficha, Actor actor) {
        escribir.autorizar(actor.usuario(), actor.sesion(), ficha.ganaderia().valor(),
                PermisoGanaderia.ESCRIBIR, reloj.instant());
        return repo.bloquear(ficha);
    }

    private void autorizarLectura(Ficha ficha, UUID actor) {
        leer.autorizar(actor, ficha.ganaderia().valor());
        consultas.buscar(ficha.ganaderia(), ficha.animal()).orElseThrow(AnimalNoEncontradoException::new);
    }

    private static Foto comprobarFoto(List<Foto> fotos, UUID foto) {
        return fotos.stream().filter(f -> f.id().equals(foto)).findFirst()
                .orElseThrow(AnimalNoEncontradoException::new);
    }
}
