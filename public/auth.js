import { db, ref, get } from './firebase-config.js';

let isAuthenticated = false;
const LICENSE_STORAGE_KEY = 'spa_license_key';

document.addEventListener('DOMContentLoaded', async () => {
    setupAuthForm();
    await restoreAuthentication();
});

function setupAuthForm() {
    const authForm = document.getElementById('authForm');
    if (!authForm || authForm.dataset.bound === 'true') return;

    authForm.dataset.bound = 'true';
    authForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const keyInput = document.getElementById('authKey');
        if (!keyInput) return;

        const enteredKey = keyInput.value.trim();
        if (!enteredKey) {
            mostrarError('Ingresa una llave de acceso.');
            return;
        }

        await validateLicense(enteredKey, true);
    });
}

async function restoreAuthentication() {
    const savedKey = localStorage.getItem(LICENSE_STORAGE_KEY);

    if (!savedKey) {
        showAuthScreen();
        return;
    }

    // La llave guardada solo sirve para recordar la sesión;
    // Firebase sigue siendo quien determina si la licencia es válida.
    const valid = await validateLicense(savedKey, false);

    if (!valid) {
        localStorage.removeItem(LICENSE_STORAGE_KEY);
        showAuthScreen();
    }
}

async function validateLicense(key, saveOnSuccess = false) {
    try {
        const snapshot = await get(ref(db, `licencias/${key}`));
        const datosLicencia = snapshot.val();

        if (snapshot.exists() && datosLicencia && datosLicencia.estado === true) {
            if (saveOnSuccess) {
                localStorage.setItem(LICENSE_STORAGE_KEY, key);
            }

            authenticateUser();
            return true;
        }

        if (saveOnSuccess) {
            mostrarError('Acceso denegado. Verifique su llave de activación.');
        }
        return false;
    } catch (error) {
        console.error('Error validando licencia:', error);

        if (saveOnSuccess) {
            mostrarError('No se pudo validar la licencia. Comprueba tu conexión a Internet e inténtalo de nuevo.');
        }
        return false;
    }
}

function mostrarError(mensaje) {
    const errorDiv = document.getElementById('authError');
    if (errorDiv) {
        errorDiv.textContent = mensaje;
        errorDiv.style.display = 'block';
    }
}

function showAuthScreen() {
    const authScreen = document.getElementById('authScreen');
    const mainContainer = document.getElementById('mainContainer');

    if (authScreen) authScreen.style.display = 'flex';
    if (mainContainer) mainContainer.style.display = 'none';
    isAuthenticated = false;
}

function authenticateUser() {
    const authScreen = document.getElementById('authScreen');
    const mainContainer = document.getElementById('mainContainer');

    if (authScreen) authScreen.style.display = 'none';
    if (mainContainer) mainContainer.style.display = 'grid';
    isAuthenticated = true;
}

// Permite cerrar sesión desde otras partes de la aplicación.
function logout() {
    localStorage.removeItem(LICENSE_STORAGE_KEY);
    showAuthScreen();

    const keyInput = document.getElementById('authKey');
    if (keyInput) keyInput.value = '';
}

window.auth = {
    isAuthenticated: () => isAuthenticated,
    logout
};

// Nota: la lógica de los botones de WhatsApp (btn-baileys y btn-recordatorio)
// vive en app.js, junto al resto de la lógica de citas, en vez de aquí.
// Este archivo se encarga únicamente de la autenticación con Firebase.