FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data

RUN mkdir -p /data && chown node:node /data && chmod 0700 /data
COPY --chown=node:node index.html server.mjs ./

USER node
EXPOSE 3000
CMD ["node", "server.mjs"]
