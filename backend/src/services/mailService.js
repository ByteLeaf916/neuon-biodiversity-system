'use strict';

const nodemailer = require('nodemailer');

function createMailService(config) {
  if (!config.enabled || !config.passwordResetUrl) return null;
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: config.port !== 465,
    auth: { user: config.username, pass: config.password },
  });

  return {
    async sendPasswordReset({ email, token }) {
      const url = new URL(config.passwordResetUrl);
      url.searchParams.set('token', token);
      await transporter.sendMail({
        from: config.from,
        to: email,
        subject: 'Reset your biodiversity system password',
        text: `Use this one-time link within 30 minutes to reset your password:\n\n${url.toString()}`,
      });
    },
  };
}

module.exports = { createMailService };
