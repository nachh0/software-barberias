// Usa comun.js, api.js y panel.js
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
    // El dibujo no espera a la letra por su cuenta. Si no carga, usa Arial
    await document.fonts.load('750 76px Figtree').catch(() => {});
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
    dibujo.font = '750 76px Figtree, Arial, sans-serif';
    dibujo.fillText(nombre, centro, 150, 900);
    dibujo.font = '500 52px Figtree, Arial, sans-serif';
    dibujo.fillText('Escaneá y sacá tu turno', centro, 1170, 900);
}

el('copiar-link').addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(el('link-reservas').href);
        avisar(el('mensaje-reservas'), 'Link copiado.', 'exito');
    } catch {
        avisar(el('mensaje-reservas'), 'No se pudo copiar. Mantené apretado ' +
            'el link y copialo desde ahí.', 'error');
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
    const barberos = (await consultar('/api/barberos'))
        .filter((b) => b.activo);
    const servicios = await consultar('/api/servicios');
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
    el('falta').replaceChildren(icono('alerta'), nodo('span', '',
        'Todavía no podés recibir reservas. Para seguir, ', enlace, '.'));
}

function alEnviar(idFormulario, idMensaje, tarea) {
    el(idFormulario).addEventListener('submit', async (evento) => {
        evento.preventDefault();

        conAviso(evento.submitter, el(idMensaje), async () => {
            const datos = await tarea();
            evento.target.reset();
            await cargar();
            return datos.mensaje;
        });
    });
}

alEnviar('form-clave', 'mensaje-clave', () => consultar(
    '/api/barberia/renovar', 'POST', { clave: el('clave').value }
));

// El logo se ve en un círculo de 124px; 400 alcanza para cualquier pantalla
const LADO_LOGO = 400;

async function achicarLogo(archivo) {
    // Si el navegador no puede leerlo, decide el servidor
    const imagen = await createImageBitmap(archivo).catch(() => null);
    if (!imagen) return archivo;

    const escala = Math.min(1, LADO_LOGO / Math.max(imagen.width, imagen.height));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(imagen.width * escala));
    lienzo.height = Math.max(1, Math.round(imagen.height * escala));
    const dibujo = lienzo.getContext('2d');
    dibujo.imageSmoothingQuality = 'high';
    dibujo.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);

    // Donde no hay WebP, el navegador entrega PNG
    const chico = await new Promise((listo) =>
        lienzo.toBlob(listo, 'image/webp', 0.9));
    return chico && chico.size < archivo.size ? chico : archivo;
}

alEnviar('form-barberia', 'mensaje', async () => {
    const elegido = el('logo-nuevo').files[0];
    const nombre = el('nombre').value;

    if (elegido) {
        const logo = await achicarLogo(elegido);
        await pedir('/api/barberia/logo', {
            method: 'PUT', headers: { 'Content-Type': logo.type }, body: logo
        });
    }

    return consultar('/api/barberia', 'PUT', { nombre });
});

conReintento(el('mensaje-clave'), cargar);
