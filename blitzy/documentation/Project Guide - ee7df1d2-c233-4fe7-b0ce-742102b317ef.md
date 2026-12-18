# 1. Executive Summary

A minimal Node.js HTTP server delivered as a beginner-facing tutorial: what it does, what was exercised to prove it, and what a release owner still has to settle.

## 1.1 Project Overview

A single-file Node.js HTTP server published as a beginner-facing tutorial. `server.js` answers `GET /hello` with `Hello world`, answers every other request `404 Not Found`, logs one line per request before routing, validates its port before binding and shuts down cleanly — using only the runtime's `http` module: no packages, no build, no lockfile. It ships with project metadata, a README a beginner can follow, and one smoke suite that drives the real HTTP path. Its readers are Node.js learners and the reviewers who need its claims to be literally true.

## 1.2 Completion Status

**94% complete** — 50 hours delivered of 53 total.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'pie1': '#5B39F3', 'pie2': '#FFFFFF', 'pieStrokeColor': '#B23AF2', 'pieOuterStrokeColor': '#B23AF2'}}}%%
pie title Project Completion — 94% Complete
    "Completed Work (50h)" : 50
    "Remaining Work (3h)" : 3
```

| Metric | Hours |
|---|---|
| Total Hours | 53 |
| Completed Hours (Baseline: Human with agentic-assist) | 50 |
| Remaining Hours | 3 |

Calculation: 50 ÷ (50 + 3) × 100 = **94%**. The 3 remaining hours are verification, not construction: a macOS parity run and a default-port confirmation.

## 1.3 Key Accomplishments

- Both wire contracts answer exactly as documented: `200` with an 11-byte `Hello world`, `404` with a 9-byte `Not Found`, query ignored for matching.
- Port policy and bind diagnostics are fixed before and at the bind: 3000 default, 1024–65535 accepted, `EADDRINUSE` and other server errors named and exiting `1`.
- `SIGINT` prints `Shutting down` and exits `0` within 3 seconds even with a connection held open.
- One ISO-8601 stdout line records every request before routing, query stripped, stderr reserved for diagnostics.
- The suite fails the owning check whenever the product is mutated and gates at exit `0` with 11 tests and no failures; medians are sub-millisecond and 50 concurrent requests all succeed.

## 1.4 Critical Unresolved Issues

**3 of 19** functional and non-functional requirements carry an open item.

| Issue | Impact | Owner | ETA |
|---|---|---|---|
| The `500` error boundary has no automated or runtime evidence through the product — it is unreachable from both interfaces and `server.js:54-66` deliberately carries no test hook | A regression inside that block would pass every check; its correctness rests on a source review at each release | Code owner | Review step, no code change |
| The macOS half of the platform-parity claim is unverified: every observation in this project is Linux | Behavioural parity is proven on one of the two promised platforms only | Release owner with macOS access | 2.5 h |
| The positive default-port listen path is confirmed only where port 3000 is free; where it is taken, the suite accepts the in-use exit as proof the default was applied | The `3000` default can go a long stretch without a positive observation on a busy machine | Release owner | 0.5 h |

## 1.5 Access Issues

| System/Resource | Type of Access | Issue Description | Resolution Status | Owner |
|---|---|---|---|---|
| macOS host | Platform access | None available in this environment, so the Linux/macOS parity claim cannot be exercised on macOS here | Open — schedule a macOS run (2.5 h) | Release owner |
| Port 3000 | Shared host resource | Occupied by other work on a shared machine, so the unset-`PORT` listen path is confirmed only when the port happens to be free | Open — confirm once on a quiet host (0.5 h) | Release owner |

No credential, repository or third-party service access issue applies.

## 1.6 Recommended Next Steps

1. **[High]** Run `npm test` and the documented `curl` flows on macOS (2.5 h) — the only partially complete requirement.
2. **[Medium]** Confirm the positive default-port path on a quiet host (0.5 h).
3. **[Medium]** Keep the `server.js:54-66` error-boundary source review in the release checklist.
4. **[Low]** Beyond a local tutorial, add TLS, authentication and an explicit single-interface bind.
5. **[Low]** Keep `engines.node` at `>=18.0.0` and `scripts.test` at `node --test`.

# 2. Project Hours Breakdown

## 2.1 Completed Work Detail

| Component | Hours | Description |
|---|---|---|
| Manifest, scripts and runtime floor | 1.0 | `package.json` with the eight fixed fields, keyword order, `engines.node >=18.0.0` and the two scripts; no dependency keys |
| Port configuration and validation | 2.0 | `resolvePort` (server.js:11-24) with the 3000 default, digits-only 1024–65535 rule and the fatal stderr line before any socket exists |
| Request logger and stream discipline | 2.0 | `logRequest` (server.js:26-33) writing one ISO-8601 line per request before routing, query stripped; stdout/stderr separation by design |
| Route handler and the two wire contracts | 4.0 | `handleRequest` (server.js:35-67): one exact-match condition, `200` and `404` branches with explicit `Content-Length`, HEAD and fall-through behaviour |
| Handler error boundary, review-evidenced | 1.5 | The `500` branch: constant body, `Content-Length` 21, bare `catch`, `headersSent` guard and `res.destroy`, no rethrow, no exit, process stays listening |
| Shutdown handler and exit-code discipline | 3.0 | `shutdown` (server.js:71-84): idempotence flag, `Shutting down` before `close()`, the unreferenced 2000 ms fallback, exit `0` on both paths |
| Startup wiring and bind diagnostics | 2.0 | Ordered wiring (server.js:86-104), the listening line written after the bind, `EADDRINUSE` naming the port, the fixed generic server-error line |
| Reader documentation and documented contracts | 3.0 | The eight README sections, both `curl` examples with their stated output, the port range, the shutdown instruction and the no-install statement |
| Smoke-suite harness | 8.0 | Port-0 probe inside 1024–65535, spawn with separated utf8 pipes, line-based readiness, three spawn contracts, bounded request and SIGTERM→SIGKILL teardown, process-group teardown for `npm start` |
| Smoke-suite checks and assertion depth | 8.0 | The eleven checks covering both wire contracts, logging, port policy, bind failure, shutdown, latency, manifest, launcher and documentation, each failing the owning check when the product is mutated |
| Latency and concurrency evidence | 2.5 | 100 sequential requests over one keep-alive socket with the median of samples 49/50, and 50 concurrent fresh-socket requests asserted `200` with the fixed body |
| Security posture and absent-surface proof | 3.0 | Constant response bodies, no internals in any response, no filesystem, outbound, body-read or dynamic-evaluation surface, and the greps that keep them absent |
| Programme structure, style and the closed file set | 2.5 | Four functions with no fifth, logger → matching → response order, exactly four comments, uniform style, no dead code, four tracked paths |
| API-floor and platform conformance | 2.0 | Suite written to the Node 18.0.0 API surface, `node:path` resolution from `__dirname`, the single Windows skip, no platform branch in the product |
| Criterion-coverage evidence plan | 1.0 | Each acceptance criterion mapped to a check against the running product, in place of a coverage percentage the toolchain may not provide |
| End-to-end verification of the delivered tree | 4.5 | Gate runs, request-path and lifecycle batteries, aborted-connection and hostile-input probes, and the runtime confirmation of every documented message |
| **Total completed** | **50** | Matches Completed Hours in Section 1.2 |

Hours are counted against the delivered capabilities. Fifty hours of build and verification are complete; three remain, both verification passes rather than construction.

## 2.2 Remaining Work Detail

| Category | Hours | Priority |
|---|---|---|
| Platform-parity verification: run `npm test` and the documented flows on a macOS host and record the result against the parity claim | 2.5 | Medium |
| Default-port confirmation: on a quiet host, confirm the positive `Server listening on port 3000` path end to end | 0.5 | Low |
| **Total remaining** | **3** | Matches Remaining Hours in Section 1.2 and the Remaining Work value in Section 7 |

# 3. Test Results

Gate: `npm test` from the project root — exit `0`, `# tests 11`, `# pass 11`, `# fail 0`, `# cancelled 0`, `# skipped 0`, `# todo 0`, in about 600 ms. `node --test test/server.test.js` reports the same eleven checks and the same zero failures. Both code files pass `node --check`. No coverage tool exists or is permitted in this project, so the table's coverage column names the acceptance criteria each area evidences instead of a percentage.

