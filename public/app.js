let appointments = [];
let services = [];
let currentWeekStart = new Date();
let currentView = 'calendar';
let editingAppointmentId = null;

// Dirección del servidor Node que maneja WhatsApp (Baileys).
//
// - En tu computador (localhost/127.0.0.1): usa rutas relativas si ya estás en el
//   puerto 3000 (servido por el propio Node), o localhost:3000 si abriste el frontend
//   desde otro lado (ej. Live Server).
// - En producción (ej. Netlify): apunta a la URL pública de tu backend en Railway/Render.
//   *** Reemplaza el valor de PRODUCTION_WHATSAPP_API por tu URL real cuando la tengas. ***
const PRODUCTION_WHATSAPP_API = 'https://TU-BACKEND-AQUI.up.railway.app';

const WHATSAPP_API_BASE = (() => {
    const host = window.location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1';
    if (isLocal) {
        return window.location.port === '3000' ? '' : 'http://localhost:3000';
    }
    return PRODUCTION_WHATSAPP_API;
})();

// Nombre del negocio, usado en los mensajes de WhatsApp y en las notificaciones
// (en vez de mostrarle al usuario la URL/IP técnica del servidor).
const BUSINESS_NAME = 'DIVINA VANIDAD BS';

let whatsappQrPollTimer = null;
let whatsappQrAttempts = 0;

document.addEventListener('DOMContentLoaded', async () => {
    const checkAuth = setInterval(() => {
        // Ahora simplemente revisamos si el contenedor principal está visible
        // porque auth.js se encarga de mostrarlo solo cuando Firebase da el OK
        const mainContainer = document.getElementById('mainContainer');
        if (mainContainer && mainContainer.style.display === 'grid') {
            clearInterval(checkAuth);
            initializeApp();
        }
    }, 100);
});

async function initializeApp() {
    try {
        await window.dbAPI.init();
        await window.dbAPI.migrate();
        await loadData();

        const isFirstTime = !localStorage.getItem('spa_services_initialized');
        if (isFirstTime && services.length === 0) {
            const defaultServices = [
                { id: generateId(), name: 'Uñas ',  },
                { id: generateId(), name: 'Acrílicas', },
                { id: generateId(), name: 'Acrigel',  }
            ];
            
            for (const service of defaultServices) {
                await window.dbAPI.services.add(service);
            }
            services = defaultServices;
            localStorage.setItem('spa_services_initialized', 'true');
            // Solo recargamos aquí porque acabamos de insertar los servicios por defecto.
            await loadData();
        }

        initializeServices();
        setupEventListeners();
        renderCalendar();
        renderList();
        updateStats();
    } catch (error) {
        alert('Error al inicializar la base de datos. Por favor, recarga la página.');
    }
}

async function loadData() {
    try {
        appointments = await window.dbAPI.appointments.getAll();
        services = await window.dbAPI.services.getAll();

        for (const apt of appointments) {
            if (!apt.status) {
                apt.status = 'pendiente';
                await window.dbAPI.appointments.update(apt);
            }
        }
    } catch (error) {
        appointments = [];
        services = [];
    }
}



async function refreshAppointments() {
    appointments = await window.dbAPI.appointments.getAll();
}

async function refreshServices() {
    services = await window.dbAPI.services.getAll();
    initializeServices();
}

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

function initializeServices() {
    const serviceSelect = document.getElementById('serviceSelect');
    const serviceFilter = document.getElementById('serviceFilter');
    
    serviceSelect.innerHTML = '<option value="">Seleccione un servicio</option>';
    serviceFilter.innerHTML = '<option value="">Todos</option>';
    
    services.forEach(service => {
        const option1 = document.createElement('option');
        option1.value = service.id;
        option1.textContent = `${service.name} (${service.duration} min)`;
        serviceSelect.appendChild(option1);
        
        const option2 = document.createElement('option');
        option2.value = service.id;
        option2.textContent = service.name;
        serviceFilter.appendChild(option2);
    });
    
    renderServicesList();
}

