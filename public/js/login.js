// Usa selector.js y comun.js
const formulario = document.getElementById('formLogin');
const mensaje = document.getElementById('mensaje');
const boton = formulario.querySelector('button');

formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    avisar(mensaje, '');

    try {
        const { usuario } = await mientras(boton, 'Ingresando…', () => pedir(
            '/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nombre_usuario: document.getElementById('usuario').value,
                    password: document.getElementById('password').value
                })
            }
        ));
        location.href = usuario.rol === 'dueno' ? '/admin/' : '/barbero/';
    } catch (error) {
        avisar(mensaje, error.message, 'error');
    }
});
