const { join } = require('node:path');
const { randomUUID } = require('node:crypto');
const { mkdir, writeFile } = require('node:fs/promises');
const nodemailer = require('nodemailer');
const { smtpConfiguration } = require('./environment');

let transport;

function smtpTransport() {
  return nodemailer.createTransport({
    ...smtpConfiguration(),
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
  });
}

async function deliverEmail(message) {
  if (process.env.SMTP_HOST) {
    transport ??= smtpTransport();
    const result = await transport.sendMail({ from: process.env.SMTP_FROM, ...message });
    if (!result.accepted.length) throw new Error('SMTP rejected the recipient.');
    return;
  }

  if (!['development', 'test'].includes(process.env.NODE_ENV)) {
    throw new Error('SMTP is required outside development and test.');
  }

  const outbox = process.env.DEV_MAIL_DIRECTORY || join(__dirname, '..', 'logs', 'dev-mail');
  await mkdir(outbox, { recursive: true, mode: 0o700 });
  const content = JSON.stringify({ transport: 'local-development-only', ...message }, null, 2);
  await writeFile(join(outbox, randomUUID() + '.json'), content, { flag: 'wx', mode: 0o600 });
}

module.exports = { deliverEmail };
