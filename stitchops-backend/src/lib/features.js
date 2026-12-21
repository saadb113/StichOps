// Feature switches. The frontend has matching ones in stitchops-react/src/lib/features.js.
// Every feature is on by default; set its variable to "false" to switch it off.
const enabled = (name) => process.env[name] !== 'false';

const FEATURES = {
  // Emailing invoices and reminders from the app (send / remind / bulk send / email templates).
  // Every send is a button click — nothing is emailed automatically.
  invoiceEmail: enabled('FEATURE_INVOICE_EMAIL'),
  // Settings > Email Settings > Client Email (the second SMTP mailbox). Setup only — sending stays off.
  clientEmailSettings: enabled('FEATURE_CLIENT_EMAIL_SETTINGS'),
  loginApproval: enabled('FEATURE_LOGIN_APPROVAL'), // approve a new-device admin sign-in
  loginDevices: enabled('FEATURE_LOGIN_DEVICES') // signed-in devices list and remote sign-out
};

// Route guard: the endpoint behaves as if it does not exist while its feature is off.
function requireFeature(name) {
  return (req, res, next) => (FEATURES[name] ? next() : res.status(404).json({ error: 'Not available.' }));
}

module.exports = { FEATURES, requireFeature };
