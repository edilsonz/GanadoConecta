package pe.ganadoconecta.modulos.ganado.adaptadores.entrada.http;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import pe.ganadoconecta.modulos.ganado.aplicacion.GestionFichaAnimal;
import pe.ganadoconecta.modulos.ganado.aplicacion.GestionFichaAnimal.*;
import pe.ganadoconecta.modulos.ganado.dominio.AnimalId;
import pe.ganadoconecta.modulos.ganado.dominio.GanaderiaId;
import pe.ganadoconecta.modulos.identidad.adaptadores.entrada.http.IdentidadAutenticada;

@RestController
@RequestMapping("/api/v1")
@Profile("postgres")
public final class GestionFichaControlador {
    private static final String FICHA = "/ganaderias/{ganaderiaId}/animales/{animalId}";
    private static final int LIMITE_BYTES = 5 * 1024 * 1024;
    private final GestionFichaAnimal gestion;
    private final EtiquetaQrAnimal qr;

    public GestionFichaControlador(GestionFichaAnimal gestion, EtiquetaQrAnimal qr) {
        this.gestion = gestion;
        this.qr = qr;
    }

    @PutMapping(FICHA)
    ResponseEntity<Confirmacion> editar(@PathVariable UUID ganaderiaId, @PathVariable UUID animalId,
            @AuthenticationPrincipal IdentidadAutenticada identidad, @RequestBody Edicion edicion) {
        return privado(gestion.editar(ficha(ganaderiaId, animalId), actor(identidad), edicion));
    }

    @GetMapping(FICHA + "/resumen")
    ResponseEntity<Resumen> resumen(@PathVariable UUID ganaderiaId, @PathVariable UUID animalId,
            @AuthenticationPrincipal IdentidadAutenticada identidad) {
        return privado(gestion.resumen(ficha(ganaderiaId, animalId), identidad.usuarioId()));
    }

    @GetMapping(FICHA + "/fotos")
    ResponseEntity<List<Foto>> fotos(@PathVariable UUID ganaderiaId, @PathVariable UUID animalId,
            @AuthenticationPrincipal IdentidadAutenticada identidad) {
        return privado(gestion.fotos(ficha(ganaderiaId, animalId), identidad.usuarioId()));
    }

    @PostMapping(value = FICHA + "/fotos", consumes = {"image/jpeg", "image/png"})
    ResponseEntity<Foto> agregarFoto(@PathVariable UUID ganaderiaId, @PathVariable UUID animalId,
            @AuthenticationPrincipal IdentidadAutenticada identidad, HttpServletRequest solicitud) {
        if (solicitud.getContentLengthLong() > LIMITE_BYTES) throw new Fallo(Motivo.FOTO_INVALIDA);
        try {
            byte[] contenido = solicitud.getInputStream().readNBytes(LIMITE_BYTES + 1);
            return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(
                    gestion.agregarFoto(ficha(ganaderiaId, animalId), actor(identidad),
                            contenido, solicitud.getContentType()));
        } catch (IOException ex) {
            throw new Fallo(Motivo.FOTO_INVALIDA);
        }
    }

    @GetMapping(FICHA + "/fotos/{fotoId}")
    ResponseEntity<byte[]> imagen(@PathVariable UUID ganaderiaId, @PathVariable UUID animalId,
            @PathVariable UUID fotoId, @RequestParam(defaultValue = "false") boolean miniatura,
            @AuthenticationPrincipal IdentidadAutenticada identidad) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_JPEG)
                .body(gestion.imagen(ficha(ganaderiaId, animalId), identidad.usuarioId(), fotoId, miniatura));
    }

    @PutMapping(FICHA + "/fotos/{fotoId}/principal")
    ResponseEntity<Void> elegirFoto(@PathVariable UUID ganaderiaId, @PathVariable UUID animalId,
            @PathVariable UUID fotoId, @AuthenticationPrincipal IdentidadAutenticada identidad) {
        gestion.elegirFoto(ficha(ganaderiaId, animalId), actor(identidad), fotoId);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @DeleteMapping(FICHA + "/fotos/{fotoId}")
    ResponseEntity<Void> retirarFoto(@PathVariable UUID ganaderiaId, @PathVariable UUID animalId,
            @PathVariable UUID fotoId, @AuthenticationPrincipal IdentidadAutenticada identidad) {
        gestion.retirarFoto(ficha(ganaderiaId, animalId), actor(identidad), fotoId);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @GetMapping("/animales/localizacion/{animalId}")
    ResponseEntity<Localizacion> localizar(@PathVariable UUID animalId,
            @AuthenticationPrincipal IdentidadAutenticada identidad) {
        Ficha ficha = gestion.localizar(new AnimalId(animalId), identidad.usuarioId());
        return privado(new Localizacion(ficha.ganaderia().valor(), animalId));
    }

    @GetMapping(FICHA + "/qr")
    ResponseEntity<byte[]> codigoQr(@PathVariable UUID ganaderiaId, @PathVariable UUID animalId,
            @AuthenticationPrincipal IdentidadAutenticada identidad) {
        Ficha localizada = gestion.localizar(new AnimalId(animalId), identidad.usuarioId());
        if (!localizada.ganaderia().valor().equals(ganaderiaId)) {
            throw new pe.ganadoconecta.modulos.ganado.aplicacion.AnimalNoEncontradoException();
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_PNG)
                .body(qr.generar(animalId));
    }

    private record Localizacion(UUID ganaderiaId, UUID animalId) {}
    private static Ficha ficha(UUID ganaderiaId, UUID animalId) {
        return new Ficha(new GanaderiaId(ganaderiaId), new AnimalId(animalId));
    }

    private static Actor actor(IdentidadAutenticada identidad) {
        return new Actor(identidad.usuarioId(), identidad.sesionId());
    }

    private static <T> ResponseEntity<T> privado(T contenido) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(contenido);
    }
}
