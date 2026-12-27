type RGB = [number, number, number]
/** Atmósfera vista desde el suelo. Distancias en km y coeficientes en 1/km para rojo, verde y azul. */
export interface Air {
  Hr: number; br: RGB; ab?: RGB            // gas: altura de escala, dispersión y absorción
  Hm: number; bs: RGB; be: RGB; g: RGB     // polvo o niebla: dispersión, extinción y asimetría
  ms: number                               // aporte de la luz dispersada más de una vez
  top: number
  /** Cielo cubierto: el disco solar no se distingue. Colores del cenit, del horizonte y de la luz en el suelo. */
  cover?: { zenith: RGB; horizon: RGB; light: RGB; min?: number }
}
export interface Ground {
  kind: 'mars' | 'moon' | 'mercury' | 'earth' | 'venus' | 'patagonia' | 'titan' | 'io' | 'enceladus' | 'pluto' | 'estambul'
  c?: [number, number]                     // semianchos de los mapas de color c y cm, m
  files: string[]                          // mapas de color, además de los de altura
  rough: number                            // amplitud del relieve fino generado, m
  rocks: { n: number; min: number; max: number; flat: number; color: RGB; pow: number; round?: boolean }
  craters?: number
}
export interface Clouds { top: RGB; mid: RGB; deep: RGB; tower: number; cirrus: number; cirrusColor: RGB; storm: boolean; drift: number }
/** Líquido del cauce. `body`: color propio (o factor sobre la imagen satelital); `clear`: extinción, 1/m; `speed`: m/s en el tramo más rápido. */
export interface Water { kind: 'agua' | 'metano' | 'lava'; body: RGB; clear: number; wave: number; speed: number; block: string }
/** Paisaje sonoro. `wind`: intensidad del viento; `pitch`: frecuencia central, Hz; `gust`: variación de las ráfagas. Sin aire solo se oye el traje. */
export interface Sound { wind?: number; pitch?: number; gust?: number; rumble?: number; air: number; note: string }
export interface Site {
  id?: string; body?: string; water?: Water; plumes?: { list: [number, number, number, number, number][]; jet: boolean }; sound: Sound
  lat: number; lon: number; name: string; short: string; text: string; look: string; real: string
  heading: number; start: [number, number]; ev: number; adapt?: number; morning: number; dusk?: boolean
  temp: string; press: string; air: Air | null; ground?: Ground; clouds?: Clouds; prop?: 'apolo' | 'venera'
  /** Posición del helicóptero Ingenuity, m. */
  heli?: [number, number]
  /** Lugar construido; radio que se recorre a pie y en rover, m, y si se oyen aves. */
  town?: 'topkapi'; zone?: number; birds?: boolean
}

