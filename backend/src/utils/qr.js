const crypto = require('crypto');

const QR_SECRET =
  process.env.QR_SIGNING_SECRET ||
  process.env.JWT_ACCESS_SECRET ||
  'basfive_qr_secret_change_me_in_prod';

function signQrPayload(tokenId, shopId) {
  const data = `${tokenId}.${shopId}`;
  const sig = crypto
    .createHmac('sha256', QR_SECRET)
    .update(data)
    .digest('hex')
    .slice(0, 24);
  return `B5.${data}.${sig}`;
}

function verifyQrPayload(rawPayload) {
  const parts = String(rawPayload || '').trim().split('.');
  if (parts.length !== 4 || parts[0] !== 'B5') {
    return { valid: false, error: 'Invalid QR code format' };
  }
  const [, tokenId, shopId, sig] = parts;
  const expected = crypto
    .createHmac('sha256', QR_SECRET)
    .update(`${tokenId}.${shopId}`)
    .digest('hex')
    .slice(0, 24);

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, error: 'QR signature verification failed' };
  }
  return { valid: true, tokenId, shopId };
}

module.exports = { signQrPayload, verifyQrPayload };
