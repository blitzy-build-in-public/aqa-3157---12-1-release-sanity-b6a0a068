const http = require('node:http');

const MIN_PORT = 1024;
const MAX_PORT = 65535;
const DEFAULT_PORT = 3000;
const SHUTDOWN_FALLBACK_MS = 2000;
const OK_BODY = 'Hello world';
const NOT_FOUND_BODY = 'Not Found';
const ERROR_BODY = 'Internal Server Error';

function resolvePort(rawValue) {
  if (rawValue === undefined) {
    return DEFAULT_PORT;
  }

  const port = Number(rawValue);

  if (!/^\d+$/.test(rawValue) || port < MIN_PORT || port > MAX_PORT) {
    process.stderr.write(`Invalid PORT "${rawValue}": use an integer between ${MIN_PORT} and ${MAX_PORT}\n`);
    process.exit(1);
  }

  return port;
}

function logRequest(method, url) {
  // req.url carries the query string too, so the pathname is cut here and the query never reaches the log or the match.
  const pathname = url.split('?')[0];

  process.stdout.write(`${new Date().toISOString()} ${method} ${pathname}\n`);

  return pathname;
}

function handleRequest(req, res) {
  try {
    const pathname = logRequest(req.method, req.url);

    if (req.method === 'GET' && pathname === '/hello') {
      // writeHead fixes the header block at once, so the byte length goes in here or Node frames the body as chunked.
      res.writeHead(200, {
        'Content-Type': 'text/plain',
        'Content-Length': Buffer.byteLength(OK_BODY)
      });
      res.end(OK_BODY);
      return;
    }

    res.writeHead(404, {
      'Content-Type': 'text/plain',
      'Content-Length': Buffer.byteLength(NOT_FOUND_BODY)
    });
    res.end(NOT_FOUND_BODY);
  } catch {
    // Once headers are on the wire a second status line would corrupt the response, so it is torn down instead.
    if (res.headersSent) {
      res.destroy();
      return;
    }

    res.writeHead(500, {
      'Content-Type': 'text/plain',
      'Content-Length': Buffer.byteLength(ERROR_BODY)
    });
    res.end(ERROR_BODY);
  }
}

let shuttingDown = false;

function shutdown(server) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  process.stdout.write('Shutting down\n');

  // Unreferenced so it never keeps the process alive, yet it still fires below the 5s keep-alive wait that delays close().
  const fallback = setTimeout(() => process.exit(0), SHUTDOWN_FALLBACK_MS);
  fallback.unref();

  server.close(() => process.exit(0));
}

const port = resolvePort(process.env.PORT);

const server = http.createServer(handleRequest);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    process.stderr.write(`Port ${port} is already in use. Set a different PORT.\n`);
    process.exit(1);
  }

  process.stderr.write(`Server error: ${err.message}\n`);
  process.exit(1);
});

server.listen(port, () => {
  process.stdout.write(`Server listening on port ${port}\n`);
});

process.on('SIGINT', () => shutdown(server));
