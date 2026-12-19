const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { deliverEmail } = require('../config/email');

const messages = {
  verification: {
    subject: 'Verify your Winestore email',
    template: 'verificationEmail.html',
    text: 'Use the following single-use code to verify your Winestore email.',
  },
  reset: {
    subject: 'Reset your Winestore password',
    template: 'resetPasswordEmail.html',
    text: 'Use the following single-use code to reset your Winestore password.',
  },
};

async function sendAccountEmail(kind, to, token) {
  const { subject, template, text } = messages[kind];
  try {
    const html = await readFile(join(__dirname, '..', 'templates', template), 'utf8');
    await deliverEmail({
      to,
      subject,
      text: text + '\n\nCode: ' + token,
      html: html.replace('{{TOKEN}}', token),
    });
  } catch {
    console.error('Winestore could not deliver a ' + kind + ' email.');
  }
}

async function sendSecurityNotice(to, subject) {
  if (process.env.NODE_ENV !== 'production' || !process.env.SMTP_HOST || !to) return;
  try {
    await deliverEmail({ to, subject: 'Winestore security notice',
      text: `${subject}. If you did not make this change, contact the Winestore administrator.` });
  } catch {
    console.error('Winestore could not deliver a security notice.');
  }
}

module.exports = { sendAccountEmail, sendSecurityNotice };
