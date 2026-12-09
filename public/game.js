const socket = io();

// 1. SETUP DUNIA 3D (THREE.JS)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 40, 140);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

const light = new THREE.DirectionalLight(0xffffff, 1);
light.position.set(20, 40, 20);
scene.add(light);
scene.add(new THREE.AmbientLight(0x505050));

const groundGeo = new THREE.PlaneGeometry(160, 160);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x2c3e50 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const gridHelper = new THREE.GridHelper(160, 32, 0x7f8c8d, 0x34495e);
scene.add(gridHelper);

function createBuilding(x, z, w, h, d, color) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = new THREE.MeshStandardMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, h / 2, z);
    scene.add(mesh);
}
createBuilding(-18, -18, 10, 22, 10, 0x7f8c8d);
createBuilding(22, -20, 12, 16, 12, 0x95a5a6);
createBuilding(-22, 20, 14, 18, 10, 0x607d8b);

// 2. KENDARAAN
const carGeo = new THREE.BoxGeometry(2.2, 1.2, 4.5);
const carMat = new THREE.MeshStandardMaterial({ color: 0xe74c3c });
const carMesh = new THREE.Mesh(carGeo, carMat);
carMesh.position.set(5, 0.6, -5);
scene.add(carMesh);

let isDriving = false;
let carDriverId = null;

// 3. ZONA KERJA
const jobZoneGeo = new THREE.RingGeometry(1.6, 2.2, 32);
const jobZoneMat = new THREE.MeshBasicMaterial({ color: 0xf1c40f, side: THREE.DoubleSide });
const jobZone = new THREE.Mesh(jobZoneGeo, jobZoneMat);
jobZone.rotation.x = -Math.PI / 2;
jobZone.position.set(-8, 0.05, 5);
scene.add(jobZone);

let playerCash = 500;
let lastWorkTime = 0;

// 4. MANAJEMEN PEMAIN
const otherPlayers = {};
const playerAudios = {};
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
    if (localStream) initiateVoiceCall(playerInfo.id);
});

socket.on('playerMoved', (playerInfo) => {
    if (otherPlayers[playerInfo.id]) {
        otherPlayers[playerInfo.id].position.set(playerInfo.x, playerInfo.y, playerInfo.z);
        otherPlayers[playerInfo.id].rotation.y = playerInfo.rotationY;
        otherPlayers[playerInfo.id].visible = !playerInfo.inCar;
    }
});

socket.on('carUpdated', (data) => {
    carDriverId = data.driverId;
    if (!isDriving) {
        carMesh.position.set(data.x, data.y, data.z);
        carMesh.rotation.y = data.rotationY;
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
    if (playerAudios[id]) {
        playerAudios[id].remove();
        delete playerAudios[id];
    }
});

function addOtherPlayer(playerInfo) {
    const mesh = createCharacterMesh(playerInfo.color);
    mesh.position.set(playerInfo.x, playerInfo.y, playerInfo.z);
    mesh.visible = !playerInfo.inCar;
    scene.add(mesh);
    otherPlayers[playerInfo.id] = mesh;
}

// 5. KONTROL KEYBOARD & LAYAR SENTUH ANDROID
const keys = {};
const chatInput = document.getElementById('chat-input');

function toggleCar() {
    if (!myPlayerMesh) return;
    if (!isDriving) {
        if (myPlayerMesh.position.distanceTo(carMesh.position) < 4.5 && !carDriverId) {
            isDriving = true;
            carDriverId = socket.id;
            myPlayerMesh.visible = false;
            emitMovement();
            emitCarMovement();
        }
    } else {
        isDriving = false;
        carDriverId = null;
        myPlayerMesh.visible = true;
        myPlayerMesh.position.set(carMesh.position.x + 2.5, 1, carMesh.position.z);
        emitMovement();
        emitCarMovement();
    }
}

window.addEventListener('keydown', (e) => {
    if (document.activeElement === chatInput) return;
    const key = e.key.toLowerCase();
    keys[key] = true;
    if (key === 'f') toggleCar();
});

window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
});

// Event Touch untuk Android
document.querySelectorAll('.ctrl-btn[data-key]').forEach((btn) => {
    const key = btn.getAttribute('data-key');
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); keys[key] = true; });
    btn.addEventListener('touchend', (e) => { e.preventDefault(); keys[key] = false; });
    btn.addEventListener('mousedown', () => keys[key] = true);
    btn.addEventListener('mouseup', () => keys[key] = false);
});

const btnMobileCar = document.getElementById('btnMobileCar');
btnMobileCar.addEventListener('touchstart', (e) => { e.preventDefault(); toggleCar(); });
btnMobileCar.addEventListener('click', toggleCar);

