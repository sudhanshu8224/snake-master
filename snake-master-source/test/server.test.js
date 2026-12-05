const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const WebSocket = require("ws");
const { createApp } = require("../server");

const password = "a-long-test-password-123";

async function setup() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "snake-master-test-"));
  const app = createApp({
    adminPassword: password,
    host: "127.0.0.1",
    port: 0,
    dataDir,
    trustedProxyIps: "127.0.0.1",
  });
  const address = await app.listen();
  return {
    app,
    dataDir,
    baseUrl: `http://127.0.0.1:${address.port}`,
    wsUrl: `ws://127.0.0.1:${address.port}/ws`,
    async close() {
      await app.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

function openSocket(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { headers });
    socket.once("open", () => resolve(socket));
    socket.once("error", reject);
  });
}

function nextText(socket, predicate = () => true) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off("message", onMessage);
      reject(new Error("Timed out waiting for WebSocket message."));
    }, 3000);
    function onMessage(data, isBinary) {
      if (isBinary) return;
      const message = JSON.parse(data.toString());
      if (!predicate(message)) return;
      clearTimeout(timeout);
      socket.off("message", onMessage);
      resolve(message);
    }
    socket.on("message", onMessage);
  });
}

test("admin login protects device data and pairing relays live frames", async (t) => {
  const env = await setup();
  t.after(() => env.close());

  assert.equal((await fetch(`${env.baseUrl}/api/health`)).status, 200);
  assert.match(await (await fetch(env.baseUrl)).text(), /View a phone screen/);
  assert.match(await (await fetch(`${env.baseUrl}/admin`)).text(), /Admin portal/);
  const denied = await fetch(`${env.baseUrl}/api/admin/devices`);
  assert.equal(denied.status, 401);

  const login = await fetch(`${env.baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];

  const deviceId = crypto.randomUUID();
  const secret = crypto.randomBytes(32).toString("base64url");
  const device = await openSocket(env.wsUrl, { "CF-IPCountry": "CA" });
  device.send(JSON.stringify({
    type: "device_register",
    deviceId,
    secret,
    name: "Test Android",
  }));
  const registered = await nextText(device, (message) => message.type === "registered");
  assert.match(registered.pairingCode, /^\d{6}$/);

  const listResponse = await fetch(`${env.baseUrl}/api/admin/devices`, {
    headers: { Cookie: cookie },
  });
  assert.equal(listResponse.status, 200);
  const { devices } = await listResponse.json();
  assert.equal(devices.length, 1);
  assert.equal(devices[0].name, "Test Android");
  assert.equal(devices[0].pairingCode, registered.pairingCode);
  assert.equal(devices[0].online, true);
  assert.equal(devices[0].countryCode, "CA");
  assert.equal(fs.readFileSync(path.join(env.dataDir, "state.json"), "utf8").includes(secret), false);

  const viewer = await openSocket(env.wsUrl);
  viewer.send(JSON.stringify({ type: "viewer_pair", code: registered.pairingCode }));
  const paired = await nextText(viewer, (message) => message.type === "paired");
  assert.equal(paired.deviceName, "Test Android");
  await nextText(device, (message) => message.type === "viewer_connected");

  const frame = Buffer.from([0xff, 0xd8, 0x01, 0xff, 0xd9]);
  const receivedFrame = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Timed out waiting for frame relay.")), 3000);
    viewer.once("message", (data, isBinary) => {
      clearTimeout(timeout);
      if (!isBinary) reject(new Error("Expected a binary frame."));
      else resolve(data);
    });
  });
  device.send(frame);
  assert.deepEqual(await receivedFrame, frame);

  viewer.close();
  const renewed = await nextText(device, (message) => message.type === "pairing_code");
  assert.match(renewed.code, /^\d{6}$/);
  const replay = await openSocket(env.wsUrl);
  replay.send(JSON.stringify({ type: "viewer_pair", code: registered.pairingCode }));
  const replayError = await nextText(replay, (message) => message.type === "error");
  assert.match(replayError.message, /invalid/);
  replay.close();

  const deviceClosed = new Promise((resolve) => device.once("close", resolve));
  const blocked = await fetch(`${env.baseUrl}/api/admin/devices/${deviceId}/block`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ blocked: true }),
  });
  assert.equal(blocked.status, 200);
  await deviceClosed;
  const blockedDevicesResponse = await fetch(`${env.baseUrl}/api/admin/devices`, {
    headers: { Cookie: cookie },
  });
  const blockedDevices = await blockedDevicesResponse.json();
  assert.equal(blockedDevices.devices[0].blocked, true);

  const blockedDevice = await openSocket(env.wsUrl);
  blockedDevice.send(JSON.stringify({ type: "device_register", deviceId, secret, name: "Test Android" }));
  await new Promise((resolve) => blockedDevice.once("close", resolve));
  device.close();
});

test("blocked countries fail closed when trusted country metadata is absent", async (t) => {
  const env = await setup();
  t.after(() => env.close());
  const login = await fetch(`${env.baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const update = await fetch(`${env.baseUrl}/api/admin/blocked-countries`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ countries: ["US"] }),
  });
  assert.equal(update.status, 200);

  await assert.rejects(openSocket(env.wsUrl), /Unexpected server response: 403/);
  const allowedRegion = await openSocket(env.wsUrl, { "CF-IPCountry": "CA" });
  const regionClosed = new Promise((resolve) => allowedRegion.once("close", resolve));
  const updateAgain = await fetch(`${env.baseUrl}/api/admin/blocked-countries`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ countries: ["US", "CA"] }),
  });
  assert.equal(updateAgain.status, 200);
  const closeDetails = await regionClosed;
  assert.equal(closeDetails, 1008);
  allowedRegion.close();
  await assert.rejects(openSocket(env.wsUrl, { "CF-IPCountry": "CA" }), /Unexpected server response: 403/);
  const allowedOtherRegion = await openSocket(env.wsUrl, { "CF-IPCountry": "GB" });
  allowedOtherRegion.close();
});