export const SITES: Record<string, Site> = {
  mercury: {
    sound: { air: 0, note: 'Sin aire no hay sonido: solo oyes tu respiración y tus pasos a través del traje.' },
    lat: 30.0799, lon: 163.2407, name: 'Borde del cráter Apollodorus', short: 'Cráter Apollodorus', heading: 8, start: [0, 0], ev: 2.6, morning: 38,
    text: 'Estás sobre el borde de un cráter de unos 41 km de diámetro, en el centro de «la Araña»: más de cien fosas que se abren en todas direcciones dentro de la cuenca Caloris.',
    look: 'Desde aquí el Sol se ve unas dos a tres veces más ancho que desde la Tierra. Acelera el tiempo: un día completo dura 176 días terrestres.',
    real: 'Real: posición, tamaño y profundidad del cráter, e imagen de la sonda MESSENGER. Generado: el detalle de sus paredes, los cráteres menores, las rocas y la textura del suelo.',
    temp: '−180 a 430 °C', press: 'prácticamente nula', air: null,
    ground: { kind: 'mercury', files: ['cf'], rough: .22, craters: .9, rocks: { n: 4200, min: .13, max: 2.0, flat: .75, color: [.115, .105, .096], pow: 2.1 } },
  },
  venus: {
    sound: { air: 1, wind: .42, pitch: 150, gust: .25, rumble: .35, note: 'El micrófono de la Venera 13 registró viento. Aquí es una interpretación: aire muy denso y lento.' },
    lat: -7.5, lon: 303.5, name: 'Lugar de descenso de la Venera 13', short: 'Venera 13', heading: 20, start: [3.5, 10.5], ev: 1.05, morning: 40, prop: 'venera',
    text: 'La sonda soviética Venera 13 se posó aquí en marzo de 1982 y funcionó 127 minutos. Envió las primeras fotografías en color de la superficie.',
    look: 'El Sol no se distingue: las nubes solo dejan pasar un resplandor anaranjado. La presión equivale a estar a unos 900 m bajo el mar.',
    real: 'Interpretación: el suelo de lajas y el color del cielo siguen las fotografías de la Venera 13. No existen mapas detallados del lugar. La sonda es un modelo simplificado.',
    temp: '457 °C', press: '84 a 89 atm, según la fuente',
    air: { Hr: 15.9, br: [.004, .008, .015], Hm: 12, bs: [.02, .02, .02], be: [.035, .06, .13], g: [.5, .5, .5], ms: .1, top: 60, cover: { zenith: [1.0, .62, .22], horizon: [.72, .41, .125], light: [1.0, .58, .2] } },
    ground: { kind: 'venus', files: [], rough: .10, rocks: { n: 4200, min: .16, max: 1.1, flat: .3, color: [.115, .1, .085], pow: 2.0 } },
  },
  earth: {
    sound: { air: 1, wind: .55, pitch: 420, gust: .8, note: 'Viento del desierto, generado.' },
    lat: -22.92767, lon: -68.28512, name: 'Valle de la Luna, Atacama', short: 'Valle de la Luna', heading: 70, start: [0, 0], ev: 1.2, morning: 26,
    text: 'Este valle de la cordillera de la Sal, cerca de San Pedro de Atacama, está formado por capas de sal, arcilla y yeso plegadas y luego talladas por el viento y el agua.',
    look: 'Hacia el este se levanta la cordillera de los Andes, con el volcán Licancabur. Elige «Atardecer» para ver cómo cambian los colores.',
    real: 'Real: relieve de unos 30 m e imagen satelital Sentinel-2 de 10 m. Generado: el detalle más fino y las rocas.',
    temp: '0 a 30 °C', press: '0,75 atm',
    air: { Hr: 8, br: [.0058, .0135, .0331], ab: [.0003, .0009, .00005], Hm: 1.6, bs: [.003, .003, .003], be: [.0034, .0034, .0034], g: [.78, .78, .78], ms: .045, top: 90 },
    ground: { kind: 'earth', files: ['c', 'cf'], rough: .5, rocks: { n: 3200, min: .10, max: 1.2, flat: .6, color: [.27, .185, .125], pow: 2.5 } },
  },
  moon: {
    sound: { air: 0, note: 'Sin aire no hay sonido: solo oyes tu respiración y tus pasos a través del traje.' },
    lat: .67416, lon: 23.47314, name: 'Base Tranquilidad, Apolo\u00a011', short: 'Apolo 11', heading: 325, start: [9, 13], ev: 2.3, morning: 22, prop: 'apolo',
    text: 'Aquí descendieron Neil Armstrong y Buzz Aldrin el 20 de julio de 1969. La parte inferior del módulo lunar sigue en este lugar; la superior los llevó de regreso a la órbita.',
    look: 'Busca la Tierra en el cielo: está siempre casi en el mismo punto, porque la Luna le muestra la misma cara. Salta y compara la caída.',
    real: 'Real: relieve de 2 m de la sonda LRO y módulo de descenso según el modelo de la NASA. Generado: cráteres de pocos metros, rocas y textura. No se muestran los demás objetos que dejaron los astronautas.',
    temp: '−170 a 120 °C', press: 'prácticamente nula', air: null,
    ground: { kind: 'moon', files: [], rough: .16, craters: 1, rocks: { n: 4200, min: .10, max: 1.3, flat: .75, color: [.15, .145, .137], pow: 2.6 } },
  },
  mars: {
    sound: { air: .35, wind: .5, pitch: 210, gust: .75, note: 'Viento tenue y grave, generado. El aire de Marte es escaso y apaga los tonos agudos.' },
    lat: -4.69417, lon: 137.35313, name: 'Murray Buttes, cráter Gale', short: 'Murray Buttes', heading: 236, start: [0, 0], ev: 1.45, adapt: .42, morning: 32,
    text: 'El robot Curiosity recorrió estos cerros en 2016. Son restos de dunas de arena convertidas en roca, al pie del monte Sharp, que se eleva unos 5 km en el centro del cráter.',
    look: 'Elige «Atardecer»: alrededor del Sol el cielo se vuelve azulado, porque el polvo fino desvía menos la luz azul.',
    real: 'Real: relieve de 1 m y fotografía de 25 cm por píxel de la sonda MRO, en el punto donde estuvo el Curiosity. Generado: rocas sueltas, color y textura fina.',
    temp: '−80 a 0 °C', press: '0,008 atm',
    air: { Hr: 11, br: [.00003, .00006, .00014], Hm: 11, bs: [.0435, .040, .0315], be: [.045, .045, .045], g: [.62, .68, .78], ms: .075, top: 70 },
    ground: { kind: 'mars', files: ['c', 'cm'], rough: .16, rocks: { n: 9000, min: .16, max: 2.2, flat: .62, color: [.17, .108, .075], pow: 1.9 } },
  },
  jupiter: {
    sound: { air: 1, wind: 1, pitch: 230, gust: .7, rumble: .7, note: 'Viento y truenos generados: ninguna sonda ha grabado sonido aquí.' },
    lat: -20, lon: -47.25, name: 'Sobre la Gran Mancha Roja', short: 'Gran Mancha Roja', heading: 70, start: [0, 0], ev: 1.25, morning: 30,
    text: 'Júpiter no tiene suelo. Esta plataforma imaginaria flota a la altura en que la presión es similar a la terrestre, sobre un anticiclón más ancho que la Tierra observado al menos desde el siglo XIX.',
    look: 'Con 2,5 veces la gravedad terrestre, un salto apenas te despega del piso. Los vientos de la tormenta superan los 400 km/h.',
    real: 'Interpretación: ninguna sonda ha fotografiado las nubes desde dentro. Los colores se basan en imágenes tomadas desde el espacio.',
    temp: '−110 °C', press: 'cerca de 1 atm',
    air: { Hr: 27, br: [.0016, .0037, .0086], ab: [0, .0004, .0022], Hm: 14, bs: [.007, .0056, .0038], be: [.0074, .0070, .0066], g: [.7, .7, .7], ms: .06, top: 190 },
    clouds: { top: [.90, .70, .56], mid: [.74, .40, .26], deep: [.33, .13, .075], tower: 1, cirrus: .5, cirrusColor: [1, .93, .86], storm: true, drift: 16 },
  },
  saturn: {
    sound: { air: 1, wind: .85, pitch: 260, gust: .6, rumble: .5, note: 'Viento y truenos generados: ninguna sonda ha grabado sonido aquí.' },
    lat: -36, lon: 0, name: 'Callejón de las tormentas', short: 'Tormenta del Dragón', heading: 0, start: [0, 0], ev: 1.3, morning: 24,
    text: 'En esta franja, a unos 35° sur, la sonda Cassini siguió en 2004 la Tormenta del Dragón, que emitía fuertes señales de radio asociadas a rayos. Aquí tampoco hay suelo: la plataforma es imaginaria.',
    look: 'Los anillos cruzan el cielo hacia el norte. Acelera el tiempo: un día dura menos de 11 horas.',
    real: 'Interpretación de las nubes a partir de imágenes orbitales. La posición de los anillos, las lunas y el Sol es calculada.',
    temp: '−140 °C', press: 'cerca de 1 atm',
    air: { Hr: 60, br: [.0006, .0013, .0029], ab: [0, .0004, .0016], Hm: 24, bs: [.0036, .0031, .0021], be: [.0038, .0036, .0034], g: [.7, .7, .7], ms: .05, top: 400 },
    clouds: { top: [.95, .84, .62], mid: [.80, .63, .39], deep: [.42, .28, .14], tower: .8, cirrus: .3, cirrusColor: [1, .95, .84], storm: true, drift: 10 },
  },
  uranus: {
    sound: { air: 1, wind: .7, pitch: 330, gust: .4, rumble: .3, note: 'Viento generado: ninguna sonda ha grabado sonido aquí.' },
    lat: 62, lon: 0, name: 'Casquete polar norte', short: 'Casquete polar', heading: 180, start: [0, 0], ev: 1.3, morning: 40,
    text: 'Urano gira recostado, por eso sus polos pasan décadas de día y décadas de noche. En esta época el polo norte apunta hacia el Sol y está cubierto por un casquete claro.',
    look: 'Acelera el tiempo: durante estos años el Sol gira en el cielo sin ponerse.',
    real: 'Interpretación: solo una sonda, la Voyager 2, ha pasado cerca, en 1986. La trayectoria del Sol es calculada.',
    temp: '−197 °C', press: 'cerca de 1 atm',
    air: { Hr: 28, br: [.0016, .0037, .0086], ab: [.016, .0026, .0004], Hm: 20, bs: [.010, .0135, .0145], be: [.0125, .0142, .0148], g: [.6, .6, .6], ms: .08, top: 190 },
    clouds: { top: [.80, .95, .96], mid: [.52, .79, .83], deep: [.19, .44, .52], tower: .22, cirrus: .35, cirrusColor: [.92, 1, 1], storm: false, drift: 22 },
  },
  neptune: {
    sound: { air: 1, wind: 1.15, pitch: 300, gust: .8, rumble: .5, note: 'Viento generado: ninguna sonda ha grabado sonido aquí.' },
    lat: -22, lon: 0, name: 'Latitud de la Gran Mancha Oscura', short: 'Gran Mancha Oscura', heading: 60, start: [0, 0], ev: 1.35, morning: 28,
    text: 'La Voyager 2 vio aquí, en 1989, una tormenta del tamaño aproximado de la Tierra. Cuando el telescopio Hubble la buscó en 1994, había desaparecido.',
    look: 'Las nubes altas y blancas son de hielo de metano. En Neptuno soplan los vientos más rápidos medidos en un planeta del sistema solar.',
    real: 'Interpretación a partir de imágenes de la Voyager 2. La posición del Sol es calculada.',
    temp: '−201 °C', press: 'cerca de 1 atm',
    air: { Hr: 20, br: [.0018, .0042, .0098], ab: [.020, .0044, .0004], Hm: 14, bs: [.0045, .0075, .0105], be: [.0062, .0084, .0108], g: [.65, .65, .65], ms: .07, top: 150 },
    clouds: { top: [.62, .80, .98], mid: [.24, .44, .78], deep: [.05, .13, .34], tower: .5, cirrus: 1, cirrusColor: [1, 1, 1], storm: false, drift: 45 },
  },
  baker: {
    body: 'earth', lat: -47.12084, lon: -72.77503, name: 'Salto del río Baker', short: 'Río Baker', heading: 238, start: [-21, 13], ev: 1.2, morning: 34,
    text: 'El Baker, uno de los ríos más caudalosos de Chile, cae aquí por un escalón de roca y recibe enseguida al Nef. Estás en la ribera, en la región de Aysén.',
    look: 'Se mezclan dos colores: el azul del Baker, que nace en el lago Bertrand, y el verde lechoso del Nef, cargado de sedimento muy fino molido por los glaciares.',
    real: 'Real: trazado, ancho y color de los ríos según una imagen Sentinel-2 de enero de 2026, y relieve de unos 30 m. Generado: el escalón del salto, con altura estimada, la profundidad, las rocas y la vegetación.',
    temp: '−5 a 25 °C', press: 'cerca de 1 atm',
    air: { Hr: 8, br: [.0058, .0135, .0331], ab: [.0003, .0009, .00005], Hm: 1.4, bs: [.007, .007, .007], be: [.0078, .0078, .0078], g: [.76, .76, .76], ms: .05, top: 90 },
    ground: { kind: 'patagonia', files: ['c', 'cf'], rough: .45, rocks: { n: 5200, min: .13, max: 2.1, flat: .62, color: [.20, .19, .172], pow: 2.1 } },
    water: { kind: 'agua', body: [.62, .72, .74], clear: .75, wave: .62, speed: 4.2, block: 'La corriente es demasiado fuerte para seguir avanzando.' },
    plumes: { jet: false, list: [[-101, 29, 30, 13, 0.7], [-91, 59, 34, 16, 0.8], [-71, 84, 40, 19, 0.9], [-51, 109, 38, 18, 0.9], [-31, 124, 34, 14, 0.7], [-56, 49, 30, 13, 0.7], [-41, 29, 26, 10, 0.6], [-81, 109, 32, 13, 0.6]] },
    sound: { air: 1, wind: .3, pitch: 480, gust: .6, note: 'Salto, corriente y viento generados. El rugido aumenta al acercarte al salto.' },
  },
  topkapi: {
    body: 'earth', lat: 41.0128, lon: 28.9838, name: 'Palacio de Topkapi, Estambul', short: 'Palacio de Topkapi', heading: 26.7, start: [-76.5, 201], ev: 1.95, adapt: .72, morning: 52, town: 'topkapi', zone: 470, birds: true,
    text: 'Residencia principal de los sultanes otomanos hasta mediados del siglo XIX. Mehmed II la mandó construir después de tomar Constantinopla, y es museo desde abril de 1924. Tienes delante la Puerta de la Salutación.',
    look: 'Cruza la puerta y sigue derecho por los cuatro patios. A la izquierda del segundo están el Consejo Imperial y la Torre de la Justicia; a la derecha, las cocinas. Al fondo, la terraza de mármol y el Quiosco de Bagdad miran al Cuerno de Oro. Puedes entrar en ambos.',
    real: 'Real: planta y ubicación de los edificios (OpenStreetMap), relieve de unos 30 m, imagen Sentinel-2 de julio de 2026 y dos paneles de azulejos de İznik del siglo XVI fotografiados por el Museo Metropolitano. Estimado: alturas, fachadas, interiores, ubicación de los árboles y casas de la ciudad. La piedra, los árboles y las nubes son fotografías y escaneos de otros lugares.',
    temp: '3 a 29 °C', press: 'cerca de 1 atm',
    air: { Hr: 8, br: [.0058, .0135, .0331], ab: [.0003, .0009, .00005], Hm: 1.3, bs: [.014, .014, .014], be: [.0155, .0155, .0155], g: [.76, .76, .76], ms: .05, top: 90 },
    ground: { kind: 'estambul', files: ['c', 'cf', 'cm'], rough: .10, rocks: { n: 900, min: .05, max: .13, flat: .7, color: [.24, .22, .19], pow: 3 } },
    water: { kind: 'agua', body: [.30, .42, .46], clear: .5, wave: .30, speed: 1.5, block: 'Aquí empieza el mar.' },
    sound: { air: 1, wind: .20, pitch: 520, gust: .7, note: 'Brisa, mar lejano y aves, generados.' },
  },
  jezero: {
    body: 'mars', lat: 18.43811, lon: 77.41357, name: 'Delta del cráter Jezero', short: 'Delta de Jezero', heading: 306, start: [0, 0], ev: 1.45, adapt: .42, morning: 32,
    text: 'Hace más de 3.500 millones de años un río desembocaba aquí en un lago y dejó un delta. El cerro que tienes delante, Kodiak, es un resto aislado de ese delta.',
    look: 'Busca las capas inclinadas de Kodiak: el robot Perseverance las fotografió, y son la huella de sedimentos que el río depositó en el lago. El helicóptero que tienes a unos pasos es el modelo del Ingenuity, que voló en este cráter.',
    real: 'Real: relieve de 1 m y fotografía de 25 cm por píxel de la sonda MRO. Generado: rocas sueltas, color, estratos finos y textura. El Ingenuity es el modelo de la NASA; hizo su primer vuelo unos 2 km al este de aquí.',
    heli: [-4.7, -2],
    temp: '−80 a −20 °C', press: '0,007 atm',
    air: { Hr: 11, br: [.00003, .00006, .00014], Hm: 11, bs: [.0435, .040, .0315], be: [.045, .045, .045], g: [.62, .68, .78], ms: .075, top: 70 },
    ground: { kind: 'mars', files: ['c', 'cm'], c: [256, 1280], rough: .14, rocks: { n: 8000, min: .15, max: 1.7, flat: .62, color: [.175, .112, .078], pow: 2.0 } },
    sound: { air: .35, wind: .45, pitch: 210, gust: .75, note: 'Viento tenue y grave, generado. El micrófono del Perseverance, que trabaja en esta zona, grabó viento real.' },
  },
  titan: {
    lat: 73.04, lon: 116.87, name: 'Cañón de Vid Flumina', short: 'Río de metano', heading: 318, start: [0, 0], ev: 1.35, adapt: .8, morning: 40,
    text: 'Este río no lleva agua, sino metano líquido a −180 °C. Corre por el fondo de un cañón de cientos de metros de profundidad hasta Ligeia Mare, uno de los mares del norte de Titán.',
    look: 'Las piedras redondeadas son de hielo de agua, que aquí es tan duro como la roca. Salta: la gravedad es una séptima parte de la terrestre.',
    real: 'Interpretación: el radar de la Cassini midió el trazado del río y la profundidad de sus cañones, de hasta 570 m, pero no hay fotografías a esta escala. Las piedras y el color del cielo siguen las imágenes de la sonda Huygens en otro lugar de Titán.',
    temp: '−180 °C', press: '1,45 atm',
    air: { Hr: 20, br: [.0005, .001, .002], Hm: 30, bs: [.02, .02, .02], be: [.055, .085, .15], g: [.5, .5, .5], ms: .1, top: 200, cover: { zenith: [1.0, .52, .15], horizon: [.80, .40, .105], light: [1.0, .60, .27], min: .09 } },
    ground: { kind: 'titan', files: [], rough: .16, rocks: { n: 15000, min: .10, max: 1.0, flat: .62, color: [.26, .205, .145], pow: 2.2, round: true } },
    water: { kind: 'metano', body: [.012, .009, .006], clear: .55, wave: .085, speed: .7, block: 'El metano líquido te llegaría a la cintura. Mejor sigue por la orilla.' },
    sound: { air: 1.3, wind: .34, pitch: 170, gust: .45, note: 'Viento y corriente generados. La sonda Huygens grabó viento real durante su descenso en 2005.' },
  },
  io: {
    lat: -50.2862, lon: -57.2952, name: 'Colada de lava de Masubi', short: 'Río de lava', heading: 60, start: [0, 0], ev: 1.35, adapt: .5, morning: 24, dusk: true,
    text: 'Ío es el mundo con más actividad volcánica del sistema solar. En Masubi, la sonda Juno observó la colada de lava activa más larga que se conoce: unos 1.600 km en total.',
    look: 'Júpiter ocupa el cielo hacia el noreste, unas 38 veces más ancho que la Luna vista desde la Tierra. Elige «Noche» para que la lava ilumine el terreno.',
    real: 'Real: ubicación, colores generales del terreno (mosaico Galileo-Voyager de 1 km) y posición de Júpiter. Generado: el canal de lava y el relieve, porque no hay imágenes con este detalle.',
    temp: '−130 °C en el suelo; sobre 1.000 °C en la lava', press: 'prácticamente nula', air: null,
    ground: { kind: 'io', files: ['cf'], rough: .30, rocks: { n: 5200, min: .14, max: 1.6, flat: .7, color: [.15, .125, .09], pow: 2.2 } },
    water: { kind: 'lava', body: [1, .3, .05], clear: 9, wave: 0, speed: 1.5, block: 'Lava a más de 1.000 °C. No puedes acercarte más.' },
    sound: { air: 0, note: 'Casi sin atmósfera no hay sonido en el aire. Lo que oyes es la vibración del terreno a través de las botas: una interpretación.' },
  },
  enceladus: {
    lat: -80.59, lon: 74.13, name: 'Surco Damasco', short: 'Géiseres del polo sur', heading: 272, start: [0, 0], ev: .82, adapt: .6, morning: 13,
    text: 'Es una de las cuatro «rayas de tigre» del polo sur: grietas de más de 100 km por donde escapan chorros de vapor y hielo desde un océano oculto bajo la corteza.',
    look: 'Saturno asoma, inmenso, sobre el horizonte del oeste. Salta con cuidado: la gravedad es cerca del 1 % de la terrestre y tardarás más de 45 segundos en volver al suelo.',
    real: 'Real: ubicación, orientación y dimensiones generales del surco según la Cassini, y posición de Saturno. Generado: la forma detallada del terreno, los bloques de hielo y los chorros.',
    temp: '−200 °C; hasta −85 °C en la grieta', press: 'prácticamente nula', air: null,
    ground: { kind: 'enceladus', files: [], rough: .34, rocks: { n: 6500, min: .18, max: 3.4, flat: .8, color: [.80, .84, .88], pow: 1.8 } },
    plumes: { jet: true, list: [[1325, -981, 420, 2600, 0.8], [791, -898, 240, 1500, 0.7], [404, -794, 330, 2200, 0.9], [100, -686, 150, 900, 0.65], [-253, -566, 260, 1700, 0.95], [-447, -515, 120, 700, 0.6], [-731, -456, 360, 2400, 1.0], [-1114, -385, 210, 1300, 0.8], [-1513, -288, 460, 3000, 1.0], [-1909, -179, 280, 1700, 0.8], [-2572, -77, 620, 3600, 1.0], [-3371, 11, 520, 2900, 0.9], [-4348, 228, 900, 4600, 1.0], [-5610, 540, 900, 4200, 0.9]] },
    sound: { air: 0, note: 'Sin aire no hay sonido en el exterior. El rumor grave de los chorros llega por el suelo a través de las botas: una interpretación.', rumble: .5 },
  },
  pluto: {
    lat: 18.21, lon: 161.78, name: 'Orilla de Sputnik Planitia', short: 'Montañas de hielo', heading: 262, start: [0, 0], ev: 1.2, adapt: .62, morning: 30,
    text: 'Pisas una llanura de nitrógeno congelado que se renueva lentamente. Las montañas son bloques de hielo de agua de más de 4 km de altura, que probablemente flotan sobre ese hielo más denso.',
    look: 'El Sol es solo un punto muy brillante. Caronte, la luna mayor, nunca se ve desde esta cara de Plutón: permanece siempre sobre el lado opuesto.',
    real: 'Real: relieve de las montañas con 300 m de resolución e imagen de la sonda New Horizons, de 2015. Generado: los hoyos de la llanura, el detalle de las laderas y la textura. El tono del suelo es aproximado.',
    temp: '−230 °C', press: '0,00001 atm',
    air: { Hr: 50, br: [.000001, .000002, .000005], Hm: 45, bs: [.00016, .00023, .00036], be: [.00036, .00040, .00046], g: [.72, .74, .78], ms: .05, top: 220 },
    ground: { kind: 'pluto', files: ['cf'], rough: .26, rocks: { n: 2600, min: .12, max: 1.5, flat: .75, color: [.70, .64, .56], pow: 2.3 } },
    sound: { air: 0, note: 'La atmósfera es unas 100.000 veces más tenue que la terrestre: a efectos prácticos, hay silencio. Solo oyes el traje.' },
  },
}
for (const k in SITES) { SITES[k].id = k; SITES[k].body ??= k }
/** Lugares de un astro; el primero es el principal. */
export const sitesOf = (body: string) => Object.values(SITES).filter(s => s.body === body)
