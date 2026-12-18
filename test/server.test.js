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
// npm has to start node before the server can bind, so its readiness window is wider than a direct spawn's.
const NPM_START_TIMEOUT_MS = 15000;
const KILL_GRACE_MS = 2000;
// SIGKILL is the last resort, so teardown bounds the exit that should follow it and fails the check instead of waiting forever.
const KILL_BOUND_MS = KILL_GRACE_MS + 3000;
const REQUEST_TIMEOUT_MS = 5000;
const SIGINT_BOUND_MS = 3000;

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
  const record = { child, stdout: '', stderr: '' };

  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    record.stdout += chunk;
  });
  child.stderr.on('data', (chunk) => {
    record.stderr += chunk;
  });

  return record;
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

// Fenced blocks in document order, content lines only, so a documented command can be paired with the block that shows its output.
function fencedBlocks(markdown) {
  const blocks = [];
  let current = null;

  for (const line of markdown.split('\n')) {
    if (line.startsWith('```')) {
      if (current === null) {
        current = [];
      } else {
        blocks.push(current);
        current = null;
      }

      continue;
    }

    if (current !== null) {
      current.push(line);
    }
  }

  return blocks;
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

// Bounds any wait, so a child that never settles the awaited event fails the check that awaited it instead of hanging the suite.
function bounded(promise, timeoutMs, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function waitForLine(record, predicate, timeoutMs = LINE_TIMEOUT_MS) {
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
      record.child.removeListener('error', onChildError);
      settle(value);
    };

    // A spawn that never started writes nothing to either pipe, so the child's own error is the only outcome the poll can report.
    const onChildError = (err) => {
      finish(reject, err);
    };

    const check = () => {
      if (done) {
        return;
      }

      let matched;

      try {
        matched = predicate(record.stdout, record.stderr);
      } catch (err) {
        finish(reject, err);
        return;
      }

      if (matched) {
        finish(resolve, matched);
        return;
      }

      if (Date.now() >= deadline) {
        finish(reject, new Error(`no matching line within ${timeoutMs} ms\nstdout:\n${record.stdout}\nstderr:\n${record.stderr}`));
      }
    };

    record.child.once('error', onChildError);
    polling = setInterval(check, POLL_INTERVAL_MS);
    check();
  });
}

// Resolves on the first of the two outcomes a spawned server can produce: the listening line, or the child's own exit.
function waitForListeningOrExit(record, timeoutMs = LINE_TIMEOUT_MS) {
  let childError = null;
  let closeOutcome = null;

  const closed = new Promise((resolve, reject) => {
    record.child.once('close', (code, signal) => {
      // A close can outrun the pipe, so the captured stdout decides whether the child listened after all.
      closeOutcome = hasListeningLine(record.stdout) ? { listening: true } : { listening: false, code, signal };
      resolve(closeOutcome);
    });
    record.child.once('error', (err) => {
      childError = err;
      reject(err);
    });
  });

  // The predicate also releases the poll once the child has closed, so no poll outlives the outcome it raced against.
  const listening = waitForLine(record, (stdout) => {
    if (closeOutcome !== null) {
      return closeOutcome;
    }

    return hasListeningLine(stdout) ? { listening: true } : null;
  }, timeoutMs).catch((err) => {
    if (err === childError) {
      throw err;
    }

    throw new Error(`the spawned process neither listened nor exited within ${timeoutMs} ms\nstdout:\n${record.stdout}\nstderr:\n${record.stderr}`);
  });

  return Promise.race([listening, closed]);
}

function isAddressInUseExit(outcome) {
  return outcome.code === 1
    && !hasListeningLine(outcome.stdout)
    && ADDRESS_IN_USE_PATTERN.test(outcome.stderr);
}