function setupEventListeners() {
    document.getElementById('newAppointmentBtn').addEventListener('click', () => {
        openAppointmentModal();
    });
    
    document.getElementById('viewToggleBtn').addEventListener('click', toggleView);
    
    document.getElementById('closeModalBtn').addEventListener('click', closeAppointmentModal);
    document.getElementById('closeServiceModalBtn').addEventListener('click', closeServiceModal);
    document.getElementById('cancelBtn').addEventListener('click', closeAppointmentModal);
    document.getElementById('cancelServiceBtn').addEventListener('click', closeServiceModal);
    
    document.getElementById('appointmentForm').addEventListener('submit', handleAppointmentSubmit);
    document.getElementById('serviceForm').addEventListener('submit', handleServiceSubmit);
    
    document.getElementById('dateFilter').addEventListener('change', applyFilters);
    document.getElementById('serviceFilter').addEventListener('change', applyFilters);
    document.getElementById('searchFilter').addEventListener('input', applyFilters);
    document.getElementById('clearFiltersBtn').addEventListener('click', clearFilters);
    
    document.getElementById('prevWeekBtn').addEventListener('click', () => {
        currentWeekStart.setDate(currentWeekStart.getDate() - 7);
        renderCalendar();
    });
    
    document.getElementById('nextWeekBtn').addEventListener('click', () => {
        currentWeekStart.setDate(currentWeekStart.getDate() + 7);
        renderCalendar();
    });
    
    document.getElementById('todayBtn').addEventListener('click', () => {
        const today = new Date();
        currentWeekStart = getWeekStart(today);
        renderCalendar();
    });
    
    document.getElementById('addServiceBtn').addEventListener('click', () => {
        document.getElementById('serviceModal').classList.add('active');
    });
    
    document.getElementById('exportBtn').addEventListener('click', () => {
        showExportMenu();
    });
    
    document.getElementById('appointmentModal').addEventListener('click', (e) => {
        if (e.target.id === 'appointmentModal') {
            closeAppointmentModal();
        }
    });
    
    document.getElementById('serviceModal').addEventListener('click', (e) => {
        if (e.target.id === 'serviceModal') {
            closeServiceModal();
        }
    });
    document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderList();
    });
});

    document.getElementById('btn-baileys').addEventListener('click', checkWhatsAppStatus);
    document.getElementById('btn-recordatorio').addEventListener('click', handleSendNextReminder);
}

// ==========================
// Integración con WhatsApp
// ==========================

// Consulta el estado de conexión y, si aplica, el QR pendiente de escanear.
async function fetchWhatsAppQrStatus() {
    const respuesta = await fetch(`${WHATSAPP_API_BASE}/api/whatsapp/qr`);
    if (!respuesta.ok) throw new Error('El servidor respondió con un error.');
    return respuesta.json();
}

// Click en el botón flotante: si ya está conectado avisa, si no, abre el QR para vincular.
async function checkWhatsAppStatus() {
    const boton = document.getElementById('btn-baileys');
    boton.classList.add('checking');

    try {
        const datos = await fetchWhatsAppQrStatus();

        if (datos.connected) {
            alert(`✅ WhatsApp de ${BUSINESS_NAME} está conectado. Los recordatorios se envían automáticamente.`);
            boton.classList.add('connected');
            closeWhatsAppQrModal();
        } else {
            boton.classList.remove('connected');
            openWhatsAppQrModal();
        }
    } catch (error) {
        console.error('Error consultando el estado de WhatsApp:', error);
        alert(`No se pudo conectar con el servidor de ${BUSINESS_NAME}. Verifica que el servidor esté encendido.`);
        boton.classList.remove('connected');
    } finally {
        boton.classList.remove('checking');
    }
}

// Abre el modal de vinculación y empieza a refrescar el QR cada pocos segundos.
function openWhatsAppQrModal() {
    document.getElementById('whatsappQrModal').classList.add('active');
    whatsappQrAttempts = 0;
    refreshWhatsAppQr();
    if (whatsappQrPollTimer) clearInterval(whatsappQrPollTimer);
    whatsappQrPollTimer = setInterval(refreshWhatsAppQr, 2000);
}

