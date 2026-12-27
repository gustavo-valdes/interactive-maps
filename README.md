# Sistema solar a escala

Aplicación web de realidad virtual para volar por el sistema solar y aterrizar en sus planetas, sin cortes entre un astro y otro. Funciona en computador, teléfono y visores compatibles con WebXR. Es el primer escenario de un proyecto pensado para incorporar otros.

## Uso

```bash
npm install
npm run dev       # desarrollo, en http://localhost:5173
npm test          # pruebas de efemérides, vuelo, giroscopio y superficie
npm run build     # sitio estático en dist/
```

Cada cambio en `main` se prueba, se compila y se despliega en <https://gustavo-valdes.github.io/interactive-maps/> mediante `.github/workflows/pages.yml`. En la configuración del repositorio, *Settings → Pages → Source* debe estar en *GitHub Actions*.

`dist/` también puede publicarse en cualquier servidor de archivos. La realidad virtual exige HTTPS (o `localhost`).

| Acción | Computador | Teléfono | Visor VR |
| --- | --- | --- | --- |
| Mirar | arrastrar | un dedo o el giroscopio | mover la cabeza |
| Volar | W A S D, R F, Q E | palanca | palanca izquierda |
| Girar | arrastrar | un dedo | palanca derecha (pasos de 30°) |
| Potencia | rueda | dos dedos | botón lateral: impulso ×4 |
| Elegir un astro | clic | toque | apuntar y gatillo |
| Viajar | lista, teclas 0 a 9 o G | lista | panel o botón A |
| Ir directo al Palacio de Topkapi | botón de la portada | botón de la portada | botón de la portada, antes de activar la realidad virtual |
| Aterrizar o despegar | menú «Lugares», ficha del astro o tecla L | menú «Lugares» o ficha del astro | panel |
| Caminar, correr, saltar | W A S D, Mayús, Espacio | palanca, botón «Saltar»; con el giroscopio, caminar o marchar en el lugar | palanca izquierda, botón lateral, botón A |
| Tomar y lanzar una piedra | clic en una piedra o tecla E; arrastrarla hacia arriba y soltar, o mantener E | tocar una piedra o «Tomar piedra»; deslizarla hacia arriba, o mantener «Lanzar» | gatillo; mover el brazo y soltar |
| Martillo y pluma | botón o tecla T | botón | panel |
| Conducir el rover (los 16 lugares) | clic en él o tecla V; W acelera, S frena y retrocede, A y D giran, Mayús acelera, Espacio frena, C cambia la vista | tocarlo o «Conducir rover»; palanca | panel o gatillo sobre él; palanca izquierda |
| Volar el helicóptero (los 16 lugares) | clic en él o tecla I; Espacio o R sube, F baja, W A S D avanza, Mayús acelera, C cambia la vista | tocarlo o «Volar helicóptero»; «Subir», «Bajar» y palanca | panel o gatillo sobre él; palanca derecha sube y baja, izquierda avanza |
| Sonido | botón del altavoz o tecla M | menú «Capas» | panel, en tierra |
| Panel | H lo oculta | | botones X, Y o B |

## Qué se simula

- **Escala real.** Tamaños y distancias son 1:1 en metros. La nave permanece en el origen y el mundo se desplaza en doble precisión.
- **Posiciones.** Planetas, Luna y lunas galileanas con `astronomy-engine`; las demás lunas, con elementos medios ajustados a JPL Horizons para 1900-2100. Las fechas admitidas van de 1700 a 2300.
- **Rotación.** Polos y meridianos de la IAU, precesión y nutación terrestres, rotación síncrona de las lunas.
- **Luz.** Dispersión de Rayleigh y Mie en las atmósferas, eclipses con umbra y penumbra, sombras entre planetas, anillos y lunas.
- **Entorno.** 21.182 estrellas y 14.485 asteroides catalogados, con sus órbitas propias.
- **Órbita de la nave.** Circular y kepleriana, según la masa del astro.

## Lugares de aterrizaje

Se camina a 6,8 m/s y se corre a 15 m/s, dentro de un círculo de 150 m de radio en torno al punto de aterrizaje, al rover o al helicóptero (470 m en el Palacio de Topkapi). Con el rover se llega hasta 700 m del punto de aterrizaje. En los cuatro planetas sin suelo, se camina y se conduce sobre una plataforma imaginaria de 30 m de radio.

