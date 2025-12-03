// Підключення до Socket.io
const socket = io();

// DOM елементи
const loginModal = document.getElementById('loginModal');
const loginForm = document.getElementById('loginForm');
const usernameInput = document.getElementById('usernameInput');
const chatContainer = document.getElementById('chatContainer');
const messageForm = document.getElementById('messageForm');
const messageInput = document.getElementById('messageInput');
const messages = document.getElementById('messages');
const usersList = document.getElementById('usersList');
const currentUsername = document.getElementById('currentUsername');
const onlineCount = document.getElementById('onlineCount');
const typingIndicator = document.getElementById('typingIndicator');
const videoCallPanel = document.getElementById('videoCallPanel');
const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');

// Змінні
let username = '';
let isTyping = false;
let typingTimeout;
let localStream = null;
let remoteStream = null;
let peerConnection = null;
let currentCallUserId = null;

// WebRTC конфігурація
const configuration = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ]
};

// Вхід користувача
loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = usernameInput.value.trim();
    
    if (name) {
        username = name;
        socket.emit('register', username);
        
        loginModal.style.display = 'none';
        chatContainer.style.display = 'grid';
        currentUsername.textContent = username;
        
        messageInput.focus();
    }
});

// Відправка повідомлення
messageForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const message = messageInput.value.trim();
    
    if (message) {
        socket.emit('chat-message', { message });
        messageInput.value = '';
        stopTyping();
    }
});

// Індикатор набору тексту
messageInput.addEventListener('input', () => {
    if (!isTyping) {
        isTyping = true;
        socket.emit('typing');
    }
    
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => {
        stopTyping();
    }, 1000);
});

function stopTyping() {
    if (isTyping) {
        isTyping = false;
        socket.emit('stop-typing');
    }
}

// Отримання повідомлення
socket.on('chat-message', (data) => {
    addMessage(data);
    scrollToBottom();
});

// Додавання повідомлення до чату
function addMessage(data) {
    // Видалити привітальне повідомлення
    const welcomeMsg = messages.querySelector('.welcome-message');
    if (welcomeMsg) {
        welcomeMsg.remove();
    }
    
    const messageDiv = document.createElement('div');
    messageDiv.className = 'message';
    
    if (data.username === username) {
        messageDiv.classList.add('own');
    }
    
    const time = new Date(data.time).toLocaleTimeString('uk-UA', {
        hour: '2-digit',
        minute: '2-digit'
    });
    
    const avatar = getAvatar(data.username);
    
    messageDiv.innerHTML = `
        <div class="avatar">${avatar}</div>
        <div class="message-content">
            <div class="message-header">
                <span class="message-username">${escapeHtml(data.username)}</span>
                <span class="message-time">${time}</span>
            </div>
            <div class="message-text">${escapeHtml(data.message)}</div>
        </div>
    `;
    
    messages.appendChild(messageDiv);
}

// Системне повідомлення
function addSystemMessage(text) {
    const messageDiv = document.createElement('div');
    messageDiv.className = 'system-message';
    messageDiv.textContent = text;
    messages.appendChild(messageDiv);
    scrollToBottom();
}

// Користувач приєднався
socket.on('user-joined', (data) => {
    if (data.username !== username) {
        addSystemMessage(`${data.username} приєднався до чату`);
    }
});

// Користувач відключився
socket.on('user-left', (data) => {
    addSystemMessage(`${data.username} покинув чат`);
});

// Оновлення списку користувачів
socket.on('users-update', (users) => {
    usersList.innerHTML = '';
    const otherUsers = users.filter(u => u.username !== username);
    
    onlineCount.textContent = users.length;
    
    otherUsers.forEach(user => {
        const userDiv = document.createElement('div');
        userDiv.className = 'user-item';
        userDiv.dataset.userId = user.id;
        
        const avatar = getAvatar(user.username);
        
        userDiv.innerHTML = `
            <div class="avatar">${avatar}</div>
            <div class="user-info">
                <div class="username">${escapeHtml(user.username)}</div>
                <div class="status online">● Онлайн</div>
            </div>
        `;
        
        // Додати можливість відеодзвінка
        userDiv.addEventListener('click', () => {
            startCall(user.id, user.username);
        });
        
        usersList.appendChild(userDiv);
    });
});

// Індикатор набору
socket.on('user-typing', (username) => {
    typingIndicator.style.display = 'flex';
    typingIndicator.querySelector('.typing-text').textContent = `${username} друкує`;
    scrollToBottom();
});

socket.on('user-stop-typing', () => {
    typingIndicator.style.display = 'none';
});

// Прокрутка вниз
function scrollToBottom() {
    messages.scrollTop = messages.scrollHeight;
}

