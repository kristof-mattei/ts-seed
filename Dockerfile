FROM node:26.15.1-alpine3.24@sha256:dd6f241b9c59c6b93629e3b597f4581a834bce342b9834a68cd6cb264abe113f AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN npm uninstall --global corepack && npm install --global corepack

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml vite.config.ts tsconfig.json ./

# install the corepack our package requires
RUN corepack install

FROM base AS prod-deps
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --prod --frozen-lockfile

FROM base AS build
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY ./src ./src
RUN pnpm run build

FROM base AS rootfs
# `apk` writes the package database, which the SBOM scanner reads to identify the shared libraries that `node` links to
RUN apk add --no-cache --initdb --root /rootfs --keys-dir /etc/apk/keys --repositories-file /etc/apk/repositories alpine-release libatomic libstdc++

FROM scratch

COPY <<EOF /etc/passwd
appuser:x:900:900:appuser:/home/appuser:/bin/false
EOF

COPY <<EOF /etc/group
appgroup:x:900:appuser
EOF

COPY --from=rootfs /rootfs/ /
COPY --from=base /usr/local/bin/node /usr/local/bin/node

# `"type": "module"` makes `node` load `dist` as ES modules
COPY package.json /app/package.json
COPY --from=prod-deps /app/node_modules /app/node_modules
COPY --from=build /app/dist /app/dist

USER appuser

EXPOSE 5000

WORKDIR /app

ENTRYPOINT ["/usr/local/bin/node", "--require", "source-map-support/register", "./dist/index.js"]