| Area / Category | Framework | Tests | Passed | Failed | Coverage | What This Proves |
|---|---|---|---|---|---|---|
| `GET /hello` wire contract | node:test (`node --test`) | 1 | 1 | 0 | Criterion 2 | Status `200`, `Content-Type: text/plain`, `Content-Length` 11 and the body `Hello world` are asserted exactly, so a wrong status, header or body fails |
| Catch-all contract | node:test | 1 | 1 | 0 | Criterion 3 | Every non-`GET /hello` shape — other paths, `POST /hello`, `GET /hello/` — answers `404` with `text/plain`, `Content-Length` 9 and `Not Found`, and a query string still reaches `200` |
| Request log line and stream discipline | node:test | 1 | 1 | 0 | Criterion 4 | One ISO-8601 `<timestamp> <METHOD> <pathname>` line per request, written before matching, query excluded, exactly one line for the matched request and stderr empty on a healthy run |
| Port configuration | node:test | 2 | 2 | 0 | Criterion 5 | `abc`, `80` and `70000` exit `1` with the exact invalid-port message and empty stdout; the default and an explicit port both bind and print the listening line |
| Bind failure | node:test | 1 | 1 | 0 | Criterion 6 | A held port produces exit `1` and the exact `Port <PORT> is already in use. Set a different PORT.` line |
| Shutdown lifecycle | node:test | 1 | 1 | 0 | Criterion 7 | `SIGINT` with an idle keep-alive connection held exits `0` inside 3 seconds and prints `Shutting down`; skipped on Windows by design |
| Latency and concurrency envelope | node:test | 1 | 1 | 0 | Criterion 8 | A median under 10 ms over 100 sequential requests and 50 concurrent requests all answered `200` with the fixed body |
| Manifest, launcher and documentation | node:test | 3 | 3 | 0 | Criteria 9, 10 | The eight manifest fields and the absence of both dependency keys; `npm start` binds and serves; the README carries its eight headings with each `curl` command paired to its output block |