function closeWhatsAppQrModal() {
    document.getElementById('whatsappQrModal').classList.remove('active');
    if (whatsappQrPollTimer) {
        clearInterval(whatsappQrPollTimer);
        whatsappQrPollTimer = null;
    }
}
window.closeWhatsAppQrModal = closeWhatsAppQrModal;

// Dibuja (o redibuja) el QR más reciente dentro del modal; se llama en bucle mientras el modal está abierto.
async function refreshWhatsAppQr() {
    const textoEl = document.getElementById('whatsappQrStatusText');
    const qrContainer = document.getElementById('whatsappQrCode');
    const botonFlotante = document.getElementById('btn-baileys');

    try {
        const datos = await fetchWhatsAppQrStatus();

        if (datos.connected) {
            textoEl.textContent = `¡Listo! WhatsApp de ${BUSINESS_NAME} quedó vinculado.`;
            qrContainer.innerHTML = '';
            botonFlotante.classList.add('connected');
            setTimeout(closeWhatsAppQrModal, 900);
            return;
        }

        botonFlotante.classList.remove('connected');

        if (datos.qr) {
            qrContainer.innerHTML = '';
            new QRCode(qrContainer, {
                text: datos.qr,
                width: 220,
                height: 220,
                colorDark: '#3d2b26',
                colorLight: '#ffffff'
            });
            textoEl.textContent = 'Escanea este código desde WhatsApp para vincular el dispositivo.';
            whatsappQrAttempts = 0;
        } else {
            qrContainer.innerHTML = '';
            whatsappQrAttempts++;
            if (whatsappQrAttempts >= 8) {
                // Más de ~25 segundos sin QR ni conexión: probablemente hay una sesión
                // vieja atascada reconectando en server/auth_session. Avisamos con la causa más común.
                textoEl.innerHTML = 'Esto está tardando más de lo normal.<br>Cierra el servidor, borra la carpeta <code>server/auth_session</code> y vuelve a iniciarlo.';
            } else {
                textoEl.textContent = 'Generando código QR, espera un momento...';
            }
        }
    } catch (error) {
        console.error('Error obteniendo el QR de WhatsApp:', error);
        textoEl.textContent = `No se pudo conectar con el servidor de ${BUSINESS_NAME}. Verifica que esté encendido.`;
        qrContainer.innerHTML = '';
    }
}

// Construye el texto del recordatorio para una cita puntual.
function buildReminderText(appointment) {
    const service = services.find(s => s.id === appointment.serviceId);
    const fecha = new Date(`${appointment.date}T${appointment.time}`);
    const fechaTexto = fecha.toLocaleDateString('es-CO', { weekday: 'long', day: '2-digit', month: 'long' });
    const horaTexto = fecha.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true });

    return `Hola ${appointment.clientName} 👋\n\nTe recordamos tu cita en ${BUSINESS_NAME}:\n\n📅 ${fechaTexto}\n🕐 ${horaTexto}\n💅 ${service ? service.name : appointment.serviceName || 'Servicio'}\n\n¡Te esperamos!`;
}

// Envía un recordatorio de WhatsApp para una cita específica.
async function enviarRecordatorioWhatsApp(id, boton) {
    const appointment = appointments.find(a => a.id === id);
    if (!appointment) {
        alert('No se encontró la cita.');
        return;
    }

    const textoOriginal = boton ? boton.innerHTML : null;
    if (boton) {
        boton.disabled = true;
        boton.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    }

    try {
        const respuesta = await fetch(`${WHATSAPP_API_BASE}/api/whatsapp/send`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                phone: appointment.clientPhone,
                message: buildReminderText(appointment)
            })
        });

        const datos = await respuesta.json().catch(() => ({}));

        if (!respuesta.ok) {
            throw new Error(datos.error || 'No se pudo enviar el mensaje.');
        }

        alert(`✅ Recordatorio enviado a ${appointment.clientName}.`);
    } catch (error) {
        console.error('Error enviando recordatorio:', error);
        alert(`❌ No se pudo enviar el recordatorio: ${error.message}`);
    } finally {
        if (boton) {
            boton.disabled = false;
            boton.innerHTML = textoOriginal;
        }
    }
}
window.enviarRecordatorioWhatsApp = enviarRecordatorioWhatsApp;

