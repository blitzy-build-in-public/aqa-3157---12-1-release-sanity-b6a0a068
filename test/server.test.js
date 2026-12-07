'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');

const { strictEqual, deepStrictEqual, ok, match } = assert;

// Absolute subject paths keep the suite runnable from any working directory, not only the repository root.
const projectRoot = path.join(__dirname, '..');
const serverPath = path.join(projectRoot, 'server.js');
const packageJsonPath = path.join(projectRoot, 'package.json');
const readmePath = path.join(projectRoot, 'README.md');

const MIN_PORT = 1024;
const MAX_PORT = 65535;
const PROBE_RETRIES = 2;
const POLL_INTERVAL_MS = 25;
const LINE_TIMEOUT_MS = 10000;
const KILL_GRACE_MS = 2000;

const LISTENING_PATTERN = /^Server listening on port \d+$/m;
const ADDRESS_IN_USE_PATTERN = /is already in use\. Set a different PORT\./;
const LOG_LINE_PATTERN = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z GET \/hello$/m;
const SHUTTING_DOWN_PATTERN = /Shutting down/;

function buildChildEnv(overrides) {
  const env = { ...process.env, ...overrides };

  // An override set to undefined removes the variable, which is how the default-port check runs the child without PORT.
  for (const name of Object.keys(env)) {
    if (env[name] === undefined) {
      delete env[name];
    }
  }

  return env;
}

// Every spawn goes through here so stdout and stderr accumulate separately and are never merged into one string.
function collect(command, args, options) {
  const child = spawn(command, args, options);
  const output = { stdout: '', stderr: '', error: null };

  child.on('error', (err) => {
    output.error = err;
  });

  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    output.stdout += chunk;
  });
  child.stderr.on('data', (chunk) => {
    output.stderr += chunk;
  });

  return { child, output };
}

function spawnServerProcess(env) {
  return collect(process.execPath, [serverPath], {
    env: buildChildEnv(env),
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

function hasLine(stream, line) {
  return stream.split('\n').includes(line);
}

function hasListeningLine(stdout) {
  return LISTENING_PATTERN.test(stdout);
}

function probeFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();

    probe.once('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address();

      probe.close(() => {
        if (port < MIN_PORT || port > MAX_PORT) {
          reject(new Error(`probed port ${port} is outside the ${MIN_PORT}-${MAX_PORT} window`));
          return;
        }

        resolve(port);
      });
    });
  });
}

function waitForExit(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve({ code: child.exitCode, signal: child.signalCode });
  }

  return new Promise((resolve, reject) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
    child.once('error', reject);
  });
}

// close rather than exit: the stdio streams are drained by then, so the captured output is complete when a check asserts on it.
function waitForClose(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve({ code: child.exitCode, signal: child.signalCode });
  }

  return new Promise((resolve, reject) => {
    child.once('close', (code, signal) => resolve({ code, signal }));
    child.once('error', reject);
  });
}

function waitForLine(output, predicate, timeoutMs = LINE_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    let polling;
    let done = false;

    const finish = (settle, value) => {
      if (done) {
        return;
      }

      done = true;
      clearInterval(polling);
      settle(value);
    };

    const check = () => {
      if (done) {
        return;
      }

      if (output.error) {
        finish(reject, output.error);
        return;
      }

      let matched;

      try {
        matched = predicate(output.stdout, output.stderr);
      } catch (err) {
        finish(reject, err);
        return;
      }

      if (matched) {
        finish(resolve, matched);
        return;
      }

      if (Date.now() >= deadline) {
        finish(reject, new Error(`no matching line within ${timeoutMs} ms\nstdout:\n${output.stdout}\nstderr:\n${output.stderr}`));
      }
    };

    polling = setInterval(check, POLL_INTERVAL_MS);
    check();
  });
}

