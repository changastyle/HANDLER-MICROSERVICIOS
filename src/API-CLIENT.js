// ============================================================
//   API-CLIENT.JS
//   Se conecta al discovery server (WebSocket puerto 8080)
//   y expone sus propios endpoints HTTP en el puerto 5000
//   con Swagger para poder probarlos desde el navegador
// ============================================================

const WebSocket    = require('ws');
const express      = require('express');
const crypto       = require('crypto');
const swaggerUi    = require('swagger-ui-express');

// ── 1 - CONFIGURACION PRINCIPAL ──────────────────────────────────────────────
//   Cambia SERVICIO_DESTINO para apuntar a otra API sin tocar nada mas

const SERVICIO_DESTINO   = 'tv-api';       // nombre del servicio al que este cliente habla
const PUERTO_HTTP        = 5000;            // puerto donde corren los endpoints y Swagger
const DISCOVERY_URL      = 'ws://localhost:8080';

// ── 2 - Mapa de requests pendientes: requestId -> { resolve, reject } ────────
//   Cuando llega una respuesta del WS, resolvemos la promesa HTTP que la espera

const pendientes = new Map();

// ── 3 - Conectarse al discovery server via WebSocket ─────────────────────────
const ws = new WebSocket(DISCOVERY_URL);

// 4 - Estado de la conexion para el endpoint /api/status
let estadoConexion = 'conectando';

ws.on('open', () => {
    estadoConexion = 'conectado';
    console.log(`[WS] Conectado al discovery server (servicio destino: ${SERVICIO_DESTINO})`);

    // 4.1 - Anunciarse al discovery como consumidor del servicio configurado
    //       Esto hace que aparezca en el dashboard bajo el servicio correspondiente
    ws.send(JSON.stringify({
        type: 'subscribe',
        service: SERVICIO_DESTINO
    }));
});

// 5 - Escuchar respuestas que llegan del discovery server
ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());

    // 6 - Si es una respuesta a un request pendiente, resolverlo
    if (msg.type === 'response' && pendientes.has(msg.requestId)) {
        const { resolve } = pendientes.get(msg.requestId);
        pendientes.delete(msg.requestId);
        resolve(msg.payload);
    }

    // 7 - Si es una lista de servicios, resolverla tambien
    else if (msg.type === 'list' && pendientes.has('__list__')) {
        const { resolve } = pendientes.get('__list__');
        pendientes.delete('__list__');
        resolve(msg.servicios);
    }

    // 8 - Si es un error del discovery, rechazar la promesa correspondiente
    else if (msg.type === 'error' && msg.requestId && pendientes.has(msg.requestId)) {
        const { reject } = pendientes.get(msg.requestId);
        pendientes.delete(msg.requestId);
        reject(new Error(msg.error));
    }
});

ws.on('close', () => {
    estadoConexion = 'desconectado';
    console.log('[WS] Conexion cerrada con el discovery server');
});

ws.on('error', (error) => {
    estadoConexion = 'error';
    console.log('[WS] Error:', error.message);
});

// ── 9 - Funcion helper: enviar un request al discovery y esperar la respuesta ─
//   Devuelve una Promise que se resuelve cuando llega el response por WS

const enviarRequest = (payload) => {
    return new Promise((resolve, reject) => {
        if (ws.readyState !== WebSocket.OPEN) {
            return reject(new Error('Sin conexion al discovery server'));
        }

        const requestId = crypto.randomUUID();

        // 10 - Guardar la promesa para resolverla cuando llegue el response
        pendientes.set(requestId, { resolve, reject });

        // 11 - Timeout de 10 segundos para no dejar promesas colgadas
        setTimeout(() => {
            if (pendientes.has(requestId)) {
                pendientes.delete(requestId);
                reject(new Error('Timeout: no hubo respuesta en 10 segundos'));
            }
        }, 10000);

        // 12 - Mandar el request al discovery para que lo delegue al servicio
        ws.send(JSON.stringify({
            type: 'request',
            service: SERVICIO_DESTINO,
            requestId,
            payload: payload || {}
        }));

        console.log(`[HTTP->WS] request ${requestId} -> ${SERVICIO_DESTINO}`);
    });
};

// ── 13 - Configurar Express ──────────────────────────────────────────────────
const app = express();
app.use(express.json());