// Botón flotante "Enviar Recordatorio": envía el recordatorio de la próxima cita pendiente.
async function handleSendNextReminder() {
    const boton = document.getElementById('btn-recordatorio');
    const proxima = appointments
        .filter(a => a.status !== 'recibido')
        .filter(a => new Date(`${a.date}T${a.time}`) >= new Date())
        .sort((a, b) => new Date(`${a.date}T${a.time}`) - new Date(`${b.date}T${b.time}`))[0];

    if (!proxima) {
        alert(`No hay citas pendientes próximas en ${BUSINESS_NAME} para recordar.`);
        return;
    }

    const textoOriginal = boton.innerText;
    boton.innerText = 'Enviando...';
    boton.disabled = true;

    try {
        await enviarRecordatorioWhatsApp(proxima.id, null);
    } finally {
        boton.innerText = textoOriginal;
        boton.disabled = false;
    }
}

function getWeekStart(date) {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Adjust when day is Sunday
    return new Date(d.setDate(diff));
}

function renderCalendar() {
    const calendarGrid = document.getElementById('calendarGrid');
    const currentWeekText = document.getElementById('currentWeekText');
    
    currentWeekStart = getWeekStart(currentWeekStart);
    
    const weekEnd = new Date(currentWeekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);
    currentWeekText.textContent = `${formatDate(currentWeekStart)} - ${formatDate(weekEnd)}`;
    
    calendarGrid.innerHTML = '';
    
    const timeColumn = document.createElement('div');
    timeColumn.className = 'calendar-time-column';
    
    const timeHeader = document.createElement('div');
    timeHeader.className = 'time-label';
    timeHeader.style.height = '50px';
    timeColumn.appendChild(timeHeader);
    
    const timeSlots = [];
    for (let hour = 8; hour <= 20; hour++) {
        timeSlots.push(hour);
    }
    
    timeSlots.forEach(hour => {
        const timeLabel = document.createElement('div');
        timeLabel.className = 'time-label';
        timeLabel.textContent = `${hour.toString().padStart(2, '0')}:00`;
        timeColumn.appendChild(timeLabel);
    });
    
    calendarGrid.appendChild(timeColumn);
    
    for (let i = 0; i < 7; i++) {
        const day = new Date(currentWeekStart);
        day.setDate(day.getDate() + i);
        
        const dayColumn = document.createElement('div');
        dayColumn.className = 'day-column';
        
        const dayHeader = document.createElement('div');
        dayHeader.className = 'day-header';
        dayHeader.innerHTML = `
            <div>${getDayName(day.getDay())}</div>
            <div class="day-date">${day.getDate()}</div>
        `;
        dayColumn.appendChild(dayHeader);
        
        const dayContent = document.createElement('div');
        dayContent.className = 'day-content';
        dayContent.dataset.date = formatDate(day);
        
        const dayAppointments = getFilteredAppointments().filter(apt => {
            const aptDate = new Date(apt.date + 'T' + apt.time);
            return aptDate.toDateString() === day.toDateString();
        });
        
        dayAppointments.sort((a, b) => {
            return a.time.localeCompare(b.time);
        });
        
        dayAppointments.forEach(apt => {
            const aptCard = createAppointmentCard(apt);
            dayContent.appendChild(aptCard);
        });
        
        dayColumn.appendChild(dayContent);
        calendarGrid.appendChild(dayColumn);
    }
}

function createAppointmentCard(appointment) {
    const card = document.createElement('div');
    card.className = 'appointment-card';
    // Solo coloreamos el borde izquierdo (no el fondo completo), así el texto
    // siempre queda sobre un fondo claro y se lee bien sin importar el color del servicio.
    card.style.borderLeftColor = getServiceColor(appointment.serviceId);
    
    const service = services.find(s => s.id === appointment.serviceId);
    const duration = service ? service.duration : appointment.duration || 60;
    
    card.innerHTML = `
        <div class="appointment-time">${appointment.time}</div>
        <div class="appointment-client">${appointment.clientName}</div>
        <div class="appointment-service">${service ? service.name : 'Servicio'}</div>
    `;
    
    card.addEventListener('click', () => {
        editAppointment(appointment.id);
    });
    
    return card;
}

