/**
 * Datos de cada astro. Cifras físicas: NASA Planetary Fact Sheet y JPL Satellite Physical Parameters.
 * Los coeficientes de atmósfera son por kilómetro a nivel de referencia (R, G, B).
 */
export interface Atmosphere {
  top: number; hr: number; hm: number          // km: espesor visible y alturas de escala (gas, aerosoles)
  r: number[]; m: number[]; a?: number[]; ms?: number[]   // Rayleigh, Mie, absorción del gas, absorción del aerosol
  g: number                                    // asimetría de Mie
  light?: number                               // fracción de extinción aplicada a la luz que llega al suelo
}
export interface BodyData {
  id: string; name: string; parent?: string; kind: 'estrella' | 'planeta' | 'planeta enano' | 'luna'
  R: number; f: number; gm: number             // km, achatamiento, km³/s²
  albedo: number; color: string
  tex?: string; hd?: boolean; relief?: number  // relief: exageración aplicada a la pendiente medida
  rock?: number; crater?: boolean; gas?: 1 | 2 | 3 | 4; tint?: number[]
  atm?: Atmosphere
  rings?: { inner: number; outer: number; tex?: string; bands?: [number, number, number][]; gain: number; color?: number[] }
  day?: string; year?: string; temp?: string; moons?: string
  text: string; look: string
}

