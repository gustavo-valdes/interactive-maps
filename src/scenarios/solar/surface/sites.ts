type RGB = [number, number, number]
/** Atmósfera vista desde el suelo. Distancias en km y coeficientes en 1/km para rojo, verde y azul. */
export interface Air {
  Hr: number; br: RGB; ab?: RGB            // gas: altura de escala, dispersión y absorción
  Hm: number; bs: RGB; be: RGB; g: RGB     // polvo o niebla: dispersión, extinción y asimetría
  ms: number                               // aporte de la luz dispersada más de una vez
  top: number
  /** Cielo cubierto: el disco solar no se distingue. Colores del cenit, del horizonte y de la luz en el suelo. */
  cover?: { zenith: RGB; horizon: RGB; light: RGB }
}
export interface Ground {
  kind: 'mars' | 'moon' | 'mercury' | 'earth' | 'venus'
  files: string[]                          // mapas de color, además de los de altura
  rough: number                            // amplitud del relieve fino generado, m
  rocks: { n: number; min: number; max: number; flat: number; color: RGB; pow: number }
  craters?: number
}
export interface Clouds { top: RGB; mid: RGB; deep: RGB; tower: number; cirrus: number; cirrusColor: RGB; storm: boolean; drift: number }
export interface Site {
  lat: number; lon: number; name: string; short: string; text: string; look: string; real: string
  heading: number; start: [number, number]; ev: number; adapt?: number; morning: number
  temp: string; press: string; air: Air | null; ground?: Ground; clouds?: Clouds; prop?: 'apolo' | 'venera'
}

