// ─────────────────────────────────────────────────────────────
//  Parametri modificabili. Salva e ricarica la pagina per vederli.
// ─────────────────────────────────────────────────────────────

export const CONFIG = {
  // ── Disegno ────────────────────────────────────────────────
  spacing: 9,            // distanza (px) tra i punti della spina dorsale
  smoothing: 0.35,       // "lazy brush" 0..0.9: più alto = linea più morbida ma più lag
  maxPoints: 100000,     // nessun limite pratico alla lunghezza

  // ── Dimensioni albero ─────────────────────────────────────
  // La larghezza cresce con la lunghezza della linea (proporzioni originali)
  // finché resta tra min e max. Oltre il max, il centro si allunga (rimappatura).
  minWidth: 34,
  maxWidth: 170,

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
  ornamentEvery: 60,             // una pallina ogni N px di linea
  ornamentMax: 100000,
  ornamentRadius: [6, 10],
  stringLength: [0, 0],          // 0 = pallina attaccata direttamente al ramo (niente filo)
  ornamentDamping: 0.994,
  ornamentVRange: [0.14, 0.97],  // dove possono nascere (frazione della chioma)
  // palette (dalla vostra illustrazione dei regali): palline, lucine e stelle
  palette: ['#fb2b01', '#f87e3a', '#f1ae2c', '#bcd861', '#98c6f4', '#fab2d2', '#e4a6f0'],
  ornamentColors: null,          // null = usa la palette
  ornamentSpec: [70, 0.9],          // riflesso: esponente (nitidezza), intensità
  stringColor: [0.95, 0.8, 0.45],
  stringWidth: 1.2,
  capSize: 0.3,                     // cappuccio dorato (0 = nessuno)
  capColor: [0.85, 0.68, 0.32],

  // ── Stella (disegnata dal codice se l'immagine non ne ha una) ──
  starSize: 0.42,        // lato della stella, in frazione della larghezza dell'albero (0 = niente stella)
  starOverlap: 0.3,      // quanto la stella si sovrappone alla punta
  starColors: null,      // null = usa la palette (ogni stella un colore e una forma un po' diversi)
  starVariants: 8,       // quante stelle diverse generare
  starSizeJitter: 0.15,  // ± variazione di grandezza
  starTilt: 0.25,        // ± rotazione casuale (radianti)

  // ── Lucine ─────────────────────────────────────────────────
  lights: {
    enabled: true,
    strandEvery: 48,       // un filo ogni N px di albero (nascono mentre disegni)
    tilt: 0.12,            // inclinazione dei fili
    sag: 0.035,            // quanto "pendono" i fili
    spacing: 0.06,         // distanza tra le lampadine lungo il filo
    size: 4.6,             // raggio della lampadina (px, albero largo 170 px)
    glow: 20,              // raggio del bagliore
    glowStrength: 0.5,
    twinkleSpeed: 3,
    wireColor: [0.12, 0.16, 0.13],
    wireWidth: 1.3,
    colors: null,          // null = usa la palette
  },

  // ── Vita e riavvolgimento ─────────────────────────────────
  lifeTime: 10,          // secondi dopo il rilascio prima di riavvolgersi (0 = mai)
  retractSpeed: 2600,    // px/s del riavvolgimento lungo il tracciato
  retractMin: 0.35,      // durata minima / massima (s)
  retractMax: 0.9,
  starPopTime: 0.22,     // "pop" finale della stella

  // ── Gestione scena ────────────────────────────────────────
  maxTrees: 20,          // oltre questo numero i più vecchi svaniscono
  fadeTime: 0.8,
  pixelRatioMax: 2,

  // ── Immagini degli alberi ─────────────────────────────────
  // Lascia vuoto per usare gli alberi generati in codice.
  // starEnd (facoltativo): fin dove arriva la stella in cima, come frazione dell'altezza.
  //   La stella resta rigida (mai stirata). Di default viene rilevata in automatico:
  //   il valore trovato è scritto nella console del browser. 0 = nessuna stella rigida.
  // Per usare le vostre illustrazioni vedi README.md, es.:
  // treeImages: [
  //   { src: 'assets/trees/albero-01.png', trunkStart: 0.86 },
  //   { src: 'assets/trees/albero-02.png', normal: 'assets/trees/albero-02-normal.png', trunkStart: 0.88 },
  // ],
  treeImages: [
    { src: 'assets/trees/albero-foto.png', trunkStart: 0.8528, starEnd: 0 },
  ],
  // usate solo se treeImages è vuoto: alberi in plastilina generati in codice
  proceduralVariants: 6,
};

// dimensioni della finestra, aggiornate da main.js
export const bounds = { w: 800, h: 600 };

export const STEP = 1 / 120; // passo fisso della simulazione