**Not Covered**

- **The `500` error boundary is not exercised by any test through the product.** No request either interface accepts can make the handler throw, and `server.js` deliberately carries no diagnostic route, environment switch or test hook. Before release a human should re-read `server.js:54-66` — constant body, `Content-Length` 21, bare `catch`, `headersSent` guard, `res.destroy`, no rethrow, no exit — and, if that block changes, confirm it with an instrumented copy kept outside the repository.
- **macOS is untested.** No automated or manual check in this project has run on macOS, so the platform-parity claim is demonstrated on Linux only.
- **Windows is untested beyond the sanctioned skip.** The `SIGINT` check is skipped there by design; nothing else in the suite has been executed on Windows.
- **The positive default-port path** is asserted only when port 3000 happens to be free; where it is taken, the run accepts the in-use exit as proof the default was applied.
- **Client aborts mid-response and a closed stdout pipe** are outside the suite: no test aborts a request mid-flight and none closes the process's stdout, so those two behaviours were confirmed by probes kept outside the repository and by reading the handler.
- **The suite does not assert every port shape the code rejects.** `3000.5` — named in the README — and empty or whitespace values are refused by the code and were verified by hand, but the suite samples `abc`, `80` and `70000` only.

# 4. Runtime Validation & UI Verification

The product has no user interface, no markup and no static assets — its observable surface is HTTP responses, the two process streams and exit codes, so every validation below was driven over a real socket against a spawned `server.js`.

- ✅ **Startup and readiness** — `node server.js` prints `Server listening on port <PORT>` exactly once, inside the listen callback, so the line appears only after the socket is bound; the announced port is the one `ss`/`lsof` show as listening and the one a client reaches.
- ✅ **`GET /hello`** — `200`, `Content-Type: text/plain`, `Content-Length` 11, body `Hello world`, no `Transfer-Encoding`; `/hello?x=1`, a bare `?`, a 4000-character query and an 8000-character query all answer identically.
- ✅ **Catch-all** — `/invalid`, `/`, `/hello/`, `POST`/`PUT`/`DELETE`/`PATCH`/`OPTIONS`/`TRACE /hello`, `HEAD /hello`, wrong case, traversal and encoded-CRLF targets, absolute-form targets, `OPTIONS *` and 10,000-character paths all answer `404` with `Content-Length` 9 and `Not Found`; a `HEAD` carries the headers and no body.
- ✅ **Request logging and stream discipline** — one line per request on stdout, query stripped, no brackets, unmatched and aborted requests included and written before the response completes; stderr stays at zero bytes on every healthy run and carries diagnostics only on the three fatal paths.
- ✅ **Configuration and fatal diagnostics** — more than forty rejected `PORT` values (`abc`, `80`, `1023`, `65536`, `70000`, `3000.5`, `+3000`, `3e3`, empty, whitespace, non-ASCII digits, a 4096-digit value) exit `1` with the raw value echoed verbatim and no socket ever created; a held port exits `1` with the exact in-use line; a non-`EADDRINUSE` bind error exits `1` with one fixed line and leaks no errno, address or path.
- ✅ **Shutdown lifecycle** — `SIGINT` prints `Shutting down` and exits `0` in 3–30 ms on the fast path and at 2008–2036 ms when a connection genuinely holds `close()` open, so the unreferenced 2000 ms fallback both fires when needed and stays inside the 3-second bound; two, five and ten signals still produce one line, and the port is rebindable immediately.
- ✅ **Launcher** — `npm start --silent` prints the same listening line, serves the same contracts and exits `0` on `SIGINT`, leaving no orphaned process and no held port.
- ✅ **Concurrency and resource behaviour** — 50, 100 and 200 concurrent requests all answered `200` with the fixed body; descriptors return to the 22-descriptor baseline after every burst and after 60 aborted requests; resident memory plateaus rather than climbing across 72,000 requests; no `5xx` and no `EMFILE` under any probe.
- ⚠ **The `500` boundary** — never exercised through the running product, because no accepted request can reach it and no hook may be added; its behaviour was confirmed only with instrumented copies kept outside the repository and by reading `server.js:54-66`.
- ⚠ **Platform parity** — every observation is Linux; the macOS half of the claim has not been exercised.

