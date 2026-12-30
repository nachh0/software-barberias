// Usa selector.js y comun.js
const formulario = document.getElementById('formRegistro');
const mensaje = document.getElementById('mensaje');
const boton = formulario.querySelector('button');

formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    avisar(mensaje, '');

    try {
        await mientras(boton, 'Creando…', () => pedir(
            '/api/barberia/registrar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    clave: document.getElementById('clave').value,
                    nombre: document.getElementById('nombre').value,
                    nombre_usuario: document.getElementById('usuario').value,
                    password: document.getElementById('password').value
                })
            }
        ));
        location.href = '/admin/barberia.html';
    } catch (error) {
        avisar(mensaje, error.message, 'error');
    }
});
