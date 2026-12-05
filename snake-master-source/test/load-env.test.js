const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { loadEnvFile } = require("../load-env");

test("loads quoted local values without overriding existing environment", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "snake-master-env-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, ".env");
  fs.writeFileSync(file, '# local settings\nADMIN_PASSWORD="a long # password"\nPORT=9999\n');
  const environment = { PORT: "8787" };

  loadEnvFile(file, environment);

  assert.equal(environment.ADMIN_PASSWORD, "a long # password");
  assert.equal(environment.PORT, "8787");
});

test("rejects malformed configuration instead of silently ignoring it", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "snake-master-env-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, ".env");
  fs.writeFileSync(file, "ADMIN_PASSWORD='missing closing quote\n");

  assert.throws(() => loadEnvFile(file, {}), /Invalid quoted value/);
});
