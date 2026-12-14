FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js ./
COPY client ./client
COPY public ./public
USER node
EXPOSE 9000
HEALTHCHECK CMD wget -qO- "http://127.0.0.1:${PORT:-9000}/healthz" || exit 1
CMD ["node", "server.js"]
