document.getElementById('salir').addEventListener('click', async () => {
    try {
        const respuesta = await fetch('/api/auth/logout', { method: 'POST' });

        if (!respuesta.ok) throw new Error();

        location.href = '/login.html';
    } catch {
        document.getElementById('mensaje').textContent =
            'No se pudo cerrar la sesión. Probá de nuevo.';
    }
});
