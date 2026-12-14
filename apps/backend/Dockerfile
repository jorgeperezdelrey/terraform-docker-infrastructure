FROM node:22-alpine

ENV NODE_ENV=production

WORKDIR /usr/src/app

COPY package*.json ./

RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

COPY --chown=node:node . .

USER node

EXPOSE 3000

CMD ["node", "src/server.js"]

