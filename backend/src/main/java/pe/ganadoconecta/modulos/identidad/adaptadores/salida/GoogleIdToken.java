package pe.ganadoconecta.modulos.identidad.adaptadores.salida;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.VerificarGoogle;

public final class GoogleIdToken implements VerificarGoogle {
    private static final Set<String> EMISORES = Set.of("https://accounts.google.com", "accounts.google.com");
    private final String cliente;
    private final JwtDecoder decoder;
    private final Clock reloj;

    public GoogleIdToken(String cliente, JwtDecoder decoder, Clock reloj) {
        this.cliente = cliente;
        this.decoder = decoder;
        this.reloj = reloj;
    }

    @Override public String clientId() { return cliente; }

    @Override public Identidad verificar(String credencial) {
        if (decoder == null) throw new ErrorCuenta(ErrorCuenta.Tipo.INDISPONIBLE);
        if (credencial == null || credencial.length() > 12000) throw new ErrorCuenta(ErrorCuenta.Tipo.ACCESO);
        Jwt jwt;
        try {
            jwt = decoder.decode(credencial);
        } catch (JwtException | IllegalArgumentException e) {
            if (e.getCause() != null && tieneFalloDeRed(e)) throw new ErrorCuenta(ErrorCuenta.Tipo.INDISPONIBLE);
            throw new ErrorCuenta(ErrorCuenta.Tipo.ACCESO);
        }
        Instant ahora = reloj.instant();
        String subject = jwt.getSubject();
        String emisor = jwt.getClaimAsString("iss");
        String azp = jwt.getClaimAsString("azp");
        if (emisor == null || !EMISORES.contains(emisor) || !List.of(cliente).equals(jwt.getAudience())
                || (azp != null && !cliente.equals(azp)) || subject == null || subject.isBlank()
                || subject.length() > 255 || !ahora.isBefore(jwt.getExpiresAt() == null ? ahora : jwt.getExpiresAt())
                || jwt.getIssuedAt() == null || jwt.getIssuedAt().isAfter(ahora.plusSeconds(60))
                || (jwt.getNotBefore() != null && jwt.getNotBefore().isAfter(ahora.plusSeconds(60)))) {
            throw new ErrorCuenta(ErrorCuenta.Tipo.ACCESO);
        }
        String correo = jwt.getClaimAsString("email");
        String hd = jwt.getClaimAsString("hd");
        boolean verificado = Boolean.TRUE.equals(jwt.getClaim("email_verified"));
        boolean autoritativo = verificado && correo != null && (correo.toLowerCase(java.util.Locale.ROOT).endsWith("@gmail.com")
                || (hd != null && !hd.isBlank()));
        Object valorTiempo = jwt.getClaim("auth_time");
        Instant autenticado = valorTiempo instanceof Number n ? tiempo(n.longValue())
                : valorTiempo instanceof Instant convertido ? convertido : null;
        return new Identidad(subject, correo, verificado, autoritativo, jwt.getClaimAsString("nonce"),
                jwt.getIssuedAt(), autenticado, jwt.getClaims().containsKey("auth_time"));
    }

    private static Instant tiempo(long segundos) {
        try {
            return Instant.ofEpochSecond(segundos);
        } catch (java.time.DateTimeException e) {
            throw new ErrorCuenta(ErrorCuenta.Tipo.ACCESO);
        }
    }

    private static boolean tieneFalloDeRed(Throwable error) {
        for (Throwable actual = error; actual != null; actual = actual.getCause()) {
            if (actual instanceof java.io.IOException || actual instanceof org.springframework.web.client.RestClientException) return true;
        }
        return false;
    }
}
