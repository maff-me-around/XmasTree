// ─────────────────────────────────────────────────────────────
//  Parametri modificabili. Salva e ricarica la pagina per vederli.
// ─────────────────────────────────────────────────────────────

export const CONFIG = {
  // ── Disegno ────────────────────────────────────────────────
  spacing: 9,            // distanza (px) tra i punti della spina dorsale
  smoothing: 0.35,       // "lazy brush" 0..0.9: più alto = linea più morbida ma più lag
  maxPoints: Infinity,   // punti massimi per albero (Infinity = nessun limite di lunghezza)

  // ── Dimensioni albero ─────────────────────────────────────
  // La larghezza cresce con la lunghezza della linea (proporzioni originali)
  // finché resta tra min e max. Oltre il max, il centro si allunga (rimappatura).
  minWidth: 40,
  maxWidth: 220,

  // ── Rimappatura continua (opzione A) ──────────────────────
  // Valori in frazione della parte "chioma" (0 = punta, 1 = inizio tronco).
  // Tra tipEnd→rampIn lo stretch entra in modo morbido, tra rampOut→baseStart esce.
  // Fuori da questo intervallo l'immagine resta quasi alle proporzioni originali.
  stretchProfile: { tipEnd: 0.08, rampIn: 0.32, rampOut: 0.74, baseStart: 0.96 },
  minCompression: 0.35,  // quanto si può comprimere il centro sulle linee corte
  foldSafety: 0.8,       // anti-ripiegamento nelle curve strette (più basso = più prudente)
  normalSmoothing: 0.9,  // smussatura delle normali (riduce le pieghe nelle curve strette)

  // ── Fisica albero (dopo il rilascio) ──────────────────────
  gravity: 2200,         // px/s²
  iterations: 14,        // iterazioni dei vincoli (più = più rigido/stabile)
  stiffness: 0.45,       // elasticità in allungamento: 1 = rigido, basso = gommoso
  angleStiffness: 0,     // rigidità angolare locale (alternativa allo shape matching)
  // Shape matching = quanto l'albero torna alla forma disegnata (effetto gelatina)
  shapeStiffness: 0.25,  // tratti locali: basso = molle, alto = rigido
  shapeCluster: 14,      // punti per tratto: piccolo = più snodato
  shapeGlobal: 0.04,     // memoria della forma intera
  shapeIterations: 3,
  bendStiffness: 0.1,    // vincoli di distanza aggiuntivi
  longBendStiffness: 0.0,  // resistenza ad accartocciarsi
  damping: 0.997,
  dragByWidth: 0.015,    // le parti larghe frenano di più nell'aria → caduta "molle"
  throwFactor: 0.8,      // quanto la velocità del mouse al rilascio lancia l'albero
  trunkGrowTime: 0.25,   // secondi per l'uscita elastica del tronco
  floor: true,           // pavimento in fondo alla pagina
  walls: true,
  floorBounce: 0.25,
  floorFriction: 0.6,
  collisionPadding: 0.75, // quanta larghezza della chioma conta per le collisioni
  hangFromTip: true,     // true = l'albero resta appeso alla punta (tasto G per cambiare)

  // ── Palline ───────────────────────────────────────────────
  ornamentEvery: 55,             // una pallina ogni N px di linea
  ornamentMax: Infinity,         // nessun limite: le palline seguono la lunghezza
  ornamentGap: 1.6,              // distanza minima tra palline (in somme di raggi)
  ornamentRadius: [7, 12],
  stringLength: [6, 20],
  ornamentDamping: 0.994,
  ornamentVRange: [0.14, 0.97],  // dove possono nascere (frazione della chioma)
  ornamentColors: ['#c8202a', '#a8101a', '#e0218a', '#c4126e'],  // rosse e fucsia
  ornamentSpec: [70, 0.9],          // riflesso: esponente (nitidezza), intensità
  stringColor: [0.86, 0.88, 0.92],  // filo argentato
  stringWidth: 1.2,
  capSize: 0.3,                     // cappuccio dorato (0 = nessuno)
  capColor: [0.85, 0.68, 0.32],

  // ── Lucine ────────────────────────────────────────────────
  lightsEvery: 70,       // un filo ogni N px di linea
  lightsMax: Infinity,   // nessun limite: i fili seguono la lunghezza
  lightsVRange: [0.16, 0.88], // dove stanno (frazione della chioma): dopo la stella, prima del tronco
  lightsDrop: 0.9,       // quanto scende il filo da un bordo all'altro (× mezza larghezza)
  lightsEdge: 0.85,      // ancoraggio sul bordo (frazione della mezza larghezza)
  lightsSlack: 1.04,     // lunghezza del filo rispetto alla corda: più alto = pende di più
  lightsCling: 0.06,     // quanto il filo resta aderente alla chioma (0 = pende libero)
  lightsSlide: 8,        // velocità con cui i fili si ridistribuiscono mentre disegni
  lightsIterations: 10,
  lightsGravity: 0.7,
  lightsDamping: 0.985,
  lightsSpacing: 32,     // px tra una lampadina e l'altra
  lightsBulb: 7,         // raggio della lampadina
  lightsGlow: 30,        // raggio dell'alone
  lightsGlowStrength: 1,
  lightsTwinkle: 0.75,   // 0 = luce fissa, 1 = si spengono quasi del tutto tra un lampo e l'altro
  // palette dei regali: rosso, arancio, senape, lime, azzurro, rosa, lilla
  lightsColors: ['#fb2b01', '#f87e3a', '#f1ae2c', '#bcd861', '#98c6f4', '#fab2d2', '#e4a6f0'],
  lightsColorRate: 2.5,  // cambi di colore al secondo per lampadina (0 = colore fisso)
  lightsTwinkleSpeed: [3, 9], // velocità dello sfarfallio (min, max)
  lightsWireColor: [0.12, 0.16, 0.12],
  lightsWireWidth: 1.1,

  // ── Stella (disegnata dal codice sulla punta) ─────────────
  starSize: 0.42,        // lato della stella, in frazione della larghezza dell'albero (0 = niente stella)
  starOverlap: 0.3,      // quanto la stella si sovrappone alla punta
  starColors: [          // [alto, basso]: ogni albero ne prende una a caso
    ['#ffe27a', '#f0b12a'],   // gialla
    ['#ffffff', '#e8e2d6'],   // bianca
  ],
  starSizeJitter: 0.12,  // ± variazione di grandezza tra una stella e l'altra
  starTilt: 0.2,         // ± inclinazione casuale (radianti)

  // ── Vita e riavvolgimento ─────────────────────────────────
  lifeTime: 10,          // secondi dopo il rilascio prima di riavvolgersi (0 = mai)
  retractSpeed: 2600,    // px/s: l'albero si richiude dal tronco verso la punta
  retractMin: 0.35,      // durata minima / massima (s)
  retractMax: 0.9,
  starPopTime: 0.22,     // "pop" finale della stella, che scala dal suo centro

  // ── Gestione scena ────────────────────────────────────────
  maxTrees: 20,          // oltre questo numero i più vecchi svaniscono
  fadeTime: 0.8,
  pixelRatioMax: 2,

  // ── Immagini degli alberi ─────────────────────────────────
  // Lascia vuoto per usare gli alberi generati in codice.
  // Per usare le vostre illustrazioni vedi README.md, es.:
  // treeImages: [
  //   { src: 'assets/trees/albero-01.png', trunkStart: 0.86 },
  //   { src: 'assets/trees/albero-02.png', normal: 'assets/trees/albero-02-normal.png', trunkStart: 0.88 },
  // ],
  treeImages: [
    { src: 'assets/trees/albero-foto.png', trunkStart: 0.8528 },
  ],
  // usate solo se treeImages è vuoto: alberi in plastilina generati in codice
  proceduralVariants: 6,
};

// dimensioni della finestra, aggiornate da main.js
export const bounds = { w: 800, h: 600 };

export const STEP = 1 / 120; // passo fisso della simulazione