// ── 14 - Definicion del spec Swagger (OpenAPI 3.0) ──────────────────────────
const swaggerSpec = {
    openapi: '3.0.0',
    info: {
        title: `API Client — ${SERVICIO_DESTINO}`,
        version: '1.0.0',
        description: `Cliente HTTP que delega requests al servicio **${SERVICIO_DESTINO}** 
        a traves del Discovery Server WebSocket en ${DISCOVERY_URL}`
    },
    servers: [{ url: `http://localhost:${PUERTO_HTTP}`, description: 'Local' }],
    paths: {

        // 15 - Endpoint para enviar un request al servicio configurado
        '/api/request': {
            post: {
                summary: `Enviar un request a ${SERVICIO_DESTINO}`,
                description: 'El discovery server delega el trabajo a una instancia disponible usando round-robin',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    payload: {
                                        type: 'object',
                                        description: 'Datos a enviar al servicio',
                                        example: { accion: 'encender', canal: 7 }
                                    }
                                }
                            }
                        }
                    }
                },
                responses: {
                    200: {
                        description: 'Respuesta del servicio',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        servicio: { type: 'string' },
                                        resultado: { type: 'object' }
                                    }
                                }
                            }
                        }
                    },
                    503: { description: 'Servicio no disponible o sin instancias activas' }
                }
            }
        },

        // 16 - Endpoint para ver el estado de la conexion WS
        '/api/status': {
            get: {
                summary: 'Estado de la conexion con el discovery server',
                responses: {
                    200: {
                        description: 'Estado actual',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        estado: { type: 'string', example: 'conectado' },
                                        servicioDestino: { type: 'string' },
                                        discoveryUrl: { type: 'string' },
                                        requestsPendientes: { type: 'number' }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },

        // 17 - Endpoint para listar todos los servicios registrados en el discovery
        '/api/list': {
            get: {
                summary: 'Listar servicios disponibles en el discovery server',
                responses: {
                    200: {
                        description: 'Mapa de servicios y cantidad de instancias',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        ok: { type: 'boolean' },
                                        servicios: { type: 'object', example: { 'tv-api': 2, 'camara-api': 1 } }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
};

// ── 18 - Montar Swagger UI en /docs ──────────────────────────────────────────
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// 18.1 - Redirigir la raiz "/" directo al Swagger para no ver pantalla en blanco
app.get('/', (req, res) => {
    res.redirect('/docs');
});

// ── 19 - Implementacion de los endpoints ─────────────────────────────────────

// POST /api/request — mandar trabajo al servicio destino
app.post('/api/request', async (req, res) => {
    try {
        const resultado = await enviarRequest(req.body.payload || {});
        res.json({ ok: true, servicio: SERVICIO_DESTINO, resultado });
    } catch (error) {
        res.status(503).json({ ok: false, error: error.message });
    }
});

// GET /api/status — estado de la conexion al discovery
app.get('/api/status', (req, res) => {
    res.json({
        ok: true,
        estado: estadoConexion,
        servicioDestino: SERVICIO_DESTINO,
        discoveryUrl: DISCOVERY_URL,
        requestsPendientes: pendientes.size
    });
});

// GET /api/list — listar servicios en el discovery
app.get('/api/list', (req, res) => {
    if (ws.readyState !== WebSocket.OPEN) {
        return res.status(503).json({ ok: false, error: 'Sin conexion al discovery server' });
    }

    // 20 - Guardar una promesa especial para la respuesta de "list"
    const promesa = new Promise((resolve, reject) => {
        pendientes.set('__list__', { resolve, reject });
        setTimeout(() => {
            if (pendientes.has('__list__')) {
                pendientes.delete('__list__');
                reject(new Error('Timeout esperando la lista'));
            }
        }, 5000);
    });

    ws.send(JSON.stringify({ type: 'list' }));

    promesa
        .then(servicios => res.json({ ok: true, servicios }))
        .catch(error   => res.status(503).json({ ok: false, error: error.message }));
});

// ── 21 - Arrancar el servidor HTTP ───────────────────────────────────────────
app.listen(PUERTO_HTTP, () => {
    console.log(`[HTTP] Servidor corriendo en http://localhost:${PUERTO_HTTP}`);
    console.log(`[HTTP] Swagger UI en http://localhost:${PUERTO_HTTP}/docs\n`);
});
