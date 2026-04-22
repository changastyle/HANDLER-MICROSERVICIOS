// ============================================================
//   API-EJEMPLO.JS — ejemplo de una API que se registra
//   en el discovery server y atiende tareas
//
//   Para simular distintas APIs, cambia el nombre del servicio
//   en la variable NOMBRE_SERVICIO (ej: "tv-api", "cameras-api")
// ============================================================

const WebSocket = require('ws');

// 1 - Definir el nombre de este servicio (cambiar segun la API)
const NOMBRE_SERVICIO = 'tv-api';

// 2 - Conectarse al discovery server
const ws = new WebSocket('ws://localhost:8080');

// 3 - Cuando se establece la conexion, registrarse en el discovery
ws.on('open', () => {
    console.log(`[${NOMBRE_SERVICIO}] Conectado al discovery server`);

    // 4 - Enviar mensaje de registro
    ws.send(JSON.stringify({
        type: 'register',
        service: NOMBRE_SERVICIO
    }));
});

// 5 - Escuchar mensajes del discovery server
ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());

    // 6 - Confirmar que el registro fue exitoso
    if (msg.type === 'registered') {
        console.log(`[${NOMBRE_SERVICIO}] Registrado correctamente. Esperando tareas...`);
    }

    // 7 - Recibir una tarea delegada por el discovery
    else if (msg.type === 'task') {
        console.log(`[${NOMBRE_SERVICIO}] Tarea recibida (requestId: ${msg.requestId}):`, msg.payload);

        // 8 - Procesar la tarea (aca va la logica real de tu API)
        const resultado = procesarTarea(msg.payload);

        // 9 - Devolver la respuesta al discovery para que la enrute al cliente
        ws.send(JSON.stringify({
            type: 'response',
            requestId: msg.requestId,
            payload: resultado
        }));

        console.log(`[${NOMBRE_SERVICIO}] Respuesta enviada (requestId: ${msg.requestId})`);
    }
});

// 10 - Funcion que simula el trabajo real de la API
const procesarTarea = (payload) => {
    // Aca iria la logica real (consulta a DB, llamada a otro servicio, etc.)
    return {
        servicio: NOMBRE_SERVICIO,
        resultado: `Procesado por ${NOMBRE_SERVICIO}`,
        datosRecibidos: payload,
        timestamp: new Date().toISOString()
    };
};

// 11 - Manejar desconexion
ws.on('close', () => {
    console.log(`[${NOMBRE_SERVICIO}] Desconectado del discovery server`);
});

// 12 - Manejar errores
ws.on('error', (error) => {
    console.log(`[${NOMBRE_SERVICIO}] Error: ${error.message}`);
});

