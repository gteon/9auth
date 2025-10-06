# =============================================================================
# BACKEND DOCKERFILE (Multi-stage build)
# =============================================================================
# Build optimisé pour réduire la taille de l'image finale
# 
# Stages:
# 1. base        - Image Node.js de base
# 2. dependencies - Installation des dépendances
# 3. build       - Compilation TypeScript
# 4. development - Image pour développement (hot-reload)
# 5. production  - Image minimale pour production
#
# Build Commands:
# docker build -t game-server:dev --target development .
# docker build -t game-server:prod --target production .
#
# @author Votre Nom
# @version 1.0.0
# =============================================================================

# =============================================================================
# STAGE 1: BASE IMAGE
# =============================================================================
FROM node:20-alpine AS base

# Métadonnées
LABEL maintainer="votre@email.com"
LABEL description="Backend Express + TypeScript pour jeu multijoueur"

# Installation des dépendances système
RUN apk add --no-cache \
    dumb-init \
    python3 \
    make \
    g++

# Création du répertoire de travail
WORKDIR /app

# =============================================================================
# STAGE 2: DEPENDENCIES
# =============================================================================
FROM base AS dependencies

# Copie des fichiers de dépendances
COPY package*.json ./
COPY prisma ./prisma/

# Installation de toutes les dépendances (prod + dev)
RUN npm ci --legacy-peer-deps

# Génération du client Prisma
RUN npx prisma generate

# =============================================================================
# STAGE 3: BUILD
# =============================================================================
FROM dependencies AS build

# Copie du code source
COPY . .

# Compilation TypeScript
RUN npm run build

# Suppression des devDependencies
RUN npm prune --production

# =============================================================================
# STAGE 4: DEVELOPMENT
# =============================================================================
FROM base AS development

# Copie des node_modules depuis l'étape dependencies
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies /app/.prisma ./.prisma

# Copie du code source
COPY . .

# Variables d'environnement pour développement
ENV NODE_ENV=development
ENV PORT=3000

# Exposition du port
EXPOSE 3000

# Utilisateur non-root pour sécurité
USER node

# Commande de démarrage avec hot-reload
CMD ["npm", "run", "dev"]

# =============================================================================
# STAGE 5: PRODUCTION
# =============================================================================
FROM base AS production

# Copie des node_modules de production uniquement
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.prisma ./.prisma

# Copie du code compilé
COPY --from=build /app/dist ./dist
COPY --from=build /app/package*.json ./
COPY --from=build /app/prisma ./prisma

# Variables d'environnement pour production
ENV NODE_ENV=production
ENV PORT=3000

# Exposition du port
EXPOSE 3000

# Utilisateur non-root pour sécurité
USER node

# Healthcheck
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# Commande de démarrage avec dumb-init (signal handling)
CMD ["dumb-init", "node", "dist/server.js"]