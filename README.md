# 🛰 Discovery Server & Microservices Handler

![Dashboard del Sistema](readme/2026-04-22%2010_37_09.jpg)

Este proyecto implementa un sistema de **Service Discovery** y **Balanceo de Carga** utilizando WebSockets para la comunicación entre servicios y una interfaz web para el monitoreo.

## 🏗 Arquitectura del Sistema

1.  **Discovery Server (`API-HANDLER-SERVER.js`)**: El cerebro del sistema. Escucha en el puerto `8080` (WS) para el registro de servicios y en el `3000` (HTTP) para el Dashboard.
2.  **Workers (`tv-api-SERVICE.js`, `camara-api-SERVICE.js`)**: Microservicios que se conectan al Discovery, se registran y esperan que les deleguen tareas.
3.  **Client (`API-CLIENT.js`)**: Servidor intermedio que expone una **API REST con Swagger** en el puerto `5000`. Recibe peticiones HTTP y las envía al Discovery vía WebSocket.

## 🚀 Cómo empezar

### 1 - Instalación de dependencias
```powershell
npm install
```

### 2 - Levantar el Discovery Server
Este comando inicia el servidor central que gestiona todos los servicios.
```powershell
node src/API-HANDLER-SERVER.js
```

### 3 - Levantar los Workers (Servicios)
En terminales separadas, levanta los servicios que procesarán las tareas:
```powershell
node src/tv-api-SERVICE.js
node src/camara-api-SERVICE.js
```

### 4 - Levantar el Cliente (API Gateway)
Inicia el cliente que permite enviar comandos a través de una interfaz Swagger:
```powershell
node src/API-CLIENT.js
```

## 📊 Monitoreo y Pruebas

*   **Dashboard de Control**: Abre [http://localhost:3000](http://localhost:3000) para ver en tiempo real cuántos clientes y workers hay conectados, y cómo se distribuye la carga (Round-robin).
*   **Swagger API**: Abre [http://localhost:5000](http://localhost:5000) para enviar requests directamente a los servicios.

## 📝 Notas de Implementación
*   **Round-Robin**: El servidor distribuye automáticamente los requests entre todas las instancias activas de un mismo servicio.
*   **Auto-reconnect**: Los servicios están diseñados para informar su estado apenas se conectan.
*   **Visualización**: El dashboard utiliza polling cada 3 segundos para actualizar la UI desde el archivo `dashboard.html`.

---
*Desarrollado para la gestión eficiente de microservicios con comunicación bidireccional.*

