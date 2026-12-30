document.getElementById('salir').addEventListener('click', async () => {
    try {
        const respuesta = await fetch('/api/auth/logout', { method: 'POST' });

        if (!respuesta.ok) throw new Error();

        location.href = '/login.html';
    } catch {
        avisar(document.getElementById('mensaje'),
            'No se pudo cerrar la sesión. Probá de nuevo.', 'error');
    }
});
