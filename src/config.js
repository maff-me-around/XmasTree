// ─────────────────────────────────────────────────────────────
//  Parametri modificabili. Salva e ricarica la pagina per vederli.
// ─────────────────────────────────────────────────────────────

export const CONFIG = {
  // ── Disegno ────────────────────────────────────────────────
  spacing: 9,            // distanza (px) tra i punti della spina dorsale
  smoothing: 0.35,       // "lazy brush" 0..0.9: più alto = linea più morbida ma più lag
  maxPoints: 600,        // punti massimi per albero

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
  hangFromTip: false,    // true = l'albero resta appeso alla punta (tasto G)

  // ── Palline ───────────────────────────────────────────────
  ornamentEvery: 60,             // una pallina ogni N px di linea
  ornamentMax: 40,
  ornamentRadius: [7, 12],
  stringLength: [6, 20],
  ornamentDamping: 0.994,
  ornamentVRange: [0.14, 0.97],  // dove possono nascere (frazione della chioma)
  ornamentColors: ['#b3121c', '#d8a640', '#8c0d16', '#e9cf8c', '#c8202a', '#b8862b'],
  ornamentSpec: [70, 0.9],          // riflesso: esponente (nitidezza), intensità
  stringColor: [0.95, 0.8, 0.45],
  stringWidth: 1.2,
  capSize: 0.3,                     // cappuccio dorato (0 = nessuno)
  capColor: [0.85, 0.68, 0.32],

  // ── Vita e riavvolgimento ─────────────────────────────────
  lifeTime: 10,          // secondi dopo il rilascio prima di riavvolgersi (0 = mai)
  retractSpeed: 1100,    // px/s del riavvolgimento lungo il tracciato
  retractMin: 0.6,       // durata minima / massima (s)
  retractMax: 2.2,
  starPopTime: 0.35,     // "pop" finale della stella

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
    { src: 'assets/trees/albero-foto.png', trunkStart: 0.9004 },
  ],
  // usate solo se treeImages è vuoto: alberi in plastilina generati in codice
  proceduralVariants: 6,
};

// dimensioni della finestra, aggiornate da main.js
export const bounds = { w: 800, h: 600 };

export const STEP = 1 / 120; // passo fisso della simulazione
