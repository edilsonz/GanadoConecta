package pe.ganadoconecta;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;
import java.time.Clock;
import java.time.Instant;
import java.util.Date;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.GoogleIdToken;
import pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta;

class GoogleIdTokenTest {
    private static final String CLIENTE = "cliente-de-prueba.apps.googleusercontent.com";
    private static final String EMISOR = "https://accounts.google.com";
    private static KeyPair clave;
    private static KeyPair desconocida;

    @BeforeAll
    static void clavesEfimeras() throws Exception {
        var generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        clave = generator.generateKeyPair();
        desconocida = generator.generateKeyPair();
    }

    @Test
    void verificaFirmaYDevuelveSubjectNonceYAutoridad() throws Exception {
        var token = validador().verificar(firmar(clave, EMISOR, CLIENTE, 120, "cuenta-de-prueba@gmail.com"));
        assertThat(token.subject()).isEqualTo("subject-estable");
        assertThat(token.nonce()).isEqualTo("desafio-aislado");
        assertThat(token.verificado()).isTrue();
        assertThat(token.autoritativo()).isTrue();
        var externo = validador().verificar(firmar(clave, EMISOR, CLIENTE, 120, "cuenta@example.invalid"));
        assertThat(externo.autoritativo()).isFalse();
    }

    @Test
    void rechazaFirmaEmisorAudienciaYExpiracionIncorrectos() {
        assertThatThrownBy(() -> validador().verificar(firmar(desconocida, EMISOR, CLIENTE, 120, "a@example.invalid")))
                .isInstanceOf(ErrorCuenta.class);
        assertThatThrownBy(() -> validador().verificar(firmar(clave, "https://example.invalid", CLIENTE, 120,
                "a@example.invalid"))).isInstanceOf(ErrorCuenta.class);
        assertThatThrownBy(() -> validador().verificar(firmar(clave, EMISOR, "otro-cliente", 120,
                "a@example.invalid"))).isInstanceOf(ErrorCuenta.class);
        assertThatThrownBy(() -> validador().verificar(firmar(clave, EMISOR, CLIENTE, -5,
                "a@example.invalid"))).isInstanceOf(ErrorCuenta.class);
    }

    private static GoogleIdToken validador() {
        return new GoogleIdToken(CLIENTE, NimbusJwtDecoder.withPublicKey((RSAPublicKey) clave.getPublic()).build(),
                Clock.systemUTC());
    }

    private static String firmar(KeyPair claveFirma, String emisor, String cliente, long segundos, String correo)
            throws Exception {
        Instant ahora = Instant.now();
        var jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.RS256), new JWTClaimsSet.Builder()
                .issuer(emisor).audience(cliente).subject("subject-estable")
                .issueTime(Date.from(ahora.minusSeconds(10))).expirationTime(Date.from(ahora.plusSeconds(segundos)))
                .claim("nonce", "desafio-aislado").claim("email", correo).claim("email_verified", true).build());
        jwt.sign(new RSASSASigner(claveFirma.getPrivate()));
        return jwt.serialize();
    }
}
