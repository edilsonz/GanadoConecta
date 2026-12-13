package pe.ganadoconecta.modulos.ganado.adaptadores.entrada.http;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import java.util.Map;
import com.google.zxing.qrcode.QRCodeWriter;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import pe.ganadoconecta.modulos.ganado.aplicacion.GestionFichaAnimal.Fallo;
import pe.ganadoconecta.modulos.ganado.aplicacion.GestionFichaAnimal.Motivo;

@Component
@Profile("postgres")
public final class EtiquetaQrAnimal {
    private final String origen;

    public EtiquetaQrAnimal(@Value("${ganadoconecta.seguridad.origen-permitido}") String origen) {
        this.origen = origen;
    }

    public byte[] generar(UUID animal) {
        URI base = URI.create(origen);
        if (!"https".equals(base.getScheme()) || base.getHost() == null
                || base.getRawUserInfo() != null || base.getRawQuery() != null || base.getRawFragment() != null
                || !base.getRawPath().isEmpty()) throw new Fallo(Motivo.ALMACEN);
        try {
            var matriz = new QRCodeWriter().encode(origen + "/#animal/" + animal, BarcodeFormat.QR_CODE, 384, 384,
                    Map.of(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M));
            var imagen = new BufferedImage(matriz.getWidth(), matriz.getHeight(), BufferedImage.TYPE_BYTE_BINARY);
            for (int y = 0; y < matriz.getHeight(); y++) {
                for (int x = 0; x < matriz.getWidth(); x++) {
                    imagen.setRGB(x, y, matriz.get(x, y) ? 0xff000000 : 0xffffffff);
                }
            }
            var salida = new ByteArrayOutputStream();
            if (!ImageIO.write(imagen, "png", salida)) throw new IOException("PNG no disponible");
            return salida.toByteArray();
        } catch (IOException | com.google.zxing.WriterException ex) {
            throw new Fallo(Motivo.ALMACEN);
        }
    }
}
