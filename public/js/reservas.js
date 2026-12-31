// Usa selector.js, comun.js y movimiento.js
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
let cargando = true;
let barberos = [];
let servicios = [];
let calendario = []; // 8 días: { fecha, horarios: [{ hora, libre }] }
let pedidoCalendario = 0;
let ultimoTurno = null;

// Lo que va eligiendo el cliente
const turno = { barbero: null, servicio: null, fecha: "", hora: "" };

// Al recargar la página, o volver de otra aplicación, no se pierde lo elegido.
// Se borra solo al cerrar la pestaña
const GUARDADO = `reserva-${slug}`;

function guardarElegido() {
    try {
        sessionStorage.setItem(GUARDADO, JSON.stringify({
            barbero: turno.barbero?.id, servicio: turno.servicio?.id,
            fecha: turno.fecha, hora: turno.hora,
            nombre: el("nombre").value, telefono: el("telefono").value
        }));
    } catch {
        // Sin espacio o en modo privado se reserva igual
    }
}

function leerElegido() {
    try {
        return JSON.parse(sessionStorage.getItem(GUARDADO)) || {};
    } catch {
        return {};
    }
}

const mostrarMensaje = (texto, tipo) => avisar(mensaje, texto, tipo);

function enviar(accion, datos) {
    return pedir(`/api/turnos${accion}?${enBarberia}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datos)
    });
}

// Paso 1: barbero, servicio, día y horario

// Dibuja las opciones de una zona. Al elegir otra, la marca se desliza
function dibujarOpciones(zona, nombre, lista, elegida, alElegir) {
    const esperaba = zona.querySelector(".espera");

    mostrarOpciones(zona, nombre, lista, elegida, (valor) => {
        deslizarMarca(zona, elegida, valor);
        elegida = valor;
        alElegir(valor);
    });

    if (esperaba) aparecer(zona);
}

function mostrarBarberos() {
    dibujarOpciones(el("barberos"), "barbero", barberos.map((b) => ({
        valor: b.id,
        cara: [avatar(`${b.nombre} ${b.apellido}`), b.nombre],
        etiqueta: `${b.nombre} ${b.apellido}`.trim()
    })), turno.barbero?.id, (id) => {
        turno.barbero = barberos.find((b) => b.id === Number(id));
        mostrarMensaje("");
        mostrarServicios();
        guardarElegido();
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

    dibujarOpciones(el("servicios"), "servicio", ofrece.map((s) => ({
        valor: s.id,
        cara: [
            iconoServicio(s.nombre), s.nombre,
            nodo("span", "duracion", `${s.duracion} min`),
            nodo("span", "precio", pesos.format(s.precio))
        ]
    })), turno.servicio.id, (id) => {
        turno.servicio = servicios.find((s) => s.id === Number(id));
        mostrarMensaje("");
        guardarElegido();
        cargarCalendario();
    });
}

const tieneLugar = (dia) => dia.horarios.some((h) => h.libre);

async function cargarCalendario() {
    const pedido = ++pedidoCalendario;
    const zonas = [el("dias"), el("horarios")];
    zonas.forEach((zona) => zona.setAttribute("aria-busy", "true"));

    try {
        const datos = await pedir(
            `/api/turnos/calendario?${enBarberia}` +
            `&barbero_id=${turno.barbero.id}&servicio_id=${turno.servicio.id}`
        );

        // Si cambió la elección mientras cargaba, manda la carga más nueva
        if (pedido !== pedidoCalendario) return;

        calendario = datos;
        avisar(el("errorCalendario"), "");
        mostrarDias();
    } catch (error) {
        if (pedido !== pedidoCalendario) return;

        // Sin esto quedarían a la vista los horarios de otro barbero
        calendario = [];
        mostrarDias();

        // En el lugar de los días, para que se vea y se pueda reintentar
        avisarFallo(el("errorCalendario"), error, cargarCalendario);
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

    dibujarOpciones(el("dias"), "dia", calendario.map((dia) => {
        const estado = tieneLugar(dia) ? ""
            : dia.horarios.length ? ", completo" : ", sin atención";
        return {
            valor: dia.fecha,
            cara: caraDia(dia.fecha, calendario[0].fecha),
            etiqueta: nombrarDia(dia.fecha, calendario[0].fecha) + estado,
            bloqueada: !tieneLugar(dia)
        };
    }), turno.fecha, (fecha) => {
        const lado = fecha > turno.fecha ? 1 : -1;
        turno.fecha = fecha;
        mostrarHorarios();
        aparecer(el("horarios"), lado);
        guardarElegido();
    });

    mostrarHorarios();
}

function mostrarHorarios() {
    const horarios = calendario
        .find((dia) => dia.fecha === turno.fecha)?.horarios || [];

    if (!horarios.some((h) => h.libre && h.hora === turno.hora)) {
        turno.hora = "";
    }

    dibujarOpciones(el("horarios"), "horario", horarios.map((h) => ({
        valor: h.hora,
        cara: [h.hora],
        etiqueta: h.libre ? h.hora : `${h.hora}, ocupado`,
        bloqueada: !h.libre
    })), turno.hora, (hora) => {
        turno.hora = hora;
        el("faltaHorario").hidden = true;
        guardarElegido();
    });

    el("faltaHorario").hidden = true;

    el("sinHorarios").hidden = horarios.length > 0 || calendario.length === 0;
    el("sinHorarios").textContent =
        `${turno.barbero.nombre} no tiene lugar en estos días. ` +
        (barberos.length > 1 ? "Probá con otro barbero o volvé" : "Volvé") +
        " a mirar mañana: cada día se abre uno más.";

    el("horarios").closest("fieldset").hidden = calendario.length === 0;

    // Sin ningún horario libre no hay cómo seguir
    formulario.querySelector(".pie button").disabled =
        !calendario.some(tieneLugar);
}

// La validación propia lleva a la vista lo que falta elegir
formulario.noValidate = true;
formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();

    if (!turno.hora) {
        const libre = el("horarios").querySelector("input:enabled");
        const zona = el("horarios").closest("fieldset");

        el("faltaHorario").hidden = !libre;
        desplazarHasta(zona, "start");
        libre?.focus({ preventScroll: true });
        return;
    }

    location.hash = "datos";
});

// Paso 2: nombre y celular

function mostrarBoleta(
    destino, { fecha, hora, barbero, servicio, duracion, precio }
) {
    destino.replaceChildren(
        nodo("div", "cuando",
            nodo("span", "dia", partesDia(fecha).largo),
            nodo("span", "hora", hora)),
        nodo("div", "renglon", avatar(barbero), barbero),
        nodo("div", "renglon", iconoServicio(servicio),
            nodo("span", "", servicio, ...(duracion === undefined ? []
                : [nodo("span", "duracion", `${duracion} min`)])),
            ...(precio === undefined ? []
                : [nodo("span", "precio", pesos.format(precio))]))
    );
}

const datosTurno = () => ({
    fecha: turno.fecha,
    hora: turno.hora,
    barbero: `${turno.barbero.nombre} ${turno.barbero.apellido}`.trim(),
    servicio: turno.servicio.nombre,
    duracion: turno.servicio.duracion,
    precio: turno.servicio.precio
});

// El error va debajo del campo, que es donde se corrige
function celularValido(campo) {
    const cifras = campo.value.replace(/\D/g, "").length;
    const valido = cifras >= 8 && cifras <= 15;

    el(`${campo.id}Error`).hidden = valido;
    campo.setAttribute("aria-invalid", !valido);
    if (!valido) campo.focus();
    return valido;
}

for (const campo of [el("telefono"), el("telefonoCancelar")]) {
    campo.addEventListener("input", () => {
        el(`${campo.id}Error`).hidden = true;
        campo.removeAttribute("aria-invalid");
    });
}

formDatos.addEventListener("input", guardarElegido);

formDatos.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    if (!celularValido(el("telefono"))) return;

    const boton = formDatos.querySelector("button");
    const elegido = datosTurno();
    const pedido = {
        nombre: el("nombre").value.trim(),
        telefono: el("telefono").value.trim(),
        barbero_id: turno.barbero.id,
        servicio_id: turno.servicio.id,
        fecha: turno.fecha,
        horario: turno.hora
    };
    mostrarMensaje("");

    try {
        await mientras(boton, "Reservando…", () => enviar("", pedido));

        ultimoTurno = { ...elegido, telefono: pedido.telefono };
        el("agregarCalendario").href = `/api/turnos/evento?${enBarberia}&` +
            new URLSearchParams({
                barbero_id: pedido.barbero_id, servicio_id: pedido.servicio_id,
                fecha: pedido.fecha, horario: pedido.horario
            });
        turno.hora = "";
        guardarElegido();
        // Reemplaza el paso: con "atrás" no se vuelve a mandar lo mismo
        location.replace("#listo");
    } catch (error) {
        // Si alguien ganó el horario, se vuelve a elegir con los datos al día
        if (error.estado === 409) await cargarCalendario();
        if (!turno.hora) await irA("");
        mostrarMensaje(error.message, "error");
        mensaje.scrollIntoView({ block: "center" });
    }
});

el("otroTurno").addEventListener("click", () => { location.hash = ""; });

// Cancelar un turno con el celular
const formCancelar = el("formCancelar");
const misTurnos = el("misTurnos");
const mensajeCancelar = el("mensajeCancelar");

const mostrarMensajeCancelar = (texto, tipo) =>
    avisar(mensajeCancelar, texto, tipo);

// Lo que se corre de lugar al cancelar uno
const turnosALaVista = () => ({
    busqueda: formCancelar,
    ...Object.fromEntries([...misTurnos.children]
        .map((fila) => [`turno-${fila.dataset.turno}`, fila]))
});

function mostrarTurno(reservado, telefono) {
    const cuando = `${partesDia(reservado.fecha).largo} a las ${reservado.hora}`;
    const fila = nodo("li", "boleta");
    const cancelar = nodo("button", "eliminar", icono("cancelar"),
        "Cancelar este turno");

    fila.dataset.turno = reservado.id;
    mostrarBoleta(fila, reservado);
    fila.append(reservado.estado === "confirmado"
        ? nodo("span", "estado confirmado", icono("confirmar"), "Confirmado")
        : nodo("span", "estado pendiente", icono("reloj"),
            "Falta que la barbería lo confirme"));
    cancelar.type = "button";
    cancelar.setAttribute("aria-label", `Cancelar este turno: ${cuando}`);

    cancelar.addEventListener("click", async () => {
        if (!await confirmar("¿Cancelar tu turno?",
            `${reservado.servicio} con ${reservado.barbero}, ${cuando}.`,
            "Sí, cancelar turno", "No, lo mantengo")) return;

        const liberar = ocupar(cancelar, mensajeCancelar);

        try {
            await enviar("/cancelar", { telefono, turno_id: reservado.id });
            // Los que quedan suben a ocupar el lugar del cancelado
            await transicionar(() => {
                fila.remove();
                mostrarMensajeCancelar(
                    `Cancelaste tu turno del ${cuando}.`, "exito"
                );
            }, { antes: turnosALaVista(), despues: turnosALaVista });
        } catch (error) {
            mostrarMensajeCancelar(error.message, "error");
        }

        liberar();

        mensajeCancelar.scrollIntoView({ block: "center" });
    });

    fila.append(cancelar);
    misTurnos.append(fila);
}

formCancelar.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    if (!celularValido(el("telefonoCancelar"))) return;

    const telefono = el("telefonoCancelar").value.trim();
    const buscar = formCancelar.querySelector("button");

    misTurnos.replaceChildren();
    mostrarMensajeCancelar("");

    try {
        const turnos = await mientras(buscar, "Buscando…",
            () => enviar("/buscar", { telefono }));

        turnos.forEach((reservado) => mostrarTurno(reservado, telefono));

        if (turnos.length > 0) {
            mostrarMensajeCancelar(turnos.length === 1
                ? "Encontramos 1 turno." : `Encontramos ${turnos.length} turnos.`);
        } else {
            mostrarMensajeCancelar(
                "No hay turnos próximos con ese número. " +
                "Revisá que sea el celular con el que reservaste.", "error"
            );
        }
    } catch (error) {
        mostrarMensajeCancelar(error.message, "error");
    }
});

// Cada paso va en el link (#datos, #listo, #cancelar), así funciona el botón
// de volver del celular y la barbería puede compartir el de cancelar

const TITULOS = {
    "": "Reservar turno", datos: "Tus datos", listo: "Turno reservado",
    cancelar: "Cancelar turno"
};

let vistaActual = "";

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

    vistaActual = vista;

    const hayTurnos = cargando || barberos.length > 0;
    formulario.hidden = vista !== "" || !hayTurnos;
    formDatos.hidden = vista !== "datos";
    el("vistaListo").hidden = vista !== "listo";
    el("vistaCancelar").hidden = vista !== "cancelar";
    el("volver").hidden = vista !== "datos" && vista !== "cancelar";
    el("cancelarAbajo").hidden = vista === "cancelar" || vista === "datos";
    el("titulo").textContent = nombreBarberia || TITULOS[""];
    document.title = [TITULOS[vista], nombreBarberia].filter(Boolean).join(" | ");
    document.querySelector("main").dataset.vista = vista && "paso";

    mostrarMensaje("");
    misTurnos.replaceChildren();
    mostrarMensajeCancelar("");

    if (vista === "datos") mostrarBoleta(el("resumen"), datosTurno());
    if (vista === "listo") {
        mostrarBoleta(el("reservado"), ultimoTurno);
        el("celularAviso").textContent = ultimoTurno.telefono;
    }

    if (vista === "" && !hayTurnos) {
        mostrarMensaje(
            "Todavía no hay turnos para reservar por la web.", "error"
        );
    }
}

const PASOS = {
    "": formulario, datos: formDatos, listo: el("vistaListo"),
    cancelar: el("vistaCancelar")
};

// Lo elegido viaja hasta la boleta, y la boleta hasta la pantalla final. `de` y
// `a` son los pasos; devuelve lo que lleva nombre en `vista`, uno de los dos
function queViaja(vista, de, a) {
    if (pideMenosMovimiento.matches) return {};

    const paso = PASOS[vista];
    const pasos = [de, a].sort().join();

    if (pasos === ",datos") {
        return vista === "" ? {
            hora: paso.querySelector("[name=horario]:checked + .cara"),
            barbero: paso.querySelector("[name=barbero]:checked + .cara .avatar"),
            servicio: paso.querySelector("[name=servicio]:checked + .cara .icono")
        } : {
            hora: paso.querySelector(".hora"),
            barbero: paso.querySelector(".avatar"),
            servicio: paso.querySelector(".renglon > .icono")
        };
    }

    return pasos === "datos,listo" ? { boleta: paso.querySelector(".boleta") } : {};
}

let cambioDePaso = Promise.resolve();
let yaSeMovio = false;

// Deslizar para volver ya trae su propio movimiento en algunos celulares
window.addEventListener("popstate", (evento) => {
    yaSeMovio = evento.hasUAVisualTransition;
});

async function irA(vista) {
    if (location.hash.slice(1) === vista) return;

    const cambio = new Promise((listo) =>
        window.addEventListener("hashchange", listo, { once: true }));
    location.replace(`#${vista}`);
    await cambio;
    await cambioDePaso;
}

el("volver").addEventListener("click", () => { location.hash = ""; });

function cambiarDePaso() {
    const volvioAElegir = ["", "#"].includes(location.hash);

    mostrarVista();
    scrollTo(0, 0);

    // Un lector de pantalla lee el título del paso, no siempre el mismo
    const paso = [...document.querySelectorAll(".hoja h2")]
        .find((titulo) => titulo.offsetParent);
    (paso || el("titulo")).focus({ preventScroll: true });

    // Después de reservar o cancelar cambian los horarios libres
    if (volvioAElegir && turno.barbero && !turno.hora) cargarCalendario();
}

window.addEventListener("hashchange", () => {
    const de = vistaActual;

    if (yaSeMovio) {
        cambiarDePaso();
        return;
    }

    cambioDePaso = transicionar(cambiarDePaso, {
        sentido: ["", "#"].includes(location.hash) ? "atras" : "adelante",
        antes: {
            "paso-sale": PASOS[de], ...queViaja(de, de, location.hash.slice(1))
        },
        despues: () => ({
            "paso-entra": PASOS[vistaActual], ...queViaja(vistaActual, de, vistaActual)
        })
    });
});

async function iniciar() {
    const datos = await pedir(`/api/barberia/publica?${enBarberia}`);
    nombreBarberia = datos.nombre;
    el("titulo").textContent = datos.nombre;

    if (datos.tiene_logo) {
        const logo = document.createElement("img");
        logo.src = urlLogo(datos);
        logo.alt = "";
        el("marca").replaceChildren(logo);
    }

    [barberos, servicios] = await Promise.all([
        pedir(`/api/barberos?${enBarberia}`),
        pedir(`/api/servicios?${enBarberia}`)
    ]);

    if (barberos.length > 0) {
        const antes = leerElegido();
        turno.barbero = barberos.find((b) => b.id === antes.barbero) ||
            barberos[0];
        turno.servicio = servicios.find((s) => s.id === antes.servicio) || null;
        turno.fecha = antes.fecha || "";
        turno.hora = antes.hora || "";
        el("nombre").value = antes.nombre || "";
        el("telefono").value = antes.telefono || "";

        mostrarBarberos();
        mostrarServicios();

        // Descarta el horario guardado si ya no está libre
        const estabaEnDatos = location.hash === "#datos" && turno.hora;
        await cargarCalendario();
        cargando = false;
        mostrarVista();

        if (estabaEnDatos && !turno.hora && calendario.length > 0) {
            mostrarMensaje(
                "Ese horario ya no está disponible. Elegí otro.", "error"
            );
        }
        return;
    }

    cargando = false;
    mostrarVista();
}

// Sin barbería, o con la clave vencida, no hay nada para reservar
async function empezar() {
    formulario.hidden = location.hash === "#cancelar";

    try {
        await iniciar();
    } catch (error) {
        formulario.hidden = true;
        throw error;
    }
}

conReintento(mensaje, empezar);