// Paleta acorde al resto de la app (mocha, rosa empolvado, dorado, salvia...)
// pensada para leerse bien como acento, no como fondo completo.
function getServiceColor(serviceId) {
    const colors = [
        '#a8776a', '#c98ea0', '#cc9a5f', '#8fa682',
        '#c17a5a', '#7c9cb5', '#b5657a'
    ];
    const index = services.findIndex(s => s.id === serviceId);
    return colors[index % colors.length] || colors[0];
}

function renderList() {
    const listContainer = document.getElementById('appointmentsList');
    const filteredAppointments = getFilteredAppointments();
    const title = document.getElementById('listTitle');
const activeTab = document.querySelector('.tab-btn.active')?.dataset.tab;

if (title) {
    title.textContent = activeTab === 'recibidos'
        ? 'Citas Recibidas'
        : 'Citas Pendientes';
}

    
    document.getElementById('appointmentsCount').textContent = 
        `${filteredAppointments.length} citas`;
    
    if (filteredAppointments.length === 0) {
        listContainer.innerHTML = '<p style="text-align: center; color: var(--text-secondary); padding: 40px;">No hay citas programadas</p>';
        return;
    }
    
    filteredAppointments.sort((a, b) => {
        const dateA = new Date(a.date + 'T' + a.time);
        const dateB = new Date(b.date + 'T' + b.time);
        return dateA - dateB;
    });
    
    listContainer.innerHTML = filteredAppointments.map(apt => {
        const service = services.find(s => s.id === apt.serviceId);
        const date = new Date(apt.date + 'T' + apt.time);
        
        return `
            <div class="appointment-item">
                <div class="appointment-info">
                    <h4>${apt.clientName}</h4>
                    <div class="appointment-details">
                        <span><i class="fas fa-phone"></i> ${apt.clientPhone}</span>
                        <span><i class="fas fa-calendar"></i> ${formatDate(date)}</span>
                        <span><i class="fas fa-clock"></i> ${apt.time}</span>
                        <span><i class="fas fa-spa"></i> ${service ? service.name : 'Servicio'}</span>
                    </div>
                </div>
                <div class="appointment-actions">
    ${apt.status !== 'recibido' ? `
        <button class="btn-icon btn-success" onclick="marcarComoRecibido('${apt.id}')" title="Marcar como recibido">
            <i class="fas fa-check"></i>
        </button>
    ` : ''}

    <button class="btn-icon btn-whatsapp" onclick="enviarRecordatorioWhatsApp('${apt.id}', this)" title="Enviar recordatorio por WhatsApp">
        <i class="fab fa-whatsapp"></i>
    </button>

    <button class="btn-icon btn-edit" onclick="editAppointment('${apt.id}')">
        <i class="fas fa-edit"></i>
    </button>

    <button class="btn-icon btn-delete" onclick="deleteAppointment('${apt.id}')">
        <i class="fas fa-trash"></i>
    </button>
</div>

            </div>
        `;
    }).join('');
}

function toggleView() {
    currentView = currentView === 'calendar' ? 'list' : 'calendar';
    const calendarView = document.getElementById('calendarView');
    const listView = document.getElementById('listView');
    const toggleBtn = document.getElementById('viewToggleBtn');
    
    if (currentView === 'calendar') {
        calendarView.classList.remove('hidden');
        listView.classList.add('hidden');
        toggleBtn.innerHTML = '<i class="fas fa-list"></i> Vista Lista';
        renderCalendar();
    } else {
        calendarView.classList.add('hidden');
        listView.classList.remove('hidden');
        toggleBtn.innerHTML = '<i class="fas fa-calendar-week"></i> Vista Semanal';
        renderList();
    }
}

