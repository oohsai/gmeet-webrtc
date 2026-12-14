const $ = (id) => document.getElementById(id);
const joinForm = $("join-form");
const usernameInput = $("username");
const userList = $("allusers");
const localVideo = $("localVideo");
const remoteVideo = $("remoteVideo");
const endCallBtn = $("end-call-btn");
const incomingBox = $("incoming-call");
const statusText = $("status");

const socket = io();
let iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
let localStream;
let username;
let users = [];
// The active or ringing call: { peer, pc, offer, candidates }
let call;

const setStatus = (text) => {
  statusText.textContent = text;
};

const renderUsers = () => {
  userList.replaceChildren(
    ...users.map((user) => {
      const li = document.createElement("li");
      li.textContent = user === username ? `${user} (You)` : user;

      if (username && user !== username) {
        const button = document.createElement("button");
        button.className = "call-btn";
        button.setAttribute("aria-label", `Call ${user}`);
        button.textContent = "Call";
        button.addEventListener("click", () => startCall(user));
        li.append(button);
      }
      return li;
    }),
  );
};

const closeCall = (message = "") => {
  call?.pc?.close();
  call = undefined;
  remoteVideo.srcObject = null;
  endCallBtn.classList.add("d-none");
  incomingBox.classList.add("d-none");
  setStatus(message);
};

const hangUp = (message) => {
  socket.emit("hangup");
  closeCall(message);
};

const createPeerConnection = (current) => {
  const pc = new RTCPeerConnection({ iceServers });
  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
  pc.ontrack = (event) => {
    remoteVideo.srcObject = event.streams[0];
  };
  pc.onicecandidate = (event) => {
    if (event.candidate && call === current) {
      socket.emit("icecandidate", { candidate: event.candidate });
    }
  };
  pc.onconnectionstatechange = () => {
    if (call !== current) return;
    if (pc.connectionState === "connected") setStatus(`In a call with ${current.peer}`);
    if (pc.connectionState === "failed") hangUp("The connection failed.");
  };
  current.pc = pc;
  return pc;
};

// Candidates can arrive before the remote description exists.
const flushCandidates = async (current) => {
  if (!current.pc?.remoteDescription) return;
  for (const candidate of current.candidates.splice(0)) {
    await current.pc.addIceCandidate(candidate);
  }
};

const startCall = async (peer) => {
  if (call) return setStatus("End the current call first.");
  if (!localStream) return setStatus("Allow camera and microphone access first.");

  const current = (call = { peer, candidates: [] });
  endCallBtn.classList.remove("d-none");
  setStatus(`Calling ${peer}...`);
  try {
    const pc = createPeerConnection(current);
    await pc.setLocalDescription();
    if (call !== current) return;
    socket.emit("offer", { to: peer, offer: pc.localDescription }, ({ error }) => {
      if (error && call === current) closeCall(error);
    });
  } catch (error) {
    console.error(error);
    if (call === current) hangUp("Could not start the call.");
  }
};

const acceptCall = async () => {
  const current = call;
  if (!current?.offer) return;
  if (!localStream) return setStatus("Allow camera and microphone access first.");

  incomingBox.classList.add("d-none");
  endCallBtn.classList.remove("d-none");
  try {
    const pc = createPeerConnection(current);
    await pc.setRemoteDescription(current.offer);
    current.offer = undefined;
    await flushCandidates(current);
    await pc.setLocalDescription();
    if (call === current) socket.emit("answer", { answer: pc.localDescription });
  } catch (error) {
    console.error(error);
    if (call === current) hangUp("Could not answer the call.");
  }
};

const join = (name) => {
  socket.emit("join", name, ({ error, username: accepted }) => {
    if (error) {
      username = undefined;
      joinForm.classList.remove("d-none");
      return setStatus(error);
    }
    username = accepted;
    joinForm.classList.add("d-none");
    setStatus(`Joined as ${username}`);
    renderUsers();
  });
};

joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  join(usernameInput.value);
});
const toggleTrack = (button, kind, offText, onText) => {
  button.addEventListener("click", () => {
    const track = localStream?.getTracks().find((item) => item.kind === kind);
    if (!track) return;
    track.enabled = !track.enabled;
    button.setAttribute("aria-pressed", String(!track.enabled));
    button.textContent = track.enabled ? onText : offText;
  });
};

toggleTrack($("mic-btn"), "audio", "Unmute", "Mute");
toggleTrack($("camera-btn"), "video", "Start camera", "Stop camera");
$("accept-btn").addEventListener("click", acceptCall);
$("decline-btn").addEventListener("click", () => hangUp());
endCallBtn.addEventListener("click", () => hangUp("Call ended."));

socket.on("connect", () => {
  if (username) join(username);
});
socket.on("disconnect", () => closeCall("Connection lost. Reconnecting..."));
socket.on("users", (names) => {
  users = names;
  renderUsers();
});
socket.on("offer", ({ from, offer }) => {
  call = { peer: from, offer, candidates: [] };
  $("incoming-text").textContent = `${from} is calling`;
  incomingBox.classList.remove("d-none");
});
socket.on("answer", async ({ from, answer }) => {
  const current = call;
  if (current?.peer !== from) return;
  try {
    await current.pc.setRemoteDescription(answer);
    await flushCandidates(current);
  } catch (error) {
    console.error(error);
    if (call === current) hangUp("Could not connect the call.");
  }
});
socket.on("icecandidate", async ({ from, candidate }) => {
  if (call?.peer !== from) return;
  call.candidates.push(candidate);
  await flushCandidates(call).catch(console.error);
});
socket.on("hangup", ({ from }) => {
  if (call?.peer === from) closeCall("Call ended.");
});

const startMyVideo = async () => {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    localVideo.srcObject = localStream;
  } catch (error) {
    console.error(error);
    setStatus("Camera or microphone is not available. Use HTTPS or localhost, then allow access.");
  }
};

const loadConfig = async () => {
  try {
    const response = await fetch("/config");
    ({ iceServers } = await response.json());
  } catch (error) {
    console.error(error);
  }
};

loadConfig();
startMyVideo();