function waitForListeningOrExit(child, output) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + LINE_TIMEOUT_MS;
    let polling;
    let done = false;

    const finish = (settle, value) => {
      if (done) {
        return;
      }

      done = true;
      clearInterval(polling);
      settle(value);
    };

    const check = () => {
      if (done) {
        return;
      }

      if (hasListeningLine(output.stdout)) {
        finish(resolve, { listening: true });
        return;
      }

      if (output.error) {
        finish(reject, output.error);
        return;
      }

      if (Date.now() >= deadline) {
        finish(reject, new Error(`server.js neither listened nor exited within ${LINE_TIMEOUT_MS} ms\nstdout:\n${output.stdout}\nstderr:\n${output.stderr}`));
      }
    };

    child.once('close', (code, signal) => finish(resolve, { listening: false, code, signal }));
    child.once('error', (err) => finish(reject, err));
    polling = setInterval(check, POLL_INTERVAL_MS);
    check();
  });
}

function isAddressInUseExit(outcome) {
  return outcome.code === 1
    && !hasListeningLine(outcome.output.stdout)
    && ADDRESS_IN_USE_PATTERN.test(outcome.output.stderr);
}

// Never retries: the checks that use it assert on the exit itself, so a retry would mask the behaviour under test.
async function startServerOrExit(env) {
  const { child, output } = spawnServerProcess(env);

  try {
    const outcome = await waitForListeningOrExit(child, output);

    return { child, output, ...outcome };
  } catch (err) {
    await killAndWait(child);
    throw err;
  }
}

// A probed port is free only at the instant it is probed, so a child that loses that race is retried on a fresh port, at most twice.
async function startServer(env = {}) {
  let lastStderr = '';

  for (let attempt = 0; attempt <= PROBE_RETRIES; attempt += 1) {
    const port = await probeFreePort();
    const outcome = await startServerOrExit({ ...env, PORT: String(port) });

    if (outcome.listening) {
      return { child: outcome.child, output: outcome.output, port };
    }

    lastStderr = outcome.output.stderr;

    if (!isAddressInUseExit(outcome)) {
      throw new Error(`server.js exited with code ${outcome.code} before it listened\nstdout:\n${outcome.output.stdout}\nstderr:\n${outcome.output.stderr}`);
    }
  }

  throw new Error(`server.js could not bind a probed port in ${PROBE_RETRIES + 1} attempts\nstderr:\n${lastStderr}`);
}

// Never waits for a listening line and never retries, because the checks that use it expect the process to exit.
async function spawnServer(env) {
  const { child, output } = spawnServerProcess(env);
  const exited = waitForClose(child);
  // Bounded so a process that unexpectedly keeps running is killed and fails the check instead of hanging the suite.
  const guard = setTimeout(() => child.kill('SIGKILL'), LINE_TIMEOUT_MS);

  try {
    const { code, signal } = await exited;

    return { child, output, code, signal };
  } finally {
    clearTimeout(guard);
  }
}

function request(port, pathname, method = 'GET', agent) {
  return new Promise((resolve, reject) => {
    const startedAt = process.hrtime.bigint();
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method, agent }, (res) => {
      let body = '';

      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('error', reject);
      res.on('end', () => {
        const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;

        resolve({ status: res.statusCode, headers: res.headers, body, elapsedMs });
      });
    });

    req.on('error', reject);
    req.end();
  });
}

async function killAndWait(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  const exited = waitForExit(child);

  child.kill('SIGTERM');
  const escalation = setTimeout(() => child.kill('SIGKILL'), KILL_GRACE_MS);

  try {
    await exited;
  } finally {
    clearTimeout(escalation);
  }
}

function signalProcessGroup(child, signal) {
  if (process.platform === 'win32') {
    child.kill(signal);
    return;
  }

  try {
    process.kill(-child.pid, signal);
  } catch (err) {
    if (err.code !== 'ESRCH') {
      throw err;
    }
  }
}

// npm start runs the server as a child of npm, so the whole group is signalled or the server survives npm and keeps the port.
async function killProcessGroup(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  const exited = waitForExit(child);

  signalProcessGroup(child, 'SIGTERM');
  const escalation = setTimeout(() => signalProcessGroup(child, 'SIGKILL'), KILL_GRACE_MS);

  try {
    await exited;
  } finally {
    clearTimeout(escalation);
  }
}

