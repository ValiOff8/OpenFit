FROM node:24-bookworm-slim AS web
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts ./
COPY docs/exercise-catalog.json ./docs/
COPY client/index.html ./client/
COPY client/public ./client/public
COPY client/src ./client/src
RUN npm run build && npm prune --omit=dev

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS publish
WORKDIR /src
COPY server/OpenFit.Api.csproj ./server/
RUN dotnet restore server/OpenFit.Api.csproj
COPY server/*.cs server/opaque-worker.mjs ./server/
COPY server/Migrations/*.sql ./server/Migrations/
COPY --from=web /src/client/dist ./client/dist
RUN dotnet publish server/OpenFit.Api.csproj -c Release --no-restore -o /publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=web /usr/local/bin/node /usr/local/bin/node
COPY --from=web /src/node_modules ./node_modules
COPY --from=publish /publish ./
USER $APP_UID
ENTRYPOINT ["dotnet", "OpenFit.Api.dll"]
