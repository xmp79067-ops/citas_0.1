const DB_NAME = 'SpaAppointmentDB';
const DB_VERSION = 1;
const STORES = {
    APPOINTMENTS: 'appointments',
    SERVICES: 'services'
};
let db = null;

function initDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            db = request.result;
            resolve(db);
        };
        request.onupgradeneeded = (event) => {
            const database = event.target.result;
            if (!database.objectStoreNames.contains(STORES.APPOINTMENTS)) {
                const appointmentStore = database.createObjectStore(STORES.APPOINTMENTS, {
                    keyPath: 'id',
                    autoIncrement: false
                });
                appointmentStore.createIndex('date', 'date', { unique: false });
                appointmentStore.createIndex('clientName', 'clientName', { unique: false });
                appointmentStore.createIndex('serviceId', 'serviceId', { unique: false });
                appointmentStore.createIndex('dateTime', ['date', 'time'], { unique: false });
            }
            if (!database.objectStoreNames.contains(STORES.SERVICES)) {
                const serviceStore = database.createObjectStore(STORES.SERVICES, {
                    keyPath: 'id',
                    autoIncrement: false
                });
                serviceStore.createIndex('name', 'name', { unique: false });
            }
        };
    });
}

async function migrateFromLocalStorage() {
    try {
        const migrationKey = 'spa_db_migrated';
        if (localStorage.getItem(migrationKey)) return;
        
        const storedAppointments = localStorage.getItem('spa_appointments');
        if (storedAppointments) {
            const appointments = JSON.parse(storedAppointments);
            for (const appointment of appointments) {
                await addAppointment(appointment);
            }
        }
        
        const storedServices = localStorage.getItem('spa_services');
        if (storedServices) {
            const services = JSON.parse(storedServices);
            for (const service of services) {
                await addService(service);
            }
        }
        
        localStorage.setItem(migrationKey, 'true');
    } catch (error) {}
}

function getAllAppointments() {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.APPOINTMENTS], 'readonly');
        const store = transaction.objectStore(STORES.APPOINTMENTS);
        const request = store.getAll();

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function getAppointmentById(id) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.APPOINTMENTS], 'readonly');
        const store = transaction.objectStore(STORES.APPOINTMENTS);
        const request = store.get(id);

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function getAppointmentsByDate(date) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.APPOINTMENTS], 'readonly');
        const store = transaction.objectStore(STORES.APPOINTMENTS);
        const index = store.index('date');
        const request = index.getAll(date);

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function getAppointmentsByDateRange(startDate, endDate) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.APPOINTMENTS], 'readonly');
        const store = transaction.objectStore(STORES.APPOINTMENTS);
        const index = store.index('date');
        const range = IDBKeyRange.bound(startDate, endDate);
        const request = index.getAll(range);

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function searchAppointments(query) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        getAllAppointments().then(appointments => {
            const lowerQuery = query.toLowerCase();
            const filtered = appointments.filter(apt => {
                return apt.clientName.toLowerCase().includes(lowerQuery) ||
                       apt.clientPhone.includes(query) ||
                       apt.notes.toLowerCase().includes(lowerQuery);
            });
            resolve(filtered);
        }).catch(reject);
    });
}

function addAppointment(appointment) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.APPOINTMENTS], 'readwrite');
        const store = transaction.objectStore(STORES.APPOINTMENTS);
        const request = store.add(appointment);

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function updateAppointment(appointment) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.APPOINTMENTS], 'readwrite');
        const store = transaction.objectStore(STORES.APPOINTMENTS);
        const request = store.put(appointment);

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function deleteAppointment(id) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.APPOINTMENTS], 'readwrite');
        const store = transaction.objectStore(STORES.APPOINTMENTS);
        const request = store.delete(id);

        request.onsuccess = () => {
            resolve(true);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function getAllServices() {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.SERVICES], 'readonly');
        const store = transaction.objectStore(STORES.SERVICES);
        const request = store.getAll();

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function getServiceById(id) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.SERVICES], 'readonly');
        const store = transaction.objectStore(STORES.SERVICES);
        const request = store.get(id);

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function addService(service) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.SERVICES], 'readwrite');
        const store = transaction.objectStore(STORES.SERVICES);
        const request = store.add(service);

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function updateService(service) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.SERVICES], 'readwrite');
        const store = transaction.objectStore(STORES.SERVICES);
        const request = store.put(service);

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function deleteService(id) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject(new Error('Database not initialized'));
            return;
        }

        const transaction = db.transaction([STORES.SERVICES], 'readwrite');
        const store = transaction.objectStore(STORES.SERVICES);
        const request = store.delete(id);

        request.onsuccess = () => {
            resolve(true);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

function getAppointmentsCountByDate(date) {
    return getAppointmentsByDate(date).then(appointments => appointments.length);
}

function getAppointmentsCountByDateRange(startDate, endDate) {
    return getAppointmentsByDateRange(startDate, endDate).then(appointments => appointments.length);
}

function getServicesCount() {
    return getAllServices().then(services => services.length);
}

window.dbAPI = {
    init: initDatabase,
    migrate: migrateFromLocalStorage,
    appointments: {
        getAll: getAllAppointments,
        getById: getAppointmentById,
        getByDate: getAppointmentsByDate,
        getByDateRange: getAppointmentsByDateRange,
        search: searchAppointments,
        add: addAppointment,
        update: updateAppointment,
        delete: deleteAppointment
    },
    services: {
        getAll: getAllServices,
        getById: getServiceById,
        add: addService,
        update: updateService,
        delete: deleteService
    },
    stats: {
        countByDate: getAppointmentsCountByDate,
        countByDateRange: getAppointmentsCountByDateRange,
        servicesCount: getServicesCount
    }
};

