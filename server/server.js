import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cron from 'node-cron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectWhatsApp, isWhatsAppConnected, sendWhatsAppMessage, getLatestQR } from './whatsapp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.resolve(__dirname, process.env.DATA_FILE || './data/appointments.json');
const PORT = Number(process.env.PORT || 3000);
const REMINDER_HOURS = (process.env.REMINDER_HOURS_BEFORE || '24,2')
  .split(',')
  .map(Number)
  .filter(Number.isFinite);

const app = express();
app.use(cors());
app.use(express.json({ limit: '50kb' }));

// Sirve el frontend (index.html, app.js, styles.css, etc.) desde este mismo servidor,
// así solo hay que encender un proceso y entrar a http://localhost:3000 — nada de
// Live Server en otro puerto por separado. Útil sobre todo para pruebas en tu propio
// computador; en producción el frontend real vive en Netlify (carpeta public/) y este
// servidor solo atiende las rutas /api/*.
//
// OJO: usamos una lista explícita de archivos en vez de servir toda la carpeta,
// para que jamás queden expuestos server/.env, server/auth_session/ ni el .env raíz.
const FRONTEND_DIR = path.resolve(__dirname, '..', 'public');
const FRONTEND_FILES = ['index.html', 'app.js', 'auth.js', 'database.js', 'firebase-config.js', 'styles.css'];

for (const file of FRONTEND_FILES) {
  app.get(`/${file}`, (_req, res) => res.sendFile(path.join(FRONTEND_DIR, file)));
}
app.get('/', (_req, res) => res.sendFile(path.join(FRONTEND_DIR, 'index.html')));

let appointments = [];

async function loadAppointments() {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    appointments = JSON.parse(raw);
    if (!Array.isArray(appointments)) appointments = [];
  } catch {
    appointments = [];
    await saveAppointments();
  }
}

let saveTimer = null;
async function saveAppointments() {
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.writeFile(DATA_FILE, JSON.stringify(appointments, null, 2), 'utf8');
  }, 100);
}

function normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '');
}

function appointmentDateTime(appointment) {
  return new Date(`${appointment.date}T${appointment.time}`);
}

function buildReminderMessage(appointment, hoursBefore) {
  const date = appointmentDateTime(appointment);
  const dateText = date.toLocaleDateString('es-CO', {
    weekday: 'long',
    day: '2-digit',
    month: 'long'
  });
  const timeText = date.toLocaleTimeString('es-CO', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });

  const intro = hoursBefore === 24
    ? 'Te recordamos que mañana tienes una cita'
    : 'Te recordamos que hoy tienes una cita';

  return `Hola ${appointment.clientName} 👋

${intro} en DIVINA VANIDAD BS:

📅 ${dateText}
🕐 ${timeText}
💅 ${appointment.serviceName || 'Servicio'}

¡Te esperamos!`;
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    whatsappConnected: isWhatsAppConnected(),
    appointments: appointments.length
  });
});

app.get('/api/whatsapp/status', (_req, res) => {
  res.json({ connected: isWhatsAppConnected() });
});

// Expone el QR pendiente para que el frontend lo dibuje sin necesidad de la terminal.
app.get('/api/whatsapp/qr', (_req, res) => {
  res.json({
    connected: isWhatsAppConnected(),
    qr: isWhatsAppConnected() ? null : getLatestQR()
  });
});

app.post('/api/whatsapp/send', async (req, res) => {
  try {
    const phone = normalizePhone(req.body.phone);
    const message = String(req.body.message || '').trim();

    if (!phone || !message) {
      return res.status(400).json({ error: 'phone y message son obligatorios.' });
    }

    await sendWhatsAppMessage(phone, message);
    res.json({ ok: true });
  } catch (error) {
    res.status(503).json({ error: error.message });
  }
});

app.post('/api/appointments', async (req, res) => {
  const incoming = req.body || {};
  if (!incoming.id || !incoming.clientName || !incoming.clientPhone || !incoming.date || !incoming.time) {
    return res.status(400).json({ error: 'La cita está incompleta.' });
  }

  const serviceName = incoming.serviceName || 'Servicio';
  const existing = appointments.find(a => a.id === incoming.id);

  const record = {
    id: String(incoming.id),
    clientName: String(incoming.clientName).trim(),
    clientPhone: normalizePhone(incoming.clientPhone),
    date: String(incoming.date),
    time: String(incoming.time),
    serviceName: String(serviceName),
    duration: Number(incoming.duration) || 60,
    status: incoming.status || 'pendiente',
    reminderSent: existing?.reminderSent || {}
  };

  if (existing && (existing.date !== record.date || existing.time !== record.time)) {
    record.reminderSent = {};
  }

  const index = appointments.findIndex(a => a.id === record.id);
  if (index >= 0) appointments[index] = record;
  else appointments.push(record);

  await saveAppointments();
  res.json({ ok: true, appointment: record });
});

app.delete('/api/appointments/:id', async (req, res) => {
  appointments = appointments.filter(a => a.id !== req.params.id);
  await saveAppointments();
  res.json({ ok: true });
});

async function processReminders() {
  if (!isWhatsAppConnected()) return;

  const now = Date.now();

  for (const appointment of appointments) {
    if (appointment.status === 'recibido') continue;

    const target = appointmentDateTime(appointment).getTime();
    const diffHours = (target - now) / 3600000;

    for (const hoursBefore of REMINDER_HOURS) {
      const key = String(hoursBefore);

      // Ventana de tolerancia: desde el momento objetivo hasta 3 minutos después.
      const targetDiffMinutes = Math.abs(diffHours - hoursBefore);
      if (targetDiffMinutes > 0.05) continue;
      if (appointment.reminderSent?.[key]) continue;

      try {
        const message = buildReminderMessage(appointment, hoursBefore);
        await sendWhatsAppMessage(appointment.clientPhone, message);
        appointment.reminderSent = { ...(appointment.reminderSent || {}), [key]: new Date().toISOString() };
        console.log(`📨 Recordatorio ${hoursBefore}h enviado a ${appointment.clientName}`);
        await saveAppointments();
      } catch (error) {
        console.error(`Error enviando recordatorio de ${appointment.clientName}:`, error.message);
      }
    }
  }
}

await loadAppointments();
await connectWhatsApp();

cron.schedule('* * * * *', processReminders);

app.listen(PORT, () => {
  console.log(`\n🚀 Servidor de citas/WhatsApp: http://localhost:${PORT}`);
  console.log(`📅 Recordatorios: ${REMINDER_HOURS.join('h y ')}h antes`);
});
