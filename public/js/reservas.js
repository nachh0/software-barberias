const formulario = document.getElementById("formReserva");

const barbero = document.getElementById("barbero");
const servicio = document.getElementById("servicio");
const fecha = document.getElementById("fecha");
const horario = document.getElementById("horario");
const mensaje = document.getElementById("mensaje");

const boton = formulario.querySelector("button[type='submit']");

// El link de cada barbería es /reservas/su-nombre
const slug = decodeURIComponent(location.pathname.split("/")[2] || "");
const enBarberia = `barberia=${encodeURIComponent(slug)}`;

function mostrarMensaje(texto, tipo) {
    mensaje.textContent = texto;
    mensaje.className = tipo;
}

function fechaActual() {
    const hoy = new Date();

    const anio = hoy.getFullYear();
    const mes = String(hoy.getMonth() + 1).padStart(2, "0");
    const dia = String(hoy.getDate()).padStart(2, "0");

    return `${anio}-${mes}-${dia}`;
}

fecha.min = fechaActual();

async function consultar(url, opciones = {}) {
    const respuesta = await fetch(url, opciones);
    const datos = await respuesta.json();

    if (!respuesta.ok) {
        throw new Error(datos.error || "Error al consultar el servidor");
    }

    return datos;
}

let barberos = [];
let servicios = [];

async function cargarBarberos() {
    try {
        barberos = await consultar(`/api/barberos?${enBarberia}`);

        barbero.innerHTML =
            '<option value="">Seleccioná un barbero</option>';

        if (barberos.length === 0) {
            mostrarMensaje(
                "Todavía no hay turnos para reservar por la web.", "error"
            );
        }

        barberos.forEach(b => {
            const opcion = document.createElement("option");

            opcion.value = b.id;
            opcion.textContent = b.nombre;

            barbero.appendChild(opcion);
        });

    } catch (error) {
        mostrarMensaje(error.message, "error");
    }
}

async function cargarServicios() {
    try {
        servicios = await consultar(`/api/servicios?${enBarberia}`);
        mostrarServicios();
    } catch (error) {
        mostrarMensaje(error.message, "error");
    }
}

// Solo los servicios que realiza el barbero elegido
function mostrarServicios() {
    const elegido = servicio.value;
    const ofrece = barberos.find(b => b.id === Number(barbero.value))?.servicios;

    servicio.disabled = !ofrece;
    servicio.innerHTML = ofrece
        ? '<option value="">Seleccioná un servicio</option>'
        : '<option value="">Primero elegí un barbero</option>';

    if (!ofrece) return;

    servicios.filter(s => ofrece.includes(s.id)).forEach(s => {
        const opcion = document.createElement("option");

        opcion.value = s.id;
        opcion.textContent = s.nombre;
        opcion.selected = String(s.id) === elegido;

        servicio.appendChild(opcion);
    });
}

async function cargarHorarios() {
    horario.disabled = true;

    horario.innerHTML =
        '<option value="">Seleccioná un horario</option>';

    if (!barbero.value || !servicio.value || !fecha.value) {
        return;
    }

    const parametros = new URLSearchParams({
        barberia: slug,
        barbero_id: barbero.value,
        servicio_id: servicio.value,
        fecha: fecha.value
    });

    try {
        const datos = await consultar(
            `/api/turnos/disponibles?${parametros}`
        );

        if (datos.length === 0) {
            mostrarMensaje("No hay horarios disponibles.", "error");
            return;
        }

        datos.forEach(h => {
            const opcion = document.createElement("option");

            opcion.value = h;
            opcion.textContent = h;

            horario.appendChild(opcion);
        });

        horario.disabled = false;
        mostrarMensaje("", "");

    } catch (error) {
        mostrarMensaje(error.message, "error");
    }
}

barbero.addEventListener("change", () => {
    mostrarServicios();
    cargarHorarios();
});
servicio.addEventListener("change", cargarHorarios);
fecha.addEventListener("change", cargarHorarios);

formulario.addEventListener("submit", async function(evento) {
    evento.preventDefault();

    if (!horario.value) {
        mostrarMensaje("Seleccioná un horario disponible.", "error");
        return;
    }

    const reserva = {
        nombre: document.getElementById("nombre").value.trim(),
        telefono: document.getElementById("telefono").value.trim(),
        barbero_id: Number(barbero.value),
        servicio_id: Number(servicio.value),
        fecha: fecha.value,
        horario: horario.value
    };

    boton.disabled = true;
    boton.textContent = "Reservando...";

    try {
        await consultar(`/api/turnos?${enBarberia}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(reserva)
        });

        formulario.reset();
        mostrarServicios();
        horario.disabled = true;

        horario.innerHTML =
            '<option value="">Seleccioná un horario</option>';

        mostrarMensaje(
            "¡Tu turno fue reservado correctamente!",
            "exito"
        );

    } catch (error) {
        mostrarMensaje(error.message, "error");

    } finally {
        boton.disabled = false;
        boton.textContent = "Confirmar reserva";
    }
});

async function cargarBarberia() {
    try {
        const datos = await consultar(`/api/barberia/publica?${enBarberia}`);

        document.title = `Reservar turno | ${datos.nombre}`;
        document.getElementById("titulo").textContent = datos.nombre;

        if (datos.tiene_logo) {
            const logo = document.getElementById("logo");
            logo.src = `/api/barberia/logo/${datos.slug}`;
            logo.hidden = false;
        }
    } catch (error) {
        // Sin barbería, o con la clave vencida, no hay nada para reservar
        formulario.hidden = true;
        mostrarMensaje(error.message, "error");
        return;
    }

    cargarBarberos();
    cargarServicios();
}

cargarBarberia();
