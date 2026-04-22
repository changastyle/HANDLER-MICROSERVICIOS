// 1 - Importar las librerias necesarias para Node.js
const WebSocket = require('ws');
const readline = require('readline');

// 2 - Abrir la conexion al servidor WebSocket
const ws = new WebSocket('ws://localhost:8080');

// 3 - Crear la interfaz de readline para leer mensajes desde la terminal
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// 4 - Definir una funcion reutilizable para enviar mensajes
const enviarMensaje = (mensaje) => {
    const textoLimpio = mensaje.trim();

    // 5 - Evitar enviar mensajes vacios
    if (!textoLimpio) {
        return;
    }

    // 6 - Enviar solo si el socket esta abierto
    if (ws.readyState !== WebSocket.OPEN) {
        console.log('El socket todavia no esta listo para enviar');
        return;
    }

    ws.send(textoLimpio);
    console.log('Enviado:', textoLimpio);
};

// 7 - Confirmar conexion y arrancar el loop de lectura de mensajes
ws.on('open', () => {
    console.log('Conectado al servidor');
    console.log('Escribi un mensaje y presiona Enter para enviarlo:\n');

    // 8 - Escuchar cada linea que escribe el usuario en la terminal
    rl.on('line', (lineaEscrita) => {
        enviarMensaje(lineaEscrita);
    });
});

// 9 - Mostrar mensajes recibidos del servidor
ws.on('message', (data) => {
    console.log('Mensaje del servidor:', data.toString());
});

// 10 - Informar cierre de conexion y cerrar el readline
ws.on('close', () => {
    console.log('Conexion cerrada');
    rl.close();
});

// 11 - Informar errores de conexion
ws.on('error', (error) => {
    console.log('Error en WebSocket:', error.message);
});
