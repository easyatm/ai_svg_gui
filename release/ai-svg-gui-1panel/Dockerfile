FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY dist ./dist
COPY web/dist ./web/dist
COPY scripts ./scripts
COPY .env.example ./.env.example
RUN mkdir -p /app/data
EXPOSE 31209
CMD ["node", "dist/server/index.js"]
