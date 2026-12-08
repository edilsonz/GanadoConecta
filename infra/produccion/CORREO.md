# Correo transaccional de cuentas

## Elección del proveedor

| Proveedor | Costos y tarjeta | Prueba y requisitos de producción | Operación y privacidad |
| --- | --- | --- | --- |
| **Resend** | Free con 100 mensajes diarios y 3.000 mensuales, sin tarjeta. Pro desde USD 20 al mes por 50.000 mensajes, con excedentes según el plan. | SMTP STARTTLS en 587. El dominio de prueba `resend.dev` restringe destinos. La salida general exige un dominio propio verificado con los registros DNS del panel. | Soporta dominios y claves con alcance de envío, supresión y registro de eventos. Revisar el tratamiento, región y retención de destinatarios y contenido. Deshabilitar seguimiento de clics y aperturas en mensajes de seguridad. [Precios](https://resend.com/pricing) · [Tarjeta y cuenta gratuita](https://www.resend.com/products/transactional-emails) · [SMTP](https://resend.com/docs/send-with-smtp) · [Dominios](https://resend.com/docs/dashboard/domains/introduction) · [DPA](https://resend.com/legal/dpa) |
| **Brevo** | Free con 300 mensajes diarios y sin tarjeta. Starter desde USD 9 al mes, según volumen. | SMTP autenticado en 587. Para producción, verificar el remitente y publicar el código de verificación, DKIM y DMARC solicitados para el dominio. El ensayo gratuito queda sujeto a la activación y límites de la cuenta. | Cola, registro transaccional y listas de bloqueo. Mantener solo destinatario y datos mínimos del mensaje. Verificar gestión de rebotes y condiciones de tratamiento. [Planes](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans) · [SMTP](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP) · [DNS](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC) · [Privacidad](https://www.brevo.com/legal/privacypolicy/) |
| **Amazon SES** | Cobro por uso. Essentials publica USD 0,16 por 1.000 destinatarios en el tramo inicial y puede haber cargos por datos. Los créditos dependen de elegibilidad. El alta nueva puede pedir un medio de pago para verificar la cuenta. | Credenciales SMTP regionales y TLS. El sandbox limita destinatarios a identidades verificadas o al simulador, con 200 mensajes diarios y uno por segundo. Requiere aprobación para salida general y verificación de identidad/dominio. | Cuotas y reputación por región. Configurar rebotes y quejas antes de abrir el piloto. Confirmar elegibilidad del proyecto y tratamiento regional antes de autorizarlo. [Precios](https://aws.amazon.com/ses/pricing/) · [Cuenta y pago](https://aws.amazon.com/resources/create-account/) · [Sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) · [Credenciales SMTP](https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html) · [Privacidad](https://aws.amazon.com/compliance/data-privacy/) |

Se recomienda **Resend** para el volumen inicial por su SMTP estándar, credencial de envío y plan sin tarjeta. Brevo ofrece más volumen diario en el plan gratuito. La entregabilidad se medirá en un buzón controlado con cabeceras de autenticación, spam, rebotes y latencia. Las características comerciales no acreditan la entrega de GanadoConecta. Hasta la aprobación, usar Mailpit y un SMTP de ensayo en loopback. [Planes Resend](https://resend.com/pricing) · [Planes Brevo](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans)

`ganadoconecta.duckdns.org` puede seguir como URL HTTPS de la aplicación. DuckDNS comparte un único TXT con los subdominios y su API no permite administrar independientemente los registros de SPF, DKIM, DMARC y MX de retorno requeridos. Para correo se necesita un dominio delegado con control de zona. Mantener el dominio remitente y el origen web como configuraciones independientes. [Especificación DuckDNS](https://www.duckdns.org/spec.jsp) · [Dominio de envío Resend](https://resend.com/docs/dashboard/domains/introduction) · [DMARC](https://resend.com/docs/dashboard/domains/dmarc)

## Activación posterior a la autorización

1. Elegir un dominio autorizado y un subdominio de envío, por ejemplo `cuentas.example.org`. En Resend añadir ese dominio y copiar los TXT, DKIM y MX de retorno exactos del panel. Publicar DMARC en su nombre independiente y revisar la alineación con el remitente. Confirmar estado verificado y desactivar seguimiento en el subdominio. [Dominios](https://resend.com/docs/dashboard/domains/introduction)
2. Crear una clave con permiso de envío para ese dominio. En el directorio privado `PROD_SECRETS_DIR` guardar la clave SMTP en `smtp-clave.txt` y 32 bytes aleatorios codificados en Base64 en `correo-cifrado.txt`. Aplicar los mismos permisos y propietario que los secretos del backend. Compose los monta con los nombres canónicos `ganadoconecta.cuentas.smtp-clave` y `ganadoconecta.cuentas.clave-cifrado` para configtree. Mantener la clave de cifrado estable entre réplicas y reinicios. Para rotarla, drenar o dejar vencer los pendientes del canal, respaldar de forma cifrada y cambiarla en todas las réplicas conjuntamente. [Configuración SMTP](https://resend.com/docs/send-with-smtp)
3. Completar una copia privada de [el ejemplo de entorno](.env.example). Dejar `CORREO_REAL_DESDE=` vacío durante el piloto. El Compose SMTP expone al backend una red de salida sin publicar puertos adicionales. Permitir DNS y TCP saliente al relay en 587 desde el host, con los controles operativos del despliegue.

   ```dotenv
   CORREO_EXTERNO_ACTIVO=true
   CORREO_SMTP_HOST=smtp.resend.com
   CORREO_SMTP_PORT=587
   CORREO_SMTP_USUARIO=resend
   CORREO_REMITENTE=notificaciones@cuentas.example.org
   CORREO_REMITENTE_NOMBRE=GanadoConecta
   CORREO_REAL_DESDE=
   ```

4. Después de una revisión aislada, aplicar el complemento al **mismo** proyecto Compose, con el nombre y archivo de entorno de ese despliegue. Ejecutar desde `infra/produccion` una vez preparada la imagen del backend y la copia privada.

   ```bash
   docker compose --env-file /srv/ganadoconecta/produccion.env -f compose.yaml -f compose.correo.yaml config --quiet
   docker compose --env-file /srv/ganadoconecta/produccion.env -f compose.yaml -f compose.correo.yaml up -d --no-deps backend
   ```

5. Registrar una cuenta autorizada y verificar que el mensaje llegue, que SPF/DKIM/DMARC pasen, y que el enlace propio no se reescriba. Probar una dirección controlada inválida y consultar el rebote en el panel. Solo después de una aprobación separada fijar `CORREO_REAL_DESDE` en UTC (ISO 8601). La transición se registra una vez y dura 30 días por defecto. La comprobación de conexión SMTP por sí sola no acredita recepción. Desactivar el transporte quitando el complemento en un nuevo arranque. La desactivación no borra ni reinicia una transición ya registrada.

## Propiedades y fallos

| Propiedad bajo `GANADOCONECTA_CUENTAS_` | Valor o regla |
| --- | --- |
| `MODO` / `CORREO_EXTERNO_ACTIVO` | Por defecto `desactivado` / `false`. `mailpit` únicamente con ambos extremos en loopback, sin relay y fuera de `prod`. `produccion` requiere `true`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USUARIO`, `SMTP_CLAVE` | En producción se exige nombre DNS y autenticación. Puerto STARTTLS 587 por defecto. Validación del certificado y nombre del servidor con el almacén del JDK. La clave se inyecta con configtree o un secreto externo. |
| `SMTP_TIMEOUT_CONEXION`, `SMTP_TIMEOUT_LECTURA`, `SMTP_TIMEOUT_ESCRITURA` | 2000, 3000 y 3000 ms por defecto, cada uno configurable de 1 a 15000 ms. |
| `REMITENTE`, `REMITENTE_NOMBRE`, `BASE_PUBLICA` | Dirección simple autorizada, nombre `GanadoConecta` por defecto, y origen HTTPS sin ruta, credenciales, consulta ni fragmento. |
| `CLAVE_CIFRADO`, `MAILPIT_DESTINATARIOS` | Secreto externo de 32 bytes Base64. La lista privada se lee solo en Mailpit local, que también admite `.invalid`. El perfil externo rechaza esa lista. |
| `CORREO_REAL_DESDE`, `TRANSICION` | Inicio en UTC vacío por defecto y duración por defecto `PT720H`. Nunca se obtiene la fecha automáticamente del arranque. |

HTTP 202 indica una solicitud aceptada. El acuse SMTP indica que el relay aceptó el mensaje. La entrega se verifica en el buzón y en los eventos del proveedor. Ante fallo temporal, la cola conserva el mismo enlace y reintenta hasta seis veces con esperas de 15, 30, 60, 120 y 240 segundos, sujetas a la vigencia. También verifica el estado del enlace justo antes de enviar. Las fallas de autenticación y TLS pausan el despachador por al menos 60 segundos. Un rechazo permanente cierra el pendiente. Si el proveedor acepta el mensaje y se pierde el acuse, cabe una copia del mismo enlace de un solo uso. Revisar los eventos SMTP por canal y los pendientes agregados. Los logs de la aplicación no contienen cuerpo, direcciones ni credenciales.

## Piloto real con Resend

El relay `smtp.resend.com:587` negoció STARTTLS con validación del certificado y del nombre. La autenticación devolvió `235` y la prueba inicial recibió `250` e identificador de mensaje al usar `onboarding@resend.dev` y el destinatario de la cuenta Resend. La prueba operó desde PostgreSQL aislado mediante el adaptador de SPEC-13. La credencial y el destinatario se cargaron con DPAPI del usuario de Windows. El arnés mantuvo la cuenta de GanadoConecta con una dirección sintética y aplicó la dirección autorizada únicamente al preparar el sobre SMTP. El envío general y la transición permanecen desactivados. [SMTP de Resend](https://resend.com/docs/send-with-smtp) · [Restricción del dominio de pruebas](https://resend.com/docs/api-reference/errors)

Resend aceptó **cinco mensajes en total**. Tras el mensaje inicial, Chrome HTTPS completó el registro, la verificación, el acceso, la recuperación y el acceso con la nueva contraseña. El servicio produjo los cuatro avisos esperados de verificación, bienvenida, recuperación y contraseña cambiada, todos con acuse `250`. Chrome abrió en el entorno aislado los mismos enlaces que contenía el correo aceptado, pasados en memoria desde el arnés. El 8 de diciembre de 2026, el responsable confirmó que los cinco mensajes llegaron a su bandeja de entrada.

El piloto temporal se cerró con la cola vacía. La revisión habitual conserva Mailpit. En la Etapa 7 quedan el dominio remitente autorizado, SPF, DKIM, DMARC, la verificación del dominio en Resend, el origen HTTPS definitivo, los secretos de producción y las autorizaciones separadas del correo externo y de la transición. `onboarding@resend.dev` se utilizó exclusivamente en el piloto.
