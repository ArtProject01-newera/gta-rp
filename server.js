const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Menyajikan file statis dari folder 'public'
app.use(express.static(path.join(__dirname, 'public')));

const players = {};

io.on('connection', (socket) => {
    console.log(`Pemain bergabung: ${socket.id}`);

    // Data awal pemain (posisi & warna karakter)
    players[socket.id] = {
        id: socket.id,
        x: 0,
        y: 1,
        z: 0,
        rotationY: 0,
        color: Math.floor(Math.random() * 16777215)
    };

    // Kirim data semua pemain yang sedang online ke pemain baru
    socket.emit('currentPlayers', players);

    // Beri tahu pemain lain bahwa ada warga baru masuk kota
    socket.broadcast.emit('newPlayer', players[socket.id]);

    // Update pergerakan pemain
    socket.on('playerMovement', (movementData) => {
        if (players[socket.id]) {
            players[socket.id].x = movementData.x;
            players[socket.id].y = movementData.y;
            players[socket.id].z = movementData.z;
            players[socket.id].rotationY = movementData.rotationY;
            socket.broadcast.emit('playerMoved', players[socket.id]);
        }
    });

    // --- FITUR ON-MIC (WebRTC Voice Signaling) ---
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

    // Saat pemain keluar kota
    socket.on('disconnect', () => {
        console.log(`Pemain keluar: ${socket.id}`);
        delete players[socket.id];
        io.emit('playerDisconnected', socket.id);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server Kota RP berjalan di port ${PORT}`);
});
      