function emitMovement() {
    socket.emit('playerMovement', {
        x: myPlayerMesh.position.x,
        y: myPlayerMesh.position.y,
        z: myPlayerMesh.position.z,
        rotationY: isDriving ? carMesh.rotation.y : myPlayerMesh.rotation.y,
        inCar: isDriving
    });
}

function emitCarMovement() {
    socket.emit('carMovement', {
        x: carMesh.position.x,
        y: carMesh.position.y,
        z: carMesh.position.z,
        rotationY: carMesh.rotation.y,
        driverId: carDriverId
    });
}

function updateMovement() {
    if (!myPlayerMesh) return;
    let moved = false;

    if (isDriving) {
        const carSpeed = 0.45;
        const turnSpeed = 0.04;

        if (keys['w']) {
            carMesh.position.x -= Math.sin(carMesh.rotation.y) * carSpeed;
            carMesh.position.z -= Math.cos(carMesh.rotation.y) * carSpeed;
            moved = true;
        }
        if (keys['s']) {
            carMesh.position.x += Math.sin(carMesh.rotation.y) * carSpeed;
            carMesh.position.z += Math.cos(carMesh.rotation.y) * carSpeed;
            moved = true;
        }
        if (keys['a']) { carMesh.rotation.y += turnSpeed; moved = true; }
        if (keys['d']) { carMesh.rotation.y -= turnSpeed; moved = true; }

        myPlayerMesh.position.copy(carMesh.position);
        camera.position.set(carMesh.position.x, carMesh.position.y + 6, carMesh.position.z + 12);
        camera.lookAt(carMesh.position);

        if (moved) {
            emitMovement();
            emitCarMovement();
        }
    } else {
        const walkSpeed = 0.2;
        if (keys['w']) { myPlayerMesh.position.z -= walkSpeed; moved = true; }
        if (keys['s']) { myPlayerMesh.position.z += walkSpeed; moved = true; }
        if (keys['a']) { myPlayerMesh.position.x -= walkSpeed; moved = true; }
        if (keys['d']) { myPlayerMesh.position.x += walkSpeed; moved = true; }

        camera.position.set(myPlayerMesh.position.x, myPlayerMesh.position.y + 5, myPlayerMesh.position.z + 10);
        camera.lookAt(myPlayerMesh.position);

        if (moved) emitMovement();
    }
}

// 6. SISTEM PEKERJAAN
function checkJobZone() {
    if (!myPlayerMesh || isDriving) return;
    if (myPlayerMesh.position.distanceTo(jobZone.position) < 2.5) {
        document.getElementById('jobText').textContent = 'Pekerja';
        const now = Date.now();
        if (now - lastWorkTime > 3000) {
            playerCash += 50;
            document.getElementById('cashText').textContent = playerCash;
            lastWorkTime = now;
        }
    }
}

// 7. CHAT ROLEPLAY
const chatMessages = document.getElementById('chat-messages');

chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        const text = chatInput.value.trim();
        if (text) {
            socket.emit('chatMessage', text);
            chatInput.value = '';
        }
        chatInput.blur();
    }
});

socket.on('chatMessage', (data) => {
    const div = document.createElement('div');
    if (data.text.startsWith('/me ')) {
        div.className = 'rp-action';
        div.textContent = `* ${data.senderName} ${data.text.substring(4)}`;
    } else if (data.text.startsWith('/do ')) {
        div.className = 'rp-do';
        div.textContent = `* ${data.text.substring(4)} (( ${data.senderName} ))`;
    } else {
        div.innerHTML = `<b>${data.senderName}:</b> ${data.text}`;
    }
    chatMessages.appendChild(div);
    chatMessages.scrollTop = chatMessages.scrollHeight;
});

// 8. PROXIMITY VOICE CHAT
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
            Object.keys(otherPlayers).forEach(targetId => initiateVoiceCall(targetId));
        } catch (err) {
            alert('Gagal akses mic! Pastikan izin mikrofon di browser Android aktif & link memakai HTTPS.');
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
        micBtn.textContent = '🎙️ Mic: MATI (On-Mic)';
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
        playerAudios[targetId] = audio;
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

function updateProximityVoice() {
    if (!myPlayerMesh) return;
    const maxDistance = 25;

    Object.keys(otherPlayers).forEach((id) => {
        const otherMesh = otherPlayers[id];
        const audioEl = playerAudios[id];

        if (otherMesh && audioEl) {
            const distance = myPlayerMesh.position.distanceTo(otherMesh.position);
            if (distance >= maxDistance) {
                audioEl.volume = 0;
            } else {
                audioEl.volume = 1 - (distance / maxDistance);
            }
        }
    });
}

function animate() {
    requestAnimationFrame(animate);
    updateMovement();
    checkJobZone();
    updateProximityVoice();
    renderer.render(scene, camera);
}
animate();
