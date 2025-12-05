// server/index.js
const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");

const app = express();
app.use(cors());
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: "*" },
});

io.on("connection", (socket) => {
  console.log("socket connected:", socket.id);

  // Join a room (simple 1:1 room)
  socket.on("join", (roomId) => {
    socket.join(roomId);
    const otherClients = Array.from(io.sockets.adapter.rooms.get(roomId) || []);
    // notify others that someone joined
    socket.to(roomId).emit("peer-joined", socket.id);
    console.log(`${socket.id} joined ${roomId}`, otherClients.length);
  });

  // Relay SDP offer/answer
  socket.on("signal", ({ roomId, data }) => {
    // broadcast to all others in the room
    socket.to(roomId).emit("signal", { from: socket.id, data });
  });

  socket.on("leave", (roomId) => {
    socket.leave(roomId);
    socket.to(roomId).emit("peer-left", socket.id);
  });

  socket.on("disconnect", () => {
    console.log("socket disconnected:", socket.id);
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => console.log(`Signalling server running on ${PORT}`));
