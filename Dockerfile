# =============================================================================
# OmniFlow - imagem de produção (Laravel + interface React)
#
# Um só contêiner serve a API (Laravel) e a interface (build do Vite em
# public/build). A mesma imagem roda o worker das filas e o agendador
# (veja docker-compose.yml).
#
#   docker build -t omniflow .
# =============================================================================

# --- 1. Interface (React + Vite) ---------------------------------------------
FROM node:24-alpine AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json \
     components.json eslint.config.js ./
COPY src ./src
COPY public ./public
# Textos dos tutoriais da Central de Suporte (entram no build da interface)
COPY docs/tutoriais ./docs/tutoriais
RUN npm run build

# --- 2. Dependências PHP (Composer) ------------------------------------------
FROM composer:2 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist \
      --no-scripts --no-autoloader --ignore-platform-reqs
COPY . .
RUN composer dump-autoload --no-dev --optimize --no-scripts

# --- 3. Imagem final (PHP 8.5 + Apache) --------------------------------------
FROM php:8.5-apache

ARG OMNIFLOW_VERSION=dev
LABEL org.opencontainers.image.title="OmniFlow" \
      org.opencontainers.image.description="Sistema de atendimento omnichannel com cobrança" \
      org.opencontainers.image.version="${OMNIFLOW_VERSION}" \
      org.opencontainers.image.source="https://github.com/Edton180/omniflow-connect-pay" \
      org.opencontainers.image.vendor="Edton Braz"

COPY --from=mlocati/php-extension-installer:2 /usr/bin/install-php-extensions /usr/local/bin/
# redis 6.4.0 quebra o instalador (phpser); fixado até o instalador corrigir.
RUN install-php-extensions pdo_mysql intl zip gd bcmath exif opcache pcntl redis-6.3.0 soap \
 && a2enmod rewrite headers expires remoteip proxy proxy_http proxy_wstunnel \
 && a2dissite 000-default

COPY docker/apache.conf /etc/apache2/sites-available/omniflow.conf
COPY docker/php.ini /usr/local/etc/php/conf.d/zz-omniflow.ini
COPY docker/entrypoint.sh /usr/local/bin/omniflow-entrypoint
RUN a2ensite omniflow && chmod +x /usr/local/bin/omniflow-entrypoint

WORKDIR /var/www/html
COPY --from=vendor --chown=www-data:www-data /app /var/www/html
COPY --from=frontend --chown=www-data:www-data /app/public/build /var/www/html/public/build

RUN mkdir -p storage/app/public storage/framework/cache/data storage/framework/sessions \
      storage/framework/views storage/logs bootstrap/cache \
 && chown -R www-data:www-data storage bootstrap/cache \
 && php artisan package:discover --ansi

ENV APP_ENV=production \
    LOG_CHANNEL=stderr \
    OMNIFLOW_ROLE=app

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=5 \
  CMD if [ "$OMNIFLOW_ROLE" = "app" ]; then curl -fsS http://127.0.0.1/up >/dev/null; else grep -q artisan /proc/1/cmdline; fi

ENTRYPOINT ["omniflow-entrypoint"]
CMD ["app"]

# Commit do código desta imagem: na atualização o instalador só monta a imagem de novo quando o código
# mudou. Fica no fim para não invalidar o cache das camadas de cima.
ARG OMNIFLOW_COMMIT=
LABEL org.opencontainers.image.revision="${OMNIFLOW_COMMIT}"
