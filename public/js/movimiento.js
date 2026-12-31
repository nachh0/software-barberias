// Movimiento de la reserva. Solo lo usa la página del cliente: el panel no se
// mueve. La idea es una: el dorado viaja con lo que se elige

const pideMenosMovimiento = matchMedia(
    "(prefers-reduced-motion: reduce), (forced-colors: active)"
);

const LLEGADA = "cubic-bezier(0.16, 1, 0.3, 1)";

// Lo que se marca de cada opción: el círculo del barbero, o toda la cara
const marcaDe = (opcion) =>
    opcion.querySelector(".avatar") || opcion.querySelector(".cara");

// Posición dentro del contenedor, sin contar la escala del toque
function lugarEn(contenedor, elemento) {
    const lugar = {
        x: 0, y: 0, ancho: elemento.offsetWidth, alto: elemento.offsetHeight
    };

    for (let padre = elemento; padre && padre !== contenedor;
        padre = padre.offsetParent) {
        lugar.x += padre.offsetLeft + (padre === elemento ? 0 : padre.clientLeft);
        lugar.y += padre.offsetTop + (padre === elemento ? 0 : padre.clientTop);
    }
    return lugar;
}

const buscarOpcion = (contenedor, valor) =>
    [...contenedor.querySelectorAll("input")]
        .find((campo) => campo.value === String(valor))?.parentElement;

// La marca dorada va de la opción anterior a la nueva. Si se elige otra antes
// de que llegue, sigue desde donde estaba
function deslizarMarca(contenedor, antes, ahora) {
    const nueva = buscarOpcion(contenedor, ahora);
    if (pideMenosMovimiento.matches || !nueva) return;

    const hasta = lugarEn(contenedor, marcaDe(nueva));
    const enCamino = contenedor.querySelector(".ficha");
    const anterior = buscarOpcion(contenedor, antes);
    let desde = null;

    if (enCamino) {
        const ficha = enCamino.getBoundingClientRect();
        const borde = contenedor.getBoundingClientRect();
        desde = {
            x: ficha.x - borde.x, y: ficha.y - borde.y,
            ancho: ficha.width, alto: ficha.height
        };
        enCamino.remove();
        contenedor.querySelector(".llega")?.classList.remove("llega");
    } else if (anterior) {
        desde = lugarEn(contenedor, marcaDe(anterior));
    }

    const ficha = nodo("span", "ficha");
    Object.assign(ficha.style, {
        left: `${hasta.x}px`, top: `${hasta.y}px`,
        width: `${hasta.ancho}px`, height: `${hasta.alto}px`
    });
    nueva.classList.add("llega");
    contenedor.append(ficha);

    // La primera elección no viene de ningún lado: crece en su lugar
    const inicio = desde ? {
        transformOrigin: "0 0",
        transform: `translate(${desde.x - hasta.x}px, ${desde.y - hasta.y}px) ` +
            `scale(${desde.ancho / hasta.ancho}, ${desde.alto / hasta.alto})`
    } : { transform: "scale(0.7)", opacity: 0 };

    ficha.animate([inicio, {
        transformOrigin: desde ? "0 0" : "50% 50%", transform: "none", opacity: 1
    }], { duration: desde ? 280 : 180, easing: LLEGADA }).onfinish = () => {
        ficha.remove();
        nueva.classList.remove("llega");
    };
}

// Contenido que reemplaza a otro. `lado` dice de dónde viene: 1 si es de un día
// posterior, -1 si es de uno anterior, 0 si no cambia de lugar
function aparecer(zona, lado = 0) {
    const corrido = pideMenosMovimiento.matches ? 0 : lado * 20;

    zona.getAnimations().find((a) => a.id === "aparecer")?.cancel();
    zona.animate([
        { opacity: 0, transform: `translateX(${corrido}px)` },
        { opacity: 1, transform: "none" }
    ], { id: "aparecer", duration: 220, easing: LLEGADA });
}

let ultimaTransicion = 0;

// Cambia la pantalla y une lo que está en las dos: `antes` y `despues` son
// { nombre: elemento }, y el mismo nombre viaja de un lugar al otro. Devuelve
// una promesa que termina cuando la pantalla ya cambió, sin esperar que se mueva.
// Sin soporte del navegador, cambia de una vez
async function transicionar(cambiar, { sentido = "", antes = {}, despues } = {}) {
    if (!document.startViewTransition) return cambiar();

    const numero = ++ultimaTransicion;
    const raiz = document.documentElement;
    let nombrados = [];

    const soltar = () => {
        nombrados.forEach((e) => e.style.removeProperty("view-transition-name"));
        nombrados = [];
    };
    const nombrar = (elementos) => {
        for (const [nombre, elemento] of Object.entries(elementos)) {
            if (!elemento) continue;
            elemento.style.setProperty("view-transition-name", nombre);
            nombrados.push(elemento);
        }
    };

    nombrar(antes);
    raiz.dataset.sentido = sentido;

    const transicion = document.startViewTransition(() => {
        soltar();
        cambiar();
        if (despues) nombrar(despues());
    });

    // Si otra la interrumpe, o la pestaña está oculta, no hay nada que avisar
    transicion.ready.catch(() => {});
    transicion.finished.catch(() => {}).then(() => {
        soltar();
        if (numero === ultimaTransicion) delete raiz.dataset.sentido;
    });

    return transicion.updateCallbackDone;
}

const desplazarHasta = (elemento, block) => elemento.scrollIntoView({
    block, behavior: pideMenosMovimiento.matches ? "auto" : "smooth"
});
