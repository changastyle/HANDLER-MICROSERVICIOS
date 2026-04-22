// ============================================================
//   DISCOVERY SERVER + DASHBOARD
//   WebSocket en puerto 8080  →  APIs se registran aca
//   HTTP dashboard en puerto 3000  →  abrís en el navegador
//
//   Protocolo WebSocket (JSON):
//     REGISTRAR  -> { type: "register",  service: "tv-api" }
//     PEDIR      -> { type: "request",   service: "tv-api", requestId: "abc", payload: {...} }
//     RESPONDER  -> { type: "response",  requestId: "abc",  payload: {...} }
//     LISTAR     -> { type: "list" }
// ============================================================

const WebSocket = require('ws');
const express   = require('express');
const crypto    = require('crypto');
const path      = require('path');

// 1 - Levantar el servidor WebSocket en el puerto 8080
const wss = new WebSocket.Server({ port: 8080 });
console.log('HANDLER DE MICROSERVICIOS - CORRIENDO en ws://localhost:8080');

// 2 - Levantar el servidor HTTP para el dashboard en el puerto 3000
const app = express();
app.listen(3000, () => console.log('Dashboard en http://localhost:3000\n'));


// 3 - Mapa de servicios registrados
//     Cada instancia guarda: { ws, id, ip, connectedAt, requestsAtendidos }
const servicios = {};

// 4 - Contadores de round-robin por servicio
const contadores = {};

// 3.1 - Lista de servicios conocidos pre-cargados al arrancar
//       Aparecen en el dashboard aunque todavia no haya ninguna instancia conectada
const SERVICIOS_CONOCIDOS = ['tv-api', 'camara-api'];

SERVICIOS_CONOCIDOS.forEach((nombre) => {
    // Inicializar con lista vacia y contador en 0
    servicios[nombre] = [];
    contadores[nombre] = 0;
    console.log(`[INIT]     Servicio pre-cargado: ${nombre}`);
});

// 5 - Mapa de requests pendientes: requestId -> ws del cliente que espera la respuesta
const requestsPendientes = new Map();

// 6 - Estadisticas globales del servidor
const stats = {
    totalRequestsRoutados: 0,
    totalConexiones: 0,
};

// 6.1 - Set de todas las conexiones WebSocket abiertas en este momento
//       Incluye tanto APIs registradas como clientes normales
const clientesActivos = new Set();

// 6.2 - Mapa de suscriptores por servicio: que clientes estan consumiendo cada servicio
//       Ejemplo: { "tv-api": [ws1, ws2], "camara-api": [ws3] }
const suscriptores = {};

// ── Funciones de registro ────────────────────────────────────────────────────

// 7 - Agregar una instancia al registro cuando una API se conecta
const registrarServicio = (ws, nombreServicio) => {
    if (!servicios[nombreServicio]) {
        servicios[nombreServicio] = [];
        contadores[nombreServicio] = 0;
    }
    // 8 - Guardar metadata de la instancia para el dashboard
    ws.instanciaId = crypto.randomUUID().slice(0, 8);
    ws.nombreServicio = nombreServicio;
    ws.connectedAt = new Date().toISOString();
    ws.requestsAtendidos = 0;

    servicios[nombreServicio].push(ws);
    console.log(`[REGISTER] ${nombreServicio} #${ws.instanciaId} — instancias activas: ${servicios[nombreServicio].length}`);
};

// 9 - Quitar la instancia del registro cuando una API se desconecta
const desregistrarServicio = (ws) => {
    const nombre = ws.nombreServicio;
    if (!nombre || !servicios[nombre]) return;

    servicios[nombre] = servicios[nombre].filter(s => s !== ws);
    console.log(`[OFFLINE]  ${nombre} #${ws.instanciaId} — instancias activas: ${servicios[nombre].length}`);

    // 10 - Si no quedan instancias y NO es un servicio conocido, limpiar del mapa
    //      Los servicios pre-cargados se quedan aunque esten vacios
    if (servicios[nombre].length === 0 && !SERVICIOS_CONOCIDOS.includes(nombre)) {
        delete servicios[nombre];
        delete contadores[nombre];
        console.log(`[REMOVED]  ${nombre} eliminado del mapa`);
    }
};

