// Feriados y vacaciones, en la pantalla de horarios. Usa selector.js,
// comun.js y api.js
const formCierre = el('form-cierre');
const desdeCierre = el('cierre-desde');
const hastaCierre = el('cierre-hasta');
const mensajeCierre = el('mensaje-cierre');

// El mediodía evita que la zona horaria corra el día
const escribirDia = (dia) => new Date(`${dia}T12:00`).toLocaleDateString(
    'es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
);

const escribirDias = ({ desde, hasta }) => desde === hasta
    ? escribirDia(desde)
    : `${escribirDia(desde)} al ${escribirDia(hasta)}`;

// Los turnos que ya estaban siguen en pie: se muestran para poder avisar
function turnosReservados(turnos) {
    const aviso = document.createElement('div');
    aviso.className = 'aviso';

    const titulo = document.createElement('strong');
    titulo.textContent = turnos.length === 1
        ? 'Hay 1 turno reservado que sigue en pie'
        : `Hay ${turnos.length} turnos reservados que siguen en pie`;

    const lista = document.createElement('ul');

    for (const turno of turnos) {
        const fila = document.createElement('li');
        const agenda = document.createElement('a');
        agenda.href = `/admin/?fecha=${turno.fecha}`;
        agenda.textContent = `${escribirDia(turno.fecha)}, ${turno.hora}`;
        fila.append(agenda, nodo('span', '',
            `${turno.cliente} con ${turno.barbero}`));

        if (turno.telefono) {
            const telefono = document.createElement('a');
            telefono.href = `tel:${turno.telefono}`;
            telefono.append(icono('telefono'), turno.telefono);
            fila.append(telefono);
        }

        lista.append(fila);
    }

    aviso.append(titulo, lista,
        'Avisale a cada cliente. Para cancelar un turno, tocá su día.');
    return aviso;
}

function crearCierre(cierre) {
    const fila = document.createElement('li');
    const dias = document.createElement('strong');
    const detalle = document.createElement('p');
    const quien = cierre.barbero || 'Toda la barbería';

    dias.textContent = escribirDias(cierre);
    detalle.textContent = cierre.motivo ? `${quien}: ${cierre.motivo}` : quien;
    fila.append(dias, detalle);

    if (cierre.turnos.length > 0) fila.append(turnosReservados(cierre.turnos));

    const abrir = crearBoton('Volver a abrir',
        `Volver a abrir ${escribirDias(cierre)}, ${quien}`, async () => {
            if (!await confirmar('¿Volver a abrir?',
                `${escribirDias(cierre)}. Se van a poder reservar turnos.`,
                'Sí, volver a abrir', 'No, sigue cerrado',
                { dibujo: 'deshacer', clase: 'destacado' })) return;

            conAviso(abrir, mensajeCierre, async () => {
                const datos = await consultar(
                    `/api/bloqueos/${cierre.id}`, 'DELETE');
                await mostrarCierres();
                return datos.mensaje;
            });
        }, 'secundario');
    fila.append(abrir);
    return fila;
}

async function mostrarCierres() {
    const cierres = await consultar('/api/bloqueos');
    el('sin-cierres').hidden = cierres.length > 0;
    el('cierres').replaceChildren(...cierres.map(crearCierre));
    return cierres;
}

// Lo más común es cerrar un solo día
desdeCierre.addEventListener('change', () => {
    hastaCierre.min = desdeCierre.value;
    if (!hastaCierre.value || hastaCierre.value < desdeCierre.value) {
        hastaCierre.value = desdeCierre.value;
    }
});

formCierre.addEventListener('submit', (evento) => {
    evento.preventDefault();

    conAviso(formCierre.querySelector('button'), mensajeCierre, async () => {
        const datos = await consultar('/api/bloqueos', 'POST', {
            barbero_id: Number(el('cierre-barbero').value) || null,
            desde: desdeCierre.value,
            hasta: hastaCierre.value,
            motivo: el('cierre-motivo').value
        });
        const dias = escribirDias({
            desde: desdeCierre.value, hasta: hastaCierre.value
        });
        formCierre.reset();
        await mostrarCierres();
        return `${datos.mensaje}: ${dias}.`;
    });
});

async function iniciarCierres() {
    desdeCierre.min = hastaCierre.min = fechaLocal(new Date());

    const [barberos] = await Promise.all([
        consultar('/api/barberos'), mostrarCierres()
    ]);
    el('cierre-barbero').replaceChildren(
        new Option('Toda la barbería', ''),
        ...barberos.filter((barbero) => barbero.activo).map((barbero) =>
            new Option(`${barbero.nombre} ${barbero.apellido}`.trim(), barbero.id))
    );
}

conReintento(mensajeCierre, iniciarCierres);
