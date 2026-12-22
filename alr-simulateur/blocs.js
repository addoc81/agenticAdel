/* Les 13 blocs : anatomie 3D (mm) + fiche pédagogique.
   E = tube elliptique : f(y) -> [centre x, centre z, rayon x, rayon z, rotation, courbure]
   C = couche entre deux surfaces ; S = surface (fascia, os, plèvre).
   plan:true = plan de diffusion ; aide = structure de repérage importante.
   aiguille = { cote: -1 gauche / 1 droite, pointes: [[x,z,mL], ...] } trajet conseillé. */
// Légère ondulation commune à tous les tissus : l'anatomie n'est jamais rectiligne.
const onde = (x, y) => 0.55 * Math.sin(x * 0.12 + y * 0.05 + 0.6) + 0.25 * Math.sin(x * 0.29 - y * 0.04) - 0.31;
const E = (id, n, t, f, o) => ({ id, n, t, ...o, f: y => { const e = f(y); if (e) e[1] += onde(e[0], y); return e; } });
const C = (id, n, t, top, bot, o) => ({ id, n, t, ...o, top: (x, y) => top(x, y) + onde(x, y), bot: (x, y) => bot(x, y) + onde(x, y) });
const S = (id, n, t, surf, o) => ({ id, n, t, ...o, surf: (x, y) => surf(x, y) + onde(x, y) });
const entre = (x, a, b, v) => x >= a && x <= b ? v : NaN;

