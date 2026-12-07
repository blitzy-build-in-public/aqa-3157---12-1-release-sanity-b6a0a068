# Node.js Hello World Server

## Purpose

`server.js` is a single-file Node.js HTTP server that answers `GET /hello` with `Hello world` and every other request with a `404 Not Found` response. It is built only on the built-in `http` module, so there is nothing to install and nothing to build. It is written as a beginner reference: one file, four small parts, and a request that is logged, matched and answered in that order.

## Prerequisites

Node.js >=18; check your version with `node --version`. `package.json` records the same floor as `"node": ">=18.0.0"`, so any maintained Node.js release works. The Try it commands below use `curl`, a command-line HTTP client that already ships with macOS and most Linux distributions; any HTTP client works in its place, so nothing needs installing to follow them.

## Installation

Nothing needs installing. The project uses only the modules that ship with Node.js, so there is no package-install step: no dependencies are declared, and no build or compile step follows.

## Run

From the project root, start the server directly:

```bash
node server.js
```

Or through the `start` script in `package.json`, which runs the same command:

```bash
npm start
```

The server listens on port 3000 by default and prints this line once the socket is bound:

```
Server listening on port 3000
```

## Try it

With the server running, request the one path it serves:

```bash
curl http://localhost:3000/hello
```

```
Hello world
```

The status is `200`, `Content-Type` is `text/plain`, `Content-Length` is `11`, and the body is `Hello world`. The query string plays no part in matching, so `GET /hello?x=1` answers `Hello world` as well.

Every other request is answered with status `404` and the body `Not Found`, with `Content-Type: text/plain` and `Content-Length: 9`:

```bash
curl -i http://localhost:3000/invalid
```

```
HTTP/1.1 404 Not Found
Content-Type: text/plain
Content-Length: 9
...

Not Found
```

Matching is exact in both method and path, so `GET /hello/` and `POST /hello` are answered `404 Not Found` too. This block is abbreviated: Node.js adds a `Date` header to each response, a `Connection` header chosen by the request, and a `Keep-Alive` header when that connection is kept open, so the `...` line stands in for them.

Each request also writes one line to standard output (stdout) — the terminal where the server runs — before it is matched, for example `2025-01-01T12:00:00.000Z GET /hello`: the timestamp in ISO-8601 form, the method, and the pathname, with the query string left out.

## Configure

The only setting is the `PORT` environment variable.

- Unset, the server listens on port 3000.
- Set, it must be a whole number from 1024 to 65535.

```bash
PORT=8080 node server.js
```

That prints `Server listening on port 8080`. Anything else — `abc`, `80`, `3000.5`, `70000` — stops the program before it binds a port, writing one line to stderr and exiting with code 1:

```
Invalid PORT "abc": use an integer between 1024 and 65535
```

If the port is already in use, for example because another copy of the server holds it, the program writes `Port <PORT> is already in use. Set a different PORT.` to stderr, with `<PORT>` replaced by the port it tried to bind, and exits with code 1; choose another port with `PORT`.

## Shutdown

Stop the server with CTRL+C. That sends the `SIGINT` signal, and the server prints `Shutting down`, closes its listener, and exits with code 0.

A client can hold its connection open, and a held connection would otherwise delay that close. A 2000 ms fallback timer ends the process with the same exit code 0 in that case, so CTRL+C always returns you to your prompt.

## Run the tests

```bash
npm test
```

That runs `node --test`, which picks up `test/server.test.js`. The suite starts `server.js` as a child process on a free port and checks the real HTTP responses, the request log line, the exit codes and the shutdown, so it exercises the server the way a client meets it.

The shutdown check is skipped on Windows, where signals are delivered differently.