Never exercised at runtime, and not built: browser or UI flows (none exist), authentication and authorization, TLS, persistence, outbound network calls, request-body handling, and behaviour on Windows beyond the sanctioned `SIGINT` skip.

# 5. Compliance & Quality Review

Each row states where the deliverable stands now against the benchmark that governs it.

## 5.1 Compliance Matrix

| Deliverable | Benchmark | Status | Progress |
|---|---|---|---|
| Wire contracts — `server.js:35-53` | Functional correctness against the specified status, headers, byte length and body | ✅ Pass | 100% |
| Error boundary — `server.js:54-66` | No internals in any response (CWE-209): constant body, no serialised error, process stays listening | ✅ Pass (source review; unreachable from outside) | 100% |
| Configuration — `server.js:11-24` | Bounded validation that completes before any side effect or socket | ✅ Pass | 100% |
| Lifecycle — `server.js:69-84, 100-104` | Deterministic shutdown inside its bound, two exit codes and no third path | ✅ Pass | 100% |
| Observability — `server.js:19, 30, 77, 92, 96, 101` | One line per event, normal output on stdout, diagnostics on stderr | ✅ Pass | 100% |
| Performance | Median under 10 ms over 100 sequential requests, 50 concurrent successes | ✅ Pass | 100% |
| Dependency hygiene — `package.json` | Zero packages, no lockfile, nothing to install, no supply chain | ✅ Pass | 100% |
| Security posture — `server.js` | No secrets, no authentication surface, no dynamic evaluation, no filesystem, outbound or body-read surface | ✅ Pass | 100% |
| Code quality and structure — both code files | Four parts and no fifth, four comments and no more, uniform style, no dead or placeholder code | ✅ Pass | 100% |
| Documentation — `README.md` | Every documented command, message and length reproduces the code's behaviour | ✅ Pass | 100% |
| Test harness — `test/server.test.js` | Each acceptance criterion evidenced against a spawned process over a real socket, and each assertion able to fail | ✅ Pass | 100% |
| Platform parity | Identical behaviour on Linux and macOS, with the one Windows skip | ⚠ Partial — Linux exercised only | 60% |

## 5.2 AAP & Rule Divergences and Gaps

Five departures from the agreed plan were taken deliberately. None blocks release, and each is visible in the repository.

| What the AAP/Rule Required | What Was Delivered Instead | Why It Diverged | Impact | Remediation |
|---|---|---|---|---|
| Three spawn helpers, with the `npm start` spawn written inline in its check (§0.9.1 row 9, §0.9.2) | A fourth helper, `startServerViaNpm`, plus `NPM_START_TIMEOUT_MS` (`test/server.test.js:299-341`) | The probe-and-spawn sequence must retry the free-port race for a check that waits on the listening line, and the `npm start` check is one; the three named helpers keep their exact wait and never-retry contracts | None behavioural — same command, environment, detached handling, 15 s readiness window and teardown | None |
| The harness uses only the eight standard-library capabilities enumerated for it (§0.4.1, §0.9.2) | The suite requires `node:fs` for two read-only reads of `package.json` and `README.md` | Acceptance criteria for the manifest and the README require reading those files, and the no-filesystem prohibition is scoped to `server.js`; the enumeration is non-exhaustive rather than the code wrong | None — nothing is written to disk and no package is added | None; if a plan is ever revised, add the row |
| Run a linter with fixes disabled over the changed files | No linter or formatter was installed or run; `node --check` on both code files, the static greps and the suite stand in | The plan forbids any lint tooling, `devDependency` or extra config file (§0.3.1, §0.7.2, §0.10.1) and outranks the rule source, which supplies no rule for this project | None — neither code file carries a formatting, dead-code or unused-binding defect | None |
| Every deliverable in this repository is a creation (§0.8.1) | `README.md` arrives as a modification (+101/−2), because the baseline commit carried a two-line platform stub that the work replaced in full | The stub existed before the work began | None — no pre-existing deliverable content survives | None |
| The shutdown state is held "in the shutdown handler" (§0.5.2) | `let shuttingDown` is declared at module scope (`server.js:69`) and read by `shutdown` | A handler-local binding cannot survive between calls, and ignoring a repeated `SIGINT` requires it to | None — exactly one `Shutting down` line under two, five and ten signals | None |

