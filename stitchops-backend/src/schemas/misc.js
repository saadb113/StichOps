const { z } = require('zod');

const categorySchema = z.object({
  name: z.string().trim().min(1, 'Tab name is required.')
});

const companyEmailSchema = z.object({
  email: z.string().trim().min(3, 'Enter an email first.'),
  employeeIds: z.array(z.number().int()).optional().default([])
});

const companyEmailUpdateSchema = z.object({
  email: z.string().trim().min(3).optional(),
  employeeIds: z.array(z.number().int()).optional()
});

const companyUpdateSchema = z.object({
  name: z.string().trim().min(1).optional(),
  address: z.string().trim().optional(),
  email: z.string().trim().optional(),
  contact: z.string().trim().optional(),
  defaultCurrency: z.string().trim().min(1).optional(),
  invoiceEmailSubject: z.string().trim().max(300).nullable().optional(),
  invoiceEmailBody: z.string().max(20000).nullable().optional()
});

const smtpSettingsSchema = z.object({
  smtpHost: z.string().trim().optional(),
  smtpPort: z.number().int().positive().nullable().optional(),
  smtpUser: z.string().trim().optional(),
  // Omit (don't send the key) to keep the currently saved password — an
  // empty string explicitly clears it. Matches how the UI never re-displays
  // the saved password, so "leave blank" has to mean "unchanged".
  smtpPass: z.string().optional(),
  smtpFrom: z.string().trim().optional()
});

const smtpTestSchema = z.object({
  to: z.string().trim().min(3, 'Enter an email to send the test to.')
});

const bankAccountSchema = z.object({
  country: z.string().trim().min(1, 'Country is required.'),
  currency: z.string().trim().min(1, 'Currency is required.'),
  accountName: z.string().trim().optional().default(''),
  accountHolder: z.string().trim().optional().default(''),
  accountNo: z.string().trim().optional().default(''),
  sortCode: z.string().trim().optional().default(''),
  routingNumber: z.string().trim().optional().default(''),
  accountType: z.string().trim().optional().default(''),
  bic: z.string().trim().optional().default(''),
  iban: z.string().trim().optional().default(''),
  bsb: z.string().trim().optional().default(''),
  paymentAccount: z.string().trim().optional().default(''),
  address: z.string().trim().optional().default('')
});

const bankAccountUpdateSchema = bankAccountSchema.partial();

const currencyRateSchema = z.object({
  currency: z.string().trim().min(1, 'Currency is required.'),
  rate: z.number().positive('Rate is required.'),
  isCustom: z.boolean().optional().default(false)
});

const currencyRateUpdateSchema = z.object({
  rate: z.number().positive('Rate is required.').optional(),
  isCustom: z.boolean().optional()
});

module.exports = {
  categorySchema,
  companyEmailSchema,
  companyEmailUpdateSchema,
  companyUpdateSchema,
  smtpSettingsSchema,
  smtpTestSchema,
  bankAccountSchema,
  bankAccountUpdateSchema,
  currencyRateSchema,
  currencyRateUpdateSchema
};
