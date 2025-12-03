const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);
const path = require('path');

// Статичні файли
app.use(express.static('public'));

// Зберігання користувачів онлайн
const users = new Map();
const rooms = new Map();

io.on('connection', (socket) => {
  console.log('Новий користувач підключився:', socket.id);

  // Реєстрація користувача
  socket.on('register', (username) => {
    users.set(socket.id, {
      id: socket.id,
      username: username,
      online: true
    });
    
    // Надсилаємо список всіх користувачів
    io.emit('users-update', Array.from(users.values()));
    
    // Повідомлення про вхід
    io.emit('user-joined', {
      username: username,
      time: new Date().toISOString()
    });
  });

  // Отримання повідомлення
  socket.on('chat-message', (data) => {
    const user = users.get(socket.id);
    if (user) {
      io.emit('chat-message', {
        username: user.username,
        message: data.message,
        time: new Date().toISOString(),
        userId: socket.id
      });
    }
  });

  // Приватне повідомлення
  socket.on('private-message', (data) => {
    const user = users.get(socket.id);
    if (user) {
      const messageData = {
        from: user.username,
        fromId: socket.id,
        message: data.message,
        time: new Date().toISOString()
      };
      
      // Відправити отримувачу
      io.to(data.to).emit('private-message', messageData);
      
      // Відправити відправнику
      socket.emit('private-message', messageData);
    }
  });

  // WebRTC сигналізація для відеодзвінків
  socket.on('call-user', (data) => {
    io.to(data.to).emit('call-made', {
      offer: data.offer,
      from: socket.id,
      username: users.get(socket.id)?.username
    });
  });

  socket.on('make-answer', (data) => {
    io.to(data.to).emit('answer-made', {
      answer: data.answer,
      from: socket.id
    });
  });

  socket.on('ice-candidate', (data) => {
    io.to(data.to).emit('ice-candidate', {
      candidate: data.candidate,
      from: socket.id
    });
  });

  socket.on('end-call', (data) => {
    io.to(data.to).emit('call-ended', {
      from: socket.id
    });
  });

  // Користувач друкує
  socket.on('typing', () => {
    const user = users.get(socket.id);
    if (user) {
      socket.broadcast.emit('user-typing', user.username);
    }
  });

  socket.on('stop-typing', () => {
    socket.broadcast.emit('user-stop-typing');
  });

  // Відключення
  socket.on('disconnect', () => {
    const user = users.get(socket.id);
    if (user) {
      io.emit('user-left', {
        username: user.username,
        time: new Date().toISOString()
      });
      users.delete(socket.id);
      io.emit('users-update', Array.from(users.values()));
    }
    console.log('Користувач відключився:', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

http.listen(PORT, HOST, () => {
  const os = require('os');
  const networkInterfaces = os.networkInterfaces();
  
  console.log(`🚀 Сервер запущено успішно!`);
  console.log(`\n📱 Доступ до чату:`);
  console.log(`   Локально: http://localhost:${PORT}`);
  
  // Показати всі IP-адреси
  Object.keys(networkInterfaces).forEach((interfaceName) => {
    networkInterfaces[interfaceName].forEach((iface) => {
      if (iface.family === 'IPv4' && !iface.internal) {
        console.log(`   У мережі: http://${iface.address}:${PORT}`);
      }
    });
  });
  
  console.log(`\n💡 Підключайтеся з телефону/планшету через IP-адресу "У мережі"\n`);
});

