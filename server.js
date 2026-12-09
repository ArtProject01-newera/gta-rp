const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const players = {};
let carState = {
    x: 5,
    y: 0.6,
    z: -5,
    rotationY: 0,
    driverId: null
};

io.on('connection', (socket) => {
    console.log(`Warga bergabung: ${socket.id}`);

    players[socket.id] = {
        id: socket.id,
        name: `Warga_${socket.id.substring(0, 4)}`,
        x: 0,
        y: 1,
        z: 0,
        rotationY: 0,
        color: Math.floor(Math.random() * 16777215),
        inCar: false
    };

    // Kirim data pemain & kendaraan ke pemain yang baru masuk
    socket.emit('currentPlayers', players);
    socket.emit('carUpdated', carState);

    // Beri tahu pemain lain
    socket.broadcast.emit('newPlayer', players[socket.id]);

    // Pergerakan Pemain
    socket.on('playerMovement', (movementData) => {
        if (players[socket.id]) {
            players[socket.id].x = movementData.x;
            players[socket.id].y = movementData.y;
            players[socket.id].z = movementData.z;
            players[socket.id].rotationY = movementData.rotationY;
            players[socket.id].inCar = movementData.inCar || false;
            socket.broadcast.emit('playerMoved', players[socket.id]);
        }
    });

    // Pergerakan & Status Mobil
    socket.on('carMovement', (data) => {
        carState = {
            x: data.x,
            y: data.y,
            z: data.z,
            rotationY: data.rotationY,
            driverId: data.driverId
        };
        socket.broadcast.emit('carUpdated', carState);
    });

    // Chat & Roleplay Command (/me, /do)
    socket.on('chatMessage', (msg) => {
        const sender = players[socket.id];
        if (!sender) return;
        io.emit('chatMessage', {
            senderId: socket.id,
            senderName: sender.name,
            text: msg
        });
    });

    // --- FITUR ON-MIC (WebRTC Signaling) ---
    socket.on('voiceOffer', (data) => {
        io.to(data.target).emit('voiceOffer', {
            offer: data.offer,
            sender: socket.id
        });
    });

    socket.on('voiceAnswer', (data) => {
        io.to(data.target).emit('voiceAnswer', {
            answer: data.answer,
            sender: socket.id
        });
    });

    socket.on('iceCandidate', (data) => {
        io.to(data.target).emit('iceCandidate', {
            candidate: data.candidate,
            sender: socket.id
        });
    });

    // Warga keluar
    socket.on('disconnect', () => {
        console.log(`Warga keluar: ${socket.id}`);
        if (carState.driverId === socket.id) {
            carState.driverId = null;
            io.emit('carUpdated', carState);
        }
        delete players[socket.id];
        io.emit('playerDisconnected', socket.id);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server Kota RP berjalan di port ${PORT}`);
});
      
