package pe.ganadoconecta.modulos.identidad.adaptadores.salida;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import jakarta.mail.internet.AddressException;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Scheduled;
import pe.ganadoconecta.modulos.identidad.aplicacion.CorreoCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta;

import static pe.ganadoconecta.modulos.identidad.adaptadores.salida.CuentasIdentidadPostgres.fecha;

public final class CorreoIdentidadPostgres implements CorreoCuenta {
    private static final Logger LOG = LoggerFactory.getLogger(CorreoIdentidadPostgres.class);
    private static final int MAXIMO_INTENTOS = 6;
    private static final int RESERVA_SEGUNDOS = 180;
    private final JdbcTemplate jdbc;
    private final CriptografiaCuenta criptografia;
    private final JavaMailSender smtp;
    private final Clock reloj;
    private final String base;
    private final String remitente;
    private final String nombreRemitente;
    private final boolean laboratorio;
    private final String canal;
    private final Set<String> destinatarios;
    private Instant pausaSmtpHasta = Instant.EPOCH;

    public CorreoIdentidadPostgres(JdbcTemplate jdbc, CriptografiaCuenta criptografia, JavaMailSender smtp,
            Clock reloj, String base, String remitente, String nombreRemitente,
            boolean laboratorio, Set<String> destinatarios) {
        this.jdbc = jdbc;
        this.criptografia = criptografia;
        this.smtp = smtp;
        this.reloj = reloj;
        this.base = base.endsWith("/") ? base : base + "/";
        if (!direccionSimple(remitente)) throw new IllegalArgumentException("Dirección del remitente inválida");
        this.remitente = remitente;
        this.nombreRemitente = nombreRemitente;
        this.laboratorio = laboratorio;
        this.canal = laboratorio ? "mailpit" : "produccion";
        this.destinatarios = Set.copyOf(destinatarios);
    }

    @Override public boolean disponible() { return true; }

    @Override public boolean admiteDestinatario(String direccion) {
        return direccionSimple(direccion)
                && (!laboratorio || direccion.endsWith(".invalid") || destinatarios.contains(direccion));
    }

    private static boolean direccionSimple(String direccion) {
        if (direccion == null || direccion.chars().anyMatch(Character::isISOControl)) return false;
        try {
            var correo = new InternetAddress(direccion, true);
            correo.validate();
            return !correo.isGroup() && correo.getPersonal() == null && direccion.equals(correo.getAddress());
        } catch (AddressException e) {
            return false;
        }
    }

    public void comprobarConexion() {
        try {
            ((org.springframework.mail.javamail.JavaMailSenderImpl) smtp).testConnection();
        } catch (jakarta.mail.MessagingException e) {
            throw new IllegalStateException("El servicio SMTP no está disponible para activar la transición");
        }
    }

    @Override public void encolar(Plantilla plantilla, String destinatario, String token, UUID prueba, Instant vence) {
        if (!admiteDestinatario(destinatario)) throw new ErrorCuenta(ErrorCuenta.Tipo.CORREO_ENTORNO);
        UUID id = UUID.randomUUID();
        String mensaje = destinatario + "\n" + (token == null ? "" : token);
        jdbc.update("""
                INSERT INTO identidad.correo_pendiente_entrega
                    (id, prueba_id, plantilla, canal, cifrado, vence_en, siguiente_en)
                VALUES (?,?,?,?,?,?,?)
                """, id, prueba, plantilla.name(), canal, criptografia.cifrar(id, mensaje.getBytes(StandardCharsets.UTF_8)),
                fecha(vence), fecha(reloj.instant()));
    }

    @Scheduled(fixedDelay = 3000)
    public void despachar() {
        try {
            Instant ahora = reloj.instant();
            jdbc.update("""
                    DELETE FROM identidad.correo_pendiente_entrega c WHERE c.canal=? AND (c.vence_en<=?
                       OR (c.intentos>=? AND c.siguiente_en<=?)
                       OR EXISTS (SELECT 1 FROM identidad.prueba_cuenta p WHERE p.id=c.prueba_id
                                  AND (p.revocado_en IS NOT NULL OR p.consumido_en IS NOT NULL OR p.vence_en<=?)))
                    """, canal, fecha(ahora), MAXIMO_INTENTOS, fecha(ahora), fecha(ahora));
            for (int enviados = 0; enviados < 4 && !reloj.instant().isBefore(pausaSmtpHasta); enviados++) {
                var mensajes = reservar(reloj.instant());
                if (mensajes.isEmpty()) break;
                entregar(mensajes.getFirst());
            }
        } catch (RuntimeException e) {
            LOG.warn("No se pudo procesar la cola de correo de cuentas.");
        }
    }

