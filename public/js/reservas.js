// Usa selector.js
const el = (id) => document.getElementById(id);

const formulario = el("formReserva");
const formDatos = el("formDatos");
const mensaje = el("mensaje");

// El link de cada barbería es /reservas/su-nombre
const slug = decodeURIComponent(location.pathname.split("/")[2] || "");
const enBarberia = `barberia=${encodeURIComponent(slug)}`;

const pesos = new Intl.NumberFormat("es-AR", {
    style: "currency", currency: "ARS", trailingZeroDisplay: "stripIfInteger"
});

let nombreBarberia = "";
let barberos = [];
let servicios = [];
let calendario = []; // 8 días: { fecha, horarios: [{ hora, libre }] }
let pedidoCalendario = 0;
let ultimoTurno = null;

// Lo que va eligiendo el cliente
const turno = { barbero: null, servicio: null, fecha: "", hora: "" };

function mostrarMensaje(texto, tipo = "") {
    mensaje.textContent = texto;
    mensaje.className = tipo;
}

async function consultar(url, opciones = {}) {
    let respuesta;

    try {
        respuesta = await fetch(url, opciones);
    } catch {
        throw new Error("No hay conexión. Revisá internet y probá de nuevo.");
    }

    const datos = await respuesta.json();

    if (!respuesta.ok) {
        throw new Error(datos.error || "Error al consultar el servidor");
    }

    return datos;
}