test('GET /hello returns 200 with the fixed body', async () => {
  const server = await startServer();

  try {
    const response = await request(server.port, '/hello');

    strictEqual(response.status, 200);
    strictEqual(response.headers['content-type'], 'text/plain');
    strictEqual(response.body, 'Hello world');
  } finally {
    await killAndWait(server.child);
  }
});

test('catch-all answers 404 Not Found', async () => {
  const server = await startServer();
  const unmatched = [
    { method: 'GET', pathname: '/invalid' },
    { method: 'POST', pathname: '/hello' },
    { method: 'GET', pathname: '/hello/' }
  ];

  try {
    for (const { method, pathname } of unmatched) {
      const response = await request(server.port, pathname, method);

      strictEqual(response.status, 404, `${method} ${pathname} must answer 404`);
      strictEqual(response.body, 'Not Found', `${method} ${pathname} must answer Not Found`);
    }

    const withQuery = await request(server.port, '/hello?x=1');

    strictEqual(withQuery.status, 200, 'GET /hello?x=1 is the same request as GET /hello');
    strictEqual(withQuery.body, 'Hello world');
  } finally {
    await killAndWait(server.child);
  }
});

test('request log line matches the ISO-8601 format', async () => {
  const server = await startServer();

  try {
    await request(server.port, '/hello');
    await waitForLine(server.output, (stdout) => LOG_LINE_PATTERN.test(stdout), 5000);

    match(server.output.stdout, LOG_LINE_PATTERN);

    const logLine = server.output.stdout.split('\n').find((line) => line.endsWith('GET /hello'));

    ok(logLine !== undefined, `no log line for GET /hello in stdout:\n${server.output.stdout}`);
    ok(!logLine.includes('?'), `the log line must leave the query string out: ${logLine}`);
  } finally {
    await killAndWait(server.child);
  }
});

test('invalid PORT values exit 1 with the fixed message', async () => {
  const invalidValues = ['abc', '80', '70000'];

  for (const value of invalidValues) {
    const { code, output } = await spawnServer({ PORT: value });

    strictEqual(code, 1, `PORT=${value} must exit 1`);
    strictEqual(
      output.stderr.replace(/\n$/, ''),
      `Invalid PORT "${value}": use an integer between ${MIN_PORT} and ${MAX_PORT}`,
      `PORT=${value} must report the invalid-port message`
    );
    strictEqual(output.stdout, '', `PORT=${value} must write nothing to stdout`);
  }
});

test('default and explicit ports bind as configured', async () => {
  const defaultRun = await startServerOrExit({ PORT: undefined });

  try {
    if (defaultRun.listening) {
      ok(
        hasLine(defaultRun.output.stdout, 'Server listening on port 3000'),
        `expected the 3000 default, but stdout was ${JSON.stringify(defaultRun.output.stdout)}`
      );
    } else {
      strictEqual(defaultRun.code, 1, `the default-port run exited with code ${defaultRun.code} and signal ${defaultRun.signal}`);
      strictEqual(
        defaultRun.output.stderr.replace(/\n$/, ''),
        'Port 3000 is already in use. Set a different PORT.',
        'port 3000 was probably occupied on this machine, in which case this exit is accepted as proof the default was applied'
      );
    }
  } finally {
    await killAndWait(defaultRun.child);
  }

  const explicit = await startServer();
  const listeningLine = `Server listening on port ${explicit.port}`;

  try {
    await waitForLine(explicit.output, (stdout) => hasLine(stdout, listeningLine), 5000);
    ok(hasLine(explicit.output.stdout, listeningLine), `stdout was ${JSON.stringify(explicit.output.stdout)}`);
  } finally {
    await killAndWait(explicit.child);
  }
});

test('a port already in use exits 1 with the EADDRINUSE message', async () => {
  const holder = net.createServer();

  await new Promise((resolve, reject) => {
    holder.once('error', reject);
    holder.listen(0, resolve);
  });

  const port = holder.address().port;

  try {
    const { code, output } = await spawnServer({ PORT: String(port) });

    strictEqual(code, 1);
    strictEqual(output.stderr.replace(/\n$/, ''), `Port ${port} is already in use. Set a different PORT.`);
  } finally {
    await new Promise((resolve) => holder.close(resolve));
  }
});

