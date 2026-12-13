# Solo recuperación aislada y comparación histórica. Fuera del Compose principal.
FROM golang:1.26.11-alpine@sha256:ecb67f987aa1a57794c91d19ade7ae0209f2f0f5496aaef9e6ae85ddf92d02ab AS gosu
# Fuente oficial de gosu 1.20 y verificación de módulos con la base de sumas de Go.
RUN GOTOOLCHAIN=local CGO_ENABLED=0 go install -trimpath github.com/tianon/gosu@29b939aa5bd4dc588af765b8248f6e39150d2565

FROM postgres:17.12-trixie@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && rm -f /etc/ssl/private/ssl-cert-snakeoil.key /etc/ssl/certs/ssl-cert-snakeoil.pem
COPY --from=gosu /go/bin/gosu /usr/local/bin/gosu
RUN gosu nobody true
