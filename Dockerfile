FROM node:26-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
RUN mkdir data && chown node:node data
USER node
ENV DATA_DIR=/app/data
CMD ["node", "src/index.ts"]
