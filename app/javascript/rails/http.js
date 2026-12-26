// One HTTP/1.1 exchange over a connection to a port inside the guest.
export async function exchange(connection, { method = 'GET', path, accept = '*/*' }) {
  connection.write(
    new TextEncoder().encode(
      `${method} ${path} HTTP/1.1\r\nHost: localhost\r\nAccept: ${accept}\r\nConnection: close\r\n\r\n`
    )
  );
  const chunks = [];
  for (let chunk; (chunk = await connection.read()); ) chunks.push(chunk);
  connection.end();
  return parseResponse(new Uint8Array(await new Blob(chunks).arrayBuffer()));
}

export async function parseResponse(bytes) {
  const end = indexOf(bytes, '\r\n\r\n');
  if (end < 0) throw new Error('Rails からの応答が途中で切れました');
  const [statusLine, ...lines] = new TextDecoder().decode(bytes.subarray(0, end)).split('\r\n');
  const headers = Object.fromEntries(
    lines.map(line => [line.slice(0, line.indexOf(':')).toLowerCase(), line.slice(line.indexOf(':') + 1).trim()])
  );
  let body = bytes.subarray(end + 4);
  if (headers['transfer-encoding'] === 'chunked') body = await unchunk(body);
  else if (headers['content-length'] && body.length !== Number(headers['content-length']))
    throw new Error('Rails からの応答が途中で切れました');
  return { status: Number(statusLine.split(' ')[1]), headers, body: new TextDecoder().decode(body) };
}

async function unchunk(bytes) {
  const parts = [];
  for (let at = 0; ; ) {
    const line = indexOf(bytes, '\r\n', at);
    if (line < 0) throw new Error('Rails からの応答が途中で切れました');
    const size = parseInt(new TextDecoder().decode(bytes.subarray(at, line)), 16);
    if (size === 0) break;
    parts.push(bytes.subarray(line + 2, line + 2 + size));
    at = line + 2 + size + 2;
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

function indexOf(bytes, text, from = 0) {
  const wanted = new TextEncoder().encode(text);
  for (let at = from; at <= bytes.length - wanted.length; at++)
    if (wanted.every((byte, k) => bytes[at + k] === byte)) return at;
  return -1;
}
