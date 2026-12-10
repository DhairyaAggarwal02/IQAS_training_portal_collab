const net = require('node:net');
const { once } = require('node:events');
const ApiError = require('../utils/apiError');

// Files stay in bounded memory until ClamAV accepts them. Never send customer
// documents to a public scanning service or rewrite digitally signed PDFs.
const scanUpload = async buffer => {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > 50 * 1024 * 1024) throw new ApiError(400, 'Invalid upload size.');
  const host = process.env.CLAMAV_HOST;
  if (!host) {
    if (process.env.NODE_ENV === 'production') throw new ApiError(503, 'File safety scanning is unavailable. Please try again later.');
    return;
  }
  const socket = net.createConnection({ host, port: Number(process.env.CLAMAV_PORT || 3310) });
  const timeout = setTimeout(() => socket.destroy(new Error('Scan deadline exceeded')), 15000);
  let response = '';
  try {
    // Attach response/error handlers before writing. clamd may reject early.
    const result = new Promise((resolve, reject) => {
      socket.on('error', reject);
      socket.on('data', chunk => {
        response += chunk.toString('utf8');
        if (response.length > 4096) return reject(new Error('Invalid scan response'));
        if (response.includes('\0')) resolve(response.split('\0')[0]);
      });
      socket.on('end', () => reject(new Error('Incomplete scan response')));
      socket.on('close', () => reject(new Error('Scanner connection closed')));
    });
    // Observe failures immediately, even while waiting for the connection.
    result.catch(() => {});
    await once(socket, 'connect');
    socket.write('zINSTREAM\0');
    for (let offset = 0; offset < buffer.length; offset += 65536) {
      const chunk = buffer.subarray(offset, offset + 65536);
      const length = Buffer.alloc(4); length.writeUInt32BE(chunk.length);
      socket.write(length);
      // The complete input is already bounded above; chunks reference that
      // buffer. Never wait indefinitely for drain after a daemon closes early.
      socket.write(chunk);
    }
    socket.write(Buffer.alloc(4));
    const verdict = await result;
    if (verdict.endsWith(' FOUND')) throw new ApiError(400, 'The file was blocked by the safety scanner. Upload a safe replacement.');
    if (verdict !== 'stream: OK') throw new Error('Scanner did not approve file');
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, 'File safety scanning is unavailable. Please try again later.');
  } finally {
    clearTimeout(timeout);
    socket.destroy();
  }
};
module.exports = { scanUpload };
