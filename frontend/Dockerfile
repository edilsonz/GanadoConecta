FROM --platform=$BUILDPLATFORM node:22.19.0-bookworm-slim AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN npm run build

FROM nginx:1.30-alpine@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3 AS runtime
RUN apk upgrade --no-cache
COPY --from=build /build/dist/ /usr/share/nginx/html/
