[English](CHANGELOG.md) | Español

# Registro de cambios

Aquí se documentan los cambios importantes del proyecto. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

Los cambios que esperan la próxima versión van en **Sin publicar**, arriba (esa sección solo existe mientras haya alguno y el sitio de documentación no la muestra); `scripts/release.py` la convierte en la versión nueva.

## [0.3.0] - 2026-12-24

### Agregado

- Compañero para Inicio, apagado hasta que lo elijas en Personalizar o en Ajustes › Apariencia: un robot 3D, en vinilo o tejido, que se para sobre tus tarjetas. Sus ojos, luces, rodillas y zapatos siguen el color principal, reacciona a lo que haces y se aparta para no tapar textos, carátulas ni letras. Cuando dejas el control quieto juega por su cuenta: salta y da volteretas entre tus tarjetas y el nombre del juego, practica karate, toca una tarjeta, baila con tu música y, después de un rato, se queda dormido. Se detiene mientras Inicio está cerrado y se queda quieto si las animaciones de Windows están apagadas.
- En el sitio web, compañeros de varios colores flotan detrás del título y uno acompaña cada sección con algo que hacer: juega, escribe, pinta o cuida tu PC. Siguen el color que pruebas en la página, se quedan quietos con movimiento reducido y no se cargan en conexiones que ahorran datos.

### Cambiado

- Los ajustes, las apps fijadas y las palabras aprendidas ahora están en `%APPDATA%\dev.alenj0x1.consoleui`. Lo que tenías se mueve solo la primera vez que abres esta versión.

### Corregido

- Con Cuadrícula o Lista como forma de Inicio, la letra de la canción ya no queda detrás de las tarjetas: tiene su propio lugar, igual que la carátula en Cuadrícula.
- Con texto grande, el reproductor de Multimedia ya no se corta en su botón ni en sus indicaciones: para hacer lugar, primero deja fuera su imagen.

## [0.2.1] - 2026-12-22

### Corregido

- Con HidHide instalado, el control ya no queda oculto para los juegos y las demás apps después de apagar o reiniciar la PC, cerrar sesión o un corte de luz con Console UI abierta: vuelve a verse al iniciar sesión, aunque Console UI no se abra.
- Si HidHide está ocupado (por ejemplo, con su app de configuración abierta), se vuelve a intentar ocultar o mostrar el control hasta que responda, en vez de abandonar al primer fallo: un juego que pasó al frente mientras tanto recibe el control en cuanto HidHide queda libre.
- Actualizar o desinstalar con HidHide ocupado ya no deja el control oculto: vuelve a verse en el siguiente inicio de sesión.
- El control nunca se oculta antes de que HidHide deje a Console UI verlo, lo que podía dejar sin control también a Console UI.

## [0.2.0] - 2026-12-13

### Cambiado

- Iniciado como administrador, Console UI también maneja con el control las ventanas de administrador, y no muestra aviso sobre ellas.
- El aviso de una ventana de administrador al frente se ve unos segundos en vez de quedarse mientras esa ventana está ahí; <kbd>B</kbd> sigue devolviendo el foco.

### Corregido

- Al volver a conectar el control con una ventana de administrador al frente, un aviso explica por qué el puntero no se mueve ahí, en vez de no aparecer nada. El aviso de desconexión también se ve con una ventana así al frente.
- En Inicio, una fila de indicaciones de botones que no cabe en su línea (Multimedia en español) pasa una indicación completa a una segunda línea en vez de cortarse en el borde.

## [0.1.0] - 2026-11-02

### Agregado

