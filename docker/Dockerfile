# syntax=docker/dockerfile:1

# BASE #
FROM node:26-alpine AS base

WORKDIR /app
ARG TARGETPLATFORM
ENV DASHDOT_IMAGE=base
ENV DASHDOT_RUNNING_IN_DOCKER=true

RUN \
  /bin/echo ">> installing dependencies" &&\
  apk update &&\
  apk --no-cache add \
    lsblk \
    mdadm \
    dmidecode \
    coreutils \
    util-linux \
    lm-sensors \
    speedtest-cli &&\
  if [ "$TARGETPLATFORM" = "linux/amd64" ] || [ "$(uname -m)" = "x86_64" ]; \
    then \
      /bin/echo ">> installing dependencies (amd64)" &&\
      wget -qO- https://install.speedtest.net/app/cli/ookla-speedtest-1.1.1-linux-x86_64.tgz \
        | tar xmoz -C /usr/bin speedtest; \
  elif [ "$TARGETPLATFORM" = "linux/arm64" ] || [ "$(uname -m)" = "aarch64" ]; \
    then \
      /bin/echo ">> installing dependencies (arm64)" &&\
      wget -qO- https://install.speedtest.net/app/cli/ookla-speedtest-1.1.1-linux-aarch64.tgz \
        | tar xmoz -C /usr/bin speedtest &&\
      apk --no-cache add raspberrypi; \
  elif [ "$TARGETPLATFORM" = "linux/arm/v7" ]; \
    then \
      /bin/echo ">> installing dependencies (arm/v7)" &&\
      wget -qO- https://install.speedtest.net/app/cli/ookla-speedtest-1.1.1-linux-armhf.tgz \
        | tar xmoz -C /usr/bin speedtest &&\
      apk --no-cache add raspberrypi; \
  else /bin/echo "Unsupported platform"; exit 1; \
  fi

# YARN #
# Only for the stages that install the dependencies and build Dashdot. The prod
# image runs the bundles with node directly and does not need yarn.
FROM base AS yarn

# The node images no longer ship yarn since Node 26. Yarn 1 only hands over to
# the yarn release in .yarn/releases (yarnPath in .yarnrc.yml)
RUN npm install --global yarn@1.22.22 && npm cache clean --force

# DEV #
FROM yarn AS dev

EXPOSE 3001
EXPOSE 3000

RUN \
  /bin/echo -e ">> installing dependencies (dev)" &&\
  apk --no-cache add \
    make \
    clang \
    build-base

# Only the files yarn needs first, so the dependencies are only installed again
# when they change
COPY --parents \
  package.json yarn.lock .yarnrc.yml .yarn/releases \
  apps/*/package.json packages/*/package.json \
  ./

RUN yarn --immutable

# The sources are kept up to date by the watch rules in docker-compose.dev.yml
COPY . ./

CMD ["yarn", "run", "dev"]

# BUILD #
FROM yarn AS build

ARG BUILDHASH
ARG VERSION

ENV NODE_ENV=production

RUN \
  /bin/echo -e ">> installing dependencies (build)" &&\
  apk --no-cache add \
    git \
    make \
    clang \
    build-base &&\
  git config --global --add safe.directory /app &&\
  /bin/echo -e "{\"version\":\"$VERSION\",\"buildhash\":\"$BUILDHASH\"}" > /app/version.json

COPY . ./

RUN \
  yarn --immutable &&\
  yarn build:prod

# PROD #
FROM base AS prod

ENV NODE_ENV=production

EXPOSE 3001

COPY --from=build /app/version.json .
COPY --from=build /app/apps/server/dist server/dist
COPY --from=build /app/apps/view/dist view/dist
COPY --from=build /app/apps/cli/dist cli/dist
COPY --chmod=755 docker/cli /usr/local/bin/cli
# Still accepts the `yarn cli ...` of earlier versions
COPY --chmod=755 docker/yarn /usr/local/bin/yarn

CMD ["node", "server/dist/index.cjs"]