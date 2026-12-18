const nodemailer = require('nodemailer');

const captured = [];

function getSmtpConfig() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_FROM) return null;
  return {
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: process.env.SMTP_SECURE === 'true',
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    from: SMTP_FROM
  };
}

function isConfigured() {
  return process.env.SMTP_CAPTURE === 'true' || !!getSmtpConfig();
}

async function sendPasswordResetEmail(to, otp) {
  if (process.env.SMTP_CAPTURE === 'true') {
    captured.push({ to, otp, sentAt: new Date().toISOString() });
    return;
  }

  const config = getSmtpConfig();
  if (!config) {
    const error = new Error('Email delivery is not configured');
    error.code = 'SMTP_NOT_CONFIGURED';
    throw error;
  }

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth
  });

  await transporter.sendMail({
    from: config.from,
    to,
    subject: 'EV Care password reset code',
    text: `Your EV Care password reset code is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
    html: `<p>Your EV Care password reset code is <strong style="font-size:18px;letter-spacing:2px">${otp}</strong>.</p><p>It expires in 10 minutes. If you did not request this, you can ignore this email.</p>`
  });
}

function lastCapturedEmail() {
  return captured[captured.length - 1] || null;
}

function clearCapturedEmails() {
  captured.length = 0;
}

module.exports = { isConfigured, sendPasswordResetEmail, lastCapturedEmail, clearCapturedEmails };