function openAppointmentModal(appointment = null) {
    const modal = document.getElementById('appointmentModal');
    const form = document.getElementById('appointmentForm');
    const modalTitle = document.getElementById('modalTitle');
    
    editingAppointmentId = appointment ? appointment.id : null;
    
    if (appointment) {
        modalTitle.textContent = 'Editar Cita';
        document.getElementById('clientName').value = appointment.clientName;
        document.getElementById('clientPhone').value = appointment.clientPhone;
        document.getElementById('serviceSelect').value = appointment.serviceId;
        document.getElementById('appointmentDate').value = appointment.date;
        document.getElementById('appointmentTime').value = appointment.time;
        document.getElementById('duration').value = appointment.duration || 60;
        document.getElementById('notes').value = appointment.notes || '';
    } else {
        modalTitle.textContent = 'Nueva Cita';
        form.reset();
        document.getElementById('appointmentDate').value = formatDate(new Date());
        document.getElementById('duration').value = 60;
        
        const today = new Date();
        document.getElementById('appointmentDate').value = formatDate(today);
    }
    
    modal.classList.add('active');
}

function closeAppointmentModal() {
    document.getElementById('appointmentModal').classList.remove('active');
    editingAppointmentId = null;
}

async function handleAppointmentSubmit(e) {
    e.preventDefault();
    
    try {
        const existingAppointment = editingAppointmentId 
            ? await window.dbAPI.appointments.getById(editingAppointmentId)
            : null;
        
    const appointment = {
    id: editingAppointmentId || generateId(),
    clientName: document.getElementById('clientName').value.trim(),
    clientPhone: document.getElementById('clientPhone').value.trim(),
    serviceId: document.getElementById('serviceSelect').value,
    date: document.getElementById('appointmentDate').value,
    time: document.getElementById('appointmentTime').value,
    duration: parseInt(document.getElementById('duration').value) || 60,
    notes: document.getElementById('notes').value.trim(),
    status: existingAppointment?.status || 'pendiente', // 👈 NUEVO
    createdAt: existingAppointment
        ? existingAppointment.createdAt
        : new Date().toISOString()
};

        
        if (editingAppointmentId) {
            await window.dbAPI.appointments.update(appointment);
        } else {
            await window.dbAPI.appointments.add(appointment);
        }
        
        await refreshAppointments();
        closeAppointmentModal();
        renderCalendar();
        renderList();
        await updateStats();
    } catch (error) {
        console.error('Error saving appointment:', error);
        alert('Error al guardar la cita. Por favor, intente nuevamente.');
    }
}

async function editAppointment(id) {
    try {
        const appointment = await window.dbAPI.appointments.getById(id);
        if (appointment) {
            openAppointmentModal(appointment);
        }
    } catch (error) {
        console.error('Error loading appointment:', error);
        alert('Error al cargar la cita.');
    }
}

async function deleteAppointment(id) {
    if (confirm('¿Está seguro de que desea eliminar esta cita?')) {
        try {
            await window.dbAPI.appointments.delete(id);
            await refreshAppointments();
            renderCalendar();
            renderList();
            await updateStats();
        } catch (error) {
            console.error('Error deleting appointment:', error);
            alert('Error al eliminar la cita. Por favor, intente nuevamente.');
        }
    }
}

function getFilteredAppointments() {
    let filtered = [...appointments];

    const dateFilter = document.getElementById('dateFilter')?.value;
    const serviceFilter = document.getElementById('serviceFilter')?.value;
    const searchFilter = document.getElementById('searchFilter')?.value.toLowerCase() || '';

    if (dateFilter) {
        filtered = filtered.filter(apt => apt.date === dateFilter);
    }

    if (serviceFilter) {
        filtered = filtered.filter(apt => apt.serviceId === serviceFilter);
    }

    if (searchFilter) {
        filtered = filtered.filter(apt => {
            const service = services.find(s => s.id === apt.serviceId);
            return apt.clientName.toLowerCase().includes(searchFilter) ||
                (service && service.name.toLowerCase().includes(searchFilter)) ||
                apt.clientPhone.includes(searchFilter);
        });
    }

    // 🔥 FILTRO POR PESTAÑA (SEGURO)
    const tabBtn = document.querySelector('.tab-btn.active');
    const currentTab = tabBtn ? tabBtn.dataset.tab : 'pendientes';

    if (currentTab === 'pendientes') {
        filtered = filtered.filter(a => a.status !== 'recibido');
    }

    if (currentTab === 'recibidos') {
        filtered = filtered.filter(a => a.status === 'recibido');
    }

    return filtered;
}


