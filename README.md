# Software para barberías

## Configuración

Crear un archivo `.env` con la conexión a Neon (en Render, la misma variable
va en *Environment*):

```
DATABASE_URL=postgresql://...
```

Después, `npm install` y `npm start`. Al iniciar, el servidor aplica solo los
cambios pendientes de `database/migraciones`. Para cambiar la base, agregar un
archivo nuevo numerado; no editar los que ya se aplicaron.

## Claves mensuales

- `npm run clave` genera una clave que sirve una vez y activa un mes.
- El dueño crea su barbería con esa clave en `/admin/ingresar.html`.
- Cuando vence, el panel se bloquea hasta que ingresa una clave nueva.
- `npm run contrasena -- email@del-dueno.com` genera una contraseña nueva para
  un dueño que la olvidó.

## Pruebas

Necesitan una base PostgreSQL aparte, porque borran todo su contenido:

```
TEST_DATABASE_URL=postgresql://... npm test
```
