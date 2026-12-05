// ============================================================
//  ws.js — a tiny WebSocket server (no npm packages needed)
//  Handles the HTTP "upgrade" handshake and text frames.
//  Good enough for a game relay: text messages, ping/pong, close.
// ============================================================
const crypto = require('crypto');
const { EventEmitter } = require('events');

const MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 64 * 1024; // drop anyone sending more than 64 KB at once

class Socket extends EventEmitter {
  constructor(tcp) {
    super();
    this.tcp = tcp;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.open = true;
    tcp.on('data', (chunk) => this._onData(chunk));
    tcp.on('close', () => this._closed());
    tcp.on('error', () => this._closed());
  }

  send(text) {
    if (!this.open) return;
    const payload = Buffer.from(text);
    const len = payload.length;
    let header;
    if (len < 126) header = Buffer.from([0x81, len]);
    else if (len < 65536) { header = Buffer.alloc(4); header[0] = 0x81; header[1] = 126; header.writeUInt16BE(len, 2); }
    else { header = Buffer.alloc(10); header[0] = 0x81; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
    this.tcp.write(Buffer.concat([header, payload]));
  }

  close() {
    if (!this.open) return;
    try { this.tcp.write(Buffer.from([0x88, 0])); } catch (e) {}
    this.tcp.end();
    this._closed();
  }

  _closed() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    // read as many complete frames as the buffer holds
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0], b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0, opcode = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f, offset = 2;
      if (len === 126) { if (this.buffer.length < 4) return; len = this.buffer.readUInt16BE(2); offset = 4; }
      else if (len === 127) { if (this.buffer.length < 10) return; len = Number(this.buffer.readBigUInt64BE(2)); offset = 10; }
      if (len > MAX_MESSAGE || !masked) return this.close(); // browsers always mask
      if (this.buffer.length < offset + 4 + len) return; // wait for more data
      const mask = this.buffer.subarray(offset, offset + 4);
      const data = Buffer.from(this.buffer.subarray(offset + 4, offset + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      this.buffer = this.buffer.subarray(offset + 4 + len);

      if (opcode === 0x8) return this.close();                       // close
      if (opcode === 0x9) { this._pong(data); continue; }             // ping
      if (opcode === 0xA) continue;                                    // pong
      if (opcode === 0x1 || opcode === 0x0) {                          // text / continuation
        this.fragments.push(data);
        if (fin) {
          const msg = Buffer.concat(this.fragments).toString('utf8');
          this.fragments = [];
          this.emit('message', msg);
        }
      }
    }
  }

  _pong(data) {
    if (data.length > 125) return;
    this.tcp.write(Buffer.concat([Buffer.from([0x8A, data.length]), data]));
  }
}

// Attach to a Node http server. onConnection(socket, request) runs for every new client.
function attach(httpServer, path, onConnection) {
  httpServer.on('upgrade', (req, tcp) => {
    const key = req.headers['sec-websocket-key'];
    if (req.url.split('?')[0] !== path || !key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') {
      tcp.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }
    const accept = crypto.createHash('sha1').update(key + MAGIC).digest('base64');
    tcp.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
              `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
    tcp.setNoDelay(true);
    onConnection(new Socket(tcp), req);
  });
}

module.exports = { attach };