None of these blocks release or asks a human to choose. The two a reviewer is most likely to question are the rule-source departure on linting and the plan's own capability list: the first is required by the plan's zero-dependency constraint, which a linter installation would break, and the second is a gap in an enumeration rather than in the code — the suite must read `package.json` and `README.md` to evidence the manifest and documentation criteria, and it does so without writing anything. Every other requirement was delivered as specified.

# 6. Risk Assessment

| Risk | Category | Severity | Probability | Mitigation | Status |
|---|---|---|---|---|---|
| The `500` boundary has no automated evidence, so a regression inside `server.js:54-66` would pass every check | Technical | Medium | Low | Keep the block's source review in the release checklist and confirm it with an instrumented copy outside the repository whenever it changes | Open |
| A client that resets mid-response relies on Node's socket handling — the handler attaches no `res` error listener and does not check `res.destroyed` | Technical | Low | Low | 60+ aborts during the runtime probes left the process, its streams and its listener unchanged; add a listener only if a fault is ever observed | Monitored |
| The latency bound is wall-clock: a saturated host, not the code, would be the cause of a failure | Technical | Low | Low | The measured margin is roughly 75× (0.11–0.14 ms against a 10 ms bound); treat a latency failure as an environment signal first | Monitored |
| An unhandled `EPIPE` on stdout when a piped reader exits early would end the process outside the two specified exit codes | Operational | Low | Low | Run the server under a supervisor or with stdout redirected to a file rather than into a short-lived pipe | Monitored |
| The macOS half of the platform-parity claim is unverified | Operational | Low | Medium | Run the suite and the documented flows on a macOS host — the outstanding 2.5-hour task | Open |
| The listener binds every interface with no authentication, TLS, rate limiting or security headers | Integration | Medium | By specification | Correct for a local tutorial server; reuse elsewhere needs an explicit single-interface bind, TLS termination and authentication in front of it | Accepted |
| The suite is written to the Node 18.0.0 API surface but has been executed only on Node 22 | Integration | Low | Low | The code is correct on both: the unref'd fallback only does work where `close()` waits on idle sockets, as on 18; run the suite on the declared floor before relying on that path | Monitored |
| The raw `PORT` value is echoed verbatim into the invalid-port diagnostic, so a value carrying its own newline would split that one stderr line | Security | Low | Low | The value is the operator's own environment, never network input; quote the value at the call site if the message ever needs to be machine-parsed | Accepted |

# 7. Visual Project Status

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'pie1': '#5B39F3', 'pie2': '#FFFFFF', 'pieStrokeColor': '#B23AF2', 'pieOuterStrokeColor': '#B23AF2'}}}%%
pie title Project Hours Breakdown
    "Completed Work (50h)" : 50
    "Remaining Work (3h)" : 3
