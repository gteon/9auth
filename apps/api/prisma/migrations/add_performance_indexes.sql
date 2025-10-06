-- Add performance indexes for better query performance

-- User table indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_username_idx" ON "users"("username");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_provider_idx" ON "users"("provider");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_createdAt_idx" ON "users"("createdAt");

-- GameRoom table indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS "game_rooms_isActive_idx" ON "game_rooms"("isActive");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "game_rooms_gameState_idx" ON "game_rooms"("gameState");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "game_rooms_currentPlayers_idx" ON "game_rooms"("currentPlayers");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "game_rooms_createdAt_idx" ON "game_rooms"("createdAt");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "game_rooms_isActive_gameState_idx" ON "game_rooms"("isActive", "gameState");

-- RoomMembership table indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS "room_memberships_roomId_idx" ON "room_memberships"("roomId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "room_memberships_userId_leftAt_idx" ON "room_memberships"("userId", "leftAt");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "room_memberships_joinedAt_idx" ON "room_memberships"("joinedAt");

-- Note: Using CONCURRENTLY to avoid locking tables during index creation
-- This is safe for production environments