// Отримання аватара
function getAvatar(username) {
    const avatars = ['👨', '👩', '👴', '👵', '👦', '👧', '🧑', '👨‍💼', '👩‍💼', '🧔'];
    const index = username.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % avatars.length;
    return avatars[index];
}

// Екранування HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ==================== WebRTC Відеодзвінки ====================

// Початок дзвінка
async function startCall(userId, targetUsername) {
    try {
        currentCallUserId = userId;
        
        // Отримати локальний потік
        localStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: true
        });
        
        localVideo.srcObject = localStream;
        videoCallPanel.style.display = 'block';
        
        // Створити peer connection
        peerConnection = new RTCPeerConnection(configuration);
        
        // Додати локальні треки
        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });
        
        // Обробка віддаленого потоку
        peerConnection.ontrack = (event) => {
            if (event.streams && event.streams[0]) {
                remoteVideo.srcObject = event.streams[0];
            }
        };
        
        // Обробка ICE кандидатів
        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                socket.emit('ice-candidate', {
                    to: userId,
                    candidate: event.candidate
                });
            }
        };
        
        // Створити offer
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);
        
        // Відправити offer
        socket.emit('call-user', {
            to: userId,
            offer: offer
        });
        
        addSystemMessage(`Дзвінок до ${targetUsername}...`);
        
    } catch (error) {
        console.error('Помилка початку дзвінка:', error);
        alert('Не вдалося отримати доступ до камери/мікрофона');
    }
}

// Отримання дзвінка
socket.on('call-made', async (data) => {
    try {
        currentCallUserId = data.from;
        
        const accept = confirm(`${data.username} дзвонить вам. Прийняти дзвінок?`);
        
        if (!accept) {
            socket.emit('end-call', { to: data.from });
            return;
        }
        
        // Отримати локальний потік
        localStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: true
        });
        
        localVideo.srcObject = localStream;
        videoCallPanel.style.display = 'block';
        
        // Створити peer connection
        peerConnection = new RTCPeerConnection(configuration);
        
        // Додати локальні треки
        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });
        
        // Обробка віддаленого потоку
        peerConnection.ontrack = (event) => {
            if (event.streams && event.streams[0]) {
                remoteVideo.srcObject = event.streams[0];
            }
        };
        
        // Обробка ICE кандидатів
        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                socket.emit('ice-candidate', {
                    to: data.from,
                    candidate: event.candidate
                });
            }
        };
        
        // Встановити віддалений опис
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
        
        // Створити відповідь
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        
        // Відправити відповідь
        socket.emit('make-answer', {
            to: data.from,
            answer: answer
        });
        
        addSystemMessage(`Дзвінок з ${data.username} встановлено`);
        
    } catch (error) {
        console.error('Помилка прийняття дзвінка:', error);
    }
});

// Отримання відповіді
socket.on('answer-made', async (data) => {
    try {
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
        addSystemMessage('Дзвінок з\'єднано');
    } catch (error) {
        console.error('Помилка обробки відповіді:', error);
    }
});

// Отримання ICE кандидата
socket.on('ice-candidate', async (data) => {
    try {
        if (peerConnection && data.candidate) {
            await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
        }
    } catch (error) {
        console.error('Помилка додавання ICE кандидата:', error);
    }
});

// Завершення дзвінка
function endCall() {
    if (currentCallUserId) {
        socket.emit('end-call', { to: currentCallUserId });
    }
    
    closeCall();
}

// Закриття дзвінка
function closeCall() {
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
        localStream = null;
    }
    
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }
    
    localVideo.srcObject = null;
    remoteVideo.srcObject = null;
    videoCallPanel.style.display = 'none';
    currentCallUserId = null;
    
    addSystemMessage('Дзвінок завершено');
}

// Отримання завершення дзвінка
socket.on('call-ended', () => {
    closeCall();
});

// Кнопки управління відео
document.getElementById('endCallBtn').addEventListener('click', endCall);
document.getElementById('closeVideoBtn').addEventListener('click', endCall);

document.getElementById('toggleVideoBtn').addEventListener('click', () => {
    if (localStream) {
        const videoTrack = localStream.getVideoTracks()[0];
        if (videoTrack) {
            videoTrack.enabled = !videoTrack.enabled;
            document.getElementById('toggleVideoBtn').textContent = videoTrack.enabled ? '📹' : '🚫';
        }
    }
});

document.getElementById('toggleAudioBtn').addEventListener('click', () => {
    if (localStream) {
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = !audioTrack.enabled;
            document.getElementById('toggleAudioBtn').textContent = audioTrack.enabled ? '🎤' : '🔇';
        }
    }
});

// Фокус на вході після завантаження
window.addEventListener('load', () => {
    usernameInput.focus();
});

