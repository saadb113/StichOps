-- Invoice emails: a default template (Company) that can be overridden per
-- invoice, plus the Message-ID of the first email sent so reminders reply in
-- the same thread.
ALTER TABLE "Company" ADD COLUMN "invoiceEmailSubject" TEXT;
ALTER TABLE "Company" ADD COLUMN "invoiceEmailBody" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "emailSubject" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "emailBody" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "emailSentSubject" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "emailMessageId" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "emailSentAt" TIMESTAMP(3);
