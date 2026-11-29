FROM node:24-alpine

WORKDIR /app

# SEC-06.2: run in production mode (no stack traces sent to the browser)
ENV NODE_ENV=production

# Install dependencies first so Docker can cache this layer
COPY package*.json ./
RUN npm ci --omit=dev

# Copy the application code
COPY . .

EXPOSE 3000
CMD ["node", "src/app.js"]