- Sitio web con Inicio, el teclado y el centro de control funcionando en vivo con datos de ejemplo, y documentación en inglés y español.
- Interfaz en español e inglés (Ajustes › General › Idioma), empezando en el idioma de Windows. Cambia al instante en todas las ventanas, también en el menú de la bandeja, y es aparte de los idiomas de sugerencias del teclado. Cada idioma es un archivo de catálogo, así que sumar otro es un archivo y una línea.
- Núcleo de entrada del control (XInput, leído en segundo plano) con cursor, scroll, clics, arrastre, flechas, Esc, atrás/adelante, vista de tareas y menú Inicio.
- Cursor asistido: aceleración predecible, frenado sobre elementos clicables (UI Automation, solo al apuntar) y clic estable.
- Modo juego: cuando un juego pasa al frente (desde cualquier lado), el control es suyo, con vibración y un aviso breve, y el cursor vuelve cuando se cierra. Si recuperas el control desde la bandeja, ese juego queda tranquilo.
- Centro de control (mantener View + Menu, incluso en un juego; un toque de View en el escritorio): primero una tarjeta Inicio, que abre la pantalla de inicio dejando el juego abierto detrás, y luego las ventanas abiertas con una imagen de cada una; A cambia a una (un juego recibe el control; lo demás, el cursor), Y cierra una, X / LT / RT manejan la música y B vuelve. Nunca toma el foco, así que el juego sigue al frente.
- App Tauri con ícono en la bandeja y un teclado en pantalla que nunca quita el foco (Y o un clic en un campo de texto lo abre, B lo cierra). Se abre en el monitor donde está el cursor y pasa arriba si taparía lo que se escribe. Al abrir la app aparece Inicio (`--background` la inicia en silencio); el clic en el ícono de la bandeja también lo abre, y su menú abre el teclado o deja el control a los juegos.
- Diseños de teclado: cuadrícula QWERTY con ñ, tildes manteniendo el botón y símbolos; dos mitades como opción.
- Sugerencias de palabras con tildes, contexto de la palabra anterior y predicción de la siguiente; español por defecto, inglés desde la tecla de idiomas (L3).
- Palabras aprendidas, cifradas con DPAPI y apagadas en campos de contraseña; «Olvidar palabras aprendidas» en el menú de idiomas.
- Pantalla de Inicio (mantener Menu): juegos instalados de Steam y Epic con su arte oficial de Steam de fondo, apps fijadas del menú Inicio con sus íconos reales y una pestaña Multimedia con tus apps de música y video instaladas (Spotify, VLC…) y lo que agregues desde «Editar» (primero las apps de medios; las demás, en «Todas las apps»), o YouTube, YouTube Music, Netflix, Twitch, Prime Video y Disney+, que se abren en tu navegador predeterminado, con tu sesión. La app que está sonando va primero con la canción en su tarjeta; con el foco en ella, el fondo toma el color de la portada y muestra el progreso, X pausa o reanuda y LT / RT cambian de canción. Arriba/abajo cambian el volumen del sistema e Y silencia (en Juegos, Y busca). Al abrir un juego, el control pasa a él.
- Fondos para Inicio, elegidos desde Personalizar (Menu en las pestañas de Inicio) o Ajustes con vista previa en vivo: cinco fondos animados propios dibujados por la GPU (Ola diagonal por defecto, Ondas, Lluvia, Respiración y Ondas lineales), los fondos de video de Wallpaper Engine (con acceso a su Workshop) y los videos e imágenes de Videos, Imágenes o cualquier carpeta que se agregue con el control. El arte del juego enfocado aparece encima en Juegos (se puede apagar); el fondo se pausa cuando no se ve.
- Pestaña Ajustes en Inicio, manejada con el control, con nombres en palabras de todos los días y una descripción por opción. Apariencia (alto contraste, color principal, tamaño de letra de 100 a 150 %, marco de selección más grueso, fondo e imágenes de los juegos), Botones (distribución para dos manos o una, personalizar botones, color del control, aceptar con B, puntero con la palanca derecha, tiempo para mantener presionado), Puntero (velocidad, ayuda para apuntar, ignorar movimientos pequeños, velocidad al desplazar y desplazar al revés), Teclado (forma, sugerir palabras, recordar mis palabras, idiomas y borrar palabras recordadas), Juegos (dejar el control al juego que abras) y General (iniciar con Windows en la bandeja, vibrar al cambiar de modo y forma de este menú, en lista o en cuadros). Las cantidades (velocidad del puntero y al desplazar, ayuda para apuntar, ignorar movimientos pequeños, tiempo para mantener presionado, tamaño de letra) son deslizadores que se detienen un momento en los niveles habituales al mantener la cruceta, así es fácil caer en ellos y nunca se quedan trabados. Los cambios se aplican al instante en todas las ventanas.
- Al activar aceptar con B, el puntero con la palanca derecha o una distribución de una mano, la app pregunta si dejas el cambio y vuelve sola a como estaba a los 10 segundos sin respuesta.
- Alto contraste: fondo negro liso, letras y bordes blancos y un marco amarillo grueso en lo elegido; se enciende solo si Windows usa alto contraste. Imágenes, portadas y tarjetas mantienen su tamaño cuando crece la letra, así que cada pestaña cabe al 150 %.
- Distribuciones para una mano (izquierda o derecha): la palanca de ese lado mueve el puntero, el botón de arriba hace clic, el gatillo hace clic derecho y la cruceta o los botones desplazan y van atrás o adelante, también en Inicio y en el teclado. En un juego, mantener solo Vista (izquierda) o solo Menú (derecha) abre el centro de control. Las indicaciones de toda la app muestran el botón que hace cada acción.
- Personalizar botones: un dibujo del control con cada botón reasignable alrededor y lo que hace; el elegido se ilumina y una línea lo une a su fila. Al elegir uno se abren sus acciones junto al dibujo, con la original marcada.
- Color del control: doce colores oscuros, algunos con una textura fina y regular (puntos, líneas, cuadrícula, rayas, panal, fibra de carbono, anillos), y una combinación al azar hecha a partir de una semilla, con otra combinación y la anterior a un botón de distancia. El dibujo mantiene legibles sus líneas, letras y lo elegido sobre cualquier color.
- «Dejar todo como venía», en General, vuelve todas las opciones a como venían (las apps fijadas, Multimedia y las palabras aprendidas se quedan); pide una segunda pulsación antes.
- Los botones del control se dibujan como en el control en toda la app (A, B, X, Y, L3 y R3 redondos, bumpers y gatillos con su forma, Vista y Menú con su símbolo), también dentro de las descripciones de Ajustes.
- Las opciones de Puntero y Botones muestran al lado una vista previa animada de lo que cambian, hecha con los mismos valores que el control, con el valor anterior en tenue para comparar y una línea que explica el valor elegido. Mientras Ajustes está abierto, el fondo se atenúa.
- Tráileres en Juegos: tras unos segundos sobre un juego de Steam, su tráiler aparece sobre el arte en silencio y en bucle (los primeros segundos, descargados de la tienda de Steam una vez y guardados).
- Multimedia: el fondo combina los dos colores principales de la portada, y las portadas que llegan como tarjeta con el logo del reproductor se recortan a la carátula.
- Tarjetas de Inicio: banners más grandes, y el enfocado crece mientras los demás quedan alineados abajo. Las tarjetas de apps y de Multimedia toman el color de su marca (Spotify, YouTube, Netflix…) o el color principal de su ícono, oscurecido, y la de lo que suena muestra su portada a la derecha.
- Forma de Inicio, en Apariencia, con una vista previa animada de cada una: Juegos, Apps y Multimedia como una fila de banners anchos, una fila de portadas, una cuadrícula de portadas o una lista de nombres. En la cuadrícula y la lista, arriba y abajo se mueven por ellas (RT + cruceta sigue cambiando el volumen). Con letra grande o un título largo, las tarjetas se achican un poco para que la información de arriba nunca se corte. La información va justo sobre las tarjetas, así su botón queda a la misma altura en todas las pestañas, una indicación muestra dónde está el volumen y las tarjetas que siguen más allá del borde se desvanecen en vez de verse cortadas.
- Personalizar: Menu en Juegos, Apps o Multimedia abre un panel sobre Inicio con el fondo, el color principal, oscurecer el fondo, la forma, el orden de los juegos (recientes o A–Z, los abiertos primero), las imágenes de los juegos, el tamaño de letra y la letra en lugar de la carátula; cada cambio se ve al instante detrás.
- Sonido de los tráileres: X sobre un juego cuyo tráiler se está viendo activa o quita el sonido, y la elección queda para todos los tráileres siguientes (también en Ajustes > Juegos). El sonido se descarga con el tráiler, y los tráileres guardados antes lo reciben la próxima vez que se reproducen.
- Reanudar: los juegos con una ventana abierta van primero en Juegos (el último jugado antes que los demás, también los de Epic) y A dice Reanudar: trae el juego al frente en lugar de abrirlo de nuevo. La lista sigue a los juegos que se abren o cierran mientras Inicio se ve; sin ninguno abierto, el último jugado va primero.
- Carátulas en alta resolución: la carátula de la canción se busca en Deezer y luego en Apple por título y artista, solo se usa si ambos coinciden y se guarda para descargar cada una una sola vez.
- Letras: letras sincronizadas de LRCLIB de lo que suena, con la línea que se canta iluminada y al centro. R3 en la tarjeta de lo que suena cambia entre la letra y la carátula (que entonces se ve chica junto al título); la elección se recuerda y también está en Ajustes > Apariencia. Las letras solo se guardan en memoria, y si el servicio está ocupado se reintenta unas veces.
- «Carátulas y letras de internet» en Ajustes > General apaga la búsqueda de carátulas y letras, que envía el título y el artista de la canción a Deezer, Apple y LRCLIB.
- Los indicadores de View y Menu muestran el símbolo impreso en esos botones en lugar de su nombre.
- Un toque en RT envía Intro, también en el teclado (la primera sugerencia va con Vista).
- Volumen desde cualquier lugar: mantener RT y usar la cruceta (arriba/abajo volumen, izquierda/derecha canción anterior/siguiente).
- Con HidHide instalado, las demás apps dejan de ver el control mientras maneja Windows (el menú Inicio y otras apps de la Tienda ya no mueven su propio foco ni saltan) y lo vuelven a ver en modo juego; un guardián lo vuelve a mostrar si la app se cierra de golpe.
- Ventanas de administrador: Windows bloquea ahí las entradas de una app normal, así que un aviso explica por qué el control no responde y B devuelve el foco a la siguiente ventana normal (Console UI no sube sus propios permisos).
- Registro de eventos para diagnóstico en la carpeta de datos de la app (cambios de modo, lo que se abre y en qué programa escribe el teclado; nunca el texto).
- Bienvenida: la primera vez, una práctica corta que se completa con el control (apuntar y hacer clic, elegir la velocidad del puntero y cuánto movimiento ignorar, escribir con el teclado, abrir Inicio y el centro de control) y lo demás que vale la pena saber; se puede saltar y repetir desde Ajustes.
- Buscar en Juegos: Y abre una búsqueda con letras y números que se eligen con el control; los resultados van en orden alfabético, coinciden con el comienzo de cada palabra y LT / RT saltan a la letra anterior o siguiente.
- LT + cruceta salta el puntero al botón o enlace más cercano en esa dirección (leído con UI Automation).
- Menú rápido: mantener Vista con el puntero muestra un menú circular con Teclado, Captura, Escritorio, Cerrar ventana e Inicio; la palanca derecha apunta y al soltar Vista se elige; con ella en el centro, soltar no hace nada.
- Modo TV, en Ajustes: deja encendida solo la pantalla elegida como principal y manda el sonido a la salida elegida; pregunta si la TV se ve bien y, sin respuesta en 15 s, vuelve sola; al apagarlo (también desde el centro de control, o al volver a abrir la app si se cerró de golpe), las pantallas y el sonido vuelven como estaban.
- Centro de control: la batería del control junto a la hora y un menú de energía con Menú (suspender, reiniciar, apagar y cerrar sesión; los tres últimos piden mantener A un segundo).
- Avisos de control conectado (con su batería), desconectado y batería baja, y avisos en Inicio cuando algo no se puede abrir o guardar.
- Con «Mostrar animaciones» apagado en Windows, los fondos y las vistas previas quedan quietos y los tráileres no se reproducen.
- Los comandos que escriben, abren programas, leen las palabras aprendidas o apagan la computadora solo responden a la ventana que los usa; las carpetas de red no se aceptan como fondos, y no se aprenden palabras escritas en consolas ni en escritorios remotos.
- Instalador para Windows (NSIS, por usuario, en español o inglés): acceso directo en el menú Inicio, WebView2 descargado si falta y un paso opcional de HidHide que descarga la versión oficial, comprueba su SHA-256 y su firma y ejecuta su instalador. Al desinstalar se quita la entrada de «abrir con Windows», el control vuelve a verse en los juegos y los ajustes se borran solo si lo pides. Abrir la app mientras ya corre muestra su pantalla de Inicio en vez de abrir otra copia.
[0.1.0]: https://github.com/alenj0x1/console-ui/releases/tag/v0.1.0
[0.2.0]: https://github.com/alenj0x1/console-ui/compare/v0.1.0...v0.2.0
[0.2.1]: https://github.com/alenj0x1/console-ui/compare/v0.2.0...v0.2.1
[0.3.0]: https://github.com/alenj0x1/console-ui/compare/v0.2.1...v0.3.0
