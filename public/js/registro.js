const formulario = document.getElementById('formRegistro');
const mensaje = document.getElementById('mensaje');
const boton = formulario.querySelector('button');

formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    boton.disabled = true;
    mensaje.textContent = '';

    try {
        const respuesta = await fetch('/api/barberia/registrar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                clave: document.getElementById('clave').value,
                nombre: document.getElementById('nombre').value,
                nombre_usuario: document.getElementById('usuario').value,
                password: document.getElementById('password').value
            })
        });

        if (!respuesta.ok) {
            throw new Error((await respuesta.json()).error);
        }

        location.href = '/admin/barberia.html';
    } catch (error) {
        mensaje.className = 'error';
        mensaje.textContent = error.message || 'No se pudo crear la barbería';
    } finally {
        boton.disabled = false;
    }
});