// On Windows child.kill('SIGINT') terminates the process without running its handler, so neither the log line nor exit code 0 can occur there.
test('SIGINT logs Shutting down and exits 0 within 3 seconds', { skip: process.platform === 'win32' }, async () => {
  const server = await startServer();
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });

  try {
    // The completed request leaves one idle keep-alive socket behind, which is what delays close() on Node 18 until the fallback fires.
    await request(server.port, '/hello', 'GET', agent);

    const exited = waitForExit(server.child);
    const startedAt = Date.now();

    server.child.kill('SIGINT');

    const { code } = await exited;
    const elapsedMs = Date.now() - startedAt;

    strictEqual(code, 0, `SIGINT must exit 0, got ${code} after ${elapsedMs} ms`);
    ok(elapsedMs < 3000, `shutdown took ${elapsedMs} ms, which exceeds the 3 second bound`);
    await waitForLine(server.output, (stdout) => SHUTTING_DOWN_PATTERN.test(stdout), 3000);
  } finally {
    agent.destroy();
    await killAndWait(server.child);
  }
});

test('latency envelope: 100 sequential requests and 50 concurrent', async () => {
  const server = await startServer();
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });

  try {
    const samples = [];

    for (let index = 0; index < 100; index += 1) {
      const response = await request(server.port, '/hello', 'GET', agent);

      strictEqual(response.status, 200);
      samples.push(response.elapsedMs);
    }

    samples.sort((left, right) => left - right);

    const median = (samples[49] + samples[50]) / 2;

    ok(median < 10, `median latency over 100 sequential requests was ${median.toFixed(3)} ms, which exceeds the 10 ms envelope`);

    const concurrent = await Promise.all(
      Array.from({ length: 50 }, () => request(server.port, '/hello', 'GET', false))
    );

    for (const response of concurrent) {
      strictEqual(response.status, 200);
      strictEqual(response.body, 'Hello world');
    }
  } finally {
    agent.destroy();
    await killAndWait(server.child);
  }
});

test('package.json fields are exact', () => {
  const manifest = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));

  strictEqual(manifest.name, 'nodejs-tutorial-hello-world');
  strictEqual(manifest.version, '1.0.0');
  strictEqual(manifest.description, 'Minimal Node.js HTTP server tutorial demonstrating single endpoint implementation');
  strictEqual(manifest.main, 'server.js');
  deepStrictEqual(manifest.keywords, ['nodejs', 'tutorial', 'http', 'server', 'beginner']);
  strictEqual(manifest.engines.node, '>=18.0.0');
  strictEqual(manifest.scripts.start, 'node server.js');
  strictEqual(manifest.scripts.test, 'node --test');
  ok(!('dependencies' in manifest), 'package.json must declare no dependencies');
  ok(!('devDependencies' in manifest), 'package.json must declare no devDependencies');
});

test('npm start starts the server', async () => {
  const port = await probeFreePort();
  // npm reads package.json from its working directory, so it is started at the project root however the suite was invoked.
  const { child, output } = collect(
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['start', '--silent'],
    {
      cwd: projectRoot,
      env: buildChildEnv({ PORT: String(port) }),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32'
    }
  );

  try {
    await waitForLine(output, (stdout) => hasLine(stdout, `Server listening on port ${port}`), 15000);
  } finally {
    await killProcessGroup(child);
  }
});

// The live curl run behind this example is the manual step of the acceptance criteria, so only the text is checked here.
test('README contains the required sections and the working curl example', () => {
  const readme = fs.readFileSync(readmePath, 'utf8');
  const sections = ['Purpose', 'Prerequisites', 'Installation', 'Run', 'Try it', 'Configure', 'Shutdown', 'Run the tests'];

  for (const section of sections) {
    ok(readme.includes(`## ${section}`), `README.md must document the "${section}" section`);
  }

  ok(readme.includes('curl http://localhost:3000/hello'), 'README.md must show the curl example for GET /hello');
  ok(readme.includes('Hello world'), 'README.md must state the expected Hello world output');
  ok(readme.includes('curl -i http://localhost:3000/invalid'), 'README.md must show a request that answers 404');
  ok(readme.includes('404 Not Found'), 'README.md must state the expected 404 output');
});

