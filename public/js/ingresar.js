const seccionIngresar = document.getElementById('seccion-ingresar');
const seccionRegistrar = document.getElementById('seccion-registrar');

function mostrarRegistro(registrar) {
    seccionRegistrar.hidden = !registrar;
    seccionIngresar.hidden = registrar;
}

document.getElementById('ir-registrar').onclick = () => mostrarRegistro(true);
document.getElementById('ir-ingresar').onclick = () => mostrarRegistro(false);

function conectar(idFormulario, url) {
    const formulario = document.getElementById(idFormulario);
    const boton = formulario.querySelector('button');
    const aviso = formulario.querySelector('[role="alert"]');

    formulario.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        aviso.textContent = '';
        boton.disabled = true;

        try {
            const respuesta = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(
                    Object.fromEntries(new FormData(formulario))
                )
            });

            if (!respuesta.ok) {
                throw new Error((await respuesta.json()).error);
            }

            location.href = '/admin/';
        } catch (error) {
            aviso.textContent = error.message;
            boton.disabled = false;
        }
    });
}

conectar('form-ingresar', '/api/cuenta/ingresar');
conectar('form-registrar', '/api/cuenta/registrar');
