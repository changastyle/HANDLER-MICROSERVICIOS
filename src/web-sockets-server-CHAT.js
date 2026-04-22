const WebSocket = require('ws');

const wss = new WebSocket.Server({ port: 8080 });

wss.on('connection', (ws) => {
    console.log('Cliente conectado 🔌');

    ws.send('Bienvenido al server');

    ws.on('message', (message) => {
        console.log('Recibido:', message.toString());

        ws.send('Recibí: ' + message);
    });

    ws.on('close', () => {
        console.log('Cliente desconectado ❌');
    });
});

console.log('WebSocket server en ws://localhost:8080');