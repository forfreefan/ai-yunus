FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json server.js ./
COPY lib ./lib
COPY public ./public
ENV NODE_ENV=production
EXPOSE 4173
CMD ["node", "server.js"]