export const SITES: Record<string, Site> = {
  mercury: {
    lat: 30.0799, lon: 163.2407, name: 'Borde del cráter Apollodorus', short: 'Cráter Apollodorus', heading: 8, start: [0, 0], ev: 2.6, morning: 38,
    text: 'Estás sobre el borde de un cráter de unos 41 km de diámetro, en el centro de «la Araña»: más de cien fosas que se abren en todas direcciones dentro de la cuenca Caloris.',
    look: 'Desde aquí el Sol se ve unas dos a tres veces más ancho que desde la Tierra. Acelera el tiempo: un día completo dura 176 días terrestres.',
    real: 'Real: posición, tamaño y profundidad del cráter, e imagen de la sonda MESSENGER. Generado: el detalle de sus paredes, los cráteres menores, las rocas y la textura del suelo.',
    temp: '−180 a 430 °C', press: 'prácticamente nula', air: null,
    ground: { kind: 'mercury', files: ['cf'], rough: .22, craters: .9, rocks: { n: 4200, min: .13, max: 2.0, flat: .75, color: [.115, .105, .096], pow: 2.1 } },
  },
  venus: {
    lat: -7.5, lon: 303.5, name: 'Lugar de descenso de la Venera 13', short: 'Venera 13', heading: 20, start: [3.5, 10.5], ev: 1.05, morning: 40, prop: 'venera',
    text: 'La sonda soviética Venera 13 se posó aquí en marzo de 1982 y funcionó 127 minutos. Envió las primeras fotografías en color de la superficie.',
    look: 'El Sol no se distingue: las nubes solo dejan pasar un resplandor anaranjado. La presión equivale a estar a unos 900 m bajo el mar.',
    real: 'Interpretación: el suelo de lajas y el color del cielo siguen las fotografías de la Venera 13. No existen mapas detallados del lugar. La sonda es un modelo simplificado.',
    temp: '457 °C', press: '84 a 89 atm, según la fuente',
    air: { Hr: 15.9, br: [.004, .008, .015], Hm: 12, bs: [.02, .02, .02], be: [.035, .06, .13], g: [.5, .5, .5], ms: .1, top: 60, cover: { zenith: [1.0, .62, .22], horizon: [.72, .41, .125], light: [1.0, .58, .2] } },
    ground: { kind: 'venus', files: [], rough: .10, rocks: { n: 4200, min: .16, max: 1.1, flat: .3, color: [.115, .1, .085], pow: 2.0 } },
  },
  earth: {
    lat: -22.92767, lon: -68.28512, name: 'Valle de la Luna, Atacama', short: 'Valle de la Luna', heading: 70, start: [0, 0], ev: 1.2, morning: 26,
    text: 'Este valle de la cordillera de la Sal, cerca de San Pedro de Atacama, está formado por capas de sal, arcilla y yeso plegadas y luego talladas por el viento y el agua.',
    look: 'Hacia el este se levanta la cordillera de los Andes, con el volcán Licancabur. Elige «Atardecer» para ver cómo cambian los colores.',
    real: 'Real: relieve de unos 30 m e imagen satelital Sentinel-2 de 10 m. Generado: el detalle más fino y las rocas.',
    temp: '0 a 30 °C', press: '0,75 atm',
    air: { Hr: 8, br: [.0058, .0135, .0331], ab: [.0003, .0009, .00005], Hm: 1.6, bs: [.003, .003, .003], be: [.0034, .0034, .0034], g: [.78, .78, .78], ms: .045, top: 90 },
    ground: { kind: 'earth', files: ['c', 'cf'], rough: .5, rocks: { n: 3200, min: .10, max: 1.2, flat: .6, color: [.27, .185, .125], pow: 2.5 } },
  },
  moon: {
    lat: .67416, lon: 23.47314, name: 'Base Tranquilidad, Apolo\u00a011', short: 'Apolo 11', heading: 325, start: [9, 13], ev: 2.3, morning: 22, prop: 'apolo',
    text: 'Aquí descendieron Neil Armstrong y Buzz Aldrin el 20 de julio de 1969. La parte inferior del módulo lunar sigue en este lugar; la superior los llevó de regreso a la órbita.',
    look: 'Busca la Tierra en el cielo: está siempre casi en el mismo punto, porque la Luna le muestra la misma cara. Salta y compara la caída.',
    real: 'Real: relieve de 2 m de la sonda LRO y módulo de descenso según el modelo de la NASA. Generado: cráteres de pocos metros, rocas y textura. No se muestran los demás objetos que dejaron los astronautas.',
    temp: '−170 a 120 °C', press: 'prácticamente nula', air: null,
    ground: { kind: 'moon', files: [], rough: .16, craters: 1, rocks: { n: 4200, min: .10, max: 1.3, flat: .75, color: [.15, .145, .137], pow: 2.6 } },
  },
  mars: {
    lat: -4.69417, lon: 137.35313, name: 'Murray Buttes, cráter Gale', short: 'Murray Buttes', heading: 236, start: [0, 0], ev: 1.45, adapt: .42, morning: 32,
    text: 'El robot Curiosity recorrió estos cerros en 2016. Son restos de dunas de arena convertidas en roca, al pie del monte Sharp, que se eleva unos 5 km en el centro del cráter.',
    look: 'Elige «Atardecer»: alrededor del Sol el cielo se vuelve azulado, porque el polvo fino desvía menos la luz azul.',
    real: 'Real: relieve de 1 m y fotografía de 25 cm por píxel de la sonda MRO, en el punto donde estuvo el Curiosity. Generado: rocas sueltas, color y textura fina.',
    temp: '−80 a 0 °C', press: '0,008 atm',
    air: { Hr: 11, br: [.00003, .00006, .00014], Hm: 11, bs: [.0435, .040, .0315], be: [.045, .045, .045], g: [.62, .68, .78], ms: .075, top: 70 },
    ground: { kind: 'mars', files: ['c', 'cm'], rough: .16, rocks: { n: 9000, min: .16, max: 2.2, flat: .62, color: [.17, .108, .075], pow: 1.9 } },
  },
  jupiter: {
    lat: -20, lon: -47.25, name: 'Sobre la Gran Mancha Roja', short: 'Gran Mancha Roja', heading: 70, start: [0, 0], ev: 1.25, morning: 30,
    text: 'Júpiter no tiene suelo. Esta plataforma imaginaria flota a la altura en que la presión es similar a la terrestre, sobre un anticiclón más ancho que la Tierra observado al menos desde el siglo XIX.',
    look: 'Con 2,5 veces la gravedad terrestre, un salto apenas te despega del piso. Los vientos de la tormenta superan los 400 km/h.',
    real: 'Interpretación: ninguna sonda ha fotografiado las nubes desde dentro. Los colores se basan en imágenes tomadas desde el espacio.',
    temp: '−110 °C', press: 'cerca de 1 atm',
    air: { Hr: 27, br: [.0016, .0037, .0086], ab: [0, .0004, .0022], Hm: 14, bs: [.007, .0056, .0038], be: [.0074, .0070, .0066], g: [.7, .7, .7], ms: .06, top: 190 },
    clouds: { top: [.90, .70, .56], mid: [.74, .40, .26], deep: [.33, .13, .075], tower: 1, cirrus: .5, cirrusColor: [1, .93, .86], storm: true, drift: 16 },
  },
  saturn: {
    lat: -36, lon: 0, name: 'Callejón de las tormentas', short: 'Tormenta del Dragón', heading: 0, start: [0, 0], ev: 1.3, morning: 24,
    text: 'En esta franja, a unos 35° sur, la sonda Cassini siguió en 2004 la Tormenta del Dragón, que emitía fuertes señales de radio asociadas a rayos. Aquí tampoco hay suelo: la plataforma es imaginaria.',
    look: 'Los anillos cruzan el cielo hacia el norte. Acelera el tiempo: un día dura menos de 11 horas.',
    real: 'Interpretación de las nubes a partir de imágenes orbitales. La posición de los anillos, las lunas y el Sol es calculada.',
    temp: '−140 °C', press: 'cerca de 1 atm',
    air: { Hr: 60, br: [.0006, .0013, .0029], ab: [0, .0004, .0016], Hm: 24, bs: [.0036, .0031, .0021], be: [.0038, .0036, .0034], g: [.7, .7, .7], ms: .05, top: 400 },
    clouds: { top: [.95, .84, .62], mid: [.80, .63, .39], deep: [.42, .28, .14], tower: .8, cirrus: .3, cirrusColor: [1, .95, .84], storm: true, drift: 10 },
  },
  uranus: {
    lat: 62, lon: 0, name: 'Casquete polar norte', short: 'Casquete polar', heading: 180, start: [0, 0], ev: 1.3, morning: 40,
    text: 'Urano gira recostado, por eso sus polos pasan décadas de día y décadas de noche. En esta época el polo norte apunta hacia el Sol y está cubierto por un casquete claro.',
    look: 'Acelera el tiempo: durante estos años el Sol gira en el cielo sin ponerse.',
    real: 'Interpretación: solo una sonda, la Voyager 2, ha pasado cerca, en 1986. La trayectoria del Sol es calculada.',
    temp: '−197 °C', press: 'cerca de 1 atm',
    air: { Hr: 28, br: [.0016, .0037, .0086], ab: [.016, .0026, .0004], Hm: 20, bs: [.010, .0135, .0145], be: [.0125, .0142, .0148], g: [.6, .6, .6], ms: .08, top: 190 },
    clouds: { top: [.80, .95, .96], mid: [.52, .79, .83], deep: [.19, .44, .52], tower: .22, cirrus: .35, cirrusColor: [.92, 1, 1], storm: false, drift: 22 },
  },
  neptune: {
    lat: -22, lon: 0, name: 'Latitud de la Gran Mancha Oscura', short: 'Gran Mancha Oscura', heading: 60, start: [0, 0], ev: 1.35, morning: 28,
    text: 'La Voyager 2 vio aquí, en 1989, una tormenta del tamaño aproximado de la Tierra. Cuando el telescopio Hubble la buscó en 1994, había desaparecido.',
    look: 'Las nubes altas y blancas son de hielo de metano. En Neptuno soplan los vientos más rápidos medidos en un planeta del sistema solar.',
    real: 'Interpretación a partir de imágenes de la Voyager 2. La posición del Sol es calculada.',
    temp: '−201 °C', press: 'cerca de 1 atm',
    air: { Hr: 20, br: [.0018, .0042, .0098], ab: [.020, .0044, .0004], Hm: 14, bs: [.0045, .0075, .0105], be: [.0062, .0084, .0108], g: [.65, .65, .65], ms: .07, top: 150 },
    clouds: { top: [.62, .80, .98], mid: [.24, .44, .78], deep: [.05, .13, .34], tower: .5, cirrus: 1, cirrusColor: [1, 1, 1], storm: false, drift: 45 },
  },
}
