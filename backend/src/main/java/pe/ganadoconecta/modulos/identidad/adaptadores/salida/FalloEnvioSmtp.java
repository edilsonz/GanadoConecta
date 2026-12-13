package pe.ganadoconecta.modulos.identidad.adaptadores.salida;

import java.util.ArrayDeque;
import java.util.Collections;
import java.util.IdentityHashMap;
import javax.net.ssl.SSLException;
import jakarta.mail.AuthenticationFailedException;
import jakarta.mail.MessagingException;
import org.eclipse.angus.mail.smtp.SMTPAddressFailedException;
import org.eclipse.angus.mail.smtp.SMTPSendFailedException;
import org.eclipse.angus.mail.smtp.SMTPSenderFailedException;
import org.springframework.mail.MailAuthenticationException;
import org.springframework.mail.MailException;
import org.springframework.mail.MailSendException;

enum FalloEnvioSmtp {
    TEMPORAL, PERMANENTE, AUTENTICACION, TLS;

    static FalloEnvioSmtp clasificar(Exception error) {
        var pendientes = new ArrayDeque<Throwable>();
        var vistos = Collections.newSetFromMap(new IdentityHashMap<Throwable, Boolean>());
        pendientes.add(error);
        boolean temporal = false;
        boolean rechazoPermanente = false;
        while (!pendientes.isEmpty()) {
            var actual = pendientes.removeFirst();
            if (!vistos.add(actual)) continue;
            if (actual instanceof MailAuthenticationException || actual instanceof AuthenticationFailedException)
                return AUTENTICACION;
            if (actual instanceof SSLException) return TLS;
            int respuesta = codigo(actual);
            rechazoPermanente |= respuesta >= 500 && respuesta < 600;
            temporal |= actual instanceof MailException || actual instanceof MessagingException;
            if (actual.getCause() != null) pendientes.add(actual.getCause());
            if (actual instanceof MessagingException correo && correo.getNextException() != null)
                pendientes.add(correo.getNextException());
            if (actual instanceof MailSendException envio)
                Collections.addAll(pendientes, envio.getMessageExceptions());
        }
        return rechazoPermanente || !temporal ? PERMANENTE : TEMPORAL;
    }

    private static int codigo(Throwable error) {
        return switch (error) {
            case SMTPAddressFailedException e -> e.getReturnCode();
            case SMTPSendFailedException e -> e.getReturnCode();
            case SMTPSenderFailedException e -> e.getReturnCode();
            default -> 0;
        };
    }
}