```

The 3 remaining hours are two verification passes: 2.5 hours of macOS parity verification and 0.5 hours confirming the positive default-port listen path on a quiet host. They are Medium and Low priority respectively, and neither adds code to the four delivered files.

# 8. Summary & Recommendations

The project delivered exactly what a beginner-facing HTTP tutorial needs to be true: one 104-line application file, its manifest, its README and a 707-line smoke suite, with no packages, no build step, no lockfile and no tooling configuration to keep working. Both wire contracts behave as documented — `200` with an 11-byte `Hello world`, `404` with a 9-byte `Not Found`, the query string ignored for matching — the port policy is enforced before a socket exists, and `SIGINT` closes the listener and exits `0` inside its three-second bound even when a client holds a connection open. **50 of 53 hours are complete, which is 94% of the plan's scope.**

Verification is first-hand: `npm test` exits `0` with eleven tests, eleven passes, no failures and no skips, and each of those checks was shown to fail when the product is mutated — a raw-URL logger, a log line on stderr, a duplicate line, a `text/html` 404, a missing `Content-Length`, a stalled response and a stalled shutdown each fail the check that owns them. Beyond the suite, the running process was driven across the whole documented surface: both contracts, the full 404 matrix, HEAD, traversal and encoded-CRLF targets, forty-plus rejected port values, a held port, a forced non-`EADDRINUSE` bind error, 200 concurrent requests, 72,000 requests of load, 60 aborted connections, `npm start`, and shutdown with and without a connection held. No `5xx`, no leaked internal, no orphaned process and no held port survived any of it.

Two gaps remain, both of them verification rather than construction. The `500` boundary cannot be reached through either interface and `server.js` deliberately carries no hook, so its correctness rests on the source review of `server.js:54-66`; that review belongs in the release checklist. And the platform-parity claim is demonstrated on Linux only, so the macOS run is the single outstanding engineering task, at 2.5 hours, with a 0.5-hour confirmation of the positive default-port path behind it.

Production readiness, stated precisely: **ready for its stated scope** — a local, single-process, dependency-free reference server with no persistence, no TLS, no authentication and no outbound calls — and not ready for an untrusted network. That boundary is the specification, not an oversight: before such a deployment the owner would need TLS termination, authentication and authorization, rate and connection limits, security headers, a single-interface bind, log rotation and a `SIGTERM`/`SIGQUIT` path with connection draining. The critical path to a release is therefore short and fully known: one macOS run, one default-port confirmation, and the error-boundary review carried forward.

| Metric | Value |
|---|---|
| Delivered files | 4 (`server.js`, `package.json`, `README.md`, `test/server.test.js`) |
| Application lines / suite lines | 104 / 707 |
| Packages, lockfiles, build steps | 0 / 0 / 0 |
| Automated checks passing | 11 of 11, no skips |
| Median latency, 100 sequential requests | 0.11–0.14 ms against a 10 ms bound |
| Concurrent requests answered | 200 of 200 |
| Completion | 50 of 53 hours — 94% |

# 9. Development Guide

### Prerequisites

- **Node.js 18 or newer.** The manifest declares `"node": ">=18.0.0"` and the README states the same floor. Check it:

```bash
node --version
```

- **npm**, which ships with Node.js — used only to run the two scripts in `package.json`.
- **curl**, for the request examples below. It is present on macOS and most Linux distributions; any HTTP client works in its place.
- No database, message broker, cache, container or cloud credential is involved.

### Environment setup

There is none. The process reads exactly one environment variable, `PORT`, and every other setting is a module-level constant in `server.js`. No `.env` file is read, no configuration directory exists and no profile is selected.

```bash
cd /path/to/the/project        # the directory holding server.js and package.json
node --check server.js         # silent, exit 0: syntax is valid
node --check test/server.test.js
```

### Dependency installation

Nothing to install. `package.json` declares no `dependencies` and no `devDependencies`, there is no lockfile and there is no `node_modules` directory. Running `npm install` is unnecessary and would create a `package-lock.json` that the project is specified not to carry.

### Start the server

From the project root, either entry point starts the same process:

```bash
node server.js
```

```bash
npm start
```

The server binds `PORT` — `3000` when the variable is unset — and prints, once the socket is bound:

```
Server listening on port 3000
```

To use another port:

```bash
PORT=8080 node server.js
```

```
Server listening on port 8080
```

### Verify it works

With the server running in one shell, issue the two documented requests in another:

```bash
curl -s -i http://127.0.0.1:3000/hello
```

```
HTTP/1.1 200 OK
Content-Type: text/plain
Content-Length: 11
Date: ...
Connection: keep-alive
Keep-Alive: timeout=5

Hello world
```

```bash
curl -s -i http://127.0.0.1:3000/invalid
```

```
HTTP/1.1 404 Not Found
Content-Type: text/plain
Content-Length: 9
Date: ...
Connection: keep-alive
Keep-Alive: timeout=5

Not Found
```

The server's own stdout gains one line per request, with the query string removed and no brackets:

```
2026-12-07T21:46:39.561Z GET /hello
2026-12-07T21:46:39.574Z GET /invalid
```

Run the automated suite from the project root:

```bash
npm test
```

```
# tests 11
# pass 11
# fail 0
# cancelled 0
# skipped 0
# todo 0
```

A focused run of the same file during a change:

```bash
node --test test/server.test.js
```

The gate passes only when `npm test` exits `0` **and** the summary reports a non-zero `# tests` with `# fail 0`; `node --test` also exits `0` when it discovers no test files, so the count is part of the evidence.

### Example usage

| Request | Response |
|---|---|
| `curl -s http://127.0.0.1:3000/hello` | `Hello world` (11 bytes) |
| `curl -s "http://127.0.0.1:3000/hello?x=1"` | `Hello world` — the query string is ignored for matching |
| `curl -s -i http://127.0.0.1:3000/hello/` | `404 Not Found` — no trailing-slash tolerance |
| `curl -s -i -X POST http://127.0.0.1:3000/hello` | `404 Not Found` — method must be `GET` |
| `curl -s -I http://127.0.0.1:3000/hello` | `404` with `Content-Length: 9` and no body (a HEAD request is not `GET /hello`) |

