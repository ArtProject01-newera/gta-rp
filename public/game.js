const socket = io();

// 1. SETUP DUNIA 3D (THREE.JS)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb); // Langit biru

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// Pencahayaan
const light = new THREE.DirectionalLight(0xffffff, 1);
light.position.set(10, 20, 10);
scene.add(light);
scene.add(new THREE.AmbientLight(0x404040));

// Jalan Raya / Tanah Kota
const groundGeo = new THREE.PlaneGeometry(100, 100);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// Gedung Sederhana sebagai patokan kota
const buildingGeo = new THREE.BoxGeometry(8, 15, 8);
const buildingMat = new THREE.MeshStandardMaterial({ color: 0x7f8c8d });
const building = new THREE.Mesh(buildingGeo, buildingMat);
building.position.set(-15, 7.5, -15);
scene.add(building);

// 2. MANAJEMEN PEMAIN
const otherPlayers = {};
let myPlayerMesh = null;

function createCharacterMesh(color) {
    const geo = new THREE.BoxGeometry(1, 2, 1);
    const mat = new THREE.MeshStandardMaterial({ color: color });
    return new THREE.Mesh(geo, mat);
}

socket.on('currentPlayers', (players) => {
    Object.keys(players).forEach((id) => {
        if (id === socket.id) {
            myPlayerMesh = createCharacterMesh(players[id].color);
            myPlayerMesh.position.set(players[id].x, 1, players[id].z);
            scene.add(myPlayerMesh);
        } else {
            addOtherPlayer(players[id]);
        }
    });
});

socket.on('newPlayer', (playerInfo) => {
    addOtherPlayer(playerInfo);
    if (localStream) initiateVoiceCall(playerInfo.id); // Hubungkan suara ke pemain baru
});

socket.on('playerMoved', (playerInfo) => {
    if (otherPlayers[playerInfo.id]) {
        otherPlayers[playerInfo.id].position.set(playerInfo.x, 1, playerInfo.z);
        otherPlayers[playerInfo.id].rotation.y = playerInfo.rotationY;
    }
});

socket.on('playerDisconnected', (id) => {
    if (otherPlayers[id]) {
        scene.remove(otherPlayers[id]);
        delete otherPlayers[id];
    }
    if (peerConnections[id]) {
        peerConnections[id].close();
        delete peerConnections[id];
    }
});

function addOtherPlayer(playerInfo) {
    const mesh = createCharacterMesh(playerInfo.color);
    mesh.position.set(playerInfo.x, 1, playerInfo.z);
    scene.add(mesh);
    otherPlayers[playerInfo.id] = mesh;
}

// 3. KONTROL PERGERAKAN (WASD)
const keys = {};
window.addEventListener('keydown', (e) => keys[e.key.toLowerCase()] = true);
window.addEventListener('keyup', (e) => keys[e.key.toLowerCase()] = false);

function updateMovement() {
    if (!myPlayerMesh) return;
    let moved = false;
    const speed = 0.2;

    if (keys['w']) { myPlayerMesh.position.z -= speed; moved = true; }
    if (keys['s']) { myPlayerMesh.position.z += speed; moved = true; }
    if (keys['a']) { myPlayerMesh.position.x -= speed; moved = true; }
    if (keys['d']) { myPlayerMesh.position.x += speed; moved = true; }

    // Kamera mengikuti karakter dari belakang (Third-Person View)
    camera.position.set(myPlayerMesh.position.x, myPlayerMesh.position.y + 5, myPlayerMesh.position.z + 10);
    camera.lookAt(myPlayerMesh.position);

    if (moved) {
        socket.emit('playerMovement', {
            x: myPlayerMesh.position.x,
            y: myPlayerMesh.position.y,
            z: myPlayerMesh.position.z,
            rotationY: myPlayerMesh.rotation.y
        });
    }
}

// 4. SISTEM ON-MIC / VOICE CHAT (WEBRTC)
let localStream = null;
let isMicOn = false;
const peerConnections = {};
const rtcConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

const micBtn = document.getElementById('micBtn');
micBtn.addEventListener('click', async () => {
    if (!localStream) {
        try {
            localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            isMicOn = true;
            updateMicUI();
            // Hubungkan suara ke semua pemain yang sudah ada di server
            Object.keys(otherPlayers).forEach(targetId => initiateVoiceCall(targetId));
        } catch (err) {
            alert('Gagal mengakses mikrofon! Pastikan izin mic di browser aktif.');
        }
    } else {
        isMicOn = !isMicOn;
        localStream.getAudioTracks()[0].enabled = isMicOn;
        updateMicUI();
    }
});

function updateMicUI() {
    if (isMicOn) {
        micBtn.textContent = '🎙️ Mic: HIDUP (On-Mic)';
        micBtn.className = 'mic-on';
    } else {
        micBtn.textContent = '🎙️ Mic: MATI (Klik untuk On-Mic)';
        micBtn.className = 'mic-off';
    }
}

async function initiateVoiceCall(targetId) {
    const pc = createPeerConnection(targetId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('voiceOffer', { target: targetId, offer: offer });
}

function createPeerConnection(targetId) {
    const pc = new RTCPeerConnection(rtcConfig);
    peerConnections[targetId] = pc;

    if (localStream) {
        localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    }

    pc.onicecandidate = (event) => {
        if (event.candidate) {
            socket.emit('iceCandidate', { target: targetId, candidate: event.candidate });
        }
    };

    pc.ontrack = (event) => {
        const audio = document.createElement('audio');
        audio.srcObject = event.streams[0];
        audio.autoplay = true;
    };

    return pc;
}

socket.on('voiceOffer', async (data) => {
    const pc = createPeerConnection(data.sender);
    await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('voiceAnswer', { target: data.sender, answer: answer });
});

socket.on('voiceAnswer', async (data) => {
    const pc = peerConnections[data.sender];
    if (pc) await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
});

socket.on('iceCandidate', async (data) => {
    const pc = peerConnections[data.sender];
    if (pc) await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
});

// LOOP ANIMASI GAME
function animate() {
    requestAnimationFrame(animate);
    updateMovement();
    renderer.render(scene, camera);
}
animate();