async function applyFilters() {
    if (currentView === 'calendar') {
        renderCalendar();
    } else {
        renderList();
    }
    await updateStats();
}

function clearFilters() {
    document.getElementById('dateFilter').value = '';
    document.getElementById('serviceFilter').value = '';
    document.getElementById('searchFilter').value = '';
    applyFilters();
}

function renderServicesList() {
    const servicesList = document.getElementById('servicesList');
    document.getElementById('servicesCount').textContent = services.length;
    
    servicesList.innerHTML = services.map(service => `
        <div class="service-item">
            <div>
                <div class="service-name">${service.name}</div>
                <div class="service-duration">${service.duration} min</div>
            </div>
            <button class="btn-icon btn-delete" title="Eliminar servicio" onclick="deleteService('${service.id}')">
                <i class="fas fa-trash"></i>
            </button>
        </div>
    `).join('');
}

async function deleteService(serviceId) {
    try {
        await refreshAppointments();
        const hasAppointments = appointments.some(a => a.serviceId === serviceId);
        if (hasAppointments) {
            alert('No se puede eliminar este servicio porque tiene citas asociadas.');
            return;
        }

        const service = services.find(s => s.id === serviceId);
        const name = service ? service.name : 'este servicio';
        if (!confirm(`¿Eliminar ${name}?`)) return;

        await window.dbAPI.services.delete(serviceId);
        await refreshServices();
        renderCalendar();
        renderList();
        await updateStats();
    } catch (error) {
        alert('Error al eliminar el servicio. Por favor, intente nuevamente.');
    }
}

async function handleServiceSubmit(e) {
    e.preventDefault();
    
    try {
        const service = {
            id: generateId(),
            name: document.getElementById('serviceName').value.trim(),
            duration: parseInt(document.getElementById('serviceDuration').value),
            price: parseFloat(document.getElementById('servicePrice').value) || 0
        };
        
        await window.dbAPI.services.add(service);
        await refreshServices();
        closeServiceModal();
        await updateStats();
    } catch (error) {
        console.error('Error saving service:', error);
        alert('Error al guardar el servicio. Por favor, intente nuevamente.');
    }
}

function closeServiceModal() {
    document.getElementById('serviceModal').classList.remove('active');
    document.getElementById('serviceForm').reset();
}

async function updateStats() {
    try {
        const today = new Date();
        const todayStr = formatDate(today);
        const weekEnd = new Date(currentWeekStart);
        weekEnd.setDate(weekEnd.getDate() + 6);
        const weekEndStr = formatDate(weekEnd);
        
        const todayCount = await window.dbAPI.stats.countByDate(todayStr);
        const weekCount = await window.dbAPI.stats.countByDateRange(
            formatDate(currentWeekStart),
            weekEndStr
        );
        const servicesCount = await window.dbAPI.stats.servicesCount();
        
        document.getElementById('todayCount').textContent = todayCount;
        document.getElementById('weekCount').textContent = weekCount;
        document.getElementById('servicesCount').textContent = servicesCount;
    } catch (error) {
        console.error('Error updating stats:', error);
        const today = new Date();
        const todayStr = formatDate(today);
        const todayCount = appointments.filter(apt => apt.date === todayStr).length;
        const weekEnd = new Date(currentWeekStart);
        weekEnd.setDate(weekEnd.getDate() + 6);
        const weekCount = appointments.filter(apt => {
            const aptDate = new Date(apt.date);
            return aptDate >= currentWeekStart && aptDate <= weekEnd;
        }).length;
        
        document.getElementById('todayCount').textContent = todayCount;
        document.getElementById('weekCount').textContent = weekCount;
        document.getElementById('servicesCount').textContent = services.length;
    }
}

