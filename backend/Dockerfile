FROM node:22-slim

WORKDIR /app

# Copia só o package*.json primeiro: se o código mudar mas as dependências não,
# o Docker reaproveita essa camada e o build fica bem mais rápido.
COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

# Roda como usuário comum (não root) por segurança
USER node

EXPOSE 5000
CMD ["node", "server.js"]
