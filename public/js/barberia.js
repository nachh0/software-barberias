const el = (id) => document.getElementById(id);

async function enviar(url, method, body, tipo = 'application/json') {
    const respuesta = await fetch(url, {
        method, body, headers: { 'Content-Type': tipo }
    });

    if (respuesta.status === 401) location.href = '/login.html';

    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error);
    return datos;
}

async function cargar() {
    const barberia = await cargarEncabezado();
    if (!barberia) return;

    const fecha = new Date(barberia.activa_hasta).toLocaleDateString('es-AR');
    el('vencimiento').textContent = barberia.activa
        ? `Activa hasta el ${fecha}. Una clave nueva suma un mes a esa fecha.`
        : `Venció el ${fecha}. Ingresá una clave nueva para volver a usar el ` +
            'panel y recibir reservas. Tus datos siguen guardados.';

    el('seccion-datos').hidden = !barberia.activa;
    el('seccion-reservas').hidden = !barberia.activa;
    el('nombre').value = barberia.nombre;

    const link = `${location.origin}/reservas/${barberia.slug}`;
    el('link-reservas').href = link;
    el('link-reservas').textContent = link;
    dibujarQr(link, barberia.nombre);

    if (barberia.activa) await mostrarFaltante();
}

// Cartel listo para imprimir: nombre, código e indicación
function dibujarQr(link, nombre) {
    const lienzo = el('qr');
    const dibujo = lienzo.getContext('2d');
    const centro = lienzo.width / 2;
    const codigo = qrcode(0, 'M');
    codigo.addData(link);
    codigo.make();

    dibujo.fillStyle = '#fff';
    dibujo.fillRect(0, 0, lienzo.width, lienzo.height);

    // Módulos de tamaño entero: con decimales quedan líneas entre ellos
    const modulos = codigo.getModuleCount();
    const lado = Math.floor(800 / modulos);
    const izquierda = Math.floor(centro - lado * modulos / 2);
    const arriba = Math.floor(640 - lado * modulos / 2);

    dibujo.fillStyle = '#000';
    for (let fila = 0; fila < modulos; fila++) {
        for (let columna = 0; columna < modulos; columna++) {
            if (!codigo.isDark(fila, columna)) continue;
            dibujo.fillRect(
                izquierda + columna * lado, arriba + fila * lado, lado, lado
            );
        }
    }

    dibujo.textAlign = 'center';
    dibujo.font = 'bold 76px Arial, sans-serif';
    dibujo.fillText(nombre, centro, 150, 900);
    dibujo.font = '52px Arial, sans-serif';
    dibujo.fillText('Escaneá y sacá tu turno', centro, 1170, 900);
}

el('copiar-link').addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(el('link-reservas').href);
        el('mensaje-reservas').textContent = 'Link copiado.';
    } catch {
        el('mensaje-reservas').textContent =
            'No se pudo copiar. Mantené apretado el link y copialo desde ahí.';
    }
});

el('descargar-qr').addEventListener('click', () => {
    const enlace = document.createElement('a');
    enlace.download = 'qr-turnos.png';
    enlace.href = el('qr').toDataURL('image/png');
    enlace.click();
});

// Una barbería nueva no recibe reservas hasta cargar estos tres datos
async function mostrarFaltante() {
    const barberos = (await enviar('/api/barberos', 'GET'))
        .filter((b) => b.activo);
    const servicios = await enviar('/api/servicios', 'GET');
    let paso;

    if (servicios.length === 0) {
        paso = ['servicios', 'cargá tus servicios'];
    } else if (!barberos.some((b) => b.servicios.length > 0)) {
        paso = ['barberos', 'agregá un barbero con los servicios que realiza'];
    } else if (!barberos.some((b) => b.servicios.length && b.tiene_horario)) {
        paso = ['horarios', 'cargá el horario de tus barberos'];
    }

    el('falta').hidden = !paso;
    if (!paso) return;

    const enlace = document.createElement('a');
    enlace.href = `/admin/${paso[0]}.html`;
    enlace.textContent = paso[1];
    el('falta').replaceChildren(
        'Todavía no podés recibir reservas. Para seguir, ', enlace, '.'
    );
}

function alEnviar(idFormulario, idMensaje, tarea) {
    el(idFormulario).addEventListener('submit', async (evento) => {
        evento.preventDefault();

        const boton = evento.target.querySelector('button');
        boton.disabled = true;

        try {
            const datos = await tarea();
            evento.target.reset();
            await cargar();
            el(idMensaje).textContent = datos.mensaje;
        } catch (error) {
            el(idMensaje).textContent = error.message;
        } finally {
            boton.disabled = false;
        }
    });
}

alEnviar('form-clave', 'mensaje-clave', () => enviar(
    '/api/barberia/renovar', 'POST', JSON.stringify({ clave: el('clave').value })
));

alEnviar('form-barberia', 'mensaje', async () => {
    const logo = el('logo-nuevo').files[0];
    const nombre = el('nombre').value;

    if (logo) await enviar('/api/barberia/logo', 'PUT', logo, logo.type);

    return enviar('/api/barberia', 'PUT', JSON.stringify({ nombre }));
});

cargar().catch((error) => {
    el('mensaje-clave').textContent = error.message;
});