// Never retries: the checks that use it assert on the exit itself, so a retry would mask the behaviour under test.
async function startServerOrExit(env) {
  const record = spawnServerProcess(env);

  try {
    const outcome = await waitForListeningOrExit(record);

    // The outcome is attached to the record itself, so a check keeps holding the object the pipes are still writing into.
    return Object.assign(record, outcome);
  } catch (err) {
    await killAndWait(record.child);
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
      outcome.port = port;

      return outcome;
    }

    lastStderr = outcome.stderr;

    if (!isAddressInUseExit(outcome)) {
      throw new Error(`server.js exited with code ${outcome.code} before it listened\nstdout:\n${outcome.stdout}\nstderr:\n${outcome.stderr}`);
    }
  }

  throw new Error(`server.js could not bind a probed port in ${PROBE_RETRIES + 1} attempts\nstderr:\n${lastStderr}`);
}

// npm start runs the server as a grandchild, so the probe race is retried on a fresh port the way startServer retries its own.
async function startServerViaNpm() {
  let lastStderr = '';

  for (let attempt = 0; attempt <= PROBE_RETRIES; attempt += 1) {
    const port = await probeFreePort();
    const listeningLine = `Server listening on port ${port}`;
    // npm reads package.json from its working directory, so it is started at the project root however the suite was invoked.
    const record = collect(
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
      ['start', '--silent'],
      {
        cwd: projectRoot,
        env: buildChildEnv({ PORT: String(port) }),
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32'
      }
    );
    let outcome;

    try {
      outcome = await waitForListeningOrExit(record, NPM_START_TIMEOUT_MS);
    } catch (err) {
      await killProcessGroup(record.child);
      throw err;
    }

    if (outcome.listening && hasLine(record.stdout, listeningLine)) {
      return Object.assign(record, outcome, { port });
    }

    await killProcessGroup(record.child);

    lastStderr = record.stderr;

    if (!isAddressInUseExit({ code: outcome.code, stdout: record.stdout, stderr: record.stderr })) {
      throw new Error(
        `npm start exited with code ${outcome.code} before it listened on port ${port}\nstdout:\n${record.stdout}\nstderr:\n${record.stderr}`
      );
    }
  }

  throw new Error(`npm start could not bind a probed port in ${PROBE_RETRIES + 1} attempts\nstderr:\n${lastStderr}`);
}

// Never waits for a listening line and never retries, because the checks that use it expect the process to exit.
async function spawnServer(env) {
  const record = spawnServerProcess(env);
  const exited = waitForClose(record.child);
  // Bounded so a process that unexpectedly keeps running is killed and fails the check instead of hanging the suite.
  const guard = setTimeout(() => record.child.kill('SIGKILL'), LINE_TIMEOUT_MS);

  try {
    const { code, signal } = await exited;

    return Object.assign(record, { code, signal });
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

    // A response that never ends would hang the gate, so a stalled socket fails the check with the request it was waiting on.
    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.destroy(new Error(`no response for ${method} ${pathname} within ${REQUEST_TIMEOUT_MS} ms`));
    });

    req.on('error', reject);
    req.end();
  });
}

// The one bounded teardown behind both kill helpers: the signal goes out even when the leader has already exited, so a grandchild it
// left behind is still reached, and a child that ignores SIGTERM is killed after the grace period, with the exit that should follow
// itself bounded so a wedged process fails the check by name instead of hanging the suite.
async function terminate(child, signal) {
  if (child.pid === undefined) {
    return;
  }

  const exited = waitForExit(child);
  const exitedBeforeSignal = child.exitCode !== null || child.signalCode !== null;

  signal('SIGTERM');

  // Nothing is left to wait for, and a SIGKILL armed here could land on a recycled process group, so the signal above is all there is.
  if (exitedBeforeSignal) {
    return;
  }

  const escalation = setTimeout(() => signal('SIGKILL'), KILL_GRACE_MS);

  try {
    await bounded(exited, KILL_BOUND_MS, `child process ${child.pid} did not exit within ${KILL_BOUND_MS} ms of SIGTERM`);
  } finally {
    clearTimeout(escalation);
  }
}

