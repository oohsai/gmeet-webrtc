# gmeet-webrtc

One-to-one video calls in the browser. WebRTC carries the media. A Socket.IO server carries the signaling.

![A call between two users](docs/screenshot.png)

## Run

Node.js 22 or later is necessary.

```sh
npm ci
npm start
```

Open <http://localhost:9000> in two tabs. Enter a different name in each tab, then start a call.

Use `npm run dev` for automatic restarts and `npm test` for the tests.

## Docker

```sh
docker build -t gmeet-webrtc .
docker run -p 9000:9000 gmeet-webrtc
```

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `9000` | HTTP port |
| `ICE_SERVERS` | Google public STUN | JSON array of [RTCIceServer](https://developer.mozilla.org/en-US/docs/Web/API/RTCIceServer) objects |

```sh
ICE_SERVERS='[{"urls":"turn:turn.example.com:3478","username":"u","credential":"p"}]' npm start
```

## Deployment

- Serve the app over HTTPS. Browsers block the camera and microphone on plain HTTP, except on `localhost`.
- Configure your reverse proxy to forward WebSocket upgrades on `/socket.io/`.
- Add a TURN server. STUN alone fails on many corporate and mobile networks.
- Run one instance only. The server keeps the user list in memory.
- `GET /healthz` returns `ok`.

## Known limits

- There is no authentication. Any visitor can take a free name, see all names and call any user.
- The server disconnects a client that sends more than 200 messages in 10 seconds. It does not limit new connections. Do that at your reverse proxy.
- `GET /config` is public, so a visitor can read the TURN credentials. Use short-lived credentials.
