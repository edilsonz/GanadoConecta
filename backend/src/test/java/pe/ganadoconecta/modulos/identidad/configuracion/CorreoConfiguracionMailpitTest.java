package pe.ganadoconecta.modulos.identidad.configuracion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import java.time.Clock;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.CriptografiaCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.CorreoCuenta;

class CorreoConfiguracionMailpitTest {
    private final CuentasConfiguracion configuracion = new CuentasConfiguracion();

    @Test
    void admiteInvalidYCoincidenciasExactasNormalizadas() {
        var correo = correo(local().withProperty("ganadoconecta.cuentas.mailpit-destinatarios",
                " Primera@Example.COM ,segunda@example.org,PRIMERA@example.com"));
        assertThat(correo.admiteDestinatario("primera@example.com")).isTrue();
        assertThat(correo.admiteDestinatario("segunda@example.org")).isTrue();
        assertThat(correo.admiteDestinatario("sintetica@example.invalid")).isTrue();
        assertThat(correo.admiteDestinatario("ajena@example.com")).isFalse();
        assertThat(correo.admiteDestinatario("primera+adicional@example.com")).isFalse();
    }

    @Test
    void listaVaciaMantieneElFiltroOriginal() {
        var correo = correo(local());
        assertThat(correo.admiteDestinatario("sintetica@example.invalid")).isTrue();
        assertThat(correo.admiteDestinatario("externa@example.com")).isFalse();
    }

    @Test
    void exigeModoMailpitYSitioSmtpEnLoopback() {
        var propiedades = local().withProperty("ganadoconecta.cuentas.mailpit-destinatarios", "prueba@example.com");
        propiedades.withProperty("ganadoconecta.cuentas.correo-externo-activo", "true");
        assertThatThrownBy(() -> correo(propiedades.withProperty("ganadoconecta.cuentas.modo", "produccion")))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("exclusiva de Mailpit");
        propiedades.withProperty("ganadoconecta.cuentas.modo", "mailpit");
        propiedades.withProperty("ganadoconecta.cuentas.correo-externo-activo", "false");
        assertThatThrownBy(() -> correo(propiedades.withProperty("ganadoconecta.cuentas.smtp-host", "smtp.example.com")))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("loopback");
        propiedades.withProperty("ganadoconecta.cuentas.smtp-host", "127.0.0.1");
        assertThatThrownBy(() -> correo(propiedades.withProperty("ganadoconecta.cuentas.base-publica", "https://example.com")))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("loopback");
    }

    @Test
    void mantieneInactivoElCorreoPorDefectoYBloqueaMailpitEnProduccion() {
        assertThat(correo(new MockEnvironment()).disponible()).isFalse();
        var propiedades = local();
        propiedades.setActiveProfiles("postgres", "prod");
        assertThatThrownBy(() -> correo(propiedades))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("perfil de producción");
    }

    @Test
    void exigeAutorizacionCredencialOrigenYRemitenteValidos() {
        var produccion = new MockEnvironment().withProperty("ganadoconecta.cuentas.modo", "produccion")
                .withProperty("ganadoconecta.cuentas.smtp-host", "smtp.example.org")
                .withProperty("ganadoconecta.cuentas.smtp-usuario", "usuario-ensayo")
                .withProperty("ganadoconecta.cuentas.base-publica", "https://app.example.org")
                .withProperty("ganadoconecta.cuentas.remitente", "notificaciones@example.org");
        assertThatThrownBy(() -> correo(produccion)).hasMessageContaining("autorización explícita");
        produccion.withProperty("ganadoconecta.cuentas.correo-externo-activo", "true");
        assertThatThrownBy(() -> correo(produccion)).hasMessageContaining("smtp-clave");
        produccion.withProperty("ganadoconecta.cuentas.smtp-clave", "credencial-sintetica-no-utilizable");
        assertThatThrownBy(() -> correo(produccion.withProperty("ganadoconecta.cuentas.base-publica",
                "https://app.example.org/?privado=1"))).hasMessageContaining("origen HTTPS");
        produccion.withProperty("ganadoconecta.cuentas.base-publica", "https://app.example.org");
        assertThatThrownBy(() -> correo(produccion.withProperty("ganadoconecta.cuentas.remitente-nombre",
                "Sistema\r\nBcc")))
                .hasMessageContaining("remitente inválido");
        produccion.withProperty("ganadoconecta.cuentas.remitente-nombre", "GanadoConecta");
        assertThatThrownBy(() -> correo(produccion.withProperty("ganadoconecta.cuentas.smtp-timeout-lectura",
                "20000"))).hasMessageContaining("Timeout SMTP");
        produccion.withProperty("ganadoconecta.cuentas.smtp-timeout-lectura", "5000");
        var correo = correo(produccion);
        assertThat(correo.disponible()).isTrue();
        assertThat(correo.admiteDestinatario("usuario@example.org")).isTrue();
        assertThat(correo.admiteDestinatario("usuario@example.org, otro@example.org")).isFalse();
    }

    private CorreoCuenta correo(MockEnvironment propiedades) {
        return configuracion.correoCuenta(mock(JdbcTemplate.class), new CriptografiaCuenta("", false),
                Clock.systemUTC(), propiedades);
    }

    private static MockEnvironment local() {
        return new MockEnvironment().withProperty("ganadoconecta.cuentas.modo", "mailpit")
                .withProperty("ganadoconecta.cuentas.smtp-host", "127.0.0.1")
                .withProperty("ganadoconecta.cuentas.base-publica", "https://127.0.0.1:15185")
                .withProperty("ganadoconecta.cuentas.remitente", "notificaciones@example.invalid");
    }
}