| Astro | Lugar | Datos reales | Generado o interpretado |
| --- | --- | --- | --- |
| Mercurio | Borde del cráter Apollodorus | posición, tamaño y profundidad del cráter; imagen de 166 m | paredes, cráteres menores, rocas |
| Venus | Descenso de la Venera 13 | coordenadas, temperatura y presión | todo el terreno; sonda simplificada |
| Tierra | Valle de la Luna, Atacama | relieve de unos 30 m, imagen Sentinel-2 de 10 m | cárcavas, detalle fino, rocas |
| Tierra | Salto del río Baker, Aysén | trazado, ancho y color de los ríos (Sentinel-2, 10 m); relieve de unos 30 m | escalón del salto y su altura, profundidad, rocas, vegetación |
| Tierra | Palacio de Topkapi, Estambul | planta y ubicación de los edificios (OpenStreetMap), relieve de unos 30 m, imagen Sentinel-2 de 10 m, dos paneles de azulejos de İznik fotografiados | alturas, fachadas, interiores, ubicación de los árboles y casas de la ciudad; la piedra, los árboles y las nubes son fotografías y escaneos de otros lugares |
| Luna | Base Tranquilidad, Apolo 11 | relieve de 2 m, etapa de descenso según el modelo de la NASA | cráteres de pocos metros, rocas |
| Marte | Murray Buttes, cráter Gale | relieve de 1 m, ortofoto de 25 cm | rocas, color, estratos finos |
| Marte | Delta del cráter Jezero | relieve de 1 m, ortofoto de 25 cm | rocas, color, estratos finos |
| Júpiter | Gran Mancha Roja | latitud; longitud según el mapa usado | nubes y plataforma |
| Ío | Colada de lava de Masubi | ubicación, color general (1 km), posición de Júpiter | canal de lava y relieve |
| Saturno | Callejón de las tormentas, 36° sur | latitud, anillos y lunas | nubes y plataforma |
| Encélado | Surco Damasco | ubicación, orientación y dimensiones generales, posición de Saturno | forma detallada, bloques de hielo, chorros |
| Titán | Cañón de Vid Flumina | ubicación y rango de profundidad del cañón | todo el terreno, el cauce y las piedras |
| Urano | Casquete polar norte, 62° | latitud y recorrido del Sol | nubes y plataforma |
| Neptuno | Latitud de la Gran Mancha Oscura de 1989 | latitud | nubes y plataforma |
| Plutón | Orilla de Sputnik Planitia | relieve e imagen de 300 m | hoyos de la llanura, detalle de las laderas, tono del suelo |

- El Sol, las lunas, la Tierra y los anillos aparecen en el cielo en su posición calculada. La prueba `surface.test.ts` reproduce la altura del Sol durante el descenso del Apolo 11.
- El color del cielo se obtiene integrando la dispersión de la luz en la atmósfera de cada lugar. En Venus se usa un cielo cubierto con colores fijos.
- Las nubes de los planetas gaseosos se calculan con volumen sobre un panorama que se actualiza por franjas.
- Los ríos usan mapas de nivel, corriente y distancia a la orilla. El color depende de la profundidad y del cielo reflejado. Se puede entrar hasta 0,6 m de profundidad; a la lava no se puede llegar.
- El sonido se sintetiza en el navegador y es una interpretación. Cambia con la densidad del aire, la distancia al agua y la dirección de la vista. Donde no hay aire solo se oyen la respiración, los pasos y lo que llega por las botas. En el espacio hay silencio.
- Las piedras vuelan con la gravedad y el aire de cada lugar, rebotan en el suelo y se hunden en el agua, el metano o la lava. Al caer se compara la distancia con la que alcanzarían en la Tierra (o en la Luna, si se lanzan desde la Tierra) con la misma velocidad inicial sobre terreno plano.
- El experimento del martillo y la pluma reproduce el del Apolo 15 en los doce lugares con suelo. `toss.test.ts` contrasta la caída y los lanzamientos sin aire con la solución exacta.
- Con el giroscopio activo, el teléfono funciona en tierra como podómetro: cada paso avanza 1,4 m, el doble de un paso común, hacia donde se mira. El navegador no entrega la posición del equipo, así que caminar hacia atrás o de lado también cuenta como avanzar. Empieza a moverse al segundo paso, para no confundir un golpe con una caminata.
- El helicóptero es el modelo del Ingenuity, el que voló en Marte. Aquí vuela en los 16 lugares hasta 120 m de altura, a 90 km/h y a 1.500 m del punto de aterrizaje; el real llegó a 24 m y 10 m/s (36 km/h). Hay tres vistas: de cerca, desde a bordo y desde el suelo. Al posarse se puede seguir a pie desde allí; si se deja el mando en el aire, vuelve solo a su punto de despegue. No se posa sobre líquidos. En realidad virtual se pilota de pie, desde el suelo, para evitar el mareo.
- En los planetas sin suelo, el helicóptero puede salir de la plataforma y bajar hasta 450 m por debajo de ella. Las nubes se recalculan a medida que avanza; entre un cálculo y otro se corrige la perspectiva suponiéndolas a una altura media.
- El rover reproduce la forma y las medidas del Perseverance: seis ruedas de 52,5 cm, con dirección en las cuatro de los extremos, que le permiten girar en el lugar. La velocidad es una licencia: avanza a 36 km/h, o a 72 km/h con Mayús, y el real alcanza 152 m por hora en suelo plano y duro. Al bajar, la aplicación informa cuánto habría tardado el real en el mismo recorrido.
- El rover se detiene ante pendientes de más de 35°, líquidos de más de 45 cm de profundidad, la lava y las rocas grandes; pasa por encima de las piedras de hasta 40 cm. El lugar donde espera se elige de forma automática, cerca del punto de aterrizaje.
- El Palacio de Topkapi se recorre desde el primer patio hasta la terraza de mármol. Se puede entrar en la Puerta de la Salutación, el Consejo Imperial, la Puerta de la Felicidad, la Sala de Audiencias y los quioscos de Bagdad y de Revan; los demás edificios solo se ven por fuera. Los muros detienen a quien camina y al rover, y las piedras rebotan en ellos. De noche se encienden las ventanas.
- El botón «Palacio de Topkapi» de la portada comienza el descenso a 700 km de altura. Si en ese momento es de noche en Estambul, adelanta la fecha hasta el día y lo avisa.
- Los truenos de Júpiter y Saturno llegan después del relámpago, con un retardo proporcional a la distancia y un máximo de 15 s.
- La exposición se adapta a la luz disponible; de noche todo se ve más claro de lo que sería a simple vista.
- El salto usa la gravedad de cada astro y la misma velocidad inicial en todos (2,7 m/s).

