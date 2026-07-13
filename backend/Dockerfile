FROM node:20-slim

WORKDIR /app

# Install dependencies first for better layer caching.
COPY package.json package-lock.json* ./
RUN npm install

# Copy source.
COPY . .

# Runs migrations then starts the server (see src/index.ts).
CMD ["npm", "run", "start"]
