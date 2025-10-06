# =============================================================================
# FRONTEND DOCKERFILE (Multi-stage build)
# =============================================================================
# Build optimisé pour React + Vite avec Three.js
# 
# Stages:
# 1. base        - Image Node.js de base
# 2. dependencies - Installation des dépendances
# 3. build       - Build de production Vite
# 4. development - Image pour développement (HMR)
# 5. production  - Image nginx pour servir les fichiers statiques
#
# Build Commands:
# docker build -t game-client:dev --target development .
# docker build -t game-client:prod --target production .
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
LABEL description="Frontend React + Vite pour jeu multijoueur"

# Création du répertoire de travail
WORKDIR /app

# =============================================================================
# STAGE 2: DEPENDENCIES
# =============================================================================
FROM base AS dependencies

# Copie des fichiers de dépendances
COPY package*.json ./

# Installation de toutes les dépendances
RUN npm ci --legacy-peer-deps

# =============================================================================
# STAGE 3: BUILD
# =============================================================================
FROM dependencies AS build

# Arguments de build (variables d'environnement)
ARG VITE_API_BASE_URL
ARG VITE_GOOGLE_CLIENT_ID
ARG VITE_GOOGLE_REDIRECT_URI
ARG VITE_FACEBOOK_APP_ID
ARG VITE_FACEBOOK_REDIRECT_URI
ARG VITE_APP_URL

# Définir les variables d'environnement pour le build
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
ENV VITE_GOOGLE_REDIRECT_URI=$VITE_GOOGLE_REDIRECT_URI
ENV VITE_FACEBOOK_APP_ID=$VITE_FACEBOOK_APP_ID
ENV VITE_FACEBOOK_REDIRECT_URI=$VITE_FACEBOOK_REDIRECT_URI
ENV VITE_APP_URL=$VITE_APP_URL

# Copie du code source
COPY . .

# Build de production avec Vite
RUN npm run build

# =============================================================================
# STAGE 4: DEVELOPMENT
# =============================================================================
FROM base AS development

# Copie des node_modules depuis l'étape dependencies
COPY --from=dependencies /app/node_modules ./node_modules

# Copie du code source
COPY . .

# Variables d'environnement pour développement
ENV NODE_ENV=development

# Exposition du port Vite
EXPOSE 5173

# Utilisateur non-root pour sécurité
USER node

# Commande de démarrage avec HMR (Hot Module Replacement)
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# =============================================================================
# STAGE 5: PRODUCTION (Nginx)
# =============================================================================
FROM nginx:alpine AS production

# Métadonnées
LABEL maintainer="votre@email.com"
LABEL description="Frontend React production served by Nginx"

# Copie des fichiers buildés depuis l'étape build
COPY --from=build /app/dist /usr/share/nginx/html

# Copie de la configuration Nginx personnalisée
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Exposition du port HTTP
EXPOSE 80

# Healthcheck
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost/ || exit 1

# Commande de démarrage Nginx
CMD ["nginx", "-g", "daemon off;"]