async function killAndWait(child) {
  await terminate(child, (signal) => child.kill(signal));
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
  await terminate(child, (signal) => signalProcessGroup(child, signal));
}

test('GET /hello returns 200 with the fixed body', async () => {
  const server = await startServer();

  try {
    const response = await request(server.port, '/hello');

    strictEqual(response.status, 200);
    strictEqual(response.headers['content-type'], 'text/plain');
    strictEqual(response.headers['content-length'], '11', 'the explicit Content-Length keeps the 200 body from being chunked');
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
  // Anchored at both ends, so a bracketed timestamp or a query-bearing pathname cannot satisfy it.
  const logLineFor = (method, pathname) => new RegExp(`^\\d{4}-\\d{2}-\\d{2}T[\\d:.]+Z ${method} ${pathname}$`, 'm');

  try {
    for (const { method, pathname } of unmatched) {
      const response = await request(server.port, pathname, method);

      strictEqual(response.status, 404, `${method} ${pathname} must answer 404`);
      strictEqual(response.headers['content-type'], 'text/plain', `${method} ${pathname} must answer Content-Type text/plain`);
      strictEqual(response.headers['content-length'], '9', `${method} ${pathname} must declare Content-Length 9`);
      strictEqual(response.body, 'Not Found', `${method} ${pathname} must answer Not Found`);
    }

    const withQuery = await request(server.port, '/hello?x=1');

    strictEqual(withQuery.status, 200, 'GET /hello?x=1 is the same request as GET /hello');
    strictEqual(withQuery.body, 'Hello world');

    // The requests above are awaited and stdout is one FIFO pipe, so the last line's arrival proves the earlier lines are captured.
    const lastUnmatched = unmatched[unmatched.length - 1];

    await waitForLine(server, (stdout) => logLineFor(lastUnmatched.method, lastUnmatched.pathname).test(stdout), 5000);

    for (const { method, pathname } of unmatched) {
      ok(
        logLineFor(method, pathname).test(server.stdout),
        `every request must be logged before routing, and no "${method} ${pathname}" line is in stdout:\n${server.stdout}`
      );
    }
  } finally {
    await killAndWait(server.child);
  }
});

test('request log line matches the ISO-8601 format', async () => {
  const server = await startServer();

  try {
    // The query string is part of req.url, so this is the request that separates a logger slicing the pathname from one logging the URL.
    await request(server.port, '/hello?x=1');
    await waitForLine(server, (stdout) => LOG_LINE_PATTERN.test(stdout), 5000);

    match(server.stdout, LOG_LINE_PATTERN);

    const logLine = server.stdout.split('\n').find((line) => /GET \/hello/.test(line));

    ok(logLine !== undefined, `no log line for GET /hello in stdout:\n${server.stdout}`);
    ok(!logLine.includes('?'), `the log line must leave the query string out: ${logLine}`);

    // stdout is one FIFO pipe, so this later request's line proves every write for the first request is already captured.
    await request(server.port, '/invalid');
    await waitForLine(server, (stdout) => /^\d{4}-\d{2}-\d{2}T[\d:.]+Z GET \/invalid$/m.test(stdout), 5000);

    strictEqual(server.stderr, '', `a healthy run writes nothing to stderr, got ${JSON.stringify(server.stderr)}`);
    strictEqual(
      server.stdout.split('\n').filter((line) => LOG_LINE_PATTERN.test(line)).length,
      1,
      `each request logs exactly one line, so stdout must hold exactly one GET /hello line:\n${server.stdout}`
    );
  } finally {
    await killAndWait(server.child);
  }
});

test('invalid PORT values exit 1 with the fixed message', async () => {
  const invalidValues = ['abc', '80', '70000'];

  for (const value of invalidValues) {
    const { code, stdout, stderr } = await spawnServer({ PORT: value });

    strictEqual(code, 1, `PORT=${value} must exit 1`);
    strictEqual(
      stderr.replace(/\n$/, ''),
      `Invalid PORT "${value}": use an integer between ${MIN_PORT} and ${MAX_PORT}`,
      `PORT=${value} must report the invalid-port message`
    );
    strictEqual(stdout, '', `PORT=${value} must write nothing to stdout`);
  }
});

test('default and explicit ports bind as configured', async () => {
  const defaultRun = await startServerOrExit({ PORT: undefined });

  try {
    if (defaultRun.listening) {
      ok(
        hasLine(defaultRun.stdout, 'Server listening on port 3000'),
        `expected the 3000 default, but stdout was ${JSON.stringify(defaultRun.stdout)}`
      );
    } else {
      strictEqual(defaultRun.code, 1, `the default-port run exited with code ${defaultRun.code} and signal ${defaultRun.signal}`);
      strictEqual(
        defaultRun.stderr.replace(/\n$/, ''),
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
    await waitForLine(explicit, (stdout) => hasLine(stdout, listeningLine), 5000);
    ok(hasLine(explicit.stdout, listeningLine), `stdout was ${JSON.stringify(explicit.stdout)}`);
  } finally {
    await killAndWait(explicit.child);
  }
});

// The listener's other branch — any server error that is not EADDRINUSE, one line on stderr and exit 1 — cannot be provoked through
// the product's own inputs, and no test hook may be added to reach it, so its evidence is the read of server.js's error listener.
test('a port already in use exits 1 with the EADDRINUSE message', async () => {
  const holder = net.createServer();

  await new Promise((resolve, reject) => {
    holder.once('error', reject);
    holder.listen(0, resolve);
  });

  const port = holder.address().port;

  try {
    const { code, stderr } = await spawnServer({ PORT: String(port) });

    strictEqual(code, 1);
    strictEqual(stderr.replace(/\n$/, ''), `Port ${port} is already in use. Set a different PORT.`);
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

    // A stalled shutdown has to fail this check by name, because the teardown below cannot run while the exit is still awaited.
    const { code } = await bounded(exited, SIGINT_BOUND_MS, `the child did not exit within ${SIGINT_BOUND_MS} ms of SIGINT`);
    const elapsedMs = Date.now() - startedAt;

    strictEqual(code, 0, `SIGINT must exit 0, got ${code} after ${elapsedMs} ms`);
    ok(elapsedMs < 3000, `shutdown took ${elapsedMs} ms, which exceeds the 3 second bound`);
    await waitForLine(server, (stdout) => SHUTTING_DOWN_PATTERN.test(stdout), 3000);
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
  const record = await startServerViaNpm();

  try {
    ok(hasLine(record.stdout, `Server listening on port ${record.port}`), `stdout was ${JSON.stringify(record.stdout)}`);
  } finally {
    await killProcessGroup(record.child);
  }
});

// The live curl run behind this example is a manual step, so only the documented text is checked here.
test('README contains the required sections and the working curl example', () => {
  const readme = fs.readFileSync(readmePath, 'utf8');
  const sections = ['Purpose', 'Prerequisites', 'Installation', 'Run', 'Try it', 'Configure', 'Shutdown', 'Run the tests'];
  const examples = [
    { command: 'curl http://localhost:3000/hello', expected: 'Hello world' },
    { command: 'curl -i http://localhost:3000/invalid', expected: '404 Not Found' }
  ];
  const documented = fencedBlocks(readme);

  for (const section of sections) {
    ok(hasLine(readme, `## ${section}`), `README.md must document the "${section}" section`);
  }

  for (const { command, expected } of examples) {
    const commandIndex = documented.findIndex((block) => block.includes(command));

    ok(commandIndex !== -1, `README.md must document ${command} as a line of its own`);

    const printed = documented[commandIndex + 1];

    ok(printed !== undefined, `README.md must print the output of ${command} in the block that follows it`);
    ok(
      printed.some((line) => line.includes(expected)),
      `README.md must print ${expected} as the output of ${command} in the block that follows it`
    );
  }
});
