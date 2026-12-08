-- Track the session version a login token was issued with. Bumping it on a
-- password change/reset invalidates every existing session.
ALTER TABLE "User" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
