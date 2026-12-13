package pe.ganadoconecta.modulos.identidad.adaptadores.salida;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import pe.ganadoconecta.modulos.identidad.aplicacion.SecretosCuenta;

public final class CriptografiaCuenta implements SecretosCuenta {
    private final SecureRandom aleatorio = new SecureRandom();
    private final byte[] clave;
    private final byte[] claveLimites;

    public CriptografiaCuenta(String valor, boolean obligatorio) {
        clave = valor.isBlank() && !obligatorio ? bytes(32) : Base64.getDecoder().decode(valor);
        if (clave.length != 32) throw new IllegalArgumentException("La clave de correo requiere 32 bytes");
        claveLimites = autenticar(clave, "ganadoconecta:cuentas:limites:v1");
    }

    @Override public String aleatorio() {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes(32));
    }

    @Override public byte[] huella(String valor) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(valor.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override public byte[] claveLimite(String valor) {
        return autenticar(claveLimites, valor);
    }

    private static byte[] autenticar(byte[] clave, String valor) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(clave, "HmacSHA256"));
            return mac.doFinal(valor.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    byte[] cifrar(UUID id, byte[] contenido) {
        byte[] iv = bytes(12);
        byte[] protegido = transformar(Cipher.ENCRYPT_MODE, id, iv, contenido);
        return ByteBuffer.allocate(13 + protegido.length).put((byte) 1).put(iv).put(protegido).array();
    }

    byte[] descifrar(UUID id, byte[] valor) {
        ByteBuffer buffer = ByteBuffer.wrap(valor);
        if (buffer.get() != 1 || buffer.remaining() < 28) throw new IllegalArgumentException("Formato de cola inválido");
        byte[] iv = new byte[12];
        buffer.get(iv);
        byte[] contenido = new byte[buffer.remaining()];
        buffer.get(contenido);
        return transformar(Cipher.DECRYPT_MODE, id, iv, contenido);
    }

    private byte[] transformar(int modo, UUID id, byte[] iv, byte[] contenido) {
        try {
            Cipher cifrado = Cipher.getInstance("AES/GCM/NoPadding");
            cifrado.init(modo, new SecretKeySpec(clave, "AES"), new GCMParameterSpec(128, iv));
            cifrado.updateAAD(("correo-v1:" + id).getBytes(StandardCharsets.UTF_8));
            return cifrado.doFinal(contenido);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("No se pudo procesar la cola cifrada", e);
        }
    }

    private byte[] bytes(int n) {
        byte[] valor = new byte[n];
        aleatorio.nextBytes(valor);
        return valor;
    }
}
