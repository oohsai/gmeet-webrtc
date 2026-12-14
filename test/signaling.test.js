import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
// socket.io ships its browser client, so the tests need no extra dependency.
const io = createRequire(import.meta.url)("../node_modules/socket.io/client-dist/socket.io.js");
import { createSignalingServer } from "../server.js";

let app;
let url;
const clients = [];

before(async () => {
  app = createSignalingServer();
  await new Promise((resolve) => app.server.listen(0, resolve));
  url = `http://localhost:${app.server.address().port}`;
});

after(() => {
  clients.forEach((client) => client.close());
  app.io.close();
});

const next = (socket, event) => new Promise((resolve) => socket.once(event, resolve));
const request = (socket, event, data) =>
  new Promise((resolve) => socket.emit(event, data, resolve));

const connect = async (name) => {
  const socket = io(url, { transports: ["websocket"], forceNew: true });
  clients.push(socket);
  await next(socket, "connect");
  if (name) await request(socket, "join", name);
  return socket;
};

test("serves the page and the socket.io client", async () => {
  for (const path of ["/", "/lib/main.js", "/socket.io/socket.io.js"]) {
    assert.equal((await fetch(url + path)).status, 200, path);
  }
});

test("serves health, config and security headers", async () => {
  const health = await fetch(`${url}/healthz`);
  assert.equal(health.status, 200);
  assert.match(health.headers.get("content-security-policy"), /default-src 'self'/);
  const { iceServers } = await (await fetch(`${url}/config`)).json();
  assert.ok(iceServers.length);
});

test("rejects empty, long and duplicate names", async () => {
  await connect("dup");
  const socket = await connect();
  for (const name of ["", "  ", "x".repeat(33), 5, "dup"]) {
    assert.ok((await request(socket, "join", name)).error, String(name));
  }
  assert.deepEqual(await request(socket, "join", "__proto__"), { username: "__proto__" });
});

test("relays a full call and takes the sender name from the server", async () => {
  const alice = await connect("alice");
  const bob = await connect("bob");

  const offer = next(bob, "offer");
  assert.deepEqual(await request(alice, "offer", { to: "bob", offer: "o", from: "eve" }), {});
  assert.deepEqual(await offer, { from: "alice", offer: "o" });

  const answer = next(alice, "answer");
  bob.emit("answer", { answer: "a" });
  assert.deepEqual(await answer, { from: "bob", answer: "a" });

  const candidate = next(bob, "icecandidate");
  alice.emit("icecandidate", { candidate: "c" });
  assert.deepEqual(await candidate, { from: "alice", candidate: "c" });

  const carol = await connect("carol");
  assert.match((await request(carol, "offer", { to: "bob" })).error, /busy/);

  const hangup = next(bob, "hangup");
  alice.emit("hangup");
  assert.deepEqual(await hangup, { from: "alice" });
});

test("survives malformed messages", async () => {
  const socket = await connect("mallory");
  socket.emit("offer");
  socket.emit("offer", null, () => {});
  socket.emit("answer", null);
  socket.emit("icecandidate");
  socket.emit("join", "no-ack");
  assert.ok((await request(socket, "offer", { to: "nobody" })).error);
});

test("ends the call and frees the name on disconnect", async () => {
  const dan = await connect("dan");
  const erin = await connect("erin");
  await request(dan, "offer", { to: "erin" });

  const hangup = next(erin, "hangup");
  dan.close();
  assert.deepEqual(await hangup, { from: "dan" });
  await connect().then(async (socket) => {
    assert.deepEqual(await request(socket, "join", "dan"), { username: "dan" });
  });
});

test("disconnects a client that floods the server", async () => {
  const socket = await connect("flood");
  const closed = next(socket, "disconnect");
  for (let i = 0; i < 250; i++) socket.emit("hangup");
  assert.equal(await closed, "io server disconnect");
});
