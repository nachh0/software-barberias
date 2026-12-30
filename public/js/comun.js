// Pedidos al servidor, avisos y confirmaciones de todas las pantallas. Usa
// selector.js

// El error lleva `reintentable` cuando probar de nuevo puede servir
async function pedir(url, opciones) {
    let respuesta;

    try {
        respuesta = await fetch(url, opciones);
    } catch {
        throw Object.assign(
            new Error('No hay conexión. Revisá internet y probá de nuevo.'),
            { reintentable: true }
        );
    }

    // Si el servidor está caído, Render responde una página y no JSON
    const datos = await respuesta.json().catch(() => null);

    if (!respuesta.ok || datos === null) {
        throw Object.assign(
            new Error(datos?.error ||
                'El sistema no responde. Probá en un minuto.'),
            {
                estado: respuesta.status,
                reintentable: datos === null || respuesta.status >= 500
            }
        );
    }

    return datos;
}

const urlLogo = ({ slug, logo_version: version }) =>
    `/api/barberia/logo/${slug}?v=${version}`;

const DIBUJOS_AVISO = { exito: 'confirmar', error: 'alerta' };

// Muestra un aviso con su color y su dibujo. `extra` son links o botones
function avisar(destino, texto, tipo = '', ...extra) {
    destino.className = tipo;
    destino.replaceChildren();
    if (!texto) return;

    if (tipo) destino.append(icono(DIBUJOS_AVISO[tipo]));
    destino.append(nodo('div', 'texto', texto,
        ...(extra.length ? [nodo('div', 'acciones', ...extra)] : [])));
}

// Avisa que algo no se pudo cargar y, si puede servir, ofrece reintentar
function avisarFallo(destino, error, reintentar) {
    const boton = nodo('button', '', icono('deshacer'), 'Reintentar');
    boton.type = 'button';
    boton.addEventListener('click', () => {
        avisar(destino, 'Cargando…');
        reintentar();
    });
    avisar(destino, error.message, 'error',
        ...(error.reintentable ? [boton] : []));
}

// Hace la primera carga de una pantalla. Si falla, saca los bloques de espera
// para que no parezca que sigue cargando
async function conReintento(destino, tarea, alReintentar) {
    try {
        await tarea();
        if (alReintentar) avisar(destino, '');
    } catch (error) {
        document.querySelectorAll('main .espera').forEach((n) => n.remove());
        avisarFallo(destino, error, () => conReintento(destino, tarea, true));
    }
}

// Deshabilita el botón mientras dura una tarea. Un botón deshabilitado pierde el
// foco: lo que devuelve se llama al terminar y lo deja donde estaba. Si el botón
// ya no está, va al aviso
function ocupar(boton, aviso) {
    const conFoco = document.activeElement === boton;
    boton.disabled = true;

    return () => {
        boton.disabled = false;
        if (!conFoco || document.activeElement !== document.body) return;

        const destino = boton.checkVisibility() ? boton : aviso;
        if (!destino) return;
        if (destino === aviso) aviso.tabIndex = -1;
        destino.focus({ preventScroll: true });
    };
}

// Además dice en el botón qué está haciendo
async function mientras(boton, texto, tarea) {
    const contenido = [...boton.childNodes];
    const liberar = ocupar(boton);
    boton.replaceChildren(texto);

    try {
        return await tarea();
    } finally {
        boton.replaceChildren(...contenido);
        liberar();
    }
}

// Pregunta antes de algo que no se puede deshacer. En la ventana del
// navegador, "Cancelar" se confunde con cancelar el turno
function confirmar(
    pregunta, detalle, si, no, { dibujo = 'cancelar', clase = 'eliminar' } = {}
) {
    const ventana = nodo('dialog', '');
    const titulo = nodo('h2', '', pregunta);
    const aceptar = nodo('button', clase, icono(dibujo), si);
    const volver = nodo('button', 'secundario', no);

    titulo.id = 'titulo-confirmar';
    ventana.setAttribute('aria-labelledby', titulo.id);
    volver.autofocus = true;
    ventana.append(titulo, nodo('p', '', detalle),
        nodo('div', 'botones', aceptar, volver));
    document.body.append(ventana);

    return new Promise((responder) => {
        aceptar.addEventListener('click', () => ventana.close('si'));
        volver.addEventListener('click', () => ventana.close());
        ventana.addEventListener('close', () => {
            ventana.remove();
            responder(ventana.returnValue === 'si');
        });
        ventana.showModal();
    });
}