function enviar(accion, datos) {
    return consultar(`/api/turnos${accion}?${enBarberia}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datos)
    });
}

// Paso 1: barbero, servicio, día y horario

function mostrarBarberos() {
    mostrarOpciones(el("barberos"), "barbero", barberos.map((b) => ({
        valor: b.id,
        cara: [avatar(`${b.nombre} ${b.apellido}`), b.nombre],
        etiqueta: `${b.nombre} ${b.apellido}`.trim()
    })), turno.barbero?.id, (id) => {
        turno.barbero = barberos.find((b) => b.id === Number(id));
        mostrarMensaje("");
        mostrarServicios();
        cargarCalendario();
    });
}

// Solo los servicios que realiza el barbero elegido
function mostrarServicios() {
    const ofrece = servicios.filter(
        (s) => turno.barbero.servicios.includes(s.id)
    );

    if (!ofrece.includes(turno.servicio)) {
        // Lo que más se pide es un corte
        turno.servicio = ofrece.find((s) => /corte/i.test(s.nombre)) ||
            ofrece[0];
    }

    mostrarOpciones(el("servicios"), "servicio", ofrece.map((s) => ({
        valor: s.id,
        cara: [
            iconoServicio(s.nombre), s.nombre,
            nodo("span", "precio", pesos.format(s.precio))
        ]
    })), turno.servicio.id, (id) => {
        turno.servicio = servicios.find((s) => s.id === Number(id));
        mostrarMensaje("");
        cargarCalendario();
    });
}

const tieneLugar = (dia) => dia.horarios.some((h) => h.libre);

async function cargarCalendario() {
    const pedido = ++pedidoCalendario;
    const zonas = [el("dias"), el("horarios")];
    zonas.forEach((zona) => zona.setAttribute("aria-busy", "true"));

    try {
        const datos = await consultar(
            `/api/turnos/calendario?${enBarberia}` +
            `&barbero_id=${turno.barbero.id}&servicio_id=${turno.servicio.id}`
        );

        // Si cambió la elección mientras cargaba, manda la carga más nueva
        if (pedido !== pedidoCalendario) return;

        calendario = datos;
        mostrarDias();
    } catch (error) {
        if (pedido !== pedidoCalendario) return;

        // Sin esto quedarían a la vista los horarios de otro barbero
        calendario = [];
        mostrarDias();
        mostrarMensaje(error.message, "error");
    }

    zonas.forEach((zona) => zona.removeAttribute("aria-busy"));
}

function mostrarDias() {
    const elegido = calendario.find((dia) => dia.fecha === turno.fecha);

    // Se conserva el día elegido si tiene lugar; si no, el primero que tenga
    if (!elegido || !tieneLugar(elegido)) {
        turno.fecha = calendario.find(tieneLugar)?.fecha || "";
    }

    el("mes").textContent = mesesDe(calendario.map((dia) => dia.fecha));

    mostrarOpciones(el("dias"), "dia", calendario.map((dia) => {
        const estado = tieneLugar(dia) ? ""
            : dia.horarios.length ? ", completo" : ", sin atención";
        return {
            valor: dia.fecha,
            cara: caraDia(dia.fecha, calendario[0].fecha),
            etiqueta: partesDia(dia.fecha).largo + estado,
            bloqueada: !tieneLugar(dia)
        };
    }), turno.fecha, (fecha) => {
        turno.fecha = fecha;
        mostrarHorarios();
    });

    mostrarHorarios();
}

function mostrarHorarios() {
    const horarios = calendario
        .find((dia) => dia.fecha === turno.fecha)?.horarios || [];

    if (!horarios.some((h) => h.libre && h.hora === turno.hora)) {
        turno.hora = "";
    }

    mostrarOpciones(el("horarios"), "horario", horarios.map((h) => ({
        valor: h.hora,
        cara: [h.hora],
        etiqueta: h.libre ? h.hora : `${h.hora}, ocupado`,
        bloqueada: !h.libre
    })), turno.hora, (hora) => {
        turno.hora = hora;
        el("faltaHorario").hidden = true;
    });

    el("faltaHorario").hidden = true;

    el("sinHorarios").hidden = horarios.length > 0 || calendario.length === 0;
    el("sinHorarios").textContent =
        `${turno.barbero.nombre} no tiene lugar en estos días. ` +
        "Probá con otro barbero.";
}

// La validación propia lleva a la vista lo que falta elegir
formulario.noValidate = true;
formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();

    if (!turno.hora) {
        const libre = el("horarios").querySelector("input:enabled");
        const zona = el("horarios").closest("fieldset");

        el("faltaHorario").hidden = !libre;
        zona.scrollIntoView({ block: "start" });
        libre?.focus({ preventScroll: true });
        return;
    }

    location.hash = "datos";
});

// Paso 2: nombre y celular

function mostrarBoleta(destino, { fecha, hora, barbero, servicio, precio }) {
    destino.replaceChildren(
        nodo("div", "cuando",
            nodo("span", "dia", partesDia(fecha).largo),
            nodo("span", "hora", hora)),
        nodo("div", "renglon", avatar(barbero), barbero),
        nodo("div", "renglon", iconoServicio(servicio), servicio,
            ...(precio === undefined ? []
                : [nodo("span", "precio", pesos.format(precio))]))
    );
}

const datosTurno = () => ({
    fecha: turno.fecha,
    hora: turno.hora,
    barbero: `${turno.barbero.nombre} ${turno.barbero.apellido}`.trim(),
    servicio: turno.servicio.nombre,
    precio: turno.servicio.precio
});

formDatos.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const boton = formDatos.querySelector("button");
    const elegido = datosTurno();
    boton.disabled = true;
    mostrarMensaje("");

    try {
        await enviar("", {
            nombre: el("nombre").value.trim(),
            telefono: el("telefono").value.trim(),
            barbero_id: turno.barbero.id,
            servicio_id: turno.servicio.id,
            fecha: turno.fecha,
            horario: turno.hora
        });

        ultimoTurno = elegido;
        turno.hora = "";
        // Reemplaza el paso: con "atrás" no se vuelve a mandar lo mismo
        location.replace("#listo");
    } catch (error) {
        // Si alguien ganó el horario, se vuelve a elegir con los datos al día
        await cargarCalendario();
        if (!turno.hora) await irA("");
        mostrarMensaje(error.message, "error");
        mensaje.scrollIntoView({ block: "center" });
    } finally {
        boton.disabled = false;
    }
});

el("otroTurno").addEventListener("click", () => { location.hash = ""; });

// Cancelar un turno con el celular
const formCancelar = el("formCancelar");
const misTurnos = el("misTurnos");
const mensajeCancelar = el("mensajeCancelar");

function mostrarMensajeCancelar(texto, tipo = "") {
    mensajeCancelar.textContent = texto;
    mensajeCancelar.className = tipo;
}

function mostrarTurno(reservado, telefono) {
    const cuando = `${partesDia(reservado.fecha).largo} a las ${reservado.hora}`;
    const fila = nodo("li", "boleta");
    const cancelar = nodo("button", "eliminar", icono("cancelar"),
        "Cancelar este turno");

    mostrarBoleta(fila, reservado);
    cancelar.type = "button";
    cancelar.setAttribute("aria-label", `Cancelar el turno del ${cuando}`);

    cancelar.addEventListener("click", async () => {
        if (!confirm(`¿Cancelar tu turno del ${cuando}?`)) return;

        cancelar.disabled = true;

        try {
            await enviar("/cancelar", { telefono, turno_id: reservado.id });
            fila.remove();
            mostrarMensajeCancelar(`Cancelaste tu turno del ${cuando}.`, "exito");
        } catch (error) {
            cancelar.disabled = false;
            mostrarMensajeCancelar(error.message, "error");
        }

        mensajeCancelar.scrollIntoView({ block: "center" });
    });

    fila.append(cancelar);
    misTurnos.append(fila);
}

formCancelar.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const telefono = el("telefonoCancelar").value.trim();
    const buscar = formCancelar.querySelector("button");

    buscar.disabled = true;
    misTurnos.replaceChildren();
    mostrarMensajeCancelar("");

    try {
        const turnos = await enviar("/buscar", { telefono });

        turnos.forEach((reservado) => mostrarTurno(reservado, telefono));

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

// Cada paso va en el link (#datos, #listo, #cancelar), así funciona el botón
// de volver del celular y la barbería puede compartir el de cancelar

function mostrarVista() {
    let vista = location.hash.slice(1);

    // Al recargar en un paso intermedio ya no hay nada elegido
    if (vista === "datos" && !turno.hora) vista = "";
    if (vista === "listo" && !ultimoTurno) vista = "";
    if (!["datos", "listo", "cancelar"].includes(vista)) vista = "";

    // Se limpia el link: si quedara #datos, el botón de seguir no haría nada
    if (!vista && location.hash) {
        history.replaceState(null, "", location.pathname);
    }

    const hayTurnos = barberos.length > 0;
    formulario.hidden = vista !== "" || !hayTurnos;
    formDatos.hidden = vista !== "datos";
    el("vistaListo").hidden = vista !== "listo";
    el("vistaCancelar").hidden = vista !== "cancelar";
    el("volver").hidden = vista !== "datos" && vista !== "cancelar";
    el("irCancelar").hidden = vista === "cancelar";
    el("cancelarAbajo").hidden = vista === "cancelar" || vista === "datos";
    el("titulo").textContent = nombreBarberia;
    document.querySelector("main").dataset.vista = vista && "paso";

    mostrarMensaje("");
    misTurnos.replaceChildren();
    mostrarMensajeCancelar("");

    if (vista === "datos") mostrarBoleta(el("resumen"), datosTurno());
    if (vista === "listo") mostrarBoleta(el("reservado"), ultimoTurno);

    if (vista === "" && !hayTurnos) {
        mostrarMensaje(
            "Todavía no hay turnos para reservar por la web.", "error"
        );
    }
}

async function irA(vista) {
    if (location.hash.slice(1) === vista) return;

    const cambio = new Promise((listo) =>
        window.addEventListener("hashchange", listo, { once: true }));
    location.replace(`#${vista}`);
    await cambio;
}

el("volver").addEventListener("click", () => { location.hash = ""; });

window.addEventListener("hashchange", () => {
    const volvioAElegir = ["", "#"].includes(location.hash);

    mostrarVista();
    scrollTo(0, 0);
    el("titulo").focus({ preventScroll: true });

    // Después de reservar o cancelar cambian los horarios libres
    if (volvioAElegir && turno.barbero && !turno.hora) cargarCalendario();
});

async function iniciar() {
    try {
        const datos = await consultar(`/api/barberia/publica?${enBarberia}`);
        nombreBarberia = datos.nombre;
        document.title = `Reservar turno | ${datos.nombre}`;
        el("titulo").textContent = datos.nombre;

        if (datos.tiene_logo) {
            const logo = document.createElement("img");
            logo.src = `/api/barberia/logo/${datos.slug}`;
            logo.alt = "";
            el("marca").replaceChildren(logo);
        }

        [barberos, servicios] = await Promise.all([
            consultar(`/api/barberos?${enBarberia}`),
            consultar(`/api/servicios?${enBarberia}`)
        ]);
    } catch (error) {
        // Sin barbería, o con la clave vencida, no hay nada para reservar
        mostrarMensaje(error.message, "error");
        return;
    }

    if (barberos.length > 0) {
        [turno.barbero] = barberos;
        mostrarBarberos();
        mostrarServicios();
        el("dias").replaceChildren(
            ...Array.from({ length: 8 }, () => nodo("div", "espera"))
        );
        cargarCalendario();
    }

    mostrarVista();
}

iniciar();
