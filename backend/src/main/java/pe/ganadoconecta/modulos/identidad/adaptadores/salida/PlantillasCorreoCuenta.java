package pe.ganadoconecta.modulos.identidad.adaptadores.salida;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.springframework.web.util.HtmlUtils;
import pe.ganadoconecta.modulos.identidad.aplicacion.CorreoCuenta.Plantilla;

final class PlantillasCorreoCuenta {
    private static final DateTimeFormatter HORA_LIMA = DateTimeFormatter
            .ofPattern("d 'de' MMMM 'de' uuuu, HH:mm", Locale.forLanguageTag("es-PE"))
            .withZone(ZoneId.of("America/Lima"));

    static Correo renderizar(Plantilla plantilla, String base, String token, Instant venceEn) {
        var contenido = contenido(plantilla);
        String url = contenido.ruta() == null ? null : base + "#" + contenido.ruta() + "?token=" + token;
        String vigencia = url == null ? "" : "Vence el " + HORA_LIMA.format(venceEn) + " (hora de Lima).";
        String texto = String.join("\n\n", "GanadoConecta", contenido.titulo(), contenido.descripcion(),
                url == null ? contenido.aviso() : contenido.accion() + "\n" + url + "\n" + vigencia + "\n\n" + contenido.aviso(),
                "Tu ganadería, siempre conectada.");
        String accion = url == null ? "" : """
                <table role="presentation" cellpadding="0" cellspacing="0"><tr>
                  <td bgcolor="#166534" style="border-radius:9px">
                    <a href="%s" style="display:inline-block;padding:14px 22px;color:#ffffff;font-weight:bold;text-decoration:none">%s</a>
                  </td>
                </tr></table>
                <p style="margin:16px 0;color:#465a50;font-size:14px">%s</p>
                """.formatted(escapar(url), escapar(contenido.accion()), escapar(vigencia));
        String html = """
                <!doctype html>
                <html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
                <body style="margin:0;background:#f4f7f5;font-family:Arial,sans-serif;color:#123d2b">
                  <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" bgcolor="#f4f7f5">
                    <tr><td align="center" style="padding:24px 12px">
                      <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="max-width:600px">
                        <tr><td bgcolor="#123d2b" style="padding:18px 24px;border-radius:14px 14px 0 0">
                          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
                            <td><img src="cid:logo-ganadoconecta" width="44" height="44" alt=""
                              style="display:block;background:#ffffff;border-radius:8px"></td>
                            <td style="padding-left:12px;color:#ffffff;font-size:20px;font-weight:bold">GanadoConecta</td>
                          </tr></table>
                        </td></tr>
                        <tr><td bgcolor="#ffffff" style="padding:24px;line-height:1.6">
                          <h1 style="margin:0 0 12px;font-size:25px;line-height:1.2">%s</h1>
                          <p style="margin:0 0 20px">%s</p>
                          %s
                          <p style="margin:16px 0 0;padding:12px;background:#f4f7f5;border-radius:8px;font-size:14px">%s</p>
                        </td></tr>
                        <tr><td bgcolor="#e5efe9" style="padding:18px 24px;border-radius:0 0 14px 14px;font-size:13px">
                          GanadoConecta · Tu ganadería, siempre conectada.
                        </td></tr>
                      </table>
                    </td></tr>
                  </table>
                </body></html>
                """.formatted(escapar(contenido.titulo()), escapar(contenido.descripcion()), accion, escapar(contenido.aviso()));
        return new Correo(contenido.titulo(), texto, html);
    }

    private static Contenido contenido(Plantilla plantilla) {
        return switch (plantilla) {
            case PRUEBA_SMTP -> new Contenido("Prueba de correo de GanadoConecta",
                    "Este mensaje confirma que el piloto de correo transaccional pudo enviar una notificación.",
                    null, null, "No se requiere ninguna acción.");
            case VERIFICACION -> new Contenido("Verifica tu correo", "Confirma que esta dirección te pertenece para activar el acceso a tu cuenta.",
                    "verificar-correo", "Verificar mi correo", "Si no creaste esta cuenta, ignora el mensaje. No compartas el enlace.");
            case BIENVENIDA -> new Contenido("Bienvenido a GanadoConecta", "Tu correo está verificado. Inicia sesión para crear tu primera ganadería o aceptar una invitación familiar.",
                    null, null, "Usa tu método habitual de acceso y mantén tus credenciales en privado.");
            case RECUPERACION -> new Contenido("Recupera tu contraseña", "Elige una contraseña nueva. Al confirmar, se cerrarán todas las sesiones de tu cuenta.",
                    "nueva-contrasena", "Restablecer contraseña", "Si no solicitaste el cambio, ignora este mensaje. El enlace es personal y de un solo uso.");
            case AUTORIZAR_CLAVE_INICIAL -> new Contenido("Autoriza tu primera contraseña",
                    "Abre el enlace en el navegador y perfil donde solicitaste el cambio. Al guardar, se cerrarán todas las sesiones.",
                    "clave-inicial-correo", "Configurar contraseña", "El enlace es personal y de un solo uso. Si no lo solicitaste, ignóralo.");
            case CONTRASENA_CAMBIADA -> new Contenido("Tu contraseña cambió", "Cerramos todas las sesiones anteriores. Entra de nuevo con tu contraseña actual.",
                    null, null, "Si no hiciste este cambio, usa el flujo de recuperación en GanadoConecta.");
            case CORREO_ANTERIOR -> new Contenido("Autoriza el cambio de correo", "Confirma desde tu correo actual. La dirección anterior seguirá vigente hasta recibir ambas confirmaciones.",
                    "confirmar-correo-anterior", "Autorizar cambio de correo", "Si no solicitaste el cambio, no lo confirmes.");
            case CORREO_NUEVO -> new Contenido("Confirma tu nueva dirección", "Confirma que controlas esta dirección. La cuenta se actualizará cuando se hayan autorizado ambos correos.",
                    "confirmar-correo-nuevo", "Confirmar nueva dirección", "Si no reconoces esta solicitud, ignora el mensaje.");
            case CORREO_CAMBIADO -> new Contenido("Tu dirección de correo cambió", "Las dos direcciones confirmaron el cambio y se cerraron las sesiones anteriores. Usa la nueva dirección para entrar.",
                    null, null, "Si no hiciste este cambio, revisa el acceso a tu cuenta desde GanadoConecta.");
        };
    }

    private static String escapar(String texto) { return HtmlUtils.htmlEscape(texto); }

    private record Contenido(String titulo, String descripcion, String ruta, String accion, String aviso) {}
    record Correo(String asunto, String texto, String html) {}
}
