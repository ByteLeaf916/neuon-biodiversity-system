FROM node:24-bookworm-slim AS dependencies
WORKDIR /workspace/biodiversity-web
COPY biodiversity-web/package.json biodiversity-web/package-lock.json ./
RUN npm ci
# Shared components under /workspace/src resolve the same frontend dependencies.
RUN ln -s /workspace/biodiversity-web/node_modules /workspace/node_modules

FROM dependencies AS development
COPY biodiversity-web/ ./
COPY src/components/AdminDashboard.tsx /workspace/src/components/AdminDashboard.tsx
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]

FROM dependencies AS build
ARG VITE_API_URL=http://localhost:13000/api
ARG VITE_CARTO_API_KEY=
ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_CARTO_API_KEY=${VITE_CARTO_API_KEY}
COPY biodiversity-web/ ./
COPY src/components/AdminDashboard.tsx /workspace/src/components/AdminDashboard.tsx
RUN npm run build

FROM nginx:1.29-alpine AS production
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/biodiversity-web/dist /usr/share/nginx/html
EXPOSE 80