// 10.1 - Registrar un cliente consumidor de un servicio (type: "subscribe")
const registrarSuscriptor = (ws, nombreServicio) => {
    if (!suscriptores[nombreServicio]) {
        suscriptores[nombreServicio] = [];
    }
    // Guardar ID y hora de conexion para mostrarlo en el dashboard
    ws.suscritoA = nombreServicio;
    ws.suscriptorId = crypto.randomUUID().slice(0, 8);
    ws.suscriptoDesde = new Date().toISOString();
    suscriptores[nombreServicio].push(ws);
    console.log(`[SUBSCRIBE] cliente #${ws.suscriptorId} -> ${nombreServicio} (total: ${suscriptores[nombreServicio].length})`);
};

// 10.2 - Quitar el suscriptor cuando se desconecta
const desregistrarSuscriptor = (ws) => {
    const nombre = ws.suscritoA;
    if (!nombre || !suscriptores[nombre]) return;
    suscriptores[nombre] = suscriptores[nombre].filter(s => s !== ws);
    console.log(`[UNSUB]    cliente #${ws.suscriptorId} salio de ${nombre} (total: ${suscriptores[nombre].length})`);
};

// ── Load balancing ───────────────────────────────────────────────────────────

// 11 - Elegir la siguiente instancia usando round-robin
const elegirInstancia = (nombreServicio) => {
    const lista = servicios[nombreServicio];
    if (!lista || lista.length === 0) return null;

    const indice = contadores[nombreServicio] % lista.length;
    contadores[nombreServicio]++;
    return lista[indice];
};

// ── Endpoints del dashboard HTTP ─────────────────────────────────────────────

// 12 - Endpoint JSON con el estado completo del servidor
app.get('/api/status', (req, res) => {
    const mapa = {};

    for (const nombre in servicios) {
        mapa[nombre] = {
            // 13 - Total de instancias activas para este servicio
            instanciasActivas: servicios[nombre].length,
            // 14 - Indice actual del round-robin
            roundRobinActual: contadores[nombre] % (servicios[nombre].length || 1),
            // 15 - Detalle de cada instancia (worker que procesa)
            instancias: servicios[nombre].map(inst => ({
                id: inst.instanciaId,
                ip: inst.remoteIp,
                connectedAt: inst.connectedAt,
                requestsAtendidos: inst.requestsAtendidos,
            })),
            // 15.1 - Clientes que estan consumiendo este servicio (type: subscribe)
            clientesConectados: (suscriptores[nombre] || []).length,
            clientes: (suscriptores[nombre] || []).map(c => ({
                id: c.suscriptorId,
                ip: c.remoteIp,
                desde: c.suscriptoDesde,
            }))
        };
    }

    res.json({
        stats: {
            ...stats,
            // 6.2 - Usar clientesActivos.size para el conteo en tiempo real
            clientesConectados: clientesActivos.size,
            requestsPendientes: requestsPendientes.size,
            serviciosRegistrados: Object.keys(servicios).length,
            uptime: Math.floor(process.uptime()) + 's',
        },
        servicios: mapa,
    });
});

// 16 - Servir el dashboard HTML desde un archivo externo (dashboard.html)
//      Asi el HTML vive separado del servidor y es mas facil de editar
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});

// ── Manejador WebSocket ──────────────────────────────────────────────────────

