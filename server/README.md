# Integración WhatsApp para DIVINA VANIDAD BS

Esta primera versión usa Baileys para pruebas locales. Es una integración NO OFICIAL de WhatsApp.

## Requisitos

- Node.js 20 o superior
- Un teléfono con WhatsApp
- Internet
- El administrador abierto en el navegador

## Instalación

En esta carpeta:

```bash
npm install
```

Copia `.env.example` como `.env` y, si quieres, cambia los valores.

## Iniciar

```bash
npm start
```

La primera vez aparecerá un QR en la terminal. En WhatsApp:
**Dispositivos vinculados → Vincular dispositivo**.

Luego abre `index.html` con un servidor local (por ejemplo Live Server).

## Funcionamiento

- Crear o editar una cita sincroniza la cita con el servidor.
- El servidor revisa las citas cada minuto.
- Por defecto envía recordatorios 24 y 2 horas antes.
- El botón WhatsApp permite comprobar la conexión.
- Cada cita tiene un botón para enviar un recordatorio manual.

## Importante

Baileys no es una API oficial de Meta/WhatsApp. Úsalo solamente para pruebas y mensajes esperados por el cliente. Para una versión comercial conviene migrar a WhatsApp Cloud API.
