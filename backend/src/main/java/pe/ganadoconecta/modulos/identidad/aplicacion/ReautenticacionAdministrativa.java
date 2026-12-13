package pe.ganadoconecta.modulos.identidad.aplicacion;

import java.time.Duration;
import java.util.HexFormat;
import java.util.UUID;
import static pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta.Tipo.*;

/** Se emite y consume bajo los bloqueos y la transacción del caso de uso protegido. */
public final class ReautenticacionAdministrativa {
    private static final String LIMITE = "reauth-priv";
    private static final Duration VIGENCIA = Duration.ofMinutes(5);
    private final GestionCuenta cuentas;
    private final SecretosCuenta secretos;

    public ReautenticacionAdministrativa(GestionCuenta cuentas, SecretosCuenta secretos) {
        this.cuentas = cuentas;
        this.secretos = secretos;
    }

    public record Autorizacion(String autorizacion) {
        @Override public String toString() { return "Autorizacion[PROTEGIDA]"; }
    }

    public void limitar(UUID actor, String ip) {
        cuentas.limitarIp(LIMITE, ip);
        cuentas.limitarTitular(LIMITE, actor);
    }

    public String propositoCuenta(UUID objetivo, ConsultarAdministracion.Cambio cambio) {
        return "ADMIN:" + cambio.accion() + ":" + objetivo + ":"
                + HexFormat.of().formatHex(secretos.huella(cambio.motivo()));
    }

    public String propositoRetiro(UUID reporte) {
        return "MODERACION:RETIRADO:" + reporte;
    }

    public Autorizacion emitir(UUID actor, UUID sesion, String proposito, String clave) {
        var cuenta = cuentas.cuenta(actor, false);
        if (cuenta.hash() == null) throw new ErrorCuenta(CLAVE_LOCAL_REQUERIDA);
        if (clave == null || clave.length() > 256 || clave.codePointCount(0, clave.length()) > 128) {
            throw new ErrorCuenta(CLAVE_ACTUAL_INCORRECTA);
        }
        try {
            cuentas.comprobarClave(cuenta, clave);
        } catch (ErrorCuenta error) {
            if (error.tipo() != ACCESO) throw error;
            throw new ErrorCuenta(CLAVE_ACTUAL_INCORRECTA);
        }
        return new Autorizacion(cuentas.pruebaReautenticacion(cuenta, sesion, proposito, VIGENCIA));
    }

    public void consumir(UUID actor, UUID sesion, String proposito, String prueba) {
        var cuenta = cuentas.cuenta(actor, false);
        if (cuenta.hash() == null) throw new ErrorCuenta(CLAVE_LOCAL_REQUERIDA);
        try {
            cuentas.consumirReautenticacion(cuenta, sesion, prueba, proposito);
        } catch (ErrorCuenta error) {
            if (error.tipo() != ENLACE && error.tipo() != ACCESO) throw error;
            throw new ErrorCuenta(PRUEBA_ADMIN_REQUERIDA);
        }
    }
}
