// src/App.js
import React, { useEffect, useRef, useState } from "react";
import io from "socket.io-client";

const SIGNALING_URL = "http://localhost:4000"; // change if needed
const STUN_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  // you can add TURN servers here (required for many NATs)
];

function App() {
  const localVideoRef = useRef();
  const remoteVideoRef = useRef();
  const pcRef = useRef(null);
  const socketRef = useRef(null);
  const localStreamRef = useRef(null);

  const [roomId, setRoomId] = useState("");
  const [joined, setJoined] = useState(false);
  const [isCalling, setIsCalling] = useState(false);

  useEffect(() => {
    return () => {
      // cleanup on unmount
      if (socketRef.current) socketRef.current.disconnect();
      if (pcRef.current) pcRef.current.close();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  const initSocket = () => {
    socketRef.current = io(SIGNALING_URL);

    socketRef.current.on("connect", () => {
      console.log("connected to signalling:", socketRef.current.id);
    });

    socketRef.current.on("peer-joined", (peerId) => {
      console.log("peer joined", peerId);
      // optionally auto-call the peer who joined
    });

    socketRef.current.on("signal", async ({ from, data }) => {
      // handle incoming offer/answer/candidate
      if (!pcRef.current) await createPeerConnection();

      if (data.type === "offer") {
        console.log("Received offer");
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(data));
        const answer = await pcRef.current.createAnswer();
        await pcRef.current.setLocalDescription(answer);
        socketRef.current.emit("signal", { roomId, data: pcRef.current.localDescription });
      } else if (data.type === "answer") {
        console.log("Received answer");
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(data));
      } else if (data.candidate) {
        try {
          await pcRef.current.addIceCandidate(data);
        } catch (err) {
          console.warn("Error adding ICE candidate", err);
        }
      }
    });

    socketRef.current.on("peer-left", (id) => {
      console.log("peer left", id);
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = null;
      }
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
    });
  };

  const createPeerConnection = async () => {
    pcRef.current = new RTCPeerConnection({ iceServers: STUN_SERVERS });

    // local tracks -> peer connection
    localStreamRef.current.getTracks().forEach((track) => {
      pcRef.current.addTrack(track, localStreamRef.current);
    });

    // remote stream
    const remoteStream = new MediaStream();
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;

    pcRef.current.ontrack = (event) => {
      event.streams[0].getTracks().forEach((t) => remoteStream.addTrack(t));
    };

    // ICE candidates -> send to remote via signalling
    pcRef.current.onicecandidate = (event) => {
      if (event.candidate) {
        socketRef.current.emit("signal", { roomId, data: event.candidate.toJSON() });
      }
    };

    return pcRef.current;
  };

  const startLocalStream = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
    } catch (err) {
      alert("Failed to get camera/mic: " + err.message);
      throw err;
    }
  };

  const joinRoom = async () => {
    if (!roomId) {
      alert("enter a room id (any string)");
      return;
    }

    if (!socketRef.current) initSocket();
    await startLocalStream();

    socketRef.current.emit("join", roomId);
    setJoined(true);
  };

  const makeCall = async () => {
    if (!joined) {
      alert("join a room first");
      return;
    }
    setIsCalling(true);
    if (!pcRef.current) await createPeerConnection();

    const offer = await pcRef.current.createOffer();
    await pcRef.current.setLocalDescription(offer);

    // send offer to others in room
    socketRef.current.emit("signal", { roomId, data: pcRef.current.localDescription });
  };

  const hangup = () => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      if (localVideoRef.current) localVideoRef.current.srcObject = null;
    }
    if (socketRef.current) {
      socketRef.current.emit("leave", roomId);
    }
    setIsCalling(false);
    setJoined(false);
  };

  return (
    <div style={{ padding: 20, fontFamily: "system-ui" }}>
      <h2>Simple WebRTC 1:1 Video Call</h2>
      <div style={{ marginBottom: 8 }}>
        <input value={roomId} onChange={(e) => setRoomId(e.target.value)} placeholder="room id (any string)" />
        <button onClick={joinRoom} disabled={joined} style={{ marginLeft: 8 }}>Join Room</button>
        <button onClick={makeCall} disabled={!joined || isCalling} style={{ marginLeft: 8 }}>Call</button>
        <button onClick={hangup} style={{ marginLeft: 8 }}>Hang Up</button>
      </div>

      <div style={{ display: "flex", gap: 12 }}>
        <div>
          <div>Local</div>
          <video ref={localVideoRef} autoPlay playsInline muted style={{ width: 320, height: 240, background: "#000" }} />
        </div>
        <div>
          <div>Remote</div>
          <video ref={remoteVideoRef} autoPlay playsInline style={{ width: 320, height: 240, background: "#000" }} />
        </div>
      </div>
    </div>
  );
}

export default App;
