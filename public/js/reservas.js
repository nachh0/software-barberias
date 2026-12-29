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

// Cancelar un turno con el celular. La vista va en el link (#cancelar), así
// funciona el botón de volver y la barbería puede compartirla.
const vistaCancelar = document.getElementById("vistaCancelar");
const formCancelar = document.getElementById("formCancelar");
const misTurnos = document.getElementById("misTurnos");
const mensajeCancelar = document.getElementById("mensajeCancelar");
const cambiarVista = document.getElementById("cambiarVista");

function mostrarMensajeCancelar(texto, tipo) {
    mensajeCancelar.textContent = texto;
    mensajeCancelar.className = tipo;
}

function mostrarVista() {
    const cancelando = location.hash === "#cancelar";

    formulario.hidden = cancelando;
    mensaje.hidden = cancelando;
    vistaCancelar.hidden = !cancelando;

    document.getElementById("bajada").textContent = cancelando
        ? "Poné el celular con el que reservaste."
        : "Elegí tu barbero, servicio y horario.";
    cambiarVista.textContent = cancelando
        ? "Volver a reservar" : "Cancelar turno";
    cambiarVista.hidden = false;

    misTurnos.replaceChildren();
    mostrarMensajeCancelar("", "");
}

cambiarVista.addEventListener("click", () => {
    location.hash = location.hash === "#cancelar" ? "" : "cancelar";
});

function enviar(accion, datos) {
    return consultar(`/api/turnos/${accion}?${enBarberia}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(datos)
    });
}

function describirDia(turno) {
    // El mediodía evita que la zona horaria corra el día
    const dia = new Date(`${turno.fecha}T12:00`).toLocaleDateString(
        "es-AR", { weekday: "long", day: "numeric", month: "long" }
    );

    return `${dia} a las ${turno.hora}`;
}

function mostrarTurno(turno, telefono) {
    const fila = document.createElement("li");
    const dia = document.createElement("strong");
    const detalle = document.createElement("p");
    const cancelar = document.createElement("button");

    dia.textContent = describirDia(turno);
    detalle.textContent = `${turno.servicio} con ${turno.barbero}`;
    cancelar.type = "button";
    cancelar.textContent = "Cancelar este turno";
    cancelar.setAttribute(
        "aria-label", `Cancelar el turno del ${describirDia(turno)}`
    );

    cancelar.addEventListener("click", async () => {
        if (!confirm(`¿Cancelar tu turno del ${describirDia(turno)}?`)) return;

        cancelar.disabled = true;

        try {
            await enviar("cancelar", { telefono, turno_id: turno.id });
            fila.remove();
            mostrarMensajeCancelar(
                `Cancelaste tu turno del ${describirDia(turno)}.`, "exito"
            );
        } catch (error) {
            cancelar.disabled = false;
            mostrarMensajeCancelar(error.message, "error");
        }
    });

    fila.append(dia, detalle, cancelar);
    misTurnos.append(fila);
}

formCancelar.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const telefono = document.getElementById("telefonoCancelar").value.trim();
    const buscar = formCancelar.querySelector("button");

    buscar.disabled = true;
    misTurnos.replaceChildren();
    mostrarMensajeCancelar("", "");

    try {
        const turnos = await enviar("buscar", { telefono });

        turnos.forEach((turno) => mostrarTurno(turno, telefono));

        if (turnos.length === 0) {
            mostrarMensajeCancelar(
                "No hay turnos próximos con ese número. " +
                "Revisá que sea el celular con el que reservaste.", "error"
            );
        }
    } catch (error) {
        mostrarMensajeCancelar(error.message, "error");
    } finally {
        buscar.disabled = false;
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

    window.addEventListener("hashchange", mostrarVista);
    mostrarVista();
    cargarBarberos();
    cargarServicios();
}

cargarBarberia();
