/* ==========================================================================
   Bativert — script principal
   GSAP 3 + ScrollTrigger : chaque scène est une timeline « scrubbée »,
   figée (pin) pendant le défilement.

   Unités de temps : les timelines sont écrites en « secondes de vidéo »
   (les animations d'origine) ; la longueur de défilement d'une scène vaut
   durée × 40 % de la hauteur d'écran.

   Sommaire :
     1. Configuration
     2. Sons
     3. Outils (création d'éléments, compteurs, séquences)
     4. Graphiques des cartes (donut, gaufre, gestes)
     5. Construction des scènes (éléments posés dans les plateaux)
     6. Timelines des scènes
     7. Animations au défilement des cartes
     8. Lancement
   ========================================================================== */
(() => {
  'use strict';

  /* 1. Configuration
     ======================================================================== */
  const CONFIG = {
    imgPath: 'img/',
    soundPath: 'snd/',
    scrollPerSecond: 40,   // % de hauteur d'écran par seconde de timeline
    endHold: 3,            // pause en fin de scène (secondes de timeline)
    scrub: 0.5,
    colors: { ink: '#2F2B3A', light: '#E8DCCB' },
  };

  const SOUNDS = ['pop', 'marteau', 'construction', 'faille', 'tsunami', 'tornade', 'portemonnaie',
    'piece', 'temperature', 'feu', 'plante', 'foret', 'amelioration', 'vent'];

  // sons « d'ambiance » : jouent par-dessus sans couper le son en cours
  const LAYER_SOUNDS = ['vent'];
  // sons importants : jamais sautés à cause d'un son trop proche
  const PRIORITY_SOUNDS = ['piece'];

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  /* 2. Sons
     Les fichiers ne sont chargés qu'au premier clic sur « Son ».
     ======================================================================== */
  const Sound = {
    enabled: false,
    bank: {},
    current: null,      // son en cours (un seul à la fois)
    lastPlay: 0,
    scrollDirection: 1, // les sons ne jouent qu'en descendant
    scrollSpeed: 0,     // px/s, mis à jour par ScrollTrigger

    MASTER: 0.55,       // volume général
    MIN_GAP: 180,       // ms minimum entre deux sons
    MAX_SPEED: 8000,    // au-delà (scroll très rapide), on ne joue rien
    FADE: 0.35,         // fondu de sortie (s)

    init() {
      const btn = $('#sound-toggle');
      btn.addEventListener('click', () => {
        this.enabled = !this.enabled;
        btn.setAttribute('aria-pressed', this.enabled);
        btn.textContent = this.enabled ? 'Son : activé' : 'Son : coupé';
        if (this.enabled && !this.bank.pop) this.load();
        if (!this.enabled) Object.values(this.bank).forEach((a) => a.pause());
      });
    },

    load() {
      SOUNDS.forEach((name) => {
        const audio = new Audio(`${CONFIG.soundPath}${name}.mp3`);
        audio.preload = 'auto';
        this.bank[name] = audio;
      });
      // plusieurs copies du « pop » pour que les pops rapprochés se chevauchent
      this.popPool = Array.from({ length: 6 }, () => {
        const audio = new Audio(`${CONFIG.soundPath}pop.mp3`);
        audio.preload = 'auto';
        return audio;
      });
      this.popIndex = 0;
      this.lastPop = 0;
    },

    /** Petit « pop » (une maison apparaît) : ne coupe pas les autres sons. */
    pop(volume = 0.8) {
      if (!this.enabled || !this.popPool) return;
      const now = performance.now();
      if (now - this.lastPop < 40) return; // évite l'effet mitraillette
      this.lastPop = now;
      const audio = this.popPool[this.popIndex];
      this.popIndex = (this.popIndex + 1) % this.popPool.length;
      audio.currentTime = 0;
      audio.volume = Math.min(1, volume * this.MASTER);
      audio.play().catch(() => {});
    },

    /** Joue un son : coupe en fondu le précédent, ignore les déclenchements trop rapprochés. */
    play(name, volume = 1) {
      const audio = this.bank[name];
      if (!this.enabled || !audio) return;

      const now = performance.now();
      if (now - this.lastPlay < this.MIN_GAP && !PRIORITY_SOUNDS.includes(name)) return;
      this.lastPlay = now;

      if (this.current && this.current !== audio) this.fadeOut(this.current);
      if (window.gsap) gsap.killTweensOf(audio);
      audio.currentTime = 0;
      audio.volume = Math.min(1, volume * this.MASTER);
      audio.play().catch(() => {});
      this.current = audio;
    },

    /** Son d'ambiance joué par-dessus, sans toucher au son en cours. */
    layer(name, volume = 1) {
      const audio = this.bank[name];
      if (!this.enabled || !audio) return;
      if (window.gsap) gsap.killTweensOf(audio);
      audio.currentTime = 0;
      audio.volume = Math.min(1, volume * this.MASTER);
      audio.play().catch(() => {});
    },

    fadeOut(audio) {
      if (!window.gsap) { audio.pause(); return; }
      gsap.to(audio, { volume: 0, duration: this.FADE, ease: 'power1.out', onComplete: () => audio.pause() });
    },

    stopAll() {
      Object.values(this.bank).forEach((audio) => { if (!audio.paused) this.fadeOut(audio); });
      this.current = null;
    },

    /** Callback pour tl.call() : ne joue qu'en descendant, et pas en scroll rapide. */
    cue(name, volume) {
      return () => {
        if (this.scrollDirection > 0 && this.scrollSpeed < this.MAX_SPEED) {
          if (name === 'pop') this.pop(volume);
          else if (LAYER_SOUNDS.includes(name)) this.layer(name, volume);
          else this.play(name, volume);
        }
      };
    },
  };

  /* 3. Outils
     ======================================================================== */

  /** Pose une illustration dans un plateau (positions en % du plateau). */
  function addImage(stage, file, alt, x, y, width) {
    const img = document.createElement('img');
    img.className = 'scene__item';
    img.src = `${CONFIG.imgPath}${file}.png`;
    img.alt = alt;
    Object.assign(img.style, { left: `${x}%`, top: `${y}%`, width: `${width}%` });
    stage.appendChild(img);
    return img;
  }

  /** Ajoute un panneau de données (.data-panel) ou une étiquette (.tag). */
  function addPanel(stage, x, y, html, className = 'data-panel') {
    const el = document.createElement('div');
    el.className = className;
    el.style.left = `${x}%`;
    el.style.top = `${y}%`;
    el.innerHTML = html;
    stage.appendChild(el);
    return el;
  }

  const addTag = (stage, x, y, text = '') => addPanel(stage, x, y, text, 'tag');

  /** Contenu type d'un panneau : grande valeur + texte + source. */
  const panelHTML = (value, text, source = '') =>
    `<b class="data-panel__value">${value}</b>${text}${source ? `<small class="data-panel__source">${source}</small>` : ''}`;

  /** Rangée de pastilles (ex. 4 sur 5). */
  const dotsHTML = (total, active) =>
    `<span class="data-panel__dots">${Array.from({ length: total }, (_, i) =>
      `<i class="data-panel__dot" data-active="${i < active ? 1 : 0}"></i>`).join('')}</span>`;

  /** Mini-histogramme horizontal. rows = [[libellé, valeur], …] */
  const miniBarsHTML = (rows, max, unit = '') =>
    `<span class="mini-bars">${rows.map(([label, value]) =>
      `<span class="mini-bars__row"><span>${label}</span><i class="mini-bars__bar" data-width="${(value / max) * 100}"></i><span>${String(value).replace('.', ',')}${unit}</span></span>`).join('')}</span>`;

  /** Pose x/y en % pour un tween. */
  const at = ([x, y], extra = {}) => ({ left: `${x}%`, top: `${y}%`, ...extra });

  /** Compteur animé dans une timeline. */
  function countUp(tl, el, to, time, duration = 1, format = (v) => Math.round(v).toLocaleString('fr-FR')) {
    const state = { value: 0 };
    tl.set(el, { textContent: format(0) }, 0)
      .to(state, { value: to, duration, ease: 'power2.out', onUpdate: () => { el.textContent = format(state.value); } }, time);
  }

  /** Affiche des éléments l'un après l'autre au même endroit. */
  function sequence(tl, elements, start, step) {
    tl.set(elements, { opacity: 0 }, 0);
    elements.forEach((el, i) => {
      tl.to(el, { opacity: 1, duration: 0.35 }, start + i * step);
      if (i < elements.length - 1) tl.to(el, { opacity: 0, duration: 0.3 }, start + (i + 1) * step - 0.05);
    });
  }

  /** Change le texte d'une étiquette à des moments donnés : [[temps, texte], …] */
  /** Un « pop » par élément qui apparaît : count pops à partir de start, espacés de step. */
  function popEach(tl, count, start, step = 0) {
    for (let i = 0; i < count; i += 1) tl.call(Sound.cue('pop'), null, start + i * step);
  }

  function relabel(tl, el, steps) {
    steps.forEach(([time, text]) => tl.set(el, { textContent: text }, time));
  }

  /* 4. Graphiques des cartes
     ======================================================================== */
  const Charts = {
    init() {
      $$('.chart-waffle').forEach((el) => {
        el.innerHTML = '<i class="chart-waffle__cell"></i>'.repeat(+el.dataset.count);
      });

      $$('.chart-gestures').forEach((el) => {
        el.innerHTML = Array.from({ length: +el.dataset.count }, (_, i) =>
          `<i class="chart-gestures__item">${i + 1}</i>`).join('');
      });

      $$('.chart-donut').forEach((svg) => {
        const percent = +svg.dataset.percent;
        const circumference = 2 * Math.PI * 44;
        svg.dataset.circumference = circumference;
        svg.innerHTML = `
          <circle class="chart-donut__track" cx="60" cy="60" r="44"/>
          <circle class="chart-donut__arc" cx="60" cy="60" r="44" stroke-dasharray="${circumference}" stroke-dashoffset="${circumference}" transform="rotate(-90 60 60)"/>
          <text class="chart-donut__label" x="60" y="67" text-anchor="middle">${percent} %</text>`;
      });
    },

    /** Offset final du donut selon son pourcentage. */
    donutOffset(svg) {
      return svg.dataset.circumference * (1 - svg.dataset.percent / 100);
    },

    /** Sans animation (mouvement réduit ou GSAP absent) : état final direct. */
    showFinalState() {
      $$('.chart-donut').forEach((svg) => { $('.chart-donut__arc', svg).style.strokeDashoffset = this.donutOffset(svg); });
      $$('.chart-bars__fill, .mini-bars__bar').forEach((el) => { el.style.width = `${el.dataset.width}%`; });
    },
  };

  /* 5. Construction des scènes
     Chaque fonction pose les éléments et renvoie les références utiles
     à la timeline correspondante.
     ======================================================================== */
  const Build = {
    /* -- Scène 1 · Se rassembler ------------------------------------------ */
    gather(stage) {
      const HUTS = [[48, 6], [16, 23], [82, 38], [9, 74], [53, 68]];
      const PEOPLE_START = [[58, 16], [74, 29], [49, 59], [24, 71], [30, 30], [66, 62]];

      const huts = HUTS.map((p) => addImage(stage, 'hutte', 'Hutte', ...p, 10));
      const people = PEOPLE_START.map((p, i) => addImage(stage, i % 2 ? 'femme' : 'homme', 'Habitant', ...p, 2.4));

      const datePanel = addPanel(stage, 63, 4,
        '<b class="data-panel__value data-panel__value--date" data-role="date">Vers 7 000 av. J.-C.</b><span data-role="period">premiers villages d\'Europe</span>');
      datePanel.classList.add('data-panel--right');

      const cityPanel = addPanel(stage, 4, 6,
        `${panelHTML('<span data-role="count">4</span> / 5', 'Français vivent aujourd\'hui en ville')}${dotsHTML(5, 4)}<small class="data-panel__source">Source : INSEE</small>`);

      const material = addTag(stage, 40, 78);

      const houses = [
        ['cabane-rondins', 'Cabane en rondins', 38, 37, 16],
        ['maison-pierre', 'Maison en pierre', 38, 35, 16],
        ['colombages', 'Maison à colombages', 37, 33, 18],
        ['maison-moderne', 'Maison moderne', 33, 31, 26],
      ].map((args) => addImage(stage, ...args));

      return { huts, people, datePanel, cityPanel, material, houses };
    },

    /* -- Scène 2 · Les risques -------------------------------------------- */
    risks(stage) {
      const house = addImage(stage, 'maison-moderne', 'Maison', 44, 42, 13);

      stage.insertAdjacentHTML('beforeend', `
        <svg class="cracks" viewBox="0 0 100 69.4" aria-hidden="true">
          <path d="M30 33 L34 40 L29 46 L35 52 L31 60 L34 66"/><path d="M34 40 L39 42"/>
          <path d="M63 36 L58 43 L64 49 L59 56 L62 62"/><path d="M64 49 L70 50"/>
          <path d="M82 40 L86 46 L82 52 L85 57"/><path d="M47 10 L50 16 L45 22 L49 27"/>
          <path d="M14 44 L18 49 L15 55"/>
        </svg>`);
      const cracks = $('.cracks', stage);

      const hazards = {
        quake: addImage(stage, 'seisme', 'Fissure', 10, 21, 24),
        tornado: addImage(stage, 'tornade', 'Tornade', 71, 11, 14),
        wave: addImage(stage, 'vague', 'Tsunami', 10, 65, 20),
        fire: addImage(stage, 'feu', 'Incendie', 65, 71, 25),
      };
      const tags = [
        addTag(stage, 10, 37, 'Séisme'),
        addTag(stage, 72, 40, 'Tempête'),
        addTag(stage, 12, 87, 'Inondation'),
        addTag(stage, 70, 86, 'Incendie'),
      ];
      const floodPanel = addPanel(stage, 62, 62, panelHTML('1 sur 4', 'Français exposé aux inondations', 'Source : Géorisques'));

      return { house, cracks, hazards, tags, floodPanel };
    },

    /* -- Scène 2b · Le coût ------------------------------------------------ */
    cost(stage) {
      const costPanel = addPanel(stage, 4, 6, panelHTML('<span data-role="count">0</span> €',
        'le coût moyen d\'une réparation après un sinistre : le prix d\'une voiture', 'Sources : France Assureurs, CCR'));
      const insurerPanel = addPanel(stage, 70, 6,
        `Dégâts climatiques payés par les assureurs, par an${miniBarsHTML([['1982-89', 1.5], ['2020-24', 5.6]], 6, ' Md€')}<small class="data-panel__source">Source : France Assureurs</small>`, 'data-panel data-panel--insurer');

      const scale = addImage(stage, 'balance', 'Balance', 30, 15.6, 38.5);
      const purse = addImage(stage, 'porte-monnaie', 'Porte-monnaie', 29.5, 36, 9);
      const car = addImage(stage, 'voiture', 'Voiture', 54, -60, 15.7);

      return { costPanel, insurerPanel, scale, purse, car };
    },

    /* -- Scène 3 · La chaleur ---------------------------------------------- */
    heat(stage) {
      const HEAT_DAYS = [['2003', 22], ['2022', 33], ['2025', 27], ['2026', 52]];

      const earth = addImage(stage, 'terre', 'La Terre', -25, 30, 23);
      const thermometer = addImage(stage, 'thermo-digital', 'Thermomètre', 82, 92, 6);
      const houseCut = addImage(stage, 'maison-coupe', 'Maison en coupe', 3, 26, 33);

      stage.insertAdjacentHTML('beforeend', `
        <div class="wall-thermo">
          <img class="wall-thermo__image" src="${CONFIG.imgPath}thermometre.png" alt="Thermomètre mural">
          <i class="wall-thermo__mercury"></i>
        </div>
        <div class="heat-chart">
          <p class="heat-chart__title">Jours de vague de chaleur en France</p>
          <div class="heat-chart__bars">
            ${HEAT_DAYS.map(([year, days]) => `
              <div class="heat-chart__col">
                <b class="heat-chart__value">0</b>
                <i class="heat-chart__bar${days > 40 ? ' heat-chart__bar--record' : ''}"></i>
                <span class="heat-chart__year">${year}</span>
              </div>`).join('')}
          </div>
          <p class="heat-chart__source">Étés records. Source : Météo-France (2026 : analyse AFP, au 18 août)</p>
        </div>`);

      const recordPanel = addPanel(stage, 63, 8, panelHTML('2024',
        'année la plus chaude jamais mesurée sur Terre : plus de +1,5 °C par rapport à l\'ère préindustrielle', 'Source : Copernicus'));

      const tags = [
        'Canicule 2003 : près de 15 000 morts',
        'Risque de décès x 4,8 dans un immeuble ancien non isolé',
        'x 4 quand la chambre est sous les toits',
      ].map((text) => addTag(stage, 4, 80, text));

      return {
        HEAT_DAYS, earth, thermometer, houseCut, recordPanel, tags,
        wall: $('.wall-thermo', stage),
        mercury: $('.wall-thermo__mercury', stage),
        chart: $('.heat-chart', stage),
        bars: $$('.heat-chart__bar', stage),
        values: $$('.heat-chart__value', stage),
      };
    },

    /* -- Scène 4 · Construire pollue -------------------------------------- */
    pollution(stage) {
      const house = addImage(stage, 'maison-moderne', 'Maison', 40, 45, 13);

      const BUSHES = [[30, 33], [56, 36], [34, 60], [53, 60], [5, 25], [72, 28], [15, 72], [78, 55], [45, 78]];
      const BUSHES_UP = [[23, 2], [56, 9], [30, -2], [50, 0], [5, -5], [72, -4], [15, -8], [78, -6], [45, -10]];
      const HOUSES = [[26, 30], [52, 28], [32, 59], [52, 59], [18, 46], [62, 46], [9, 33], [77, 33], [72, 49], [15, 58], [67, 70], [28, 79]];
      const HAUSSMANN = [[40, 27], [25, 22], [55, 25], [30, 45], [47, 48], [62, 44], [20, 60], [38, 66], [56, 64], [70, 62]];
      const TOWERS = [[10, 8], [29, 8], [45, 8], [61, 8], [80, 8], [19, 34], [37, 34], [55, 34], [74, 34], [31, 46], [53, 46], [3, 30], [88, 30], [68, 20]];

      const bushes = BUSHES.map((p) => addImage(stage, 'buisson', 'Buisson', ...p, 12));
      const houses = HOUSES.map((p) => addImage(stage, 'maison-moderne', 'Maison', ...p, 10));
      const haussmann = HAUSSMANN.map((p) => addImage(stage, 'haussmann', 'Immeuble haussmannien', ...p, 13));
      const towers = TOWERS.map((p) => addImage(stage, 'tour', 'Tour', ...p, 8));

      const era = addTag(stage, 4, 90);
      const panels = [
        addPanel(stage, 3, 58, panelHTML('<span data-role="count">0</span> Md t', 'de sable et de gravier extraits chaque année dans le monde', 'Source : PNUE')),
        addPanel(stage, 3, 58, panelHTML('<span data-role="count">0</span> %', 'des émissions mondiales de CO2 viennent du bâtiment', 'Source : PNUE (2022)')),
      ];
      const smog = addImage(stage, 'nuage', 'Nuage de pollution', 28, -40, 44);

      return { house, bushes, BUSHES, BUSHES_UP, houses, haussmann, towers, era, panels, smog };
    },

    /* -- Scène 5 · De la pollution à la forêt ----------------------------- */
    forest(stage) {
      const oldHouse = addImage(stage, 'maison-moderne', 'Maison', 37, 36, 26);

      stage.insertAdjacentHTML('beforeend', '<div class="scene__ground"></div>');
      const ground = $('.scene__ground', stage);

      const bioHouse = addImage(stage, 'maison-enterree-sol', 'Maison bioclimatique', 24, 58.3, 52);
      bioHouse.style.zIndex = 2;

      const trees = [
        ['arbre', 1, 47.6, 15],
        ['sapin', 14, 62.8, 8],
        ['arbre-vert', 41, 38.5, 18], // derrière la colline
        ['arbre', 63, 58.3, 11],
        ['sapin', 74, 65.7, 7],
      ].map(([file, ...pos]) => addImage(stage, file, 'Arbre', ...pos));
      trees.forEach((t) => { t.style.zIndex = 2; });
      trees[2].style.zIndex = 1;

      const windmills = [addWindmill(stage, 12, 38, 18), addWindmill(stage, 66, 38, 18)];

      const label = addTag(stage, 3, 89);
      const building = addImage(stage, 'immeuble-vert', 'Immeuble végétalisé', 82, 47, 15);
      building.style.zIndex = 3;

      const panels = [
        addPanel(stage, 3, 6, panelHTML('19 °C', 'dans les pièces de vie : 1 °C de moins, c\'est 7 % de chauffage en moins', 'Source : ADEME')),
        addPanel(stage, 3, 6, panelHTML('RE2020', 'obligatoire pour le neuf depuis le 1er janvier 2022 : carbone et confort d\'été comptés', 'Source : ministère de la Transition écologique')),
        addPanel(stage, 3, 6, panelHTML('÷ 2', 'l\'artificialisation des sols entre 2021 et 2031, puis zéro artificialisation nette en 2050', 'Source : loi Climat et résilience (2021)')),
      ];

      const sprout = addImage(stage, 'buisson', 'Buisson', 46, 100, 8);

      // feuillage qui recouvre la scène au départ (4 rangées × 5)
      const canopy = [];
      for (let row = 0; row < 4; row += 1) {
        for (let col = 0; col < 5; col += 1) {
          canopy.push(addImage(stage, 'buisson', 'Feuillage', -18 + col * 25 + (row % 2) * 10, -25 + row * 28, 50));
        }
      }

      return { oldHouse, ground, bioHouse, trees, windmills, label, building, panels, sprout, canopy };
    },
  };

  /** Éolienne en deux calques : mât fixe + rotor qui tourne. */
  function addWindmill(stage, x, y, width) {
    const el = document.createElement('div');
    el.className = 'windmill';
    Object.assign(el.style, { left: `${x}%`, top: `${y}%`, width: `${width}%` });
    el.innerHTML = `
      <img class="windmill__part" src="${CONFIG.imgPath}eolienne-mast.png" alt="Éolienne">
      <img class="windmill__part windmill__part--rotor" src="${CONFIG.imgPath}eolienne-rotor.png" alt="">`;
    stage.appendChild(el);
    return el;
  }

  /* 6. Timelines des scènes
     ======================================================================== */

  /** Crée une scène figée dont la timeline suit le défilement. */
  function createScene(stage, build, options = {}) {
    const { scrollPerSecond = CONFIG.scrollPerSecond, endHold = CONFIG.endHold } = options;
    const tl = gsap.timeline({ defaults: { ease: 'power2.inOut' } });
    build(tl);
    tl.to({}, { duration: endHold }); // laisse le temps de lire la dernière info

    ScrollTrigger.create({
      animation: tl,
      trigger: stage.parentElement,
      pin: true,
      // mobile : scène compacte figée au centre ; grand écran : scène plein écran
      start: () => (window.matchMedia('(min-width: 761px)').matches ? 'top top' : 'center center'),
      end: `+=${Math.round(tl.duration() * scrollPerSecond)}%`,
      scrub: CONFIG.scrub,
      onUpdate: (self) => {
        Sound.scrollDirection = self.direction;
        Sound.scrollSpeed = Math.abs(self.getVelocity());
      },
      // on quitte la scène : on coupe ce qui joue encore
      onLeave: () => Sound.stopAll(),
      onLeaveBack: () => Sound.stopAll(),
    });
  }

  const cue = (name, volume) => Sound.cue(name, volume);

  const Timelines = {
    /* -- 1 · Se rassembler (19 s) ----------------------------------------- */
    gather(tl, s) {
      const HUTS_ZOOM = [[46, -4], [6, 0], [89, 29], [1, 85], [58, 83]];
      const PEOPLE_MID = [[52, 26], [66, 36], [46, 52], [32, 58], [36, 34], [58, 50]];
      const PEOPLE_END = [[39, 36], [47, 34], [38, 45], [43, 45], [50, 42], [45, 38]];
      const date = $('[data-role="date"]', s.datePanel);
      const period = $('[data-role="period"]', s.datePanel);

      // Panneau des dates
      tl.set(s.datePanel, { opacity: 0 }, 0)
        .to(s.datePanel, { opacity: 1, duration: 0.4 }, 0.8)
        .fromTo(s.datePanel, { scale: 0.9 }, { scale: 1, duration: 0.3, ease: 'back.out(2)', immediateRender: false }, 3);
      relabel(tl, date, [[3, 'Vers 1 900 av. J.-C.'], [8.3, 'Ier s. av. J.-C.'], [10.8, 'Ier – Ve siècle'], [12.2, 'XIIe – XVIIe siècle'], [13.4, '1945 → aujourd\'hui']]);
      relabel(tl, period, [[3, 'premières villes d\'Europe (Crète)'], [8.3, 'maisons gauloises'], [10.8, 'époque romaine'], [12.2, 'Moyen Âge et après'], [13.4, 'reconstruction et ville moderne']]);

      // Huttes puis habitants qui se regroupent
      tl.set(s.huts, { scaleY: 0, opacity: 1 }, 0)
        .set(s.people, { opacity: 0 }, 0)
        .set(s.houses, { opacity: 0, scale: 0.6 }, 0)
        .to(s.huts.slice(1), { scaleY: 1, duration: 0.8, stagger: 0.12, ease: 'back.out(1.8)' }, 0.1)
        .to(s.huts[0], { scaleY: 1, duration: 0.8, ease: 'back.out(1.8)' }, 1)
        .to(s.people, { opacity: 1, duration: 0.4, stagger: 0.1 }, 2.9);

      s.people.forEach((p, i) => {
        tl.to(p, { ...at(PEOPLE_MID[i]), duration: 1.4, ease: 'sine.inOut' }, 3.3 + i * 0.05)
          .to(p, { ...at(PEOPLE_END[i]), duration: 1.6, ease: 'sine.inOut' }, 4.8);
      });
      s.huts.forEach((h, i) => tl.to(h, { ...at(HUTS_ZOOM[i], { width: '14%' }), duration: 1.1, ease: 'power1.in' }, 5.3));

      tl.to(s.huts, { opacity: 0, duration: 0.5 }, 6.3)
        .to(s.people, { left: '44%', top: '45%', width: '1.6%', duration: 1, ease: 'power2.in' }, 6.5)
        .to(s.people, { opacity: 0, duration: 0.4 }, 7.6);

      // « 4 Français sur 5 en ville »
      countUp(tl, $('[data-role="count"]', s.cityPanel), 4, 6.9, 1);
      tl.set([s.cityPanel, s.material], { opacity: 0 }, 0)
        .to(s.cityPanel, { opacity: 1, duration: 0.5 }, 6.7)
        .to($$('.data-panel__dot[data-active="1"]', s.cityPanel), { backgroundColor: CONFIG.colors.ink, stagger: 0.25, duration: 0.2 }, 6.9)
        .to(s.cityPanel, { opacity: 0, duration: 0.4 }, 8.6);

      // Évolution des maisons et des matériaux
      const [cabin, stone, timber, modern] = s.houses;
      tl.call(cue('marteau'), null, 8.3).to(cabin, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(2)' }, 8.3)
        .call(cue('marteau'), null, 10.8).to(cabin, { opacity: 0, duration: 0.5 }, 10.8).to(stone, { opacity: 1, scale: 1, duration: 0.5 }, 10.8)
        .to(stone, { opacity: 0, duration: 0.5 }, 12.2).to(timber, { opacity: 1, scale: 1, duration: 0.5 }, 12.2)
        .call(cue('construction'), null, 13.4).to(timber, { opacity: 0, duration: 0.8 }, 13.4).to(modern, { opacity: 1, scale: 1, duration: 0.8 }, 13.4)
        .to(s.material, { opacity: 1, duration: 0.3 }, 8.3);
      // un pop par hutte, puis par maison de chaque époque
      popEach(tl, 4, 0.1, 0.12);
      popEach(tl, 1, 1);
      [8.3, 10.8, 12.2, 13.4].forEach((t) => popEach(tl, 1, t));

      relabel(tl, s.material, [[8.3, 'Bois et torchis'], [10.8, 'Pierre et tuile : des murs épais'], [12.2, 'Pans de bois et torchis en ville'], [13.4, 'Béton, brique, isolation']]);
    },

    /* -- 2 · Les risques --------------------------------------------------- */
    risks(tl, s) {
      const { quake, tornado, wave, fire } = s.hazards;
      const all = Object.values(s.hazards);
      const houseAndCracks = [s.house, s.cracks];

      tl.set(s.house, { left: '44%', top: '42%', rotation: 0, opacity: 1 }, 0)
        .set(all, { scale: 0, opacity: 1 }, 0)
        .set(fire, { left: '65%', top: '71%', width: '25%' }, 0)
        .set(tornado, { left: '71%', top: '11%' }, 0)
        .set(wave, { left: '10%', top: '65%', width: '20%' }, 0)
        .set([...s.tags, s.floodPanel], { opacity: 0 }, 0);

      // Apparition des aléas
      tl.call(cue('faille'), null, 2).to(all, { scale: 1, duration: 0.5, stagger: 0.15, ease: 'back.out(1.8)' }, 2)
        .to(s.house, { x: 6, repeat: 9, yoyo: true, duration: 0.05, ease: 'none' }, 2.2).set(s.house, { x: 0 }, 2.8)
        .to(s.tags, { opacity: 1, duration: 0.3, stagger: 0.15 }, 2.3);

      // Le feu, la tornade puis la vague touchent la maison
      tl.call(cue('feu'), null, 3.6).to(fire, { left: '40%', top: '52%', width: '22%', duration: 0.6 }, 3.6)
        .call(cue('tornade'), null, 4.2).to(tornado, { left: '52%', top: '18%', duration: 0.6 }, 4.2)
        .to(s.house, { left: '55%', top: '30%', rotation: -20, duration: 0.6 }, 4.3)
        .call(cue('tsunami'), null, 5).to(wave, { left: '33%', top: '42%', width: '24%', duration: 0.6, ease: 'power3.in' }, 5)
        .to(s.house, { left: '58%', top: '40%', rotation: 25, duration: 0.4 }, 5.4)
        .to(s.floodPanel, { opacity: 1, duration: 0.4 }, 5.2)
        .to([...all, ...s.tags], { opacity: 0, duration: 0.5 }, 5.8)
        .to(s.house, { left: '44%', top: '42%', rotation: 0, duration: 0.5 }, 6.3);

      // La maison se fissure
      const paths = $$('path', s.cracks);
      tl.set(s.cracks, { opacity: 0 }, 0)
        .set(paths, { strokeDasharray: 40, strokeDashoffset: 40 }, 0)
        .set(houseAndCracks, { scale: 1 }, 0)
        .to(houseAndCracks, { scale: 1.9, transformOrigin: '50% 50%', duration: 0.6 }, 6.4)
        .call(cue('faille'), null, 6.9).set(s.cracks, { opacity: 1 }, 6.9)
        .to(paths, { strokeDashoffset: 0, duration: 0.5, stagger: 0.08, ease: 'power1.out' }, 6.9)
        .to(houseAndCracks, { x: 4, repeat: 7, yoyo: true, duration: 0.05, ease: 'none' }, 6.9).set(houseAndCracks, { x: 0 }, 7.4)
        .to(houseAndCracks, { rotation: 3, transformOrigin: '50% 100%', duration: 0.4 }, 7.5);
    },

    /* -- 2b · Le coût ------------------------------------------------------ */
    cost(tl, s) {
      const bars = $$('.mini-bars__bar', s.insurerPanel);

      tl.set([s.scale, s.purse], { opacity: 0 }, 0)
        .set(s.car, { top: '-60%', scale: 1.1 }, 0)
        .call(cue('portemonnaie'), null, 0.4).to([s.scale, s.purse], { opacity: 1, duration: 0.6 }, 0.4)
        .to(s.car, { top: '21%', duration: 0.7, ease: 'power2.in' }, 1.5)
        .to(s.car, { top: '37.6%', scale: 1, duration: 0.6, ease: 'bounce.out' }, 2.2)
        .call(cue('piece'), null, 2.2); // la voiture tombe sur le plateau

      tl.set(s.costPanel, { opacity: 0 }, 0).to(s.costPanel, { opacity: 1, duration: 0.4 }, 1.4);
      countUp(tl, $('[data-role="count"]', s.costPanel), 16000, 1.5, 1.3);

      tl.set(s.insurerPanel, { opacity: 0 }, 0)
        .to(s.insurerPanel, { opacity: 1, duration: 0.4 }, 3.2)
        .to(bars, { width: (i) => `${bars[i].dataset.width}%`, stagger: 0.4, duration: 0.7 }, 3.4);
    },

    /* -- 3 · La chaleur ---------------------------------------------------- */
    heat(tl, s) {
      // La pointe du thermomètre (5,7 % / 99,8 % de l'image) vient dans la bouche
      // de la Terre (48 % / 80 % de l'image). Les hauteurs sont converties en %
      // du plateau grâce aux ratios des images et au 16/9 du plateau.
      const thermoW = 6;
      const thermoH = thermoW * (520 / 131) * (16 / 9);
      const earthW = 23;
      const earthH = earthW * (368 / 373) * (16 / 9);
      const mouthX = 38 + earthW * 0.48;
      const mouthY = 30 + earthH * 0.8;

      tl.set(s.earth, { left: '-25%', rotation: 0, filter: 'brightness(1)', opacity: 1 }, 0)
        .set(s.thermometer, { left: '105%', top: '70%', rotation: 60, scale: 1, opacity: 1, transformOrigin: '5.7% 99.8%' }, 0)
        .set([s.houseCut, s.wall], { top: '105%' }, 0)
        .set(s.mercury, { height: '8%' }, 0)
        .set(s.chart, { opacity: 0 }, 0)
        .set(s.bars, { height: 0 }, 0);

      // La Terre arrive, on prend sa température
      tl.to(s.earth, { left: '38%', rotation: 360, duration: 2, ease: 'power2.out' }, 0.3)
        .call(cue('temperature'), null, 2.6)
        .to(s.thermometer, { left: `${mouthX - thermoW * 0.057}%`, top: `${mouthY - thermoH * 0.998}%`, rotation: 78, duration: 0.9, ease: 'power2.out' }, 2.4)
        .to(s.thermometer, { rotation: 72, duration: 0.25, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 3.4)
        .to(s.earth, { filter: 'brightness(.45) sepia(.6) hue-rotate(-20deg)', duration: 1 }, 3.8)
        .to(s.earth, { opacity: 0, duration: 0.4 }, 5)
        .to(s.thermometer, { left: '40%', top: '-10%', rotation: 90, scale: 1.4, duration: 0.6 }, 5)
        .to(s.thermometer, { left: '-45%', top: '-60%', opacity: 0, duration: 0.8, ease: 'power2.in' }, 6.3);

      tl.set(s.recordPanel, { opacity: 0 }, 0)
        .to(s.recordPanel, { opacity: 1, duration: 0.4 }, 3.3)
        .to(s.recordPanel, { opacity: 0, duration: 0.3 }, 6.2);

      // Dans la maison : le mercure monte avec les jours de chaleur
      tl.to(s.houseCut, { top: '26%', duration: 0.9, ease: 'power2.out' }, 6.4)
        .to(s.wall, { top: '20%', duration: 0.9, ease: 'power2.out' }, 6.6)
        .to(s.chart, { opacity: 1, duration: 0.5 }, 7.2);

      const maxDays = 52;
      s.HEAT_DAYS.forEach(([, days], i) => {
        const t = 7.8 + i * 1.3;
        const counter = { value: 0 };
        tl.to(s.bars[i], { height: `${(days / maxDays) * 82}%`, duration: 1, ease: 'power2.out' }, t)
          .to(counter, { value: days, duration: 1, ease: 'power2.out', onUpdate: () => { s.values[i].textContent = Math.round(counter.value); } }, t)
          .to(s.mercury, { height: `${10 + (days / maxDays) * 52}%`, duration: 1, ease: 'power2.out' }, t);
        if (days > 40) tl.call(cue('feu'), null, t); // un seul son, sur l'été record
      });

      sequence(tl, s.tags, 8, 1.6);
      tl.to({}, { duration: 1 }, 12.8);
    },

    /* -- 4 · Construire pollue (14 s) -------------------------------------- */
    pollution(tl, s) {
      tl.set(s.house, { opacity: 1, scale: 0, left: '40%', top: '45%' }, 0)
        .set(s.bushes, { scale: 0, opacity: 1 }, 0)
        .set(s.houses, { scale: 0, opacity: 1 }, 0)
        .set([...s.haussmann, ...s.towers], { scale: 0, opacity: 0 }, 0)
        .set([s.era, ...s.panels], { opacity: 0 }, 0)
        .set(s.smog, { top: '-40%', opacity: 0 }, 0);

      // Une maison et ses arbres
      tl.call(cue('pop'), null, 0).to(s.house, { scale: 1, duration: 0.4, ease: 'back.out(2)' }, 0)
        .to(s.bushes.slice(0, 4), { scale: 1, duration: 0.4, stagger: 0.08, ease: 'back.out(2)' }, 0.6);
      s.bushes.slice(0, 4).forEach((b, i) => tl.to(b, { ...at(s.BUSHES_UP[i]), duration: 0.8 }, 1.2));

      // Le village puis la ville haussmannienne
      // un pop par maison, immeuble et tour qui apparaît
      popEach(tl, 6, 1.5, 0.06);
      popEach(tl, 1, 2.4);
      popEach(tl, 6, 2.5, 0.06);
      popEach(tl, 9, 3, 0.2);
      popEach(tl, s.towers.length, 5.8, 0.24);

      tl.to(s.houses.slice(0, 6), { scale: 1, duration: 0.4, stagger: 0.06, ease: 'back.out(2)' }, 1.5)
        .call(cue('marteau'), null, 2.4).to(s.house, { opacity: 0, duration: 0.3 }, 2.4)
        .to(s.haussmann[0], { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(1.6)' }, 2.4)
        .to(s.houses.slice(6), { scale: 1, duration: 0.4, stagger: 0.06, ease: 'back.out(2)' }, 2.5)
        .to(s.haussmann.slice(1), { scale: 1, opacity: 1, duration: 0.4, stagger: 0.2, ease: 'back.out(1.6)' }, 3);
      s.bushes.forEach((b, i) => tl.to(b, { ...at(s.BUSHES[i], { scale: 1 }), opacity: 1, duration: 0.7 }, 3.6 + i * 0.08));
      tl.to(s.houses, { scale: 0, opacity: 0, duration: 0.4, stagger: 0.04 }, 5);

      // Les tours de béton remplacent tout
      tl.call(cue('construction'), null, 5.8);
      s.towers.forEach((tower, i) => {
        tl.to(tower, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(1.4)' }, 5.8 + i * 0.24);
        if (i < s.haussmann.length) tl.to(s.haussmann[i], { scale: 0, opacity: 0, duration: 0.3 }, 5.9 + i * 0.24);
      });
      tl.to(s.bushes, { top: '-40%', duration: 1.2, stagger: 0.2, ease: 'power2.in' }, 6.4);

      // Étiquettes d'époque
      tl.to(s.era, { opacity: 1, duration: 0.3 }, 0.6).to(s.era, { opacity: 0, duration: 0.3 }, 9.6);
      relabel(tl, s.era, [[0.6, 'Avant : des maisons et des arbres'], [2.4, 'XIXe siècle : la ville se densifie'], [5.8, '1945-1980 : le béton prend la place']]);

      // Le nuage de pollution et les chiffres
      tl.to(s.smog, { top: '0%', opacity: 0.95, duration: 1.2, ease: 'power2.out' }, 9.4);
      sequence(tl, s.panels, 9.8, 2.4);
      countUp(tl, $('[data-role="count"]', s.panels[0]), 50, 9.9, 1.4);
      countUp(tl, $('[data-role="count"]', s.panels[1]), 37, 12.1, 1.2);
    },

    /* -- 5 · Nuage → forêt ------------------------------------------------- */
    forest(tl, s) {
      const [left, right] = s.windmills;

      tl.set(s.canopy, { y: 0, opacity: 1 }, 0)
        .set(s.oldHouse, { opacity: 1 }, 0)
        .set(s.bioHouse, { scaleX: 0, opacity: 1, transformOrigin: '50% 100%' }, 0)
        .set(s.ground, { scaleY: 0, transformOrigin: '50% 100%' }, 0)
        .set(s.trees, { scale: 0 }, 0)
        .set(left, { left: '-30%', rotation: -360, opacity: 1 }, 0)
        .set(right, { left: '110%', rotation: 360, opacity: 1 }, 0)
        .set(s.sprout, { top: '100%', opacity: 1 }, 0)
        .set(s.building, { scale: 0, opacity: 1 }, 0)
        .set(s.label, { opacity: 0 }, 0);

      // Le feuillage tombe, une pousse traverse
      tl.call(cue('foret'), null, 0)
        .to(s.canopy, { yPercent: 260, duration: 1.6, stagger: { each: 0.04, from: 'end' }, ease: 'power2.in' }, 0)
        .to(s.sprout, { top: '-20%', duration: 0.8, ease: 'power1.in' }, 1.9);

      // La maison bioclimatique remplace la maison classique
      tl.to(s.oldHouse, { opacity: 0, duration: 0.25 }, 2.9)
        .to(s.ground, { scaleY: 1, duration: 0.3 }, 2.9)
        .to(s.bioHouse, { scaleX: 1, duration: 0.4, ease: 'power2.out' }, 3)
        .call(cue('pop'), null, 3)
        .call(cue('plante'), null, 3.4)
        .to(s.trees, { scale: 1, duration: 0.45, stagger: 0.06, ease: 'back.out(1.8)' }, 3.4)
        .call(cue('vent'), null, 1.8) // la canopée s'envole
        .call(cue('vent'), null, 4.1) // les éoliennes arrivent
        .to(left, { left: '12%', rotation: 0, duration: 0.7, ease: 'power2.out' }, 4.1)
        .to(right, { left: '66%', rotation: 0, duration: 0.7, ease: 'power2.out' }, 4.1);

      tl.to(s.label, { opacity: 1, duration: 0.3 }, 3);
      relabel(tl, s.label, [[3, 'Maison bioclimatique : murs épais, terre, soleil'], [3.6, 'Zéro artificialisation nette en 2050'], [4.4, 'Éolien et solaire : produire une énergie propre']]);

      sequence(tl, s.panels, 5, 1.3);
      tl.to(s.building, { scale: 1, duration: 0.6, ease: 'back.out(1.6)' }, 6.6)
        .call(cue('pop'), null, 6.6);
    },
  };

  /* 7. Animations au défilement des cartes
     ======================================================================== */
  function animateCards() {
    const once = (el, fn) => ScrollTrigger.create({ trigger: el, start: 'top 80%', once: true, onEnter: fn });

    $$('.chart-donut').forEach((svg) => once(svg, () =>
      gsap.to($('.chart-donut__arc', svg), { strokeDashoffset: Charts.donutOffset(svg), duration: 1.4, ease: 'power2.out' })));

    $$('.chart-waffle').forEach((el) => once(el, () =>
      gsap.from(el.children, { scale: 0, opacity: 0, stagger: 0.02, duration: 0.3 })));

    $$('.chart-bars').forEach((el) => once(el, () => {
      const fills = $$('.chart-bars__fill', el);
      gsap.to(fills, { width: (i) => `${fills[i].dataset.width}%`, stagger: 0.25, duration: 1, ease: 'power2.out' });
    }));

    $$('.chart-gestures').forEach((el) => once(el, () =>
      
      gsap.from(el.children, { scale: 0, ease: 'back.out(2)', stagger: 0.12 })));

    $$('.stat__value').forEach((el) => once(el, () => gsap.from(el, { y: 40, opacity: 0, duration: 0.7 })));
    $$('.card').forEach((el) => once(el, () => gsap.from(el, { y: 60, opacity: 0, duration: 0.7 })));
  }

  /* 8. Lancement
     ======================================================================== */
  function init() {
    Sound.init();
    Charts.init();

    // Les éléments des scènes sont posés dans tous les cas (état final visible sans animation)
    const scenes = [
      ['#stage-gather', 'gather'],
      ['#stage-risks', 'risks'],
      ['#stage-cost', 'cost'],
      ['#stage-heat', 'heat'],
      ['#stage-pollution', 'pollution'],
      ['#stage-forest', 'forest'],
    ].map(([selector, name]) => ({ name, refs: Build[name]($(selector)), stage: $(selector) }));

    // dernière animation plus courte à faire défiler
    const SCENE_OPTIONS = { forest: { scrollPerSecond: 30, endHold: 1.5 } };

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!window.gsap || !window.ScrollTrigger || reducedMotion) {
      Charts.showFinalState();
      return;
    }

    gsap.registerPlugin(ScrollTrigger);

    // Héro : les maisons poussent
    gsap.from('.hero__house', { scaleY: 0, opacity: 0, duration: 0.8, stagger: 0.18, ease: 'back.out(1.6)', delay: 0.3 });

    // Rotors des éoliennes
    gsap.to('.windmill__part--rotor', { rotation: 360, repeat: -1, duration: 3, ease: 'none' });

    scenes.forEach(({ name, refs, stage }) => createScene(stage, (tl) => Timelines[name](tl, refs), SCENE_OPTIONS[name]));
    animateCards();

    // Recalcul quand polices et images sont chargées (sinon les scènes figées se décalent)
    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener('load', refresh);
    if (document.fonts) document.fonts.ready.then(refresh);

    // Liens d'ancre : défilement doux en JS (le CSS smooth casse les scènes figées)
    $$('a[href^="#"]').forEach((link) => link.addEventListener('click', (event) => {
      const target = $(link.getAttribute('href'));
      if (!target) return;
      event.preventDefault();
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
    }));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