### Error respecto de JPL Horizons

Máximo observado en cuatro fechas (1900, 2000, 2026 y 2050), según `npm test`:

| Astros | Error angular |
| --- | --- |
| Planetas, Plutón y Luna | 0,004° |
| Lunas galileanas | 0,07° |
| Titán, Tritón, Caronte, Dione, Rea, Jápeto | 0,16° |
| Deimos, Encélado, Ariel, Umbriel, Titania, Oberón | 0,5° |
| Fobos, Tetis, Miranda | 2° |
| Ceres | 0,02° en 2026; 7° en 1900 |

### Aproximaciones

- La velocidad de la nave supera la de la luz: es una licencia de navegación.
- La exposición compensa casi toda la pérdida de luz solar con la distancia, como lo haría una cámara.
- Los coeficientes atmosféricos distintos de los terrestres son valores plausibles, no mediciones.
- El tamaño y la densidad de las piedras, su rebote y el roce de la pluma son valores estimados. Los lanzamientos no consideran el viento.
- El vuelo del helicóptero responde igual en todos los mundos: es una licencia. Donde no hay aire, un aparato real no podría despegar. No considera viento, batería ni daños, y el polvo que levanta es estimado. Evita el relieve por su cuenta, pero no las rocas ni los árboles.
- En los mundos con menos gravedad que la Luna, el rover usa la gravedad lunar (1,6 m/s²); con la real casi no tendría agarre. Su aceleración, su agarre, el sonido de sus motores y el polvo que levanta son estimados. El modelo no se vuelca ni sufre daños, y su presencia fuera de Marte es imaginaria.
- En el Palacio de Topkapi, la planta es la del mapa, pero las alturas, las fachadas, la decoración y los muebles son una interpretación: no sirven como levantamiento del edificio. Los materiales, los árboles, el pasto y las nubes provienen de fotografías y escaneos de otros lugares. La luz indirecta (cuánto cielo ve cada punto y cuánta luz rebota en muros y pisos) se calculó de antemano en una grilla de 1 m, con un solo color de rebote. Las casas de Estambul son volúmenes simplificados.
- Los perfiles de viento de los planetas gaseosos son aproximados y las manchas solares son generadas.
- Las nubes terrestres provienen de una imagen fija; no representan el clima de la fecha.
- Desde el espacio, el relieve se representa mediante iluminación. Solo hay terreno tridimensional en los lugares de aterrizaje.
- Al acercarse, el detalle más fino que el mapa es generado. Deimos y las lunas de Urano no tienen mapa integrado.
- Los asteroides se muestran con brillo aumentado; a simple vista casi ninguno sería visible.

## Estructura

```
src/core/             entrada (teclado, táctil, VR) y contrato de escenarios
src/scenarios/solar/  efemérides, vuelo, materiales, cielo, anillos, interfaz
src/scenarios/solar/surface/  aterrizaje: sitios, terreno, ríos, vegetación, palacio, ciudad, cielo, nubes, objetos, vehículos, lanzamientos y sonido
tools/                generación de texturas, terrenos, catálogos y elementos orbitales
tests/                comparación con JPL Horizons y pruebas de vuelo, giroscopio, pasos, rover y superficie
```

Para agregar un escenario, implemente la interfaz `Scenario` (`src/core/scenario.ts`) y regístrelo en `SCENARIOS` (`src/main.ts`).

Las fuentes y licencias están en [CREDITS.md](CREDITS.md).