const BLOCS = [
{
  id: 'interscalenique', nom: 'Bloc interscalénique', groupe: 'Membre supérieur', region: 'cou', pos: [215, 160, 0],
  axes: [['latéral', 'médial'], ['crânial', 'caudal']], prof: 35, graisse: 4, planA: true,
  formes: [
    S('c7', 'Processus transverse', 'os', (x, y) => y < 14 ? entre(x, -13, 9, 29.5 + 0.03 * (x + 2) ** 2 + Math.max(0, y) * 0.2) : NaN),
    E('msm', 'Scalène moyen', 'muscle', y => [-12, 19, 8, 9]),
    E('asm', 'Scalène antérieur', 'muscle', y => [8.8, 18.5, 5.8, 7.5]),
    E('scm', 'Sterno-cléido-mastoïdien', 'muscle', y => [12 + 0.15 * y, 6.8, 20, 3.4, 0, 0.006]),
    E('vj', 'Veine jugulaire interne', 'veine', y => [24, 13, 6, 3.8]),
    E('ca', 'Carotide', 'artere', y => [28, 20, 3.4, 3.4]),
    E('vert', 'Artère vertébrale', 'artere', y => [15.5, 28, 1.8, 1.8]),
    E('phr', 'Nerf phrénique', 'nerf', y => [6.5 + 0.28 * y, 11.4, 0.8, 0.55]),
    E('dsc', 'Nerf dorsal de la scapula', 'nerf', y => [-10, 21, 0.8, 0.7]),
    E('c5r', 'Racine C5', 'racine', y => [-0.2 - 0.03 * y, 13, 1.7, 1.7]),
    E('c6r', 'Racine C6', 'racine', y => [-0.3, 17.6, 2, 2]),
    E('c7r', 'Racine C7', 'racine', y => [-0.1, 23, 2.1, 2.1]),
  ],
  cibles: [{ id: 'c5r' }, { id: 'c6r' }], ml: 15, aiguille: { cote: -1, pointes: [[-3.1, 16.2, 15]] },
  vu: ['c5r', 'c6r', 'asm', 'msm'],
  fiche: {
    resume: "Le bloc de l'épaule : C5 et C6 entre les scalènes antérieur et moyen.",
    indications: ["Chirurgie de l'épaule et de la coiffe", "Clavicule (associé au plexus cervical superficiel)", "Tiers proximal de l'humérus"],
    territoire: "Épaule et face latérale du bras (C5-C7). L'ulnaire (C8-T1) est le plus souvent épargné : bloc inadapté à la main.",
    sonde: 'Linéaire haute fréquence, transversale', profondeur: '1 à 3 cm', aig: '50 mm, dans le plan, de latéral à médial',
    position: "Décubitus dorsal ou demi-assis, tête tournée du côté opposé.",
    etapes: ["Partez de la fosse supraclaviculaire : l'artère subclavière et la grappe du plexus.", "Remontez vers le crâne en gardant les nerfs au centre.", "Les racines s'alignent entre les scalènes : l'image du « feu tricolore » (C5, C6, C7 ; en pratique, souvent C5 et un C6 dédoublé).", "Contrôlez le Doppler : une petite artère peut mimer une racine.", "Ponctionnez à travers le scalène moyen, pointe entre le muscle et les racines C5-C6."],
    volume: '10 mL en analgésie, 15 à 20 mL en anesthésie. De plus faibles volumes (5 à 10 mL) réduisent la paralysie phrénique.',
    complications: ["Paralysie phrénique homolatérale : quasi constante aux volumes usuels", "Syndrome de Claude Bernard-Horner, dysphonie (récurrent)", "Injection vasculaire (artère vertébrale) : convulsion immédiate", "Diffusion péridurale ou intrathécale, pneumothorax"],
    ci: "Insuffisance respiratoire sévère, paralysie phrénique ou récurrentielle controlatérale.",
    pieges: ["Racines hypoéchogènes ici, alors que les nerfs distaux sont hyperéchogènes.", "Le nerf dorsal de la scapula et le thoracique long passent dans le scalène moyen, sur votre trajet.", "Alternative d'épargne phrénique : bloc du tronc supérieur, ou suprascapulaire + axillaire (circonflexe)."],
    retenir: "Épaule = interscalénique. Phrénique touché = prudence chez l'insuffisant respiratoire. L'ulnaire est épargné."
  }
},
{
  id: 'supraclaviculaire', nom: 'Bloc supraclaviculaire', groupe: 'Membre supérieur', region: 'cou', pos: [190, 204, 0],
  axes: [['latéral', 'médial'], ['crânio-postérieur', 'caudo-antérieur']], prof: 35, graisse: 4,
  formes: [
    S('plv', 'Plèvre', 'plevre', (x, y) => 26.5 + 0.012 * (x - 3 - 0.3 * y) ** 2 - 0.05 * y),
    S('cote1', 'Première côte', 'os', (x, y) => entre(x - 0.35 * y, -8, 13, 23 + 0.012 * (x - 3) ** 2)),
    E('msm', 'Scalène moyen', 'muscle', y => [-17, 16.5, 8, 7]),
    E('asm', 'Scalène antérieur', 'muscle', y => [12.5, 14, 4.2, 6]),
    E('omo', 'Omo-hyoïdien', 'muscle', y => [5, 6.4, 11, 1.6]),
    E('vsc', 'Veine subclavière', 'veine', y => [21, 17, 4.5, 4]),
    E('asc', 'Artère subclavière', 'artere', y => [4, 17.6, 4, 4]),
    E('atc', 'Artère cervicale transverse', 'artere', y => [-9.5, 9.8, 1, 1]),
    E('div', 'Division du plexus', 'racine', y => [-6.8, 13, 1.4, 1.3]),
    E('ts', 'Tronc supérieur', 'racine', y => [-3.6, 11, 1.8, 1.7]),
    E('tm', 'Tronc moyen', 'racine', y => [-3, 14.8, 1.7, 1.7]),
    E('ti', 'Tronc inférieur', 'racine', y => [-2.7, 18.9, 1.7, 1.6]),
  ],
  cibles: [{ id: 'ts' }, { id: 'tm' }, { id: 'ti' }], ml: 20, aiguille: { cote: -1, pointes: [[-5.4, 18.6, 20]] },
  vu: ['asc', 'cote1', 'plv', 'ts', 'ti'],
  fiche: {
    resume: "La « rachianesthésie du membre supérieur » : le plexus regroupé contre l'artère subclavière.",
    indications: ["Chirurgie du bras, du coude, de l'avant-bras et de la main"],
    territoire: "Tout le membre supérieur sous l'épaule. Risque d'échec sur l'ulnaire si le tronc inférieur n'est pas imprégné.",
    sonde: 'Linéaire haute fréquence, dans la fosse supraclaviculaire, orientée vers le thorax', profondeur: '1 à 3 cm', aig: '50 mm, dans le plan, de latéral à médial',
    position: "Demi-assis, tête tournée du côté opposé, épaule abaissée.",
    etapes: ["Posez la sonde parallèle à la clavicule, juste en arrière d'elle.", "Trouvez l'artère subclavière : ronde, pulsatile, posée sur la première côte.", "Distinguez la côte (ombre noire) de la plèvre (brillante, qui glisse).", "Repérez la « grappe de raisin » latérale et superficielle à l'artère.", "Gardez toujours la pointe visible ; visez l'angle artère-côte (« corner pocket ») puis complétez plus haut."],
    volume: '20 à 25 mL, en une ou deux injections.',
    complications: ["Pneumothorax : la complication à craindre", "Paralysie phrénique (environ la moitié des cas ou plus selon le volume)", "Ponction de l'artère subclavière", "Claude Bernard-Horner"],
    ci: "Insuffisance respiratoire sévère, pneumothorax ou pneumonectomie controlatérale. Zone peu compressible : prudence si trouble de l'hémostase.",
    pieges: ["L'artère cervicale transverse ou la dorsale de la scapula traverse souvent le plexus : Doppler avant de piquer.", "Placez-vous là où la première côte, et non la plèvre, est sous l'artère : elle sert de rempart.", "Pointe non vue = on n'avance pas."],
    retenir: "Artère sur la côte, grappe en latéral, plèvre à côté. Jamais d'avancée à l'aveugle."
  }
},
{
  id: 'infraclaviculaire', nom: 'Bloc infraclaviculaire', groupe: 'Membre supérieur', region: 'cou', pos: [106, 262, 90],
  axes: [['crânial', 'caudal'], ['médial', 'latéral']], prof: 55, graisse: 6,
  formes: [
    S('plv', 'Plèvre', 'plevre', (x, y) => 51.5 + 0.35 * y - 0.08 * x),
    E('cote', 'Côte', 'os', y => y < 6 ? [15, 51 + 0.35 * y, 7, 4] : null),
    C('gp', 'Grand pectoral', 'muscle', (x, y) => 6.5, (x, y) => 16.5),
    C('pp', 'Petit pectoral', 'muscle', (x, y) => 17.6, (x, y) => 26),
    E('clav', 'Clavicule', 'os', y => [-27, 13, 6, 6]),
    E('va', 'Veine axillaire', 'veine', y => [10.5, 37.5, 4.8, 4]),
    E('aa', 'Artère axillaire', 'artere', y => [0, 36.5, 3.6, 3.6]),
    E('fl', 'Faisceau latéral', 'nerf', y => [-6.5, 34.8, 2.4, 1.9]),
    E('fm', 'Faisceau médial', 'nerf', y => [4.9, 41.4, 1.8, 1.4]),
    E('fp', 'Faisceau postérieur', 'nerf', y => [-2.6, 42.6, 2.4, 1.8]),
  ],
  cibles: [{ id: 'fl' }, { id: 'fp' }, { id: 'fm' }], ml: 25, aiguille: { cote: -1, pointes: [[-8.8, 40, 25]] },
  vu: ['aa', 'va', 'fl', 'fp', 'pp'],
  fiche: {
    resume: "Les trois faisceaux autour de l'artère axillaire, sous les pectoraux.",
    indications: ["Chirurgie du coude, de l'avant-bras et de la main", "Très bon site de cathéter (stable sous les pectoraux)", "Patient ne pouvant pas mobiliser le bras (abduction utile, non indispensable)"],
    territoire: "Membre supérieur sous le tiers moyen du bras. L'intercostobrachial (T2) n'est pas couvert.",
    sonde: 'Linéaire, parasagittale, sous la clavicule, en dedans de la coracoïde', profondeur: '3 à 5 cm', aig: '80 à 100 mm, dans le plan, de crânial à caudal',
    position: "Décubitus dorsal ; l'abduction du bras à 90° rapproche le plexus de la peau.",
    etapes: ["Identifiez grand puis petit pectoral, deux bandes musculaires superposées.", "Sous le petit pectoral, trouvez l'artère ; la veine, compressible, est caudale.", "Les faisceaux sont à 9 h (latéral), 6-7 h (postérieur) et 3-4 h (médial) sur cette vue.", "Glissez en latéral si la plèvre apparaît sous l'artère.", "Amenez la pointe en arrière de l'artère, à 6-7 h : la diffusion en U couvre les trois faisceaux."],
    volume: '20 à 30 mL.',
    complications: ["Ponction vasculaire (artère ou veine axillaire, céphalique)", "Pneumothorax si l'abord est trop médial", "Paralysie phrénique plus rare qu'en supraclaviculaire"],
    ci: "Bloc profond, difficilement compressible : trouble de l'hémostase. Pacemaker ou cathéter homolatéral à discuter.",
    pieges: ["Angle raide : l'aiguille se voit mal. Rapprochez-vous de la clavicule et basculez le manche.", "Relâchez la pression : une veine écrasée devient invisible, et donc ponctionnable."],
    retenir: "Une seule injection postérieure à l'artère = image en U = succès."
  }
},
{
  id: 'axillaire', nom: 'Bloc axillaire', groupe: 'Membre supérieur', region: 'aisselle', pos: [212, 208, 90],
  axes: [['antérieur (biceps)', 'postérieur (triceps)'], ['proximal', 'distal']], prof: 30, graisse: 3, planA: true,
  formes: [
    E('hum', 'Humérus', 'os', y => [-9, 31, 8, 6]),
    E('tri', 'Triceps', 'muscle', y => [11, 25, 14, 5]),
    S('tc', 'Tendon conjoint', 'fascia', (x, y) => entre(x, -2, 17, 19.2 + 0.01 * (x - 5) ** 2), { e: 0.7 }),
    E('bic', 'Biceps', 'muscle', y => [-15, 6.9, 11, 3.6]),
    E('cb', 'Coraco-brachial', 'muscle', y => [-12.5, 17.2, 8.6, 4.2]),
    E('v1', 'Veine axillaire', 'veine', y => [10, 8.6, 3, 2.3]),
    E('v2', 'Veine axillaire (2)', 'veine', y => [7.5, 14.6, 2.4, 1.8]),
    E('aa', 'Artère axillaire', 'artere', y => [0, 11.2, 2.9, 2.9]),
    E('mc', 'Nerf musculo-cutané', 'nerf', y => [-12.5 - 0.15 * y, 11.8, 2.1, 0.95]),
    E('med', 'Nerf médian', 'nerf', y => [-3.6, 7.4, 1.8, 1.4]),
    E('uln', 'Nerf ulnaire', 'nerf', y => [4.5, 7.9, 1.7, 1.4]),
    E('rad', 'Nerf radial', 'nerf', y => [1.8, 16.2, 2, 1.4]),
  ],
  cibles: [{ id: 'med' }, { id: 'uln' }, { id: 'rad' }, { id: 'mc' }], ml: 20, aiguille: { cote: -1, pointes: [[-16, 11.7, 5], [-3.2, 14.4, 15]] },
  vu: ['aa', 'med', 'uln', 'rad', 'mc', 'tc'],
  fiche: {
    resume: "Quatre nerfs autour de l'artère, à distance de la plèvre et du phrénique.",
    indications: ["Chirurgie du coude, de l'avant-bras et de la main", "Fistule artério-veineuse", "Patient insuffisant respiratoire : pas de risque phrénique ni pleural"],
    territoire: "Avant-bras et main. Ne couvre ni l'épaule ni le bras proximal ; compléter l'intercostobrachial (T2) selon la chirurgie.",
    sonde: 'Linéaire haute fréquence, transversale au bras, au creux axillaire', profondeur: '0,5 à 2 cm', aig: '50 mm, dans le plan, de latéral à médial',
    position: "Bras en abduction à 90°, coude fléchi.",
    etapes: ["Trouvez l'artère axillaire ; relâchez la pression pour voir les veines réapparaître.", "Médian à 9-12 h, ulnaire à 2 h, radial à 5 h devant le tendon conjoint.", "Le musculo-cutané est à part : fuseau brillant entre biceps et coraco-brachial.", "Suivez chaque nerf en distal pour confirmer son identité.", "Injection périartérielle postérieure et superficielle, puis injection dédiée au musculo-cutané."],
    volume: '15 à 25 mL au total, dont 3 à 5 mL pour le musculo-cutané.',
    complications: ["Ponction vasculaire et injection intravasculaire (plusieurs veines)", "Hématome (site compressible)", "Lésion nerveuse"],
    ci: "Infection ou adénopathies axillaires, impossibilité d'abduction du bras.",
    pieges: ["Oublier le musculo-cutané : douleur au bord latéral de l'avant-bras, garrot mal toléré.", "Le renforcement postérieur à l'artère imite le nerf radial : vérifiez en balayant."],
    retenir: "4 nerfs, au moins 2 injections : autour de l'artère + musculo-cutané."
  }
},
{
  id: 'femoral', nom: 'Bloc fémoral', groupe: 'Membre inférieur', region: 'hanche', pos: [212, 226, 0],
  axes: [['latéral', 'médial'], ['proximal', 'distal']], prof: 40, graisse: 9, planA: true, barriere: 'fi',
  formes: [
    E('ip', 'Muscle ilio-psoas', 'muscle', y => [-7, 32.5, 17, 9]),
    S('fl', 'Fascia lata', 'fascia', (x, y) => 11.5),
    S('fi', 'Fascia iliaca', 'fascia', (x, y) => x < 4 ? 17.8 + 0.004 * (x - 4) ** 2 : x < 15 ? 17.8 + (x - 4) * 0.9 : NaN, { e: 0.6 }),
    E('vf', 'Veine fémorale', 'veine', y => [21.5, 22.5, 5.2, 4.4]),
    E('afp', 'Artère fémorale profonde', 'artere', y => y > 13 ? [6.5 - 0.1 * (y - 13), 25 + 0.12 * (y - 13), 2.6, 2.6] : null),
    E('af', 'Artère fémorale', 'artere', y => [11.4, 18.6, y > 13 ? 3.4 : 4.3, y > 13 ? 3.4 : 4.3]),
    E('nf', 'Nerf fémoral', 'nerf', y => y > 18 ? [-2, 21.6, 3, 1.4] : [-1, 21.4, 5, 2]),
  ],
  cibles: [{ id: 'nf' }], ml: 15, aiguille: { cote: -1, pointes: [[-7.6, 21, 15]] },
  vu: ['nf', 'af', 'vf', 'fi', 'ip'],
  fiche: {
    resume: "Le nerf fémoral, en dehors de l'artère et sous le fascia iliaca.",
    indications: ["Analgésie de fracture du fémur", "Chirurgie du genou et de la face antérieure de cuisse", "Rupture quadricipitale, avec sciatique pour la jambe"],
    territoire: "Face antérieure de cuisse, genou antérieur, face médiale de jambe (saphène).",
    sonde: 'Linéaire, transversale, au pli inguinal', profondeur: '2 à 4 cm', aig: '50 à 80 mm, dans le plan, de latéral à médial',
    position: "Décubitus dorsal, membre en légère rotation latérale.",
    etapes: ["Repérez l'artère fémorale au pli inguinal ; la veine, compressible, est médiale.", "Si vous voyez deux artères, vous êtes trop distal : remontez avant la bifurcation.", "Suivez le fascia iliaca, ligne brillante qui passe devant le nerf et sous l'artère.", "Le nerf est un triangle brillant aplati, posé sur le psoas ; basculez la sonde pour le révéler.", "Traversez le fascia iliaca en dehors du nerf et injectez : le liquide doit soulever ou entourer le nerf."],
    volume: '10 à 20 mL.',
    complications: ["Déficit du quadriceps : risque de chute", "Ponction artérielle, hématome", "Lésion nerveuse"],
    ci: "Pontage fémoral (relative), infection inguinale.",
    pieges: ["Un ganglion inguinal ressemble au nerf : il disparaît quand on balaie.", "Liquide au-dessus du fascia iliaca = échec assuré."],
    retenir: "De latéral à médial : Nerf, Artère, Veine. Et le nerf est SOUS le fascia iliaca."
  }
},
{
  id: 'iliofascial', nom: 'Bloc ilio-fascial supra-inguinal', groupe: 'Membre inférieur', region: 'hanche', pos: [140, 146, 78],
  axes: [['crânial', 'caudal'], ['médial', 'latéral']], prof: 45, graisse: 7,
  formes: [
    S('il', 'Os iliaque', 'os', (x, y) => 37 + 0.004 * (x - 5) ** 2 - Math.max(0, y - 6) * 1.1),
    C('ilq', 'Muscle iliaque', 'muscle', (x, y) => 21.8 + 0.004 * x * x, (x, y) => 36.4 + 0.004 * (x - 5) ** 2 - Math.max(0, y - 6) * 1.1),
    E('oi', 'Oblique interne', 'muscle', y => [-16, 14.5, 15, 5, 0, -0.004]),
    E('sar', 'Sartorius', 'muscle', y => [17, 13.8, 15, 5.2, 0, -0.004]),
    S('fi', 'Fascia iliaca', 'fascia', (x, y) => 21 + 0.004 * x * x, { plan: true, e: 0.6 }),
    E('aci', 'Artère circonflexe iliaque profonde', 'artere', y => [-3, 18, 1.1, 1.1]),
  ],
  cibles: [{ id: 'fi', ml: 25 }], ml: 30, aiguille: { cote: 1, pointes: [[2, 21.3, 30]] },
  vu: ['oi', 'sar', 'fi', 'ilq', 'aci'],
  fiche: {
    resume: "Un bloc de plan à grand volume, repéré par l'image du « nœud papillon ».",
    indications: ["Fracture de l'extrémité supérieure du fémur, dès les urgences", "Prothèse et chirurgie de hanche", "Chirurgie du fémur"],
    territoire: "Nerf fémoral et cutané latéral de cuisse. L'atteinte de l'obturateur est inconstante.",
    sonde: 'Linéaire, parasagittale, en dedans de l\'épine iliaque antéro-supérieure (EIAS)', profondeur: '2 à 4 cm', aig: '80 à 100 mm, dans le plan, de caudal à crânial',
    position: "Décubitus dorsal.",
    etapes: ["Posez la sonde sur l'EIAS puis glissez en médial jusqu'au muscle iliaque.", "Cherchez le nœud papillon : oblique interne en crânial, sartorius en caudal.", "Le fascia iliaca est la ligne brillante qui recouvre le muscle iliaque.", "Repérez l'artère circonflexe iliaque profonde, superficielle au fascia.", "Entrez par le bord caudal, percez le fascia sous le ligament inguinal et décollez-le du muscle par hydrodissection vers le crâne."],
    volume: '30 à 40 mL de solution diluée (par exemple ropivacaïne 2 mg/mL) : c\'est le volume qui fait la diffusion.',
    complications: ["Injection intramusculaire (échec)", "Ponction de l'artère circonflexe iliaque profonde", "Toxicité systémique : gros volume, sujet âgé et léger", "Déficit du quadriceps"],
    ci: "Infection locale, antécédent de chirurgie vasculaire inguinale (relative).",
    pieges: ["Le liquide gonfle le muscle au lieu de décoller le fascia : reculez d'un millimètre.", "Toujours recalculer la dose maximale chez la personne âgée dénutrie."],
    retenir: "Nœud papillon, passer sous le fascia iliaca, gros volume dilué."
  }
},
{
  id: 'peng', nom: 'Bloc PENG', groupe: 'Membre inférieur', region: 'hanche', pos: [176, 196, 28], convexe: true,
  axes: [['latéral', 'médial'], ['proximal', 'distal']], prof: 75, graisse: 13,
  formes: [
    S('os', 'Branche ilio-pubienne', 'os', (x, y) => y > 13 ? 50 + 0.022 * (x + 2) ** 2 : 57 - 7 * Math.exp(-(((x + 24) / 9) ** 2)) - 4.5 * Math.exp(-(((x - 20) / 8) ** 2)) + 0.004 * x * x),
    E('ip', 'Muscle ilio-psoas', 'muscle', y => [-1, 40, 25, 12]),
    S('pp', 'Plan entre psoas et os', 'fascia', (x, y) => y > 13 ? NaN : entre(x, -17, 14, 55.6 - 7 * Math.exp(-(((x + 24) / 9) ** 2)) - 4.5 * Math.exp(-(((x - 20) / 8) ** 2)) + 0.004 * x * x), { plan: true, e: 0.5 }),
    E('tp', 'Tendon du psoas', 'tendon', y => [4, 51.4, 4.6, 2.6]),
    E('vf', 'Veine fémorale', 'veine', y => [36, 29, 5.5, 5]),
    E('af', 'Artère fémorale', 'artere', y => [25, 27, 4.5, 4.5]),
    E('nf', 'Nerf fémoral', 'nerf', y => [13.5, 27, 4.8, 2]),
  ],
  cibles: [{ id: 'pp', ml: 15 }], ml: 20, aiguille: { cote: -1, pointes: [[-4, 55.6, 20]] },
  vu: ['tp', 'os', 'ip', 'af', 'nf'], tol: [5, 7],
  fiche: {
    resume: "PEricapsular Nerve Group : les branches articulaires de la hanche, avec épargne motrice relative.",
    indications: ["Analgésie de fracture du col fémoral, avant installation en rachianesthésie", "Prothèse de hanche"],
    territoire: "Capsule antérieure de hanche (branches du fémoral, de l'obturateur et de l'obturateur accessoire). Pas la peau : associer le cutané latéral de cuisse si besoin.",
    sonde: 'Convexe basse fréquence, dans l\'axe de la branche ilio-pubienne', profondeur: '4 à 7 cm', aig: '80 à 100 mm, dans le plan, de latéral à médial',
    position: "Décubitus dorsal.",
    etapes: ["Placez la sonde transversale sur l'épine iliaque antéro-inférieure (EIAI).", "Tournez-la d'environ 45° pour l'aligner sur la branche ilio-pubienne.", "Identifiez l'EIAI en latéral, l'éminence ilio-pubienne en médial, et le tendon du psoas entre les deux.", "Vérifiez la position de l'artère et du nerf fémoral, superficiels et médiaux.", "Allez au contact osseux en dehors du tendon, puis injectez : le liquide soulève le tendon."],
    volume: '20 mL.',
    complications: ["Bloc moteur du quadriceps si diffusion vers le nerf fémoral (volume élevé, injection superficielle)", "Lésion du nerf fémoral ou des vaisseaux, uretère et vessie si trop médial"],
    ci: "Trouble de l'hémostase (bloc profond), infection locale.",
    pieges: ["Tête fémorale ronde visible = trop distal : remontez.", "Le tendon est très anisotrope : s'il est gris, basculez la sonde.", "L'épargne motrice n'est pas garantie : prévenez le risque de chute."],
    retenir: "EIAI, éminence ilio-pubienne, tendon du psoas : injecter sous le tendon, au contact de l'os."
  }
},
{
  id: 'adducteurs', nom: 'Bloc au canal des adducteurs', groupe: 'Membre inférieur', region: 'cuisse', pos: [222, 200, 0],
  axes: [['latéral', 'médial'], ['proximal', 'distal']], prof: 40, graisse: 7, planA: true, barriere: 'mva', opt: { tilt: 0.05 },
  formes: [
    E('fem', 'Fémur', 'os', y => [-20, 44, 9, 7]),
    E('vm', 'Vaste médial', 'muscle', y => [-21, 25, 14, 11]),
    E('add', 'Long adducteur', 'muscle', y => [21, 27, 14.5, 8]),
    S('mva', 'Membrane vasto-adductrice', 'fascia', (x, y) => entre(x, -10, 11, 18.7), { e: 0.6 }),
    E('sar', 'Sartorius', 'muscle', y => [1 + 0.3 * y, 13.2, 17, 4.6]),
    E('vf', 'Veine fémorale', 'veine', y => [2, 31.4 + 0.08 * y, 3.6, 2.8]),
    E('af', 'Artère fémorale', 'artere', y => [0.5, 24.4 + 0.08 * y, 3.3, 3.3]),
    E('nvm', 'Nerf du vaste médial', 'nerf', y => [-6.6, 20.8, 1.1, 0.8], { tilt: 0.05 }),
    E('sap', 'Nerf saphène', 'nerf', y => [-4.6 + 0.05 * y, 23.6, 1.3, 1.2], { tilt: 0.05 }),
  ],
  cibles: [{ id: 'sap' }], ml: 12, aiguille: { cote: -1, pointes: [[-3.8, 20.9, 12]] },
  vu: ['sar', 'af', 'vm', 'add', 'sap'],
  fiche: {
    resume: "Le nerf saphène sous le sartorius : l'analgésie du genou qui laisse marcher.",
    indications: ["Prothèse totale de genou, ligament croisé, arthroscopie", "Complément du sciatique poplité pour la cheville (face médiale)"],
    territoire: "Genou antéro-médial, face médiale de jambe et de cheville. Bloc surtout sensitif.",
    sonde: 'Linéaire, transversale, face médiale à mi-cuisse', profondeur: '2 à 4 cm', aig: '80 mm, dans le plan, de latéral à médial',
    position: "Décubitus dorsal, cuisse en rotation latérale, genou légèrement fléchi.",
    etapes: ["À mi-cuisse, trouvez l'artère fémorale sous le sartorius (muscle en bateau).", "Triangle du canal : vaste médial en latéral, long adducteur en médial, sartorius en toit.", "Le nerf saphène est souvent un petit point brillant, latéral à l'artère.", "Passez sous le sartorius, percez la membrane vasto-adductrice.", "Injectez en latéral de l'artère, le liquide vient la décoller."],
    volume: '10 à 15 mL (jusqu\'à 20 mL). Un volume élevé peut diffuser vers le nerf fémoral.',
    complications: ["Ponction de l'artère fémorale superficielle", "Faiblesse du quadriceps par diffusion proximale ou atteinte du nerf du vaste médial", "Myotoxicité (rare)"],
    ci: "Infection locale.",
    pieges: ["Trop proximal : l'artère est au bord du sartorius, vous êtes dans le triangle fémoral.", "Liquide entre sartorius et membrane = trop superficiel.", "Ne couvre pas le genou postérieur : l'iPACK le complète."],
    retenir: "Artère sous le sartorius ; saphène en latéral ; quadriceps préservé."
  }
},
{
  id: 'poplite', nom: 'Bloc sciatique poplité', groupe: 'Membre inférieur', region: 'genou', pos: [208, 186, 0],
  axes: [['médial', 'latéral'], ['proximal', 'distal']], prof: 45, graisse: 8, planA: true, opt: { tilt: 0.17 }, tol: [4, 6],
  formes: [
    S('fem', 'Fémur', 'os', (x, y) => 42.5 + 0.01 * (x + 4) ** 2),
    E('sm', 'Semi-membraneux', 'muscle', y => [-22, 19, 14, 9.5]),
    E('bf', 'Biceps fémoral', 'muscle', y => [23, 18, 14, 9.5]),
    E('ap', 'Artère poplitée', 'artere', y => [-6, 34.5 - 0.12 * y, 3, 3]),
    E('vp', 'Veine poplitée', 'veine', y => [-3.5, 28 - 0.12 * y, 3.8, 3]),
    E('tib', 'Nerf tibial', 'nerf', y => [-1.6 - 0.04 * Math.max(0, y + 4), 18.5, 3.1, 2.7], { tilt: 0.17 }),
    E('fib', 'Nerf fibulaire commun', 'nerf', y => [3.6 + 0.26 * Math.max(0, y + 4), 17.6 - 0.05 * Math.max(0, y + 4), 2.3, 2], { tilt: 0.17 }),
  ],
  cibles: [{ id: 'tib' }, { id: 'fib' }], ml: 20, aiguille: { cote: 1, pointes: [[6.8, 22.4, 20]] },
  vu: ['tib', 'fib', 'ap', 'vp', 'bf'],
  fiche: {
    resume: "Le sciatique à sa division : tibial et fibulaire commun dans la même gaine.",
    indications: ["Chirurgie du pied et de la cheville (avec le saphène)", "Tendon d'Achille, amputation distale"],
    territoire: "Toute la jambe sous le genou, sauf la face médiale (nerf saphène).",
    sonde: 'Linéaire, transversale, 5 à 8 cm au-dessus du pli poplité', profondeur: '2 à 4 cm', aig: '80 à 100 mm, dans le plan, de latéral à médial',
    position: "Décubitus ventral, latéral, ou dorsal jambe surélevée.",
    etapes: ["Au pli poplité, trouvez l'artère ; le nerf tibial est superficiel et latéral à elle.", "Basculez le faisceau vers les pieds : le nerf s'allume (anisotropie).", "Remontez jusqu'à voir le fibulaire commun rejoindre le tibial.", "Test utile : la flexion-extension de cheville fait bouger les deux nerfs (« balançoire »).", "Injectez dans la gaine paraneurale, entre les deux composantes, jamais dans un nerf."],
    volume: '20 à 30 mL.',
    complications: ["Injection intraneurale", "Ponction des vaisseaux poplités (plus profonds)", "Chute par pied tombant, escarre du talon"],
    ci: "Risque de syndrome des loges : à discuter avec le chirurgien. Neuropathie évolutive.",
    pieges: ["Nerf invisible ? C'est presque toujours la bascule, pas l'anatomie.", "Oublier le saphène : douleur à la malléole médiale."],
    retenir: "Du superficiel au profond : Nerf, Veine, Artère. Piquer à la division, basculer vers les pieds."
  }
},
{
  id: 'erecteurs', nom: 'Bloc des érecteurs du rachis (ESP)', groupe: 'Tronc', region: 'dos', pos: [166, 178, 90],
  axes: [['crânial', 'caudal'], ['médial', 'latéral']], prof: 45, graisse: 6, planA: true, tol: [5, 7],
  formes: [
    S('plv', 'Plèvre', 'plevre', (x, y) => y < -9 ? NaN : 40 - Math.max(0, y) * 0.22),
    ...[-2, -1, 0, 1, 2].map(k => E('pt' + (k + 2), 'Processus transverse', 'os', y => y < -11 || y > 12 ? null : [k * 30, 31.5, 7.5, 4.5])),
    ...[-2, -1, 0, 1, 2].map(k => E('cote' + (k + 2), 'Côte', 'os', y => y <= 12 ? null : [k * 30 + 4, 34, 5, 4])),
    S('lam', 'Lames vertébrales', 'os', (x, y) => y < -11 ? 30 + 2.5 * Math.abs(((x + 300) % 30) / 15 - 1) : NaN),
    C('tra', 'Trapèze', 'muscle', (x, y) => 7, (x, y) => 11),
    C('rho', 'Rhomboïde', 'muscle', (x, y) => 11.7, (x, y) => 15.4),
    C('ere', 'Érecteurs du rachis', 'muscle', (x, y) => 16.1, (x, y) => 25.9),
    S('pe', 'Plan des érecteurs', 'fascia', (x, y) => y < -11 || y > 14 ? NaN : 26.3, { plan: true, e: 0.5 }),
  ],
  cibles: [{ id: 'pe', ml: 16, zone: (x, y) => Math.abs(((x + 315) % 30) - 15) < 10 }], ml: 20, aiguille: { cote: -1, pointes: [[0, 26.4, 20]] },
  vu: ['tra', 'rho', 'ere', 'pt2', 'plv'],
  fiche: {
    resume: "Un bloc de plan simple, sur l'os : le processus transverse est votre butée.",
    indications: ["Fractures de côtes, thoracotomie, thoracoscopie", "Chirurgie du sein, chirurgie cardiaque et abdominale (niveau adapté)", "Chirurgie du rachis"],
    territoire: "Rameaux dorsaux surtout ; diffusion ventrale vers l'espace paravertébral variable. Niveau T4-T5 pour le thorax, T7-T8 pour l'abdomen.",
    sonde: 'Linéaire (ou convexe si obèse), parasagittale, à 3 cm de la ligne médiane', profondeur: '2 à 5 cm', aig: '80 à 100 mm, dans le plan, de crânial à caudal',
    position: "Assis, décubitus latéral ou ventral.",
    etapes: ["Comptez les niveaux, posez la sonde sagittale près de la ligne médiane.", "Glissez en latéral : lames (dents de scie), puis processus transverses (rectangles), puis côtes (rondes, plèvre visible entre elles).", "Revenez sur les processus transverses.", "Identifiez trapèze, rhomboïde (jusqu'à T5-T6 environ), érecteurs du rachis.", "Contact osseux, puis injection : le muscle se décolle de l'os en bande."],
    volume: '20 à 30 mL par côté. Attention à la dose totale en bilatéral.',
    complications: ["Toxicité systémique (grands volumes)", "Pneumothorax si confusion côte / processus transverse", "Bloc d'efficacité variable"],
    ci: "Infection au point de ponction. Souvent considéré comme superficiel, mais à discuter avec les recommandations en vigueur sous anticoagulant.",
    pieges: ["Os rond et plèvre très nette = vous êtes sur une côte, trop latéral.", "Liquide qui gonfle le muscle = reculer ou aller au contact de l'os."],
    retenir: "Trois muscles, un os rectangulaire, injection entre les deux."
  }
},
{
  id: 'pecs', nom: 'Blocs PECS I et II', groupe: 'Tronc', region: 'cou', pos: [98, 326, 118],
  axes: [['crânio-médial', 'caudo-latéral'], ['médial', 'latéral']], prof: 40, graisse: 5, tol: [5, 8],
  formes: [
    S('plv', 'Plèvre', 'plevre', (x, y) => 35.5 + 0.004 * x * x),
    E('c2', '2e côte', 'os', y => [-46, 32, 6.5, 4]),
    E('c3', '3e côte', 'os', y => [-17 + 0.2 * y, 31, 6.5, 4]),
    E('c4', '4e côte', 'os', y => [12 + 0.2 * y, 31, 6.5, 4]),
    E('c5', '5e côte', 'os', y => [41, 31, 6.5, 4]),
    C('sa', 'Dentelé antérieur', 'muscle', (x, y) => 21, (x, y) => 21 + 5 * Echo.clamp((x + 20) / 10, 0, 1)),
    C('gp', 'Grand pectoral', 'muscle', (x, y) => 5.8, (x, y) => 13.4),
    C('pp', 'Petit pectoral', 'muscle', (x, y) => 14.4, (x, y) => 20 - Math.max(0, x - 8) * 0.12),
    S('p1', 'Plan grand / petit pectoral', 'fascia', (x, y) => 13.7, { plan: true, e: 0.4 }),
    S('p2', 'Plan petit pectoral / dentelé', 'fascia', (x, y) => 20.4, { plan: true, e: 0.4 }),
    E('ata', 'Artère thoraco-acromiale', 'artere', y => [-9, 13.9, 1.2, 1]),
  ],
  cibles: [{ id: 'p1', ml: 8 }, { id: 'p2', ml: 14 }], ml: 30, aiguille: { cote: -1, pointes: [[8, 20.6, 20], [2, 13.9, 10]] },
  vu: ['gp', 'pp', 'sa', 'c4', 'ata'],
  fiche: {
    resume: "Deux plans interfasciaux pour le sein : entre les pectoraux, puis sous le petit pectoral.",
    indications: ["Mastectomie, tumorectomie, curage axillaire", "Prothèse mammaire (PECS I), chambre implantable, pacemaker"],
    territoire: "PECS I : nerfs pectoraux médial et latéral. PECS II : ajoute les rameaux latéraux des intercostaux (T2-T6) et le thoracique long. La région parasternale n'est pas couverte.",
    sonde: 'Linéaire, sous la clavicule latérale puis vers la ligne axillaire antérieure (3e-4e côtes)', profondeur: '1 à 3 cm', aig: '80 mm, dans le plan, de crânio-médial à caudo-latéral',
    position: "Décubitus dorsal, bras en abduction.",
    etapes: ["Partez sous la clavicule, comptez les côtes jusqu'à la 3e puis la 4e.", "Identifiez grand pectoral, petit pectoral, dentelé antérieur, côte, plèvre.", "Doppler : l'artère thoraco-acromiale chemine entre les pectoraux.", "PECS II d'abord (le plus profond) : pointe entre petit pectoral et dentelé, à hauteur de la 4e côte.", "Puis PECS I au retrait, entre les deux pectoraux."],
    volume: '10 mL (PECS I) + 20 mL (PECS II).',
    complications: ["Pneumothorax : gardez la côte derrière la cible", "Ponction de l'artère thoraco-acromiale", "Toxicité systémique", "Paralysie du thoracique long (scapula alata transitoire)"],
    ci: "Infection locale. Prévenir le chirurgien : le liquide gêne parfois le bistouri électrique et le test du thoracique long.",
    pieges: ["Injecter d'abord en superficiel dégrade l'image du plan profond.", "Sein interne douloureux : compléter par un bloc parasternal."],
    retenir: "PECS I = 10 mL entre pectoraux ; PECS II = + 20 mL sur le dentelé, 4e côte."
  }
},
{
  id: 'tap', nom: 'TAP bloc', groupe: 'Tronc', region: 'abdomen', pos: [95, 205, 0],
  axes: [['latéral', 'médial'], ['crânial', 'caudal']], prof: 40, graisse: 9, tol: [7, 14],
  formes: (() => {
    const k = x => Echo.clamp((34 - x) / 16, 0, 1);
    return [
      S('per', 'Péritoine et intestin', 'perit', (x, y) => x > 34 ? 24 : 24 + 4.6 * k(x)),
      E('gd', 'Grand droit', 'muscle', y => [55, 17.5, 19, 5]),
      C('oe', 'Oblique externe', 'muscle', (x, y) => 9.8, (x, y) => 9.8 + 4.8 * k(x)),
      C('oi', 'Oblique interne', 'muscle', (x, y) => 10.4 + 5 * k(x), (x, y) => 10.4 + 12.8 * k(x)),
      C('tr', 'Transverse de l\'abdomen', 'muscle', (x, y) => 11.4 + 12.8 * k(x), (x, y) => 11.4 + 16.6 * k(x)),
      S('pl', 'Plan transverse (TAP)', 'fascia', (x, y) => x > 34 ? NaN : 10.9 + 12.8 * k(x), { plan: true, e: 0.6 }),
    ];
  })(),
  cibles: [{ id: 'pl', ml: 15 }], ml: 20, aiguille: { cote: 1, pointes: [[-2, 23.8, 20]] },
  vu: ['oe', 'oi', 'tr', 'per'],
  fiche: {
    resume: "Transversus Abdominis Plane : l'anesthésique entre oblique interne et transverse.",
    indications: ["Césarienne sans morphine intrathécale", "Appendicectomie, hernie inguinale, colectomie, transplantation rénale", "Chirurgie abdominale quand la péridurale est contre-indiquée"],
    territoire: "Paroi sous-ombilicale (T10-L1) par voie latérale ; voie sous-costale pour T6-T9. Analgésie pariétale seulement, pas viscérale.",
    sonde: 'Linéaire, transversale, entre rebord costal et crête iliaque, ligne axillaire moyenne', profondeur: '2 à 4 cm', aig: '80 à 100 mm, dans le plan, de médial à latéral',
    position: "Décubitus dorsal, opérateur en face de l'écran.",
    etapes: ["Partez de la ligne médiane : linea alba, puis grand droit.", "Glissez en latéral : trois muscles apparaissent, du superficiel au profond.", "Oblique externe, oblique interne (le plus épais), transverse (le plus fin et sombre).", "Dessous : péritoine et intestin mobile.", "Pointe entre oblique interne et transverse ; le liquide forme une lentille qui repousse le transverse vers le bas."],
    volume: '15 à 20 mL par côté, solution diluée. Calculer la dose totale en bilatéral.',
    complications: ["Injection intrapéritonéale, plaie digestive ou hépatique", "Toxicité systémique en bilatéral, surtout chez la femme enceinte", "Parésie fémorale transitoire (diffusion)"],
    ci: "Infection ou cicatrice pariétale au site.",
    pieges: ["Deux plans se ressemblent : comptez toujours trois muscles.", "Injection intramusculaire : image floue, sans lentille nette."],
    retenir: "3 muscles, cible entre le 2e et le 3e. Analgésie de paroi, pas des viscères."
  }
},
{
  id: 'grand-droit', nom: 'Bloc de la gaine des grands droits', groupe: 'Tronc', region: 'abdomen', pos: [195, 145, 0],
  axes: [['latéral', 'médial'], ['crânial', 'caudal']], prof: 35, graisse: 8, planA: true, tol: [6, 14],
  formes: (() => {
    const bas = x => 15.4 + 5 * Math.sqrt(Math.max(0, 1 - (x / 20) ** 2));
    return [
      S('per', 'Péritoine et intestin', 'perit', (x, y) => Math.abs(x) < 20 ? bas(x) + 3.6 : 19.4),
      E('gd2', 'Grand droit controlatéral', 'muscle', y => [45, 15, 20, 5]),
      C('obl', 'Muscles larges', 'muscle', (x, y) => 11, (x, y) => x < -21 ? 11 + Math.min(7.5, (-21 - x) * 0.8) : 11),
      E('gd', 'Grand droit', 'muscle', y => [0, 15, 20, 5]),
      S('la', 'Linea alba', 'fascia', (x, y) => entre(x, 20, 25, 14), { e: 1.6 }),
      S('ft', 'Fascia transversalis', 'fascia', (x, y) => entre(x, -19, 19.5, bas(x) + 1.9), { e: 0.4 }),
      S('gp', 'Feuillet postérieur de la gaine', 'fascia', (x, y) => entre(x, -19, 19.5, bas(x)), { plan: true, e: 0.6 }),
      E('ep', 'Artère épigastrique', 'artere', y => [4, 18, 1, 0.8]),
    ];
  })(),
  cibles: [{ id: 'gp', ml: 11 }], ml: 15, aiguille: { cote: -1, pointes: [[-7, 20.1, 15]] },
  vu: ['gd', 'gp', 'ft', 'per', 'ep'],
  fiche: {
    resume: "L'analgésie de la ligne médiane : entre le muscle grand droit et son feuillet postérieur.",
    indications: ["Laparotomie médiane, hernie ombilicale", "Cœlioscopie (trocart ombilical), sténose du pylore chez l'enfant"],
    territoire: "Paroi médiane, dermatomes T7 à T11 environ. Bilatéral obligatoire. Pas d'analgésie viscérale.",
    sonde: 'Linéaire, transversale, au-dessus de l\'ombilic, bord latéral du grand droit', profondeur: '1 à 3 cm', aig: '50 à 80 mm, dans le plan, de latéral à médial',
    position: "Décubitus dorsal.",
    etapes: ["Repérez la linea alba puis glissez en latéral sur le grand droit.", "Restez au-dessus de la ligne arquée : en dessous, il n'y a plus de feuillet postérieur.", "Sous le muscle, deux lignes brillantes (« rails ») : feuillet postérieur et fascia transversalis.", "Doppler : artère épigastrique dans ou sous le muscle.", "Injectez entre muscle et feuillet postérieur : le muscle se soulève."],
    volume: '10 à 20 mL par côté, solution diluée.',
    complications: ["Injection intrapéritonéale, plaie intestinale", "Ponction de l'artère épigastrique, hématome", "Toxicité systémique (bilatéral)"],
    ci: "Infection pariétale.",
    pieges: ["Le péritoine est à quelques millimètres : pointe toujours visible.", "Injection intramusculaire = échec : cherchez le décollement net."],
    retenir: "Muscle au-dessus, feuillet postérieur en dessous, toujours des deux côtés, au-dessus de la ligne arquée."
  }
},
];
if (typeof module !== 'undefined') module.exports = { BLOCS, onde };