Stop the server with CTRL+C. It prints `Shutting down` and exits `0`; if a client is holding a connection open, a 2000 ms fallback forces the same exit so the prompt always returns.

### Troubleshooting

| Symptom | Cause and resolution |
|---|---|
| `Port <PORT> is already in use. Set a different PORT.` and exit `1` | Another process holds the port. Find it with `lsof -ti tcp:<PORT> -sTCP:LISTEN`, stop it or pick another port with `PORT=8080 node server.js` |
| `Invalid PORT "<value>": use an integer between 1024 and 65535` and exit `1` | The value must be digits only and inside 1024–65535. `abc`, `80`, `3000.5`, `70000`, `+3000`, `3e3` and an empty value are all refused before any socket is created |
| `npm test` reports `# tests 0` and exits `0` | The suite file is missing or the command ran outside the project root. Run it from the directory holding `package.json`; a zero-test run still exits `0`, which is why the count is checked |
| `GET /hello/` or `POST /hello` answers `404` | Matching is exact in method and path by design. Use `GET /hello`; a query string is allowed, a trailing slash is not |
| CTRL+C appears to hang while a client is connected | `Shutting down` is printed immediately and the 2000 ms fallback forces exit `0`; a non-idle connection makes the wait visible but keeps it inside three seconds |
| No request line appears in the terminal | The line goes to the process's stdout. If you redirected or piped it, look there, or start the server with `node server.js` in the foreground |
| The suite fails to bind a probed port | The harness re-probes and retries at most twice; if it still cannot bind it reports the port and the child's captured stderr, which means the machine is out of usable ephemeral ports at that moment |

# 10. Appendices

Reference material for operating, verifying and extending the delivered server.

## A. Command Reference

| Purpose | Command | Expected result |
|---|---|---|
| Check the runtime | `node --version` | `v18.x` or newer (v22.23.5 used here) |
| Check the npm version | `npm --version` | `11.x` observed |
| Syntax-check the application | `node --check server.js` | Silent, exit `0` |
| Syntax-check the suite | `node --check test/server.test.js` | Silent, exit `0` |
| Start the server | `node server.js` | `Server listening on port 3000` |
| Start on another port | `PORT=8080 node server.js` | `Server listening on port 8080` |
| Start through npm | `npm start` | `Server listening on port <PORT>` |
| Run the whole gate | `npm test` | Exit `0`, `# tests 11`, `# pass 11`, `# fail 0` |
| Run the suite directly | `node --test test/server.test.js` | The same eleven checks |
| Hit the endpoint | `curl -s -i http://127.0.0.1:3000/hello` | `200`, `text/plain`, `Content-Length: 11`, `Hello world` |
| Prove the catch-all | `curl -s -i http://127.0.0.1:3000/invalid` | `404`, `Content-Length: 9`, `Not Found` |
| Prove the query is ignored | `curl -s "http://127.0.0.1:3000/hello?x=1"` | `Hello world` |
| Stop the server | CTRL+C, or `kill -INT <pid>` | `Shutting down`, exit `0` |
| See what a fatal port error looks like | `PORT=abc node server.js` | Exit `1`, `Invalid PORT "abc": use an integer between 1024 and 65535` |
| Find the process holding a port | `lsof -ti tcp:<PORT> -sTCP:LISTEN` | The owning pid, or no output when the port is free |

## B. Port Reference

| Port | Role |
|---|---|
| `3000` | The default when `PORT` is unset; the port every documented `curl` example targets |
| `1024` | The lowest accepted value; a held `PORT=1024` proves the boundary |
| `65535` | The highest accepted value; the upper boundary is accepted, `65536` is refused |
| Any integer 1024–65535 | Accepted from `PORT` and printed in the listening line |
| Ports below 1024 | Refused before any bind attempt, so privileged ports are never requested — including `80` |
| Ephemeral range (32768–60999) | Where the test suite's port-0 probe lands; each spawned server gets a fresh one |

The server binds every interface on the resolved port; there is no host argument and no second listener.

## C. Key File Locations

| Path | Holds |
|---|---|
| `server.js` | The whole application: `MIN_PORT`/`MAX_PORT`/`DEFAULT_PORT`/`SHUTDOWN_FALLBACK_MS` (3-6), the three response-body constants (7-9), `resolvePort` (11-24), `logRequest` (26-33), `handleRequest` (35-67), `shutdown` (71-84) and the startup wiring (86-104) |
| `package.json` | Identity, runtime floor and the two scripts; the only configuration file in the project |
| `README.md` | The eight reader sections: Purpose, Prerequisites, Installation, Run, Try it, Configure, Shutdown, Run the tests |
| `test/server.test.js` | The smoke suite: probe, spawn, capture, readiness and teardown helpers, then eleven checks that spawn `server.js` as a child process |
| `.git/` | Version control only — nothing the application reads |

