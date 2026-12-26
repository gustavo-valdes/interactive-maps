# Sistema solar a escala

Aplicación web de realidad virtual para volar por el sistema solar sin cortes entre un astro y otro. Funciona en computador, teléfono y visores compatibles con WebXR. Es el primer escenario de un proyecto pensado para incorporar otros.

## Uso

```bash
npm install
npm run dev       # desarrollo, en http://localhost:5173
npm test          # pruebas de efemérides y de vuelo
npm run build     # sitio estático en dist/
```

`dist/` puede publicarse en cualquier servidor de archivos. La realidad virtual exige HTTPS (o `localhost`).

| Acción | Computador | Teléfono | Visor VR |
| --- | --- | --- | --- |
| Mirar | arrastrar | un dedo o el giroscopio | mover la cabeza |
| Volar | W A S D, R F, Q E | palanca | palanca izquierda |
| Girar | arrastrar | un dedo | palanca derecha (pasos de 30°) |
| Potencia | rueda | dos dedos | botón lateral: impulso ×4 |
| Elegir un astro | clic | toque | apuntar y gatillo |
| Viajar | lista, teclas 0 a 9 o G | lista | panel o botón A |
| Panel | H lo oculta | | botones X, Y o B |

## Qué se simula

- **Escala real.** Tamaños y distancias son 1:1 en metros. La nave permanece en el origen y el mundo se desplaza en doble precisión.
- **Posiciones.** Planetas, Luna y lunas galileanas con `astronomy-engine`; las demás lunas, con elementos medios ajustados a JPL Horizons para 1900-2100. Las fechas admitidas van de 1700 a 2300.
- **Rotación.** Polos y meridianos de la IAU, precesión y nutación terrestres, rotación síncrona de las lunas.
- **Luz.** Dispersión de Rayleigh y Mie en las atmósferas, eclipses con umbra y penumbra, sombras entre planetas, anillos y lunas.
- **Entorno.** 21.182 estrellas y 14.485 asteroides catalogados, con sus órbitas propias.
- **Órbita de la nave.** Circular y kepleriana, según la masa del astro.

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
- Los perfiles de viento de los planetas gaseosos son aproximados y las manchas solares son generadas.
- Las nubes terrestres provienen de una imagen fija; no representan el clima de la fecha.
- El relieve se representa mediante iluminación. No es posible aterrizar.
- Al acercarse, el detalle más fino que el mapa es generado. Deimos y las lunas de Urano no tienen mapa integrado.
- Los asteroides se muestran con brillo aumentado; a simple vista casi ninguno sería visible.

## Estructura

```
src/core/             entrada (teclado, táctil, VR) y contrato de escenarios
src/scenarios/solar/  efemérides, vuelo, materiales, cielo, anillos, interfaz
tools/                generación de texturas, catálogos y elementos orbitales
tests/                comparación con JPL Horizons y pruebas de vuelo
```

Para agregar un escenario, implemente la interfaz `Scenario` (`src/core/scenario.ts`) y regístrelo en `SCENARIOS` (`src/main.ts`).

Las fuentes y licencias están en [CREDITS.md](CREDITS.md).
