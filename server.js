import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MAX_NAME_LENGTH = 32;
const MAX_MESSAGES_PER_WINDOW = 200;
const WINDOW_MS = 10_000;
const DEFAULT_ICE_SERVERS = [{ urls: "stun:stun.l.google.com:19302" }];
const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; frame-ancestors 'none'",
  "Permissions-Policy": "camera=(self), microphone=(self)",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export function createSignalingServer({ iceServers = DEFAULT_ICE_SERVERS } = {}) {
  const app = express();
  const server = createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 1e5 });
  const users = new Map();

  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set(SECURITY_HEADERS);
    next();
  });
  app.use(express.static(join(__dirname, "public")));
  app.get("/healthz", (req, res) => res.send("ok"));
  app.get("/config", (req, res) => res.json({ iceServers }));
  app.get("/", (req, res) => {
    res.sendFile(join(__dirname, "client", "index.html"));
  });

  io.on("connection", (socket) => {
    const broadcastUsers = () => io.emit("users", [...users.keys()]);
    const peerSocket = () => users.get(socket.data.peer);

    const endCall = () => {
      const peer = peerSocket();
      socket.data.peer = undefined;
      if (peer?.data.peer !== socket.data.username) return;
      peer.data.peer = undefined;
      peer.emit("hangup", { from: socket.data.username });
    };

    let windowStart = 0;
    let messages = 0;
    socket.use((packet, next) => {
      if (Date.now() - windowStart > WINDOW_MS) {
        windowStart = Date.now();
        messages = 0;
      }
      if (++messages > MAX_MESSAGES_PER_WINDOW) return socket.disconnect(true);
      next();
    });

    socket.on("join", (name, ack) => {
      if (typeof ack !== "function") return;
      const username = typeof name === "string" ? name.trim() : "";
      if (!username || username.length > MAX_NAME_LENGTH) {
        return ack({ error: `Use 1 to ${MAX_NAME_LENGTH} characters.` });
      }
      if (socket.data.username) return ack({ error: "You already joined." });
      if (users.has(username)) return ack({ error: "That name is in use." });

      socket.data.username = username;
      users.set(username, socket);
      ack({ username });
      broadcastUsers();
    });

    socket.on("offer", (message, ack) => {
      if (typeof ack !== "function") return;
      const { username, peer: currentPeer } = socket.data;
      const target = users.get(message?.to);
      if (!username) return ack({ error: "Join first." });
      if (!target || target === socket) return ack({ error: "That user is not available." });
      if (currentPeer || target.data.peer) return ack({ error: "That user is busy." });

      socket.data.peer = message.to;
      target.data.peer = username;
      target.emit("offer", { from: username, offer: message.offer });
      ack({});
    });

    // The server picks the recipient, so a client cannot signal a stranger.
    for (const [event, key] of [["answer", "answer"], ["icecandidate", "candidate"]]) {
      socket.on(event, (message) => {
        peerSocket()?.emit(event, {
          from: socket.data.username,
          [key]: message?.[key],
        });
      });
    }

    socket.on("hangup", endCall);

    socket.on("disconnect", () => {
      if (!socket.data.username) return;
      endCall();
      users.delete(socket.data.username);
      broadcastUsers();
    });

    socket.emit("users", [...users.keys()]);
  });

  return { app, server, io };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 9000;
  const iceServers = process.env.ICE_SERVERS && JSON.parse(process.env.ICE_SERVERS);
  const { server, io } = createSignalingServer({ iceServers: iceServers || undefined });

  server.listen(port, () => console.log(`Server listening on port ${port}`));

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => io.close(() => process.exit(0)));
  }
}