Nothing else exists: no `src/`, `lib/`, `dist/`, `docs/`, `scripts/`, `config/`, `.github/`, no lockfile, no container definition and no editor configuration.

## D. Technology Versions

| Technology | Version | Role |
|---|---|---|
| Node.js | `>=18.0.0` declared; `v22.23.5` used for every observation | The only runtime; supplies the HTTP server, the test runner and the process APIs |
| npm | `11.21.3` | Runs the two declared scripts; nothing is ever installed with it |
| `node:http` | Ships with the runtime | Creates the server and writes every response |
| `node:test` + `node:assert/strict` | Ships with the runtime; the suite uses only APIs present at 18.0.0 | The test runner and the assertions, invoked by `node --test` |
| `node:net`, `node:child_process`, `node:path`, `node:fs` | Ship with the runtime | Used by the suite only: port-0 probe and held-port holder, spawning the product and `npm start`, resolving `server.js` from the test file, and two read-only reads of `package.json` and `README.md` |
| JavaScript | CommonJS, no `"type"` field | The module system, chosen by the manifest's fixed field list |
| Third-party packages | None | No dependency, no lockfile, no build step, no linter, no container, no CI definition |

## E. Environment Variable Reference

| Variable | Read by | Required | Effect | Example |
|---|---|---|---|---|
| `PORT` | `server.js:86` (`resolvePort(process.env.PORT)`) | No — defaults to `3000` | Sets the port the server binds. Must be digits only and between 1024 and 65535; anything else writes the invalid-port message to stderr and exits `1` before binding | `PORT=8080 node server.js` |

No other environment variable is read anywhere in the project, and no secret, credential or token is required or accepted. The test suite passes a copy of the parent environment to each spawned child with `PORT` overlaid (and removed entirely for the default-port check).

## F. Developer Tools Guide

| Tool | Used for | Note |
|---|---|---|
| `node` | Running the server, the suite and the syntax checks | No transpiler, bundler or loader sits between the source and the runtime |
| `npm` | `npm start`, `npm test` | Nothing is installed at any point |
| `node --check` | Syntax validation of both code files | Stands in for the linter the project may not have |
| `node --test` | The suite runner; discovers `test/server.test.js` from the project root | Exits `0` even when it finds no tests, so the reported test count matters |
| `curl` | The documented request examples and ad-hoc probing | Any HTTP client works in its place |
| `lsof`, `ss` | Confirming which pid owns a port and that no listener was left behind | `lsof -ti tcp:<PORT> -sTCP:LISTEN` names the owner |
| `git` | Inspecting the history and confirming the four tracked paths | `git ls-files` lists the delivered set |

Deliberately absent, because the project is specified without them: ESLint or Prettier, TypeScript, Jest or Mocha, nodemon, Docker, and any CI workflow. Adding one would add a dependency and break the zero-package constraint that the whole tutorial demonstrates.

## G. Glossary

| Term | Meaning here |
|---|---|
| **Catch-all** | The single default branch that answers every request that is not `GET /hello` with `404 Not Found` |
| **Content-Length framing** | Declaring the body's byte length in the response head so the body is not chunked and both keep-alive and one-shot clients read the same bytes |
| **EADDRINUSE** | The operating system's "address already in use" error, caught and turned into the fixed one-line diagnostic and exit `1` |
| **Gate** | The project's whole automated check: `npm test`, which must exit `0` with a non-zero test count and no failures |
| **Header block** | The status line and headers written at once by `res.writeHead` before any body byte is sent |
| **Idempotent shutdown** | A shutdown that runs once however many `SIGINT` signals arrive, so `Shutting down` is printed exactly once |
| **Pathname** | The path part of the request target, taken as everything before the first `?`, so the query string never reaches matching or the log |
| **Probed port** | A port obtained by binding a server to port 0, reading the port the kernel assigns, then closing it — the value is only guaranteed free at that instant |
| **Readiness line** | `Server listening on port <PORT>`, printed only after the socket is bound, which lets a harness wait for readiness instead of sleeping |
| **Reference implementation** | A deliberately small program whose purpose is to be read and learned from, with production-grade lifecycle and error handling but none of the production features |
| **Stream discipline** | Normal output on stdout, every diagnostic on stderr, one line per event, so the two can be asserted independently |
| **Unreferenced timer** | A timer removed from the handles that keep the event loop alive, so it fires only while something else holds the loop open and never delays a natural exit |
