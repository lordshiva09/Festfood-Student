FROM node:22-alpine

WORKDIR /app

# Install frontend dependencies and build SPA (same-origin /api in unified cloud deploy)
COPY frontend/package*.json ./frontend/
RUN cd frontend && npm ci
COPY frontend ./frontend
RUN cd frontend && VITE_API_URL="" npm run build

# Install backend production dependencies
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev
COPY backend ./backend

WORKDIR /app/backend
EXPOSE 5000
CMD ["npm", "start"]