function formatDate(date) {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getDayName(dayIndex) {
    const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    return days[dayIndex];
}

window.editAppointment = editAppointment;
window.deleteAppointment = deleteAppointment;
window.deleteService = deleteService;

function showExportMenu() {
    const format = confirm('¿Qué formato deseas?\n\nAceptar = Excel (CSV)\nCancelar = PDF');
    if (format) {
        exportToExcel();
    } else {
        exportToPDF();
    }
}

function exportToExcel() {
    const filteredAppointments = getFilteredAppointments();
    
    if (filteredAppointments.length === 0) {
        alert('No hay citas para exportar');
        return;
    }
    
    filteredAppointments.sort((a, b) => {
        const dateA = new Date(a.date + 'T' + a.time);
        const dateB = new Date(b.date + 'T' + b.time);
        return dateA - dateB;
    });
    
    const separator = ';';
    const headers = ['Fecha', 'Hora', 'Cliente', 'Teléfono', 'Servicio', 'Duración (min)', 'Notas'];
    const csvRows = [];
    
    const escapeCSV = (str) => {
        if (str === null || str === undefined) return '';
        const string = String(str);
        if (string.includes(separator) || string.includes('"') || string.includes('\n') || string.includes('\r')) {
            return `"${string.replace(/"/g, '""')}"`;
        }
        return string;
    };
    
    csvRows.push(headers.map(h => escapeCSV(h)).join(separator));
    
    filteredAppointments.forEach(apt => {
        const service = services.find(s => s.id === apt.serviceId);
        const serviceName = service ? service.name : 'Servicio';
        const duration = service ? service.duration : apt.duration || 60;
        
        const row = [
            escapeCSV(formatDate(new Date(apt.date))),
            escapeCSV(apt.time),
            escapeCSV(apt.clientName),
            escapeCSV(apt.clientPhone),
            escapeCSV(serviceName),
            escapeCSV(duration),
            escapeCSV(apt.notes || '')
        ];
        
        csvRows.push(row.join(separator));
    });
    
    const csvContent = csvRows.join('\r\n');
    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', `citas_spa_${formatDate(new Date())}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function exportToPDF() {
    const filteredAppointments = getFilteredAppointments();
    
    if (filteredAppointments.length === 0) {
        alert('No hay citas para exportar');
        return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    doc.setFontSize(18);
    doc.text('Reporte de Citas - Spa', 14, 20);
    doc.setFontSize(10);
    doc.text(`Fecha de exportación: ${formatDate(new Date())}`, 14, 30);
    doc.text(`Total de citas: ${filteredAppointments.length}`, 14, 37);
    
    filteredAppointments.sort((a, b) => {
        const dateA = new Date(a.date + 'T' + a.time);
        const dateB = new Date(b.date + 'T' + b.time);
        return dateA - dateB;
    });
    
    let yPos = 50;
    const pageHeight = doc.internal.pageSize.height;
    const lineHeight = 8;
    
    filteredAppointments.forEach((apt, index) => {
        if (yPos > pageHeight - 40) {
            doc.addPage();
            yPos = 20;
        }
        
        const service = services.find(s => s.id === apt.serviceId);
        const serviceName = service ? service.name : 'Servicio';
        
        doc.setFontSize(11);
        doc.setFont(undefined, 'bold');
        doc.text(`${index + 1}. ${apt.clientName}`, 14, yPos);
        
        yPos += 7;
        doc.setFont(undefined, 'normal');
        doc.setFontSize(9);
        
        doc.text(`   Fecha: ${formatDate(new Date(apt.date))}`, 14, yPos);
        yPos += lineHeight;
        
        doc.text(`   Hora: ${apt.time}`, 14, yPos);
        yPos += lineHeight;
        
        doc.text(`   Teléfono: ${apt.clientPhone}`, 14, yPos);
        yPos += lineHeight;
        
        doc.text(`   Servicio: ${serviceName}`, 14, yPos);
        yPos += lineHeight;
        
        if (apt.notes && apt.notes.trim()) {
            doc.text(`   Notas: ${apt.notes}`, 14, yPos);
            yPos += lineHeight;
        }
        
        yPos += 5;
    });
    
    doc.save(`citas_spa_${formatDate(new Date())}.pdf`);
}


async function marcarComoRecibido(id) {
    try {
        const appointment = await window.dbAPI.appointments.getById(id);
        if (!appointment) return;

        appointment.status = 'recibido';
        await window.dbAPI.appointments.update(appointment);

        await refreshAppointments();
        renderList();
    } catch (error) {
        alert('Error al marcar como recibido');
    }
}

window.marcarComoRecibido = marcarComoRecibido;

