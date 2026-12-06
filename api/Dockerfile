FROM node:25-alpine
WORKDIR /app

# su-exec lets the entrypoint drop from root to the unprivileged "node" user.
RUN apk add --no-cache su-exec

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY *.js ./
COPY --chmod=0755 docker-entrypoint.sh /usr/local/bin/

ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
EXPOSE 3000
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.js"]
