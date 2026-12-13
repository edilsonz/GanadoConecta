package pe.ganadoconecta.modulos.ganado.adaptadores.salida;

import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import pe.ganadoconecta.modulos.catalogo.adaptadores.salida.FotoJpeg;
import pe.ganadoconecta.modulos.catalogo.adaptadores.salida.FotosDirectorioPrivado;
import pe.ganadoconecta.modulos.catalogo.aplicacion.CatalogoAnuncios;
import pe.ganadoconecta.modulos.ganado.aplicacion.AnimalNoEncontradoException;
import pe.ganadoconecta.modulos.ganado.aplicacion.GestionFichaAnimal.*;

public final class FotosFichaDirectorio implements Archivos {
    private static final Logger LOG = LoggerFactory.getLogger(FotosFichaDirectorio.class);
    private final Path raiz;
    private final JdbcTemplate jdbc;
    private final FotoJpeg procesador = new FotoJpeg();

    public FotosFichaDirectorio(String ruta, JdbcTemplate jdbc) {
        this.raiz = ruta.isBlank() ? null : Path.of(ruta).normalize();
        this.jdbc = jdbc;
    }

    @Override public byte[] preparar(byte[] datos, String tipo) {
        try {
            return procesador.aJpeg(datos, tipo);
        } catch (CatalogoAnuncios.Fallo ex) {
            throw new Fallo(Motivo.FOTO_INVALIDA);
        }
    }

    @Override public void guardar(UUID id, byte[] jpg) {
        try {
            directorio(false, true).guardar(id, jpg);
            directorio(true, true).guardar(id, miniatura(jpg));
        } catch (IOException | CatalogoAnuncios.Fallo ex) {
            throw new Fallo(Motivo.ALMACEN);
        }
    }

    @Override public byte[] leer(UUID id, boolean miniatura) {
        try {
            return directorio(miniatura, false).leer(id);
        } catch (CatalogoAnuncios.Fallo ex) {
            if (ex.tipo == CatalogoAnuncios.Error.AUSENTE) throw new AnimalNoEncontradoException();
            throw new Fallo(Motivo.ALMACEN);
        } catch (IOException ex) {
            throw new Fallo(Motivo.ALMACEN);
        }
    }

    @Override public void procesarRetiros() {
        try {
            for (UUID id : jdbc.queryForList("""
                    SELECT id FROM ganado.foto_ficha_retirada ORDER BY retirada_en,id LIMIT 20
                    """, UUID.class)) {
                try {
                    if (raiz == null || !raiz.isAbsolute()) return;
                    borrar(ruta(false), id);
                    borrar(ruta(true), id);
                    jdbc.update("DELETE FROM ganado.foto_ficha_retirada WHERE id=?", id);
                } catch (IOException ex) {
                    LOG.warn("Quedó pendiente un retiro de la galería privada");
                }
            }
        } catch (DataAccessException ex) {
            LOG.warn("No se pudo procesar la cola de retiros de la galería privada");
        }
    }

    private void borrar(Path ruta, UUID id) throws IOException {
        if (Files.notExists(ruta, LinkOption.NOFOLLOW_LINKS)) return;
        validarDirectorios(ruta);
        Files.deleteIfExists(ruta.resolve(id + ".jpg"));
    }

    private Path ruta(boolean miniatura) {
        Path privada = raiz.resolve("fichas");
        return miniatura ? privada.resolve("miniaturas") : privada;
    }

    private FotosDirectorioPrivado directorio(boolean miniatura, boolean crear) throws IOException {
        if (raiz == null || !raiz.isAbsolute() || !Files.isDirectory(raiz, LinkOption.NOFOLLOW_LINKS)) {
            throw new IOException("Almacenamiento privado no configurado");
        }
        Path ruta = ruta(miniatura);
        if (crear) {
            crearDirectorio(ruta(false));
            if (miniatura) crearDirectorio(ruta);
        }
        validarDirectorios(ruta);
        return new FotosDirectorioPrivado(ruta.toString());
    }

    private static void crearDirectorio(Path ruta) throws IOException {
        try { Files.createDirectory(ruta); }
        catch (java.nio.file.FileAlreadyExistsException ex) {
            if (!Files.isDirectory(ruta, LinkOption.NOFOLLOW_LINKS)) throw ex;
        }
    }

    private void validarDirectorios(Path ruta) throws IOException {
        if (!Files.isDirectory(raiz, LinkOption.NOFOLLOW_LINKS)
                || !Files.isDirectory(ruta(false), LinkOption.NOFOLLOW_LINKS)
                || !Files.isDirectory(ruta, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Directorio inválido");
    }

    private static byte[] miniatura(byte[] original) throws IOException {
        BufferedImage imagen = ImageIO.read(new ByteArrayInputStream(original));
        double escala = Math.min(1, 320d / Math.max(imagen.getWidth(), imagen.getHeight()));
        int ancho = Math.max(1, (int) Math.round(imagen.getWidth() * escala));
        int alto = Math.max(1, (int) Math.round(imagen.getHeight() * escala));
        var reducida = new BufferedImage(ancho, alto, BufferedImage.TYPE_INT_RGB);
        var grafico = reducida.createGraphics();
        try {
            grafico.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            grafico.drawImage(imagen, 0, 0, ancho, alto, null);
        } finally {
            grafico.dispose();
        }
        var salida = new ByteArrayOutputStream();
        if (!ImageIO.write(reducida, "jpeg", salida)) throw new IOException("Codificación no disponible");
        return salida.toByteArray();
    }
}
