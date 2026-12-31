# Diseño

Vale para la reserva, el ingreso y el panel. Los valores están en `public/css/base.css`; no repetirlos en otros archivos.

## Idea

Oscuro, cálido y para tocar con el dedo. Se elige mirando: dibujos, iniciales, números grandes. La referencia es la imagen que dio nacho para la página de reservas.

## Reglas

- Ningún texto baja de 16px. La única excepción son los nombres de la barra de secciones del celular (15px).
- Todo lo que se toca mide 44px de alto o más.
- Para elegir entre pocas opciones, `mostrarOpciones` (`public/js/selector.js`) en lugar de un `<select>`. Son botones de radio: funcionan con teclado y lector de pantalla.
- El dorado (`--acento`) marca lo elegido y la acción principal. No se usa de adorno: contadores, iniciales, links e íconos van en los tonos de texto. El dibujo que ocupa el lugar del logo es la excepción.
- Un estado lleva siempre ícono y texto, nunca solo color. Lo que no se puede elegir va tachado.
- Los íconos salen de `public/img/iconos.svg` (Lucide), con el mismo trazo. Sin emojis.
- El ícono de un servicio sale de su nombre (`iconoServicio`); si no reconoce ninguno, usa la tijera.
- Letra: Figtree, servida desde `public/fonts`.
- Balance: dorado para la barbería, azul para comisiones, rosa para gastos. Esos tres colores se distinguen con daltonismo; no sumar otros sin comprobarlo.
- Los avisos se muestran con `avisar` (`public/js/comun.js`): verde si salió bien, rojo si falló, siempre con ícono. El error va junto a lo que falló; si puede servir probar de nuevo, lleva «Reintentar».
- Mientras algo carga se ven bloques de espera (`.espera`), nunca una lista vacía.
- Antes de cancelar, eliminar o reemplazar se pregunta con `confirmar`, no con la ventana del navegador, donde «Cancelar» se confunde.
- Los bloques de espera miden lo mismo que lo que viene: la pantalla no salta al cargar.
- Para pocas opciones con ícono y sin precio (medios de pago), `de-medios`; con precio y duración, `de-servicios`.
- Los avisos fijos (`p.aviso`) llevan el ícono de alerta. Los campos del panel no pasan de 560px de ancho.
- En las tablas, los números van a la derecha y las palabras (`palabra`) a la izquierda. Las fechas cortas se escriben con barra: «mar 15/12».
- Un botón se deshabilita con `ocupar`, `mientras` o `conAviso`, que después devuelven el foco. Lo que lee un lector de pantalla empieza con el texto que se ve.
- El menú del panel está una sola vez, en `vistas/menu.html`.
- En cada turno hay una sola acción principal; las demás van en «Más». Lo atendido se pliega.
- En el celular las secciones van abajo; desde 1000px, al costado.
- No inventar puntajes, reseñas ni fotos.

## Movimiento

Solo en la reserva del cliente (`public/css/movimiento.css` y `public/js/movimiento.js`); el panel, el ingreso y el registro no cargan esos archivos.

- Una sola idea: el dorado viaja con lo que se elige. La marca se desliza de una opción a otra, lo elegido vuela hasta la boleta, y la boleta sigue hasta «¡Tu turno está reservado!», donde se dibuja la tilde. No sumar otros momentos que compitan con ese.
- Adelante entra desde la derecha y atrás desde la izquierda. Lo mismo los horarios al pasar a un día posterior o anterior.
- Respuesta a un toque: hasta 280 ms. Cambio de paso: unos 400 ms. La salida es más corta que la entrada. Sin rebotes, ni animaciones al bajar la página, ni al abrirla.
- Nunca hay que esperar a que termine: se puede tocar mientras se mueve, y si se elige otra cosa la marca sigue desde donde está.
- Con «reducir movimiento» nada se desplaza: queda el fundido y el cambio de color.
- Los pasos cambian con `transicionar`, que usa View Transitions. En un navegador sin eso, cambian de una vez.
