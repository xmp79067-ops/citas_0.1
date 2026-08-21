import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  Browsers
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import pino from 'pino';
import { Boom } from '@hapi/boom';
import fs from 'node:fs/promises';

const SESSION_DIR = process.env.WA_SESSION_DIR || './auth_session';

let sock = null;
let connected = false;
let connecting = false;
let latestQR = null;

const logger = pino({ level: process.env.LOG_LEVEL || 'silent' });

export function isWhatsAppConnected() {
  return connected;
}

export function getLatestQR() {
  return latestQR;
}

export async function connectWhatsApp() {
  if (connecting || connected) return;
  connecting = true;

  const { state, saveCreds } = await useMultiFileAuthState(
    process.env.WA_SESSION_DIR || './auth_session'
  );

  sock = makeWASocket({
    auth: state,
    browser: Browsers.ubuntu('Chrome'),
    logger
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      latestQR = qr;
      console.log('\n=== ESCANEA ESTE QR CON WHATSAPP ===\n');
      qrcode.generate(qr, { small: true });
      console.log('\nWhatsApp > Dispositivos vinculados > Vincular dispositivo\n');
      console.log('(También puedes escanearlo desde la propia página, botón de WhatsApp)\n');
    }

    if (connection === 'open') {
      connected = true;
      connecting = false;
      latestQR = null;
      console.log('✅ WhatsApp conectado.');
    }

    if (connection === 'close') {
      connected = false;
      connecting = false;

      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      if (statusCode !== DisconnectReason.loggedOut) {
        console.log('⚠️ WhatsApp se desconectó. Reconectando...');
        setTimeout(connectWhatsApp, 3000);
      } else {
        latestQR = null;
        console.log('❌ Sesión cerrada desde el teléfono. Borrando la sesión guardada...');
        try {
          await fs.rm(SESSION_DIR, { recursive: true, force: true });
          console.log('🗑️ Sesión borrada. Generando un QR nuevo automáticamente...');
        } catch (error) {
          console.error('No se pudo borrar la carpeta de sesión:', error.message);
        }
        // No hace falta reiniciar el servidor: arrancamos de nuevo solos y queda listo un QR fresco.
        setTimeout(connectWhatsApp, 1000);
      }
    }
  });
}

export async function sendWhatsAppMessage(phone, message) {
  if (!connected || !sock) {
    throw new Error('WhatsApp no está conectado.');
  }

  const normalized = normalizeColombianPhone(phone);
  if (normalized.length < 10 || normalized.length > 15) {
    throw new Error('Número de teléfono inválido.');
  }

  const jid = `${normalized}@s.whatsapp.net`;
  const result = await sock.sendMessage(jid, { text: String(message || '') });
  return result;
}

// Deja el número listo para WhatsApp: si es un celular colombiano de 10 dígitos
// (empieza en 3) y no trae el indicativo de país, se lo agrega (57).
function normalizeColombianPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');

  if (digits.length === 10 && digits.startsWith('3')) {
    return `57${digits}`;
  }

  return digits;
}
