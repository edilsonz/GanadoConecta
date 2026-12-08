package pe.ganadoconecta.modulos.identidad.aplicacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.CriptografiaCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.IdentidadesGoogle.Intencion;
import pe.ganadoconecta.modulos.identidad.aplicacion.IdentidadesGoogle.Intento;

class AutenticacionGoogleTest {
    private final IdentidadesGoogle identidades = mock(IdentidadesGoogle.class);
    private final CuentasIdentidad cuentas = mock(CuentasIdentidad.class);
    private final GestionCuenta gestion = mock(GestionCuenta.class);
    private final VerificarGoogle verificador = mock(VerificarGoogle.class);
    private final IniciarSesion iniciar = mock(IniciarSesion.class);
    private final RepositorioSesiones sesiones = mock(RepositorioSesiones.class);
    private final CriptografiaCuenta secretos = new CriptografiaCuenta("", false);
    private final Instant ahora = Instant.parse("2026-12-06T10:00:00Z");
    private final AutenticacionGoogle auth = new AutenticacionGoogle(identidades, cuentas, gestion, secretos,
            verificador, iniciar, sesiones, Clock.fixed(ahora, ZoneOffset.UTC));
    private final UUID id = UUID.randomUUID();
    private final UUID usuario = UUID.randomUUID();
    private final UUID sesion = UUID.randomUUID();

    @BeforeEach
    void preparar() {
        when(verificador.clientId()).thenReturn("id-de-prueba");
        when(cuentas.transaccion(any())).thenAnswer(invocacion -> invocacion.<Supplier<?>>getArgument(0).get());
    }

    @Test
    void rechazaNonceAjenoAntesDeConsumirYRechazaIntentoConsumido() {
        intento(Intencion.ACCESO, null, null, null);
        google("nonce-ajeno");
        assertThatThrownBy(() -> confirmar(null, null)).isInstanceOf(ErrorCuenta.class);
        verify(identidades, never()).consumir(any(), any());

        google("nonce-esperado");
        when(identidades.consumir(id, ahora)).thenReturn(false);
        assertThatThrownBy(() -> confirmar(null, null)).isInstanceOf(ErrorCuenta.class);
        verify(identidades, never()).usuario(any());
    }

    @Test
    void correoPresentadoNoAutenticaSiElSubjectCareceDeVinculo() {
        intento(Intencion.ACCESO, null, null, null);
        google("nonce-esperado");
        when(identidades.consumir(id, ahora)).thenReturn(true);
        when(identidades.usuario("subject-estable")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> confirmar(null, null)).isInstanceOf(ErrorCuenta.class);
        verify(cuentas, never()).porCorreo(any(), anyBoolean());
        verify(iniciar, never()).emitir(any(), any(), any());
    }

    @Test
    void vinculaSoloAlTitularConSesionYVersionDeSeguridadVigentes() {
        intento(Intencion.VINCULAR, usuario, sesion, 3L);
        google("nonce-esperado");
        when(identidades.consumir(id, ahora)).thenReturn(true);
        var cuenta = new CuentasIdentidad.Cuenta(usuario, "titular@example.invalid", "hash-de-prueba",
                true, true, false, 3L, null, null, null);
        when(gestion.cuenta(usuario, true)).thenReturn(cuenta);
        when(sesiones.estaVigente(sesion, usuario, ahora)).thenReturn(false, true);
        assertThatThrownBy(() -> confirmar(usuario, sesion)).isInstanceOf(ErrorCuenta.class);
        verify(identidades, never()).vincular(any(), any(), any());
        confirmar(usuario, sesion);
        verify(identidades).vincular(usuario, "subject-estable", ahora);
    }

    @Test
    void reautenticacionExigeAuthTimeRecienteYAsociaLaPruebaAlProposito() {
        intento(Intencion.REAUTENTICAR, usuario, sesion, 3L, "CLAVE");
        when(identidades.consumir(id, ahora)).thenReturn(true);
        when(identidades.usuario("subject-estable")).thenReturn(Optional.of(usuario));
        var cuenta = new CuentasIdentidad.Cuenta(usuario, "titular@example.invalid", null,
                true, true, false, 3L, null, null, null);
        when(gestion.cuenta(usuario, true)).thenReturn(cuenta);
        when(sesiones.estaVigente(sesion, usuario, ahora)).thenReturn(true);
        var politica = mock(GestionCuenta.Politica.class);
        when(gestion.politica()).thenReturn(politica);
        when(politica.reautenticacion()).thenReturn(Duration.ofMinutes(5));

        google("nonce-esperado", null);
        assertThatThrownBy(() -> confirmar(usuario, sesion)).isInstanceOfSatisfying(ErrorCuenta.class,
                error -> assertThat(error.tipo()).isEqualTo(ErrorCuenta.Tipo.GOOGLE_TIEMPO_AUSENTE));
        google("nonce-esperado", ahora.minusSeconds(301));
        assertThatThrownBy(() -> confirmar(usuario, sesion)).isInstanceOfSatisfying(ErrorCuenta.class,
                error -> assertThat(error.tipo()).isEqualTo(ErrorCuenta.Tipo.GOOGLE_TIEMPO_ANTIGUO));
        verify(gestion, never()).pruebaReautenticacion(any(), any(), any());

        google("nonce-esperado", ahora.minusSeconds(30));
        confirmar(usuario, sesion);
        verify(gestion).pruebaReautenticacion(cuenta, sesion, "CLAVE");
    }

    @Test
    void impideDesvincularSiGoogleEsElUnicoMetodo() {
        when(gestion.cuenta(usuario, true)).thenReturn(new CuentasIdentidad.Cuenta(usuario,
                "titular@example.invalid", null, true, true, false, 3L, null, null, null));
        assertThatThrownBy(() -> auth.desvincular(usuario, "prueba", "127.0.0.1")).isInstanceOf(ErrorCuenta.class);
        verify(identidades, never()).desvincular(any());
    }

    private void intento(Intencion intencion, UUID actor, UUID sesion, Long version) {
        intento(intencion, actor, sesion, version, null);
    }

    private void intento(Intencion intencion, UUID actor, UUID sesion, Long version, String proposito) {
        when(identidades.intento(id)).thenReturn(Optional.of(new Intento(id, intencion,
                secretos.huella("nonce-esperado"), secretos.huella("navegador"), actor, sesion,
                version, proposito, ahora.minusSeconds(10), ahora.plusSeconds(60))));
    }

    private void google(String nonce) {
        google(nonce, null);
    }

    private void google(String nonce, Instant autenticado) {
        when(verificador.verificar("credencial-de-prueba")).thenReturn(new VerificarGoogle.Identidad(
                "subject-estable", "titular@example.invalid", true, false, nonce, ahora, autenticado, autenticado != null));
    }

    private void confirmar(UUID actor, UUID sesion) {
        auth.confirmar(id, "navegador", "credencial-de-prueba", actor, sesion, "127.0.0.1");
    }
}