    private List<Mensaje> reservar(Instant ahora) {
        return jdbc.query("""
                UPDATE identidad.correo_pendiente_entrega
                SET intentos=intentos+1, siguiente_en=?
                WHERE id = (SELECT id FROM identidad.correo_pendiente_entrega
                    WHERE canal=? AND intentos<? AND siguiente_en<=? AND vence_en>? ORDER BY siguiente_en,id
                    LIMIT 1 FOR UPDATE SKIP LOCKED)
                RETURNING id, plantilla, cifrado, intentos, vence_en
                """, (r,n) -> new Mensaje(r.getObject(1, UUID.class), Plantilla.valueOf(r.getString(2)),
                        r.getBytes(3), r.getInt(4), r.getObject(5, java.time.OffsetDateTime.class).toInstant()),
                fecha(ahora.plusSeconds(RESERVA_SEGUNDOS)), canal, MAXIMO_INTENTOS, fecha(ahora), fecha(ahora));
    }

    private void entregar(Mensaje mensaje) {
        try {
            String[] datos = new String(criptografia.descifrar(mensaje.id(), mensaje.cifrado()),
                    StandardCharsets.UTF_8).split("\n", 2);
            if (!admiteDestinatario(datos[0])) throw new IllegalStateException("Destinatario de laboratorio");
            var correo = PlantillasCorreoCuenta.renderizar(mensaje.plantilla(), base, datos[1], mensaje.venceEn());
            MimeMessage mime = smtp.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mime, true, StandardCharsets.UTF_8.name());
            helper.setValidateAddresses(true);
            helper.setFrom(remitente, nombreRemitente);
            helper.setTo(datos[0]);
            helper.setSubject(correo.asunto());
            helper.setText(correo.texto(), correo.html());
            helper.addInline("logo-ganadoconecta", new ClassPathResource("marca/ganadoconecta-192.png"), "image/png");
            Instant ahora = reloj.instant();
            if (!Boolean.TRUE.equals(jdbc.queryForObject("""
                    SELECT EXISTS (SELECT 1 FROM identidad.correo_pendiente_entrega c
                        LEFT JOIN identidad.prueba_cuenta p ON p.id=c.prueba_id
                        WHERE c.id=? AND c.intentos=? AND c.vence_en>?
                        AND (c.prueba_id IS NULL OR
                            (p.vence_en>? AND p.consumido_en IS NULL AND p.revocado_en IS NULL)))
                    """, Boolean.class, mensaje.id(), mensaje.intentos(), fecha(ahora), fecha(ahora)))) {
                retirar(mensaje);
                return;
            }
            smtp.send(mime);
        } catch (DataAccessException e) {
            throw e;
        } catch (Exception e) {
            registrarFallo(mensaje, FalloEnvioSmtp.clasificar(e));
            return;
        }
        retirar(mensaje);
    }

    private void registrarFallo(Mensaje mensaje, FalloEnvioSmtp fallo) {
        Instant ahora = reloj.instant();
        if (fallo == FalloEnvioSmtp.AUTENTICACION || fallo == FalloEnvioSmtp.TLS)
            pausaSmtpHasta = ahora.plusSeconds(60);
        long espera = 15L << Math.min(5, mensaje.intentos() - 1);
        Instant siguiente = ahora.plusSeconds(espera);
        if (siguiente.isBefore(pausaSmtpHasta)) siguiente = pausaSmtpHasta;
        boolean reintentar = fallo != FalloEnvioSmtp.PERMANENTE && mensaje.intentos() < MAXIMO_INTENTOS
                && siguiente.isBefore(mensaje.venceEn());
        if (reintentar) {
            jdbc.update("""
                    UPDATE identidad.correo_pendiente_entrega SET siguiente_en=? WHERE id=? AND intentos=?
                    """, fecha(siguiente), mensaje.id(), mensaje.intentos());
        } else {
            retirar(mensaje);
        }
        LOG.warn("Notificación SMTP de cuentas. Categoría {}, reintento {}.", fallo, reintentar);
    }

    private void retirar(Mensaje mensaje) {
        jdbc.update("DELETE FROM identidad.correo_pendiente_entrega WHERE id=? AND intentos=?",
                mensaje.id(), mensaje.intentos());
    }

    private record Mensaje(UUID id, Plantilla plantilla, byte[] cifrado, int intentos, Instant venceEn) { }
}
