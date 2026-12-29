const formulario = document.getElementById('formLogin');
const mensaje = document.getElementById('mensaje');
const boton = formulario.querySelector('button');

formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    boton.disabled = true;
    mensaje.textContent = '';

    try {
        const respuesta = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nombre_usuario: document.getElementById('usuario').value,
                password: document.getElementById('password').value
            })
        });

        if (!respuesta.ok) {
            throw new Error((await respuesta.json()).error);
        }

        const { usuario } = await respuesta.json();
        location.href = usuario.rol === 'dueno' ? '/admin/' : '/barbero/';
    } catch (error) {
        mensaje.className = 'error';
        mensaje.textContent = error.message || 'No se pudo iniciar sesión';
    } finally {
        boton.disabled = false;
    }
});
