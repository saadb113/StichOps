// Feature switches. The backend has matching ones in stitchops-backend/src/lib/features.js
// (set FEATURE_INVOICE_EMAIL=false / FEATURE_LOGIN_APPROVAL=false / FEATURE_LOGIN_DEVICES=false /
// FEATURE_CLIENT_EMAIL_SETTINGS=false on the server to switch one off).
export const FEATURES = {
  // Emailing invoices and reminders from the app: Send / Remind buttons, bulk
  // select-and-send, email templates, Last Sent column. Every send is a button
  // click — nothing is emailed automatically.
  invoiceEmail: true,
  // Settings > Email Settings > Client Email (the second SMTP mailbox). Setup only — sending stays off.
  clientEmailSettings: true,
  // Approve/deny popup when the admin signs in on another device.
  loginApproval: true,
  // Settings > Logins & Devices.
  loginDevices: true
};
