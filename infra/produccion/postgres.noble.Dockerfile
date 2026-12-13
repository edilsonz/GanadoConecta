FROM postgres:17.12-trixie@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9 AS entrada
FROM golang:1.26.11-alpine@sha256:ecb67f987aa1a57794c91d19ade7ae0209f2f0f5496aaef9e6ae85ddf92d02ab AS gosu
RUN GOTOOLCHAIN=local CGO_ENABLED=0 go install -trimpath github.com/tianon/gosu@29b939aa5bd4dc588af765b8248f6e39150d2565

FROM ubuntu:24.04@sha256:168a88cc61bdd95c8f871e3903d4e0a525e340c2b28a70dadd6d1503ecc7c391 AS runtime
ARG PG_VERSION=17.12-1.pgdg24.04+1
ENV PG_MAJOR=17 PGDATA=/var/lib/postgresql/data LANG=en_US.utf8
ENV PATH=$PATH:/usr/lib/postgresql/17/bin
RUN set -eux; \
    export DEBIAN_FRONTEND=noninteractive; \
    apt-get update; \
    apt-get upgrade -y --no-install-recommends; \
    apt-get install -y --no-install-recommends ca-certificates curl locales; \
    mkdir -p /usr/share/postgresql-common/pgdg /docker-entrypoint-initdb.d; \
    clave=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc; \
    curl --fail --silent --show-error --location https://www.postgresql.org/media/keys/ACCC4CF8.asc --output "$clave"; \
    echo "0144068502a1eddd2a0280ede10ef607d1ec592ce819940991203941564e8e76  $clave" | sha256sum -c -; \
    echo "deb [signed-by=$clave] https://apt.postgresql.org/pub/repos/apt noble-pgdg main" > /etc/apt/sources.list.d/pgdg.list; \
    apt-get update; \
    printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d; \
    chmod 0755 /usr/sbin/policy-rc.d; \
    apt-get install -y --no-install-recommends postgresql-common; \
    sed -i 's/^#create_main_cluster = true/create_main_cluster = false/' /etc/postgresql-common/createcluster.conf; \
    grep -qx 'create_main_cluster = false' /etc/postgresql-common/createcluster.conf; \
    apt-get install -y --no-install-recommends "postgresql-17=$PG_VERSION" "postgresql-client-17=$PG_VERSION"; \
    test ! -e /var/lib/postgresql/17/main/PG_VERSION; \
    dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libxml2)" ge '2.9.14+dfsg-1.3ubuntu3.8'; \
    localedef -i en_US -f UTF-8 en_US.UTF-8; \
    install -d -m 0700 -o postgres -g postgres "$PGDATA"; \
    install -d -m 3775 -o postgres -g postgres /var/run/postgresql; \
    apt-get purge -y --auto-remove curl; \
    rm -rf /var/lib/apt/lists/* /usr/sbin/policy-rc.d \
        /etc/ssl/private/ssl-cert-snakeoil.key /etc/ssl/certs/ssl-cert-snakeoil.pem
COPY --from=entrada /usr/local/bin/docker-entrypoint.sh /usr/local/bin/
COPY --from=gosu /go/bin/gosu /usr/local/bin/gosu
RUN gosu nobody true && postgres --version && pg_dump --version
VOLUME ["/var/lib/postgresql/data"]
EXPOSE 5432
STOPSIGNAL SIGINT
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["postgres"]