export const BODIES: BodyData[] = [
  { id: 'sun', name: 'Sol', kind: 'estrella', R: 695700, f: 0, gm: 132712440041.9, albedo: 1, color: '#ffd9a0', tex: 'sun', hd: true, day: '25 días en el ecuador, unos 35 cerca de los polos', temp: '≈ 5.500 °C en la fotosfera',
    text: 'Reúne cerca del 99,86 % de la masa del sistema solar. Si el sistema completo pesara 1 kilo, todos los planetas juntos pesarían poco más de 1 gramo.',
    look: 'Los gránulos de la superficie son la parte alta de columnas de gas caliente, como las celdas de una olla hirviendo. El borde se ve más oscuro porque allí la luz proviene de capas más altas y frías.' },
  { id: 'mercury', name: 'Mercurio', kind: 'planeta', R: 2439.7, f: 0, gm: 22031.9, albedo: .142, color: '#b3a79a', tex: 'mercury', hd: true, relief: 1.6, rock: .16, crater: true, day: '176 días terrestres entre amaneceres', year: '88 días', temp: '167 °C en promedio', moons: 'Sin lunas',
    text: 'Su día dura dos de sus años: gira sobre sí mismo tres veces por cada dos vueltas al Sol. Casi no tiene atmósfera que retenga el calor, como una casa sin techo.',
    look: 'Acércate al terminador, la línea entre el día y la noche. Ahí las sombras largas revelan el relieve de los cráteres.' },
  { id: 'venus', name: 'Venus', kind: 'planeta', R: 6051.8, f: 0, gm: 324858.6, albedo: .689, color: '#f0dfc0', tex: 'venus', hd: true, gas: 4, day: '117 días terrestres entre amaneceres', year: '225 días', temp: '464 °C en promedio', moons: 'Sin lunas',
    atm: { top: 90, hr: 15, hm: 6, r: [.0012, .0025, .0052], m: [.010, .0095, .0085], ms: [.0002, .0008, .0025], g: .72, light: .0 },
    text: 'Es más caliente que Mercurio pese a estar más lejos del Sol. Su atmósfera de dióxido de carbono funciona como un auto cerrado bajo el sol: la luz entra y el calor no logra salir.',
    look: 'Las nubes son de ácido sulfúrico y dan la vuelta al planeta en unos 4 días, mientras el suelo tarda 243 en girar. Acelera el tiempo para verlas moverse.' },
  { id: 'earth', name: 'Tierra', kind: 'planeta', R: 6378.14, f: .0033528, gm: 398600.4, albedo: .434, color: '#8fb8de', tex: 'earth', hd: true, relief: 1, day: '24 horas', year: '365,25 días', temp: '15 °C en promedio', moons: '1 luna',
    atm: { top: 70, hr: 8, hm: 1.2, r: [.005802, .013558, .0331], m: [.0030, .0030, .0030], a: [.00035, .0010, .00005], ms: [.0004, .0004, .0004], g: .76, light: 1 },
    text: 'La atmósfera es muy delgada: si la Tierra fuera una manzana, casi todo el aire cabría en el grosor de su cáscara.',
    look: 'Mira el borde del planeta al amanecer: el azul y el naranja aparecen al dispersarse la luz en el aire. En el lado nocturno se distinguen las luces de las ciudades.' },
  { id: 'moon', name: 'Luna', parent: 'earth', kind: 'luna', R: 1737.4, f: 0, gm: 4902.8, albedo: .12, color: '#cfcac2', tex: 'moon', hd: true, relief: 1.5, rock: .16, crater: true, day: '29,5 días entre amaneceres', year: '27,3 días alrededor de la Tierra', temp: '−20 °C en promedio',
    text: 'Cuando la Luna está en su punto más lejano, entre ella y la Tierra cabrían, en fila, los otros siete planetas del sistema solar.',
    look: 'Las manchas oscuras son llanuras de lava solidificada. La Luna tarda lo mismo en girar sobre sí misma que en rodear la Tierra, por eso desde aquí vemos siempre la misma cara.' },
  { id: 'mars', name: 'Marte', kind: 'planeta', R: 3396.2, f: .00589, gm: 42828.4, albedo: .17, color: '#d98a5f', tex: 'mars', hd: true, relief: 2.2, rock: .10, day: '24,7 horas', year: '687 días', temp: '−65 °C en promedio', moons: '2 lunas',
    atm: { top: 75, hr: 11, hm: 10, r: [.00002, .00005, .00012], m: [.0034, .0029, .0021], ms: [.0001, .0006, .0014], g: .68, light: .6 },
    text: 'Su monte Olimpo mide unos 22 km de alto, más del doble que el Everest. Su base, de unos 600 km de ancho, abarcaría una distancia similar a la que separa Santiago de Temuco.',
    look: 'Busca Valles Marineris, un cañón de unos 4.000 km de largo junto al ecuador: es comparable a la distancia entre Arica y Punta Arenas.' },
  { id: 'phobos', name: 'Fobos', parent: 'mars', kind: 'luna', R: 11.08, f: .16, gm: .0007087, albedo: .071, color: '#a08c7c', tex: 'phobos', rock: .3, crater: true, year: '7,7 horas alrededor de Marte',
    text: 'Orbita más rápido de lo que Marte gira, de modo que visto desde el suelo sale por el oeste. Las mareas lo acercan de a poco al planeta.', look: 'La simulación incluye esa caída lenta: su órbita se acelera año a año.' },
  { id: 'deimos', name: 'Deimos', parent: 'mars', kind: 'luna', R: 6.2, f: .15, gm: .0000962, albedo: .068, color: '#b09c8a', tint: [.36, .31, .27], rock: .18, year: '30,3 horas alrededor de Marte',
    text: 'Mide unos 12 km de diámetro. Con su gravedad, una persona podría escapar al espacio corriendo a unos 20 km/h.', look: 'No hay un mapa global integrado para esta luna: su superficie es una aproximación generada.' },
  { id: 'jupiter', name: 'Júpiter', kind: 'planeta', R: 71492, f: .06487, gm: 126686531.9, albedo: .538, color: '#e0c4a0', tex: 'jupiter', hd: true, gas: 1, day: '9,9 horas', year: '11,9 años', temp: '−110 °C a 1 bar', moons: '95 lunas reconocidas',
    atm: { top: 260, hr: 27, hm: 22, r: [.00008, .00017, .00036], m: [.0004, .0004, .0004], ms: [.0001, .0002, .0003], g: .6, light: 0 },
    rings: { inner: 122500, outer: 129000, gain: .05, bands: [[125750, 6000, .035]], color: [.8, .6, .45] },
    text: 'Su masa supera en unas 2,5 veces la de todos los demás planetas juntos. En su interior cabrían más de 1.300 Tierras.',
    look: 'Las franjas se mueven en sentidos opuestos, como carriles de una autopista. La Gran Mancha Roja es una tormenta más ancha que la Tierra. Busca también las sombras de sus lunas sobre las nubes.' },
  { id: 'io', name: 'Ío', parent: 'jupiter', kind: 'luna', R: 1821.5, f: 0, gm: 5959.9, albedo: .63, color: '#e6d27a', tex: 'io', hd: true, rock: .08, year: '1,77 días alrededor de Júpiter',
    text: 'Es el cuerpo con más actividad volcánica conocido. La gravedad de Júpiter lo estira y comprime en cada vuelta, y esa fricción lo calienta, tal como se entibia un alambre al doblarlo repetidamente.', look: 'Los tonos amarillos y rojizos son compuestos de azufre. El anillo rojo rodea al volcán Pele.' },
  { id: 'europa', name: 'Europa', parent: 'jupiter', kind: 'luna', R: 1560.8, f: 0, gm: 3202.7, albedo: .67, color: '#e8dcc8', tex: 'europa', hd: true, rock: .05, year: '3,55 días alrededor de Júpiter',
    text: 'La evidencia sugiere que bajo su corteza de hielo existe un océano salado con más agua que todos los océanos terrestres.', look: 'Las líneas oscuras son fracturas en el hielo. Casi no se ven cráteres, señal de una superficie joven.' },
  { id: 'ganymede', name: 'Ganimedes', parent: 'jupiter', kind: 'luna', R: 2631.2, f: 0, gm: 9887.8, albedo: .43, color: '#bdb2a4', tex: 'ganymede', hd: true, rock: .10, crater: true, year: '7,15 días alrededor de Júpiter',
    text: 'Es la luna más grande del sistema solar: supera en diámetro a Mercurio, aunque tiene menos de la mitad de su masa. Es la única luna con campo magnético propio conocido.', look: 'El terreno oscuro es antiguo y con muchos cráteres; el claro es más joven y está surcado por ranuras.' },
  { id: 'callisto', name: 'Calisto', parent: 'jupiter', kind: 'luna', R: 2410.3, f: 0, gm: 7179.3, albedo: .17, color: '#9a8878', tex: 'callisto', hd: true, rock: .13, crater: true, year: '16,7 días alrededor de Júpiter',
    text: 'Su superficie es una de las más antiguas y con más cráteres que se conocen: conserva el registro de impactos de unos 4.000 millones de años.', look: 'Los puntos brillantes son hielo expuesto por los impactos.' },
  { id: 'saturn', name: 'Saturno', kind: 'planeta', R: 60268, f: .09796, gm: 37931206.2, albedo: .499, color: '#e8d6ac', tex: 'saturn', hd: true, gas: 2, day: '10,7 horas', year: '29,4 años', temp: '−140 °C a 1 bar', moons: '274 lunas reconocidas',
    atm: { top: 460, hr: 50, hm: 45, r: [.00003, .00007, .00015], m: [.0003, .0003, .0003], ms: [.00004, .0001, .0002], g: .6, light: 0 },
    rings: { inner: 69527, outer: 141035, tex: 'saturn_rings', gain: 1.55 },
    text: 'Es menos denso que el agua. Sus anillos abarcan unos 280.000 km de ancho, pero su espesor típico es de apenas decenas de metros: en proporción, mucho más delgados que una hoja de papel del tamaño de una cancha.',
    look: 'Vuela hasta el plano de los anillos y reduce la velocidad: verás los bloques de hielo que los forman. La franja oscura principal es la división de Cassini.' },
  { id: 'enceladus', name: 'Encélado', parent: 'saturn', kind: 'luna', R: 252.1, f: 0, gm: 7.2104, albedo: 1.38, color: '#f2f6f8', tex: 'enceladus', hd: true, rock: .06, year: '1,37 días alrededor de Saturno',
    text: 'Desde su polo sur brotan chorros de vapor y hielo que provienen de un océano interno. Parte de ese material alimenta uno de los anillos de Saturno.', look: 'Es uno de los cuerpos más reflectantes del sistema solar, comparable a la nieve fresca.' },
  { id: 'tethys', name: 'Tetis', parent: 'saturn', kind: 'luna', R: 531.1, f: 0, gm: 41.2135, albedo: 1.23, color: '#e8e6e0', tex: 'tethys', hd: true, rock: .10, crater: true, year: '1,89 días alrededor de Saturno',
    text: 'Está compuesta casi por completo de hielo de agua.', look: 'El cráter Odiseo mide unos 450 km de diámetro, cerca de dos quintos del diámetro de la luna.' },
  { id: 'dione', name: 'Dione', parent: 'saturn', kind: 'luna', R: 561.4, f: 0, gm: 73.1161, albedo: .998, color: '#dedad2', tex: 'dione', hd: true, rock: .10, crater: true, year: '2,74 días alrededor de Saturno',
    text: 'Es un cuerpo de hielo y roca con acantilados brillantes de cientos de kilómetros.', look: 'Las franjas claras son paredes de hielo expuestas por fracturas de la corteza.' },
  { id: 'rhea', name: 'Rea', parent: 'saturn', kind: 'luna', R: 763.5, f: 0, gm: 153.942, albedo: .949, color: '#d8d2c8', tex: 'rhea', hd: true, rock: .12, crater: true, year: '4,52 días alrededor de Saturno',
    text: 'Es la segunda luna más grande de Saturno, después de Titán.', look: 'Su superficie está cubierta de cráteres antiguos.' },
  { id: 'titan', name: 'Titán', parent: 'saturn', kind: 'luna', R: 2574.8, f: 0, gm: 8978.14, albedo: .22, color: '#dba24e', tex: 'titan', tint: [.8, .62, .4], year: '15,9 días alrededor de Saturno',
    atm: { top: 420, hr: 45, hm: 52, r: [.0002, .00045, .0011], m: [.038, .026, .011], ms: [.0015, .011, .026], g: .55, light: .25 },
    text: 'Es la única luna con atmósfera densa y, aparte de la Tierra, el único lugar conocido con ríos, lagos y lluvia en su superficie. Allí el líquido es metano.', look: 'La neblina anaranjada oculta casi por completo el suelo, igual que a simple vista desde una nave.' },
  { id: 'iapetus', name: 'Jápeto', parent: 'saturn', kind: 'luna', R: 734.3, f: 0, gm: 120.515, albedo: .6, color: '#c8b8a4', tex: 'iapetus', hd: true, rock: .13, crater: true, year: '79,3 días alrededor de Saturno',
    text: 'Una mitad es oscura como el carbón y la otra clara como la nieve. El hemisferio que va por delante en su órbita recoge polvo oscuro.', look: 'Compara ambos hemisferios rodeando la luna.' },
  { id: 'uranus', name: 'Urano', kind: 'planeta', R: 25559, f: .02293, gm: 5793951.3, albedo: .488, color: '#c4dfe0', tex: 'uranus', gas: 3, day: '17,2 horas', year: '84 años', temp: '−195 °C a 1 bar', moons: '28 lunas reconocidas',
    atm: { top: 260, hr: 28, hm: 26, r: [.00006, .00016, .00034], m: [.0004, .0004, .0004], ms: [.0003, .0001, .00005], g: .6, light: 0 },
    rings: { inner: 41000, outer: 52000, gain: .16, color: [.72, .72, .74], bands: [[41837, 6, .5], [42234, 6, .6], [42570, 6, .55], [44718, 12, .6], [45661, 13, .6], [47175, 6, .5], [47627, 8, .7], [48300, 9, .65], [51149, 58, .9]] },
    text: 'Gira recostado, con el eje inclinado 97,8°: avanza por su órbita como una bolita que rueda. Cada polo pasa unos 42 años con luz y otros 42 a oscuras.',
    look: 'Sus anillos son muy delgados y oscuros. El color celeste pálido se debe al metano, que absorbe la luz roja.' },
  { id: 'miranda', name: 'Miranda', parent: 'uranus', kind: 'luna', R: 235.8, f: 0, gm: 4.3, albedo: .32, color: '#c2c2c0', tint: [.44, .44, .44], rock: .16, crater: true, year: '1,41 días alrededor de Urano',
    text: 'Tiene acantilados de hasta unos 20 km de altura, entre los más altos conocidos.', look: 'La sonda Voyager 2 solo fotografió su hemisferio sur, por lo que esta superficie es una aproximación generada.' },
  { id: 'ariel', name: 'Ariel', parent: 'uranus', kind: 'luna', R: 578.9, f: 0, gm: 83.5, albedo: .53, color: '#cfcac4', tint: [.56, .54, .52], rock: .12, crater: true, year: '2,52 días alrededor de Urano', text: 'Es la más brillante de las grandes lunas de Urano.', look: 'Superficie aproximada: no existe un mapa global completo.' },
  { id: 'umbriel', name: 'Umbriel', parent: 'uranus', kind: 'luna', R: 584.7, f: 0, gm: 85.1, albedo: .26, color: '#8e8c8a', tint: [.28, .27, .27], rock: .14, crater: true, year: '4,14 días alrededor de Urano', text: 'Es la más oscura de las grandes lunas de Urano.', look: 'Superficie aproximada: no existe un mapa global completo.' },
  { id: 'titania', name: 'Titania', parent: 'uranus', kind: 'luna', R: 788.9, f: 0, gm: 226.9, albedo: .35, color: '#b8b0a8', tint: [.44, .41, .39], rock: .13, crater: true, year: '8,71 días alrededor de Urano', text: 'Es la mayor luna de Urano, con menos de la mitad del diámetro de la Luna terrestre.', look: 'Superficie aproximada: no existe un mapa global completo.' },
  { id: 'oberon', name: 'Oberón', parent: 'uranus', kind: 'luna', R: 761.4, f: 0, gm: 205.3, albedo: .31, color: '#a89c94', tint: [.38, .34, .32], rock: .14, crater: true, year: '13,5 días alrededor de Urano', text: 'Es la más externa de las grandes lunas de Urano.', look: 'Superficie aproximada: no existe un mapa global completo.' },
  { id: 'neptune', name: 'Neptuno', kind: 'planeta', R: 24764, f: .01708, gm: 6835099.97, albedo: .442, color: '#a6cbe6', tex: 'neptune', gas: 3, day: '16,1 horas', year: '165 años', temp: '−200 °C a 1 bar', moons: '16 lunas reconocidas',
    atm: { top: 220, hr: 20, hm: 22, r: [.0001, .00026, .0006], m: [.0004, .0004, .0004], ms: [.0003, .0001, .00002], g: .6, light: 0 },
    rings: { inner: 52500, outer: 63600, gain: .09, color: [.7, .6, .55], bands: [[53200, 110, .07], [62932, 40, .14]] },
    text: 'Desde su descubrimiento, en 1846, ha completado poco más de una vuelta al Sol. Sus vientos superan los 1.500 km/h, los más rápidos medidos en un planeta.',
    look: 'Las imágenes clásicas lo muestran azul intenso porque se realzó el contraste. Su color real, representado aquí, es un celeste cercano al de Urano.' },
  { id: 'triton', name: 'Tritón', parent: 'neptune', kind: 'luna', R: 1352.6, f: 0, gm: 1428.5, albedo: .72, color: '#dccfc8', tex: 'triton', hd: true, rock: .08, year: '5,88 días alrededor de Neptuno, en sentido inverso',
    text: 'Orbita en sentido contrario al giro de Neptuno. Eso sugiere que se formó en otro lugar y que el planeta lo capturó.', look: 'La zona uniforme del norte corresponde a terreno que la Voyager 2 no fotografió.' },
  { id: 'pluto', name: 'Plutón', kind: 'planeta enano', R: 1188.3, f: 0, gm: 869.6, albedo: .52, color: '#dcc4a4', tex: 'pluto', hd: true, rock: .09, day: '6,4 días', year: '248 años', temp: '−225 °C en promedio', moons: '5 lunas',
    atm: { top: 160, hr: 50, hm: 45, r: [.00001, .00002, .00005], m: [.00006, .00008, .00012], g: .5, light: 0 },
    text: 'Es más pequeño que la Luna. Caronte, su luna mayor, tiene la mitad de su diámetro: ambos se miran siempre de frente, como dos personas que giran tomadas de las manos.', look: 'La planicie clara con forma de corazón es hielo de nitrógeno. La franja sur uniforme no fue fotografiada por New Horizons.' },
  { id: 'charon', name: 'Caronte', parent: 'pluto', kind: 'luna', R: 606, f: 0, gm: 106.1, albedo: .372, color: '#b4aca6', tex: 'charon', hd: true, rock: .12, crater: true, year: '6,39 días alrededor de Plutón',
    text: 'Es tan grande respecto de Plutón que ambos giran en torno a un punto situado en el espacio entre los dos.', look: 'La franja sur uniforme no fue fotografiada por New Horizons.' },
  { id: 'ceres', name: 'Ceres', kind: 'planeta enano', R: 469.7, f: .075, gm: 62.63, albedo: .09, color: '#9c948c', tex: 'ceres', hd: true, rock: .14, crater: true, day: '9,1 horas', year: '4,6 años', moons: 'Sin lunas',
    text: 'Es el mayor cuerpo del cinturón de asteroides y contiene cerca de un tercio de su masa.', look: 'Los puntos brillantes del cráter Occator son sales. Alrededor verás asteroides reales: en la realidad están separados, por distancias del orden de un millón de kilómetros.' },
]
export const BY_ID: Record<string, BodyData> = Object.fromEntries(BODIES.map(b => [b.id, b]))