wss.on('connection', (ws, req) => {
    const ip = req.socket.remoteAddress;
    ws.remoteIp = ip;
    stats.totalConexiones++;

    // 6.3 - Agregar la conexion al set en cuanto se abre
    clientesActivos.add(ws);

    console.log(`[CONNECT]  Nueva conexion desde ${ip} (activos: ${clientesActivos.size})`);

    // 17 - Escuchar todos los mensajes entrantes (siempre en formato JSON)
    ws.on('message', (data) => {
        let msg;

        // 18 - Parsear el JSON, rechazar lo que no sea valido
        try {
            msg = JSON.parse(data.toString());
        } catch {
            ws.send(JSON.stringify({ type: 'error', error: 'El mensaje debe ser JSON valido' }));
            return;
        }

        // 19 - REGISTER: una API se anuncia al discovery ("aca estoy")
        if (msg.type === 'register') {
            if (!msg.service) {
                ws.send(JSON.stringify({ type: 'error', error: 'Falta el campo "service"' }));
                return;
            }
            registrarServicio(ws, msg.service);
            ws.send(JSON.stringify({ type: 'registered', service: msg.service }));
        }

        // 19.1 - SUBSCRIBE: un cliente consumidor se anuncia para un servicio
        else if (msg.type === 'subscribe') {
            if (!msg.service) {
                ws.send(JSON.stringify({ type: 'error', error: 'Falta el campo "service"' }));
                return;
            }
            registrarSuscriptor(ws, msg.service);
            ws.send(JSON.stringify({ type: 'subscribed', service: msg.service }));
        }

        // 20 - REQUEST: un cliente pide hacer algo a un servicio especifico
        else if (msg.type === 'request') {
            if (!msg.service || !msg.requestId) {
                ws.send(JSON.stringify({ type: 'error', error: 'Faltan campos "service" o "requestId"' }));
                return;
            }

            const instancia = elegirInstancia(msg.service);

            if (!instancia) {
                ws.send(JSON.stringify({
                    type: 'error',
                    requestId: msg.requestId,
                    error: `Servicio "${msg.service}" no disponible o sin instancias activas`
                }));
                return;
            }

            // 21 - Guardar quien espera la respuesta para devolvérsela despues
            requestsPendientes.set(msg.requestId, ws);

            // 22 - Mandar la tarea a la instancia elegida y registrar el request
            instancia.send(JSON.stringify({
                type: 'task',
                requestId: msg.requestId,
                payload: msg.payload || {}
            }));

            instancia.requestsAtendidos++;
            stats.totalRequestsRoutados++;

            console.log(`[ROUTE]    "${msg.requestId}" -> ${msg.service} #${instancia.instanciaId}`);
        }

        // 23 - RESPONSE: una API termino de procesar y manda el resultado
        else if (msg.type === 'response') {
            if (!msg.requestId) {
                ws.send(JSON.stringify({ type: 'error', error: 'Falta el campo "requestId"' }));
                return;
            }

            const clienteEsperando = requestsPendientes.get(msg.requestId);

            if (clienteEsperando && clienteEsperando.readyState === WebSocket.OPEN) {
                clienteEsperando.send(JSON.stringify({
                    type: 'response',
                    requestId: msg.requestId,
                    payload: msg.payload || {}
                }));
                console.log(`[RESPONSE] "${msg.requestId}" devuelto al cliente`);
            }

            // 24 - Limpiar el request de la lista de pendientes
            requestsPendientes.delete(msg.requestId);
        }

        // 25 - LIST: ver todos los servicios registrados y cuantas instancias tienen
        else if (msg.type === 'list') {
            const resumen = {};
            for (const nombre in servicios) {
                resumen[nombre] = servicios[nombre].length;
            }
            ws.send(JSON.stringify({ type: 'list', servicios: resumen }));
            console.log('[LIST]     mapa de servicios enviado');
        }

        // 26 - Tipo de mensaje desconocido
        else {
            ws.send(JSON.stringify({ type: 'error', error: `Tipo de mensaje desconocido: "${msg.type}"` }));
        }
    });

    // 27 - Cuando una conexion se cierra, sacarla del set y del mapa de servicios
    ws.on('close', () => {
        // 6.4 - Quitar del set de activos para que el contador baje inmediatamente
        clientesActivos.delete(ws);
        desregistrarServicio(ws);
        desregistrarSuscriptor(ws);
        console.log(`[DISCONNECT] conexion cerrada desde ${ip} (activos: ${clientesActivos.size})`);
    });

    // 28 - Loguear errores sin tirar el servidor
    ws.on('error', (error) => {
        console.log(`[ERROR]    ${error.message}`);
    });
});

