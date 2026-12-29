const formulario = document.getElementById('form-acceso');
const barbero = document.getElementById('barbero');
const usuario = document.getElementById('usuario');
const mensaje = document.getElementById('mensaje');
const guardar = document.getElementById('guardar');

async function consultar(url, opciones) {
    const respuesta = await fetch(url, opciones);

    if (respuesta.status === 401) location.href = '/login.html';

    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error);
    return datos;
}

async function cargar() {
    try {
        const barberos = await consultar('/api/usuarios/barberos');

        barbero.replaceChildren(new Option('Elegí un barbero', ''));

        for (const { id, barbero: nombre, nombre_usuario } of barberos) {
            const opcion = new Option(
                `${nombre} (${nombre_usuario || 'sin acceso'})`, id
            );
            opcion.dataset.usuario = nombre_usuario || '';
            barbero.append(opcion);
        }
    } catch (error) {
        mensaje.textContent = error.message;
    }
}

barbero.addEventListener('change', () => {
    usuario.value = barbero.selectedOptions[0].dataset.usuario || '';
});

formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    guardar.disabled = true;

    try {
        const datos = await consultar(`/api/usuarios/barberos/${barbero.value}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nombre_usuario: usuario.value,
                password: document.getElementById('password').value
            })
        });

        mensaje.textContent = datos.mensaje;
        formulario.reset();
        await cargar();
    } catch (error) {
        mensaje.textContent = error.message;
    } finally {
        guardar.disabled = false;
    }
});

cargar();
