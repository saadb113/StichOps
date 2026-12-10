-- Second SMTP mailbox used only for client (invoice) emails.
ALTER TABLE "Company" ADD COLUMN "clientSmtpHost" TEXT;
ALTER TABLE "Company" ADD COLUMN "clientSmtpPort" INTEGER;
ALTER TABLE "Company" ADD COLUMN "clientSmtpUser" TEXT;
ALTER TABLE "Company" ADD COLUMN "clientSmtpPass" TEXT;
ALTER TABLE "Company" ADD COLUMN "clientSmtpFrom" TEXT;
ALTER TABLE "Company" ADD COLUMN "clientSmtpStatus" TEXT;
ALTER TABLE "Company" ADD COLUMN "clientSmtpCheckedAt" TIMESTAMP(3);
ALTER TABLE "Company" ADD COLUMN "clientSmtpError" TEXT;

-- Signed-in devices, so they can be listed and signed out.
CREATE TABLE "UserSession" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "device" TEXT NOT NULL,
    "ip" TEXT NOT NULL DEFAULT '',
    "remember" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "UserSession_userId_idx" ON "UserSession"("userId");
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Emailed reset codes: count wrong guesses.
ALTER TABLE "PasswordResetToken" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
