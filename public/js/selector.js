// Piezas gráficas que comparten la reserva y el panel: íconos, fotos con
// iniciales y opciones para tocar en lugar de listas desplegables

function nodo(etiqueta, clase = "", ...contenido) {
    const elemento = document.createElement(etiqueta);
    elemento.className = clase;
    elemento.append(...contenido);
    return elemento;
}

function icono(nombre) {
    const espacio = "http://www.w3.org/2000/svg";
    const dibujo = document.createElementNS(espacio, "svg");
    const uso = document.createElementNS(espacio, "use");
    dibujo.setAttribute("class", "icono");
    dibujo.setAttribute("aria-hidden", "true");
    uso.setAttribute("href", `/img/iconos.svg#${nombre}`);
    dibujo.append(uso);
    return dibujo;
}

// El dibujo sale del nombre que le puso la barbería; gana la primera que coincide
const DIBUJOS_SERVICIO = [
    [/combo|completo|promo|(corte|pelo|fade).*barba|barba.*(corte|pelo|fade)/,
        "combo"],
    [/barba|bigote|afeit/, "barba"],
    [/infantil|nin[oa]|nene|kids?\b|chicos/, "nino"],
    [/color|tint|mecha|reflejo|platinad/, "color"],
    [/lavado|shampoo|hidrat/, "lavado"],
    [/ceja/, "ceja"],
    [/fade|degrad|maquina|rapad/, "maquina"]
];

function iconoServicio(servicio) {
    const nombre = servicio.toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const encontrado = DIBUJOS_SERVICIO.find(([texto]) => texto.test(nombre));
    return icono(encontrado ? encontrado[1] : "tijera");
}

function avatar(nombre) {
    const iniciales = nombre.trim().split(/\s+/).slice(0, 2)
        .map((palabra) => [...palabra][0]).join("").toUpperCase();
    const circulo = nodo("span", "avatar", iniciales);
    circulo.setAttribute("aria-hidden", "true");
    return circulo;
}

// Partes de una fecha AAAA-MM-DD. El mediodía evita que la zona horaria
// corra el día
function partesDia(fecha) {
    const dia = new Date(`${fecha}T12:00`);
    const parte = (formato) => dia.toLocaleDateString("es-AR", formato);
    const corta = parte({ weekday: "short" }).replace(".", "");

    return {
        semana: corta[0].toUpperCase() + corta.slice(1),
        numero: dia.getDate(),
        mes: parte({ month: "long" }),
        largo: parte({ weekday: "long", day: "numeric", month: "long" })
    };
}

// Con barra: con guion, "3-12" parece un rango
const diaYMes = (fecha) =>
    `${Number(fecha.slice(8))}/${Number(fecha.slice(5, 7))}`;

function caraDia(fecha, hoy) {
    const { semana, numero } = partesDia(fecha);
    return [
        fecha === hoy ? "Hoy" : semana, nodo("span", "numero", String(numero))
    ];
}

// Lo que lee un lector de pantalla. Empieza como lo que se ve
const nombrarDia = (fecha, hoy) =>
    (fecha === hoy ? "Hoy, " : "") + partesDia(fecha).largo;

function mesesDe(fechas) {
    return [...new Set(fechas.map((fecha) => partesDia(fecha).mes))].join(" y ");
}

// Dibuja una opción por elemento de la lista:
// { valor, cara: [contenido], etiqueta, bloqueada }
function mostrarOpciones(contenedor, nombre, lista, elegida, alElegir) {
    contenedor.replaceChildren(...lista.map((opcion) => {
        const campo = document.createElement("input");
        campo.type = "radio";
        campo.name = nombre;
        campo.value = opcion.valor;
        campo.required = true;
        campo.disabled = Boolean(opcion.bloqueada);
        campo.checked = !campo.disabled &&
            String(opcion.valor) === String(elegida);
        if (opcion.etiqueta) campo.setAttribute("aria-label", opcion.etiqueta);
        campo.addEventListener("change", () => alElegir?.(campo.value));

        return nodo("label", "", campo, nodo("span", "cara", ...opcion.cara));
    }));
}

const valorElegido = (formulario, nombre) =>
    new FormData(formulario).get(nombre) ?? "";

function fechaLocal(dia) {
    return [
        dia.getFullYear(),
        String(dia.getMonth() + 1).padStart(2, "0"),
        String(dia.getDate()).padStart(2, "0")
    ].join("-");
}

// Hoy y los 7 días que siguen
function proximosDias() {
    return Array.from({ length: 8 }, (_, dias) => {
        const dia = new Date();
        dia.setDate(dia.getDate() + dias);
        return fechaLocal(dia);
    });
}

// Los próximos días como botones, unidos a un campo de fecha que permite
// elegir cualquier otro. `turnos` es la cantidad de cada día, si se conoce
function mostrarTira(contenedor, campo, turnos) {
    const dias = proximosDias();
    const conFoco = contenedor.contains(document.activeElement);

    mostrarOpciones(contenedor, `${campo.id}-tira`, dias.map((fecha) => {
        const cantidad = turnos?.[fecha] || 0;
        const cara = caraDia(fecha, dias[0]);
        let etiqueta = nombrarDia(fecha, dias[0]);

        if (turnos) {
            cara.push(nodo("span", cantidad ? "cuenta" : "cuenta vacia",
                String(cantidad)));
            etiqueta += cantidad === 1 ? ", 1 turno" : `, ${cantidad} turnos`;
        }

        return { valor: fecha, cara, etiqueta };
    }), campo.value, (fecha) => {
        campo.value = fecha;
        campo.dispatchEvent(new Event("change"));
    });

    for (const dia of contenedor.querySelectorAll("input")) {
        dia.required = false;
        if (conFoco && dia.checked) dia.focus();
    }
}

// Saca la marca del día si se eligió otro en el campo de fecha
function marcarTira(contenedor, campo) {
    for (const dia of contenedor.querySelectorAll("input")) {
        dia.checked = dia.value === campo.value;
    }
}

// El dibujo de cada botón del panel sale de su texto
const DIBUJOS_BOTON = {
    Confirmar: "confirmar", "Cancelar turno": "cancelar", Completar: "completado",
    Deshacer: "deshacer", Editar: "editar", Eliminar: "eliminar",
    Quitar: "eliminar", Activar: "activar", Desactivar: "activar",
    "Agregar otro horario": "agregar", Aplicar: "confirmar", "Volver a abrir": "deshacer",
    "Enviar confirmación": "mensaje", "Enviar recordatorio": "campana",
    "Avisar al cliente": "mensaje"
};

function contenidoBoton(texto) {
    return texto in DIBUJOS_BOTON
        ? [icono(DIBUJOS_BOTON[texto]), texto] : [texto];
}
