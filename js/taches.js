// Tâches de l'emploi du temps (fiche salarié) : ajout d'une tâche pour un ou plusieurs salariés,
// import en masse et modèle Excel à remplir.
// Le fichier (Excel ou CSV) est lu dans le navigateur ; chaque niveau d'emplacement est cherché dans son chantier
// (les noms « Base vie 1 », « RDC »… se répètent d'un chantier à l'autre), puis un aperçu signale les erreurs ligne par ligne.
import { h, ouvrirPanneau, etiqueterLignes, choixEtiquettes, versSaisie, notifier } from './outils.js'
import { importerTaches, modifierTache, bilanEmargements, nomContact, ROLE_SALARIE, ROLE_CHEF } from './donnees.js'

/**
 * Fiche d'une tâche : ajout (`tache` absente) ou modification. À l'ajout, la même tâche est créée pour chaque salarié choisi
 * (le salarié de la fiche au départ) ; en modification, le premier salarié garde la tâche et les autres en reçoivent une copie.
 * Emplacement en listes enchaînées : chaque liste ne propose que ce qui est dans le niveau choisi au-dessus, et choisir
 * un niveau bas (vestiaire, pièce) remplit tout seul ceux au-dessus. « Tous » à un niveau (toutes les bases vie…) bloque
 * et vide les niveaux en dessous. `apres(taches)` : après l'enregistrement.
 */
export function ouvrirAjoutTache(d, salarie, apres, tache = null) {
  // Compte sans prénom ni nom : nom du candidat lié, sinon email
  const nomU = (u) => {
    const c = d.Candidats?.find((x) => x.Utilisateur === u.id)
    return nomContact(u) || (c && nomContact(c)) || u.Email || 'Sans nom'
  }
  const choixSalaries = choixEtiquettes({
    elements: () => d.Utilisateurs.filter((u) => u.Profil === ROLE_SALARIE && (u.Actif || u.id === salarie.id)).map((u) => ({ id: u.id, libelle: nomU(u) })),
    choisis: [tache?.Salarie || salarie.id],
    textes: { aucun: 'Aucun salarié choisi.', choisir: 'Ajouter un salarié…', tous: 'Tous les salariés sont ajoutés', vide: 'Aucun salarié actif' },
  })
  const champs = { debut: versSaisie(tache?.Date_debut), fin: versSaisie(tache?.Date_fin), Titre: tache?.Titre ?? '', Action: tache?.Action ?? '', Detail: tache?.Detail ?? '' }
  const lieu = { Chantier: 0, Zone: 0, Base_vie: 0, Etage: 0, Piece: 0, Vestiaire: 0 }
  if (tache) for (const col of Object.keys(lieu)) lieu[col] = Number(tache[col]) || 0
  const listes = {} // select de chaque niveau
  const tous = new Set() // niveaux réglés sur « Tous » : ceux en dessous sont bloqués (enregistrés vides, comme « Choisir »)

  // [colonne, table, libellé, profondeur, texte « Tous », condition par rapport aux niveaux choisis au-dessus]
  // Pièce et vestiaire sont au même niveau, sous l'étage
  const NIVEAUX_LIEU = [
    ['Chantier', 'Chantiers', 'Exploitation', 0, '', () => true],
    ['Zone', 'Zones', 'Zone', 1, 'Toutes les zones', (r) => r.Chantier === lieu.Chantier],
    ['Base_vie', 'Bases_vie', 'Base vie', 2, 'Toutes les bases vie', (r) => r.Chantier === lieu.Chantier && (!lieu.Zone || r.Zone === lieu.Zone)],
    ['Etage', 'Etages', 'Étage', 3, 'Tous les étages', (r) => r.Chantier === lieu.Chantier && (!lieu.Base_vie || r.Base_vie === lieu.Base_vie)],
    ['Piece', 'Pieces', 'Pièce', 4, 'Toutes les pièces', (r) => r.Chantier === lieu.Chantier && (!lieu.Etage || r.Etage === lieu.Etage) && (!lieu.Base_vie || r.Base_vie === lieu.Base_vie)],
    ['Vestiaire', 'Vestiaires', 'Vestiaire', 4, 'Tous les vestiaires', (r) => r.Chantier === lieu.Chantier && (!lieu.Etage || r.Etage === lieu.Etage) && (!lieu.Base_vie || r.Base_vie === lieu.Base_vie)],
  ]
  const profondeur = Object.fromEntries(NIVEAUX_LIEU.map(([col, , , p]) => [col, p]))
  // Bloqué : pas de chantier, ou un niveau au-dessus réglé sur « Tous »
  const bloque = (col) => col !== 'Chantier' && (!lieu.Chantier || [...tous].some((t) => profondeur[t] < profondeur[col]))
  // Fiche d'une tâche existante : le premier niveau vide sous le plus bas rempli s'affiche « Tous » (la tâche couvre tout ce niveau)
  if (tache && lieu.Chantier) {
    const premierVide = ['Zone', 'Base_vie', 'Etage'].find((col, i, cols) => !lieu[col] && cols.slice(i).every((c) => !lieu[c]) && !lieu.Piece && !lieu.Vestiaire)
    if (premierVide) tous.add(premierVide)
  }
  // Libellé d'une option : le nom, avec le niveau au-dessus quand le nom se répète (« RDC · Base vie 2 »)
  const libelleLieu = (r, lignes) => {
    if (lignes.filter((x) => x.Nom === r.Nom).length < 2) return r.Nom || 'Sans nom'
    const parent = r.Etage ? d.parId.Etages.get(r.Etage)?.Nom : r.Base_vie ? d.parId.Bases_vie.get(r.Base_vie)?.Nom : r.Zone ? d.parId.Zones.get(r.Zone)?.Nom : ''
    return [r.Nom, parent].filter(Boolean).join(' · ')
  }
  const dessinerListes = () => {
    for (const [col, table, , , texteTous, condition] of NIVEAUX_LIEU) {
      const ferme = bloque(col)
      if (ferme) { lieu[col] = 0; tous.delete(col) } // bloqué : vidé
      const lignes = ferme ? [] : (d[table] ?? []).filter(condition)
        .sort((a, b) => String(a.Nom).localeCompare(String(b.Nom), 'fr', { numeric: true }))
      if (lieu[col] && !lignes.some((r) => r.id === lieu[col])) lieu[col] = 0 // n'est plus dans le niveau au-dessus
      const valeur = tous.has(col) ? 'tous' : String(lieu[col] || '')
      listes[col].replaceChildren(
        h('option', { value: '', selected: valeur === '' }, col === 'Chantier' ? '— Aucun —' : '— Choisir —'),
        ...(col === 'Chantier' || ferme ? [] : [h('option', { value: 'tous', selected: valeur === 'tous' }, texteTous)]),
        ...lignes.map((r) => h('option', { value: String(r.id), selected: String(r.id) === valeur }, libelleLieu(r, lignes))))
      listes[col].disabled = ferme
    }
  }
  const choisir = (col, table, valeur) => {
    if (col === 'Chantier') tous.clear()
    if (valeur === 'tous') { tous.add(col); lieu[col] = 0; dessinerListes(); return }
    tous.delete(col)
    const id = Number(valeur) || 0
    lieu[col] = id
    const r = id && d.parId[table].get(id)
    // Un niveau bas choisi remplit ceux au-dessus (qui ne sont alors plus sur « Tous ») ;
    // un niveau haut changé vide ceux en dessous qui n'en font plus partie
    if (r) {
      if (r.Etage) { lieu.Etage = r.Etage; tous.delete('Etage') }
      if (r.Base_vie) { lieu.Base_vie = r.Base_vie; tous.delete('Base_vie') }
      if (lieu.Base_vie) { lieu.Zone = d.parId.Bases_vie.get(lieu.Base_vie)?.Zone || lieu.Zone; if (lieu.Zone) tous.delete('Zone') }
    }
    dessinerListes()
  }
  for (const [col, table] of NIVEAUX_LIEU) {
    listes[col] = h('select', { className: 'champ', onChange: (e) => choisir(col, table, e.target.value) })
  }
  dessinerListes()

  const erreur = h('p', { className: 'erreur', hidden: true })
  const libelleValider = tache ? 'Enregistrer' : 'Ajouter la tâche'
  const valider = h('button', { className: 'bouton bouton-principal', type: 'submit' }, libelleValider)
  const texte = (libelle, col, attributs = {}) => h('label', { className: 'champ-groupe' }, libelle,
    h('input', { className: 'champ', autocomplete: 'off', value: champs[col], ...attributs, onInput: (e) => { champs[col] = e.target.value } }))
  const formulaire = h('form', { className: 'formulaire', onSubmit: async (e) => {
    e.preventDefault()
    erreur.hidden = true
    const ids = choixSalaries.ids()
    const debut = champs.debut ? new Date(champs.debut) : null
    const fin = champs.fin ? new Date(champs.fin) : null
    const probleme = ids.length === 0 ? 'Choisis au moins un salarié.'
      : !debut ? 'La date de début est obligatoire.'
        : !champs.Titre.trim() ? 'Le titre de la tâche est obligatoire.'
          : fin && fin < debut ? 'La date de fin est avant la date de début.'
            // Chef d'équipe : les règles d'accès ne lui ouvrent que les tâches de ses exploitations
            : d.moi?.profil === ROLE_CHEF && !lieu.Chantier ? 'Choisis l’exploitation de la tâche.' : null
    if (probleme) {
      erreur.textContent = probleme
      erreur.hidden = false
      return
    }
    // Une ligne par salarié, en un seul envoi
    const taches = ids.map((id) => ({
      Salarie: id, Date_debut: debut.getTime() / 1000, Date_fin: fin ? fin.getTime() / 1000 : null, ...lieu,
      Titre: champs.Titre.trim(), Action: champs.Action.trim(), Detail: champs.Detail.trim(),
    }))
    // Tâche déplacée et ancien jour resté sans tâche : on demande quoi faire de ses émargements
    const bilan = tache ? bilanEmargements(d, [tache.id], taches) : null
    const choix = bilan?.orphelins.length ? await choisirSortEmargements(bilan, taches[0]) : 'garder'
    if (!choix) return // fenêtre fermée : rien n'est enregistré
    valider.disabled = true
    valider.textContent = 'Enregistrement…'
    try {
      if (tache) await modifierTache(d, tache.id, taches[0], taches.slice(1), choix)
      else await importerTaches(d, taches)
    } catch (err) {
      erreur.textContent = err.message || 'L’enregistrement a échoué.'
      erreur.hidden = false
      valider.disabled = false
      valider.textContent = libelleValider
      return
    }
    fermer()
    await apres(taches).catch((err) => notifier(`La tâche est enregistrée, mais l’affichage n’a pas pu être mis à jour : ${err.message}`, 'erreur'))
  } },
  h('div', { className: 'champ-groupe' }, tache ? 'Salariés (le premier garde la tâche, les autres en reçoivent une copie)' : 'Salariés (la tâche est créée pour chacun)', choixSalaries.element),
  h('div', { className: 'grille-2' },
    texte('Date et heure de début *', 'debut', { type: 'datetime-local', required: true }),
    texte('Date et heure de fin', 'fin', { type: 'datetime-local' })),
  texte('Titre de tâche *', 'Titre', { required: true }),
  texte('Action', 'Action'),
  h('label', { className: 'champ-groupe' }, 'Détail',
    h('textarea', { className: 'champ champ-texte', value: champs.Detail, onInput: (e) => { champs.Detail = e.target.value } })),
  h('fieldset', { className: 'bloc-lieu' }, h('legend', null, 'Emplacement (facultatif)'),
    h('div', { className: 'grille-2' }, NIVEAUX_LIEU.map(([col, , libelle]) => h('label', { className: 'champ-groupe' }, libelle, listes[col])))),
  erreur, valider)

  const { fermer, section } = ouvrirPanneau(tache ? 'Modifier la tâche' : 'Ajouter une tâche', formulaire)
  section.classList.add('panneau-large')
}

// Lecteur Excel (SheetJS), chargé seulement quand on importe ou télécharge le modèle
// Émargements groupés par jour : « lundi 3 novembre : arrivée 08:00 · départ 12:00 (En retard) »
export function listeEmargements(liste) {
  const parJour = new Map()
  for (const e of [...liste].sort((a, b) => (a.Heure_debut || a.Heure_fin) - (b.Heure_debut || b.Heure_fin))) {
    const dt = new Date((e.Heure_debut || e.Heure_fin) * 1000)
    const jour = dt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
    const texte = `${e.Arrivee_Depart.toLowerCase()} ${dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
      + (e.Etat && e.Etat !== 'Présent' ? ` (${e.Etat})` : '')
    parJour.set(jour, [...(parJour.get(jour) ?? []), texte])
  }
  return h('ul', null, [...parJour].map(([jour, textes]) => h('li', null, `${jour} : ${textes.join(' · ')}`)))
}

// Ancien jour d'une tâche modifiée resté sans tâche : déplacer ses émargements vers la tâche (`nouvelle`), les supprimer
// ou les garder → 'deplacer' | 'supprimer' | 'garder' ; la promesse reste en attente si la fenêtre est fermée sans choix
function choisirSortEmargements(bilan, nouvelle) {
  return new Promise((choisir) => {
    const jour = new Date(nouvelle.Date_debut * 1000).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
    const n = bilan.orphelins.length
    const bouton = (libelle, classe, choix) => h('button', { className: `bouton ${classe}`, type: 'button', onClick: () => { annuler(); choisir(choix) } }, libelle)
    const { annuler } = ouvrirPanneau('Émargements de l’ancien jour', [
      h('p', null, `Après cette modification, le salarié n’a plus de tâche ce jour-là. ${n > 1 ? `Ses ${n} émargements non validés` : 'Son émargement non validé'} :`),
      listeEmargements(bilan.orphelins),
      bilan.valides.length > 0 && h('p', { className: 'sous-texte' }, `${bilan.valides.length > 1 ? `${bilan.valides.length} émargements déjà validés restent` : 'Un émargement déjà validé reste'} tel quel.`),
      h('p', { className: 'sous-texte' }, `Déplacer : ils passent au ${jour} aux heures de la tâche, avec leur état (retard, absence…). Si ce jour a déjà un émargement du même type, l’ancien est supprimé pour éviter un doublon.`),
      bouton(`Déplacer au ${jour}`, 'bouton-principal', 'deplacer'),
      bouton(n > 1 ? 'Supprimer ces émargements' : 'Supprimer cet émargement', 'bouton-danger', 'supprimer'),
      bouton('Les garder tels quels', '', 'garder'),
    ])
  })
}

const URL_XLSX = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
let chargementXlsx = null
export function chargerXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX)
  chargementXlsx ??= new Promise((ok, ko) => {
    const script = h('script', { src: URL_XLSX })
    script.onload = () => ok(window.XLSX)
    script.onerror = () => { chargementXlsx = null; ko(new Error('Le lecteur de fichiers Excel n’a pas pu être chargé (connexion ?).')) }
    document.head.append(script)
  })
  return chargementXlsx
}

// Colonnes du fichier : [colonne Grist, titre dans le modèle, autres titres acceptés]
const COLONNES_IMPORT = [
  ['Date_debut', 'Date début', ['debut']],
  ['Date_fin', 'Date fin', ['fin']],
  ['Salarie', 'Salarié (email)', ['salarie', 'email']],
  ['Chantier', 'Exploitation', ['chantier']],
  ['Zone', 'Zone', []],
  ['Base_vie', 'Base vie', []],
  ['Etage', 'Étage', []],
  ['Piece', 'Pièce', []],
  ['Vestiaire', 'Vestiaire', []],
  ['Titre', 'Titre de tâche', ['titre', 'tache']],
  ['Action', 'Action', []],
  ['Detail', 'Détail', []],
]
// Niveaux d'emplacement sous le chantier, du plus haut au plus bas : [colonne, table, libellé, niveau parent]
// Pièce et vestiaire sont au même niveau, sous l'étage
const NIVEAUX = [['Zone', 'Zones', 'Zone', 'Chantier'], ['Base_vie', 'Bases_vie', 'Base vie', 'Zone'], ['Etage', 'Etages', 'Étage', 'Base_vie'],
  ['Piece', 'Pieces', 'Pièce', 'Etage'], ['Vestiaire', 'Vestiaires', 'Vestiaire', 'Etage']]
const LIBELLES_LIEU = { Chantier: 'l’exploitation', Zone: 'la zone', Base_vie: 'la base vie', Etage: 'l’étage' }
// Sans accents, en minuscules, ponctuation réduite à des espaces : « Base-vie » = « base vie »
export const normaliser = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9@.+]+/g, ' ').trim()

// Date et heure d'une cellule : nombre Excel, ou texte « JJ/MM/AAAA HH:MM » ou « AAAA-MM-JJ HH:MM » → Date locale
// (null si vide, undefined si illisible ; rien ne doit suivre l'heure, secondes mises à part)
function lireDate(v) {
  if (v === '' || v == null) return null
  if (typeof v === 'number') {
    const jour = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000)
    const minutes = Math.round((v - Math.floor(v)) * 1440)
    return new Date(jour.getUTCFullYear(), jour.getUTCMonth(), jour.getUTCDate(), Math.floor(minutes / 60), minutes % 60)
  }
  const t = String(v).trim()
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T]+(\d{1,2})[:hH](\d{2})(?::\d{2})?)?$/)
  if (m) return valide(+m[3], +m[2], +m[1], +(m[4] ?? 0), +(m[5] ?? 0))
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::\d{2})?)?$/)
  if (m) return valide(+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0))
  return undefined // texte non reconnu
}
// 31/02 deviendrait le 3 mars et 25:00 le lendemain en JavaScript : on refuse
function valide(annee, mois, jour, heure, minute) {
  if (heure > 23 || minute > 59) return undefined
  const dt = new Date(annee, mois - 1, jour, heure, minute)
  return dt.getDate() === jour && dt.getMonth() === mois - 1 ? dt : undefined
}
// Mois en toutes lettres : une date inversée par Excel (05/11 compris comme le 11 mai) se voit tout de suite dans l'aperçu
const texteDate = (dt) => dt.toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// Lignes du premier onglet (« Tâches » s'il existe) : la ligne de titres est la première qui contient « Date début »
async function lireFichier(fichier) {
  const XLSX = await chargerXlsx()
  const octets = await fichier.arrayBuffer()
  // CSV : décodé ici, en UTF-8 (avec ou sans BOM) ou, à défaut, en Windows-1252 (CSV d'Excel « ANSI »), pour garder les accents
  const csv = /\.(csv|txt)$/i.test(fichier.name)
  let texteCsv = null
  if (csv) try { texteCsv = new TextDecoder('utf-8', { fatal: true }).decode(octets) } catch { texteCsv = new TextDecoder('windows-1252').decode(octets) }
  // raw : les dates en texte du CSV restent du texte
  const classeur = csv ? XLSX.read(texteCsv, { type: 'string', raw: true }) : XLSX.read(octets, { type: 'array', raw: true })
  const feuille = classeur.Sheets[classeur.SheetNames.find((n) => normaliser(n) === 'taches') ?? classeur.SheetNames[0]]
  const lignes = XLSX.utils.sheet_to_json(feuille, { header: 1, raw: true, defval: '' })
  const iTitres = lignes.findIndex((l) => l.some((c) => normaliser(c) === 'date debut'))
  if (iTitres < 0) throw new Error('Colonne « Date début » introuvable : utilise le modèle.')
  const titres = lignes[iTitres].map(normaliser)
  const position = Object.fromEntries(COLONNES_IMPORT.map(([col, titre, autres]) =>
    [col, titres.findIndex((t) => t === normaliser(titre) || autres.includes(t))]))
  return lignes.slice(iTitres + 1)
    .map((cellules, i) => ({ numero: iTitres + i + 2, ...Object.fromEntries(COLONNES_IMPORT.map(([col]) => [col, position[col] >= 0 ? cellules[position[col]] : ''])) }))
    .filter((l) => COLONNES_IMPORT.some(([col]) => String(l[col] ?? '').trim() !== '')) // lignes vides ignorées
}

/**
 * Ligne du fichier → tâche Grist, ou liste d'erreurs. L'emplacement se lit de haut en bas : chaque niveau est cherché
 * par son nom dans le niveau au-dessus ; une case vide veut dire « tout ce niveau » et les cases en dessous doivent être vides.
 */
function analyserLigne(d, l, salarieParDefaut) {
  const erreurs = []
  const texte = (col) => String(l[col] ?? '').trim()
  const debut = lireDate(l.Date_debut)
  const fin = lireDate(l.Date_fin)
  if (!debut) erreurs.push(debut === undefined ? `Date début illisible (« ${texte('Date_debut')} »)` : 'Date début manquante')
  if (fin === undefined) erreurs.push(`Date fin illisible (« ${texte('Date_fin')} »)`)
  if (debut && fin && fin < debut) erreurs.push('Date fin avant la date début')
  if (!texte('Titre')) erreurs.push('Titre de tâche manquant')

  let salarie = salarieParDefaut
  if (texte('Salarie')) {
    salarie = d.Utilisateurs.find((u) => normaliser(u.Email) === normaliser(texte('Salarie')))
    if (!salarie) erreurs.push(`Salarié « ${texte('Salarie')} » introuvable (email du compte)`)
    else if (salarie.Profil !== ROLE_SALARIE) erreurs.push(`« ${texte('Salarie')} » n’a pas le rôle Salarié`)
  }

  // Emplacement
  const lieu = { Chantier: 0, Zone: 0, Base_vie: 0, Etage: 0, Piece: 0, Vestiaire: 0 }
  const nomsEgaux = (r, col) => normaliser(r.Nom) === normaliser(texte(col))
  if (!texte('Chantier') && NIVEAUX.some(([n]) => texte(n))) erreurs.push('Exploitation manquante : il faut l’exploitation pour retrouver l’emplacement')
  else if (texte('Chantier')) {
    const chantier = d.Chantiers.find((c) => nomsEgaux(c, 'Chantier'))
    if (!chantier) erreurs.push(`Exploitation « ${texte('Chantier')} » introuvable`)
    else {
      lieu.Chantier = chantier.id
      const trouves = { Chantier: chantier }
      let vide = null // premier niveau laissé vide (« tout ce niveau ») : ceux en dessous doivent l'être aussi
      for (const [n, table, libelle, parent] of NIVEAUX) {
        if (!texte(n)) {
          if (n !== 'Piece' && n !== 'Vestiaire') vide ??= n
          continue
        }
        if (vide) { erreurs.push(`${libelle} « ${texte(n)} » rempli alors que ${LIBELLES_LIEU[vide]} est vide (= tout ce niveau) : vide la case ${libelle} ou remplis ${LIBELLES_LIEU[vide]}`); break }
        if (n === 'Vestiaire' && lieu.Piece) { erreurs.push('Pièce et vestiaire remplis tous les deux : garde l’un ou l’autre'); break }
        const dans = `dans ${LIBELLES_LIEU[parent]} « ${trouves[parent].Nom} »`
        const lignes = (d[table] ?? []).filter((r) => r[parent] === lieu[parent] && nomsEgaux(r, n))
        if (lignes.length !== 1) { erreurs.push(`${libelle} « ${texte(n)} » ${lignes.length ? 'existe plusieurs fois' : 'introuvable'} ${dans}`); break }
        lieu[n] = lignes[0].id
        trouves[n] = lignes[0]
      }
    }
  }
  if (erreurs.length > 0) return { erreurs }
  return { tache: {
    Salarie: salarie.id, Date_debut: debut.getTime() / 1000, Date_fin: fin ? fin.getTime() / 1000 : null, ...lieu,
    Titre: texte('Titre'), Action: texte('Action'), Detail: texte('Detail'),
  }, salarie, debut, fin }
}

/**
 * Fenêtre d'import pour le salarié `salarie` (une colonne « Salarié (email) » remplie affecte la ligne à un autre salarié) :
 * choix du fichier, aperçu (ligne par ligne : prête ou erreurs), puis import des lignes prêtes. `apres(taches)` : après l'import.
 */
export function ouvrirImportTaches(d, salarie, apres) {
  const zone = h('div', { className: 'formulaire' })
  const lieuLisible = (t) => [['Chantiers', t.Chantier], ['Zones', t.Zone], ['Bases_vie', t.Base_vie], ['Etages', t.Etage], ['Pieces', t.Piece], ['Vestiaires', t.Vestiaire]]
    .map(([table, id]) => id && d.parId[table]?.get(id)?.Nom).filter(Boolean).join(' › ')

  const choix = () => zone.replaceChildren(
    h('p', null, `Importe un fichier Excel (.xlsx) ou CSV au format du modèle. Les tâches sans colonne « Salarié (email) » sont affectées à ${nomContact(salarie) || salarie.Email}.`),
    h('label', { className: 'zone-fichier' },
      h('span', { className: 'bouton bouton-compact' }, 'Choisir le fichier'),
      h('span', { className: 'sous-texte' }, 'Excel (.xlsx) ou CSV'),
      h('input', { type: 'file', hidden: true, accept: '.xlsx,.xls,.csv', onChange: (e) => e.target.files?.[0] && apercu(e.target.files[0]) })),
    h('button', { className: 'bouton', type: 'button', onClick: () => telechargerModeleTaches(d).catch((err) => notifier(err.message, 'erreur')) }, 'Télécharger le modèle Excel'))

  async function apercu(fichier) {
    zone.replaceChildren(h('p', { className: 'attente' }, `Lecture de ${fichier.name}…`))
    let lignes
    try {
      lignes = await lireFichier(fichier)
    } catch (err) {
      zone.replaceChildren(h('p', { className: 'erreur' }, err.message || 'Le fichier n’a pas pu être lu.'),
        h('button', { className: 'bouton', type: 'button', onClick: choix }, 'Choisir un autre fichier'))
      return
    }
    const resultats = lignes.map((l) => ({ numero: l.numero, ...analyserLigne(d, l, salarie) }))
    const pretes = resultats.filter((r) => r.tache)
    const titres = ['Ligne', 'Salarié', 'Début', 'Fin', 'Emplacement', 'Titre de tâche', 'Statut']
    const corps = h('tbody', null, resultats.length === 0
      ? h('tr', null, h('td', { className: 'tableau-vide', colSpan: titres.length }, 'Aucune tâche dans le fichier.'))
      : resultats.map((r) => h('tr', { className: r.tache ? '' : 'ligne-erreur' },
        h('td', null, r.numero),
        h('td', null, r.salarie ? nomContact(r.salarie) || r.salarie.Email : '—'),
        h('td', null, r.debut ? texteDate(r.debut) : '—'),
        h('td', null, r.fin ? texteDate(r.fin) : '—'),
        h('td', null, r.tache ? lieuLisible(r.tache) || '—' : '—'),
        h('td', null, r.tache?.Titre || '—'),
        h('td', null, r.tache ? h('span', { className: 'badge badge-resolu' }, 'Prête') : h('span', { className: 'erreur-import' }, r.erreurs.join(' · '))))))
    etiqueterLignes(corps, titres)
    const erreur = h('p', { className: 'erreur', hidden: true })
    const importer = h('button', { className: 'bouton bouton-principal', type: 'button', disabled: pretes.length === 0, onClick: async () => {
      importer.disabled = true
      importer.textContent = 'Import en cours…'
      const taches = pretes.map((r) => r.tache)
      try {
        await importerTaches(d, taches)
      } catch (err) {
        erreur.textContent = err.message || 'L’import a échoué.'
        erreur.hidden = false
        importer.disabled = false
        importer.textContent = `Importer ${pretes.length} tâche${pretes.length > 1 ? 's' : ''}`
        return
      }
      fermer()
      await apres(taches).catch((err) => notifier(`Les tâches sont importées, mais l’affichage n’a pas pu être mis à jour : ${err.message}`, 'erreur'))
    } }, pretes.length ? `Importer ${pretes.length} tâche${pretes.length > 1 ? 's' : ''}` : 'Aucune tâche à importer')
    zone.replaceChildren(
      h('p', { className: 'sous-texte' }, 'Vérifie les dates (mois en toutes lettres) : Excel inverse parfois le jour et le mois.'),
      h('p', null, h('strong', null, `${resultats.length} ligne${resultats.length > 1 ? 's' : ''} : `),
        `${pretes.length} prête${pretes.length > 1 ? 's' : ''}`,
        resultats.length > pretes.length ? `, ${resultats.length - pretes.length} en erreur (elles ne seront pas importées ; corrige le fichier et recommence pour les ajouter)` : ''),
      h('div', { className: 'tableau-defilant' }, h('table', { className: 'tableau' }, h('thead', null, h('tr', null, titres.map((t) => h('th', null, t)))), corps)),
      erreur,
      h('div', { className: 'fiche-actions' }, importer, h('button', { className: 'bouton', type: 'button', onClick: choix }, 'Choisir un autre fichier')))
  }

  choix()
  const { fermer, section } = ouvrirPanneau('Importer des tâches', zone)
  section.classList.add('panneau-large')
}

/**
 * Modèle Excel : onglet « Tâches » (titres seuls, dates au format Texte), « Exemple » (jamais importé),
 * « Emplacements » (noms exacts à recopier, par chantier), « Salariés » (emails) et « Aide ».
 */
export async function telechargerModeleTaches(d) {
  const XLSX = await chargerXlsx()
  const nom = (table, id) => d.parId[table]?.get(id)?.Nom ?? ''
  const emplacements = [
    ...(d.Vestiaires ?? []).map((v) => [nom('Chantiers', v.Chantier), nom('Zones', d.parId.Bases_vie.get(v.Base_vie)?.Zone), nom('Bases_vie', v.Base_vie), nom('Etages', v.Etage), '', v.Nom]),
    ...(d.Pieces ?? []).map((p) => [nom('Chantiers', p.Chantier), nom('Zones', d.parId.Bases_vie.get(p.Base_vie)?.Zone), nom('Bases_vie', p.Base_vie), nom('Etages', p.Etage), p.Nom, '']),
  ].filter((e) => e[0]).sort((a, b) => a.join('|').localeCompare(b.join('|'))) // sans chantier : inutilisable à l'import
  const exemple = emplacements.find((e) => e[5]) ?? emplacements[0] ?? ['', '', '', '', '', ''] // de préférence un vestiaire
  const salaries = d.Utilisateurs.filter((u) => u.Profil === ROLE_SALARIE)
  const email = salaries[0]?.Email ?? ''
  const titres = COLONNES_IMPORT.map(([, titre]) => titre)
  const largeurs = [18, 18, 28, 18, 16, 14, 12, 16, 14, 30, 16, 40].map((wch) => ({ wch }))
  // Colonnes Date début et Date fin au format Texte (@) sur 300 lignes : Excel garde « 05/11/2026 08:00 » tel quel
  // au lieu d'en faire une date, qu'il lirait 11 mai sur un ordinateur réglé en mois/jour
  const taches = XLSX.utils.aoa_to_sheet([titres])
  for (let r = 1; r < 300; r++) for (const c of [0, 1]) taches[XLSX.utils.encode_cell({ r, c })] = { t: 's', v: '', z: '@' }
  taches['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 299, c: titres.length - 1 } })
  taches['!cols'] = largeurs
  const feuilleExemple = XLSX.utils.aoa_to_sheet([titres,
    ['03/11/2026 08:00', '03/11/2026 12:00', '', ...exemple, 'Nettoyage vestiaire', 'Nettoyage', 'Sols et bancs'],
    ['04/11/2026 13:30', '04/11/2026 17:00', email, exemple[0], '', '', '', '', '', 'Contrôle des casiers', 'Contrôle', 'Tâche d’un autre salarié (email)'],
    [], ['Exemple seulement : cet onglet n’est jamais importé. Recopie tes tâches dans l’onglet « Tâches ».']])
  feuilleExemple['!cols'] = largeurs
  const feuilleEmplacements = XLSX.utils.aoa_to_sheet([['Exploitation', 'Zone', 'Base vie', 'Étage', 'Pièce', 'Vestiaire'], ...emplacements])
  feuilleEmplacements['!cols'] = [20, 18, 16, 14, 18, 16].map((wch) => ({ wch }))
  const feuilleSalaries = XLSX.utils.aoa_to_sheet([['Salarié', 'Email (à recopier dans « Salarié (email) »)'], ...salaries.map((u) => [nomContact(u), u.Email])])
  feuilleSalaries['!cols'] = [{ wch: 26 }, { wch: 40 }]
  const aide = XLSX.utils.aoa_to_sheet([
    ['Import des tâches de l’emploi du temps'], [''],
    ['Une ligne = une tâche, dans l’onglet « Tâches ». Les lignes vides sont ignorées. L’onglet « Exemple » n’est jamais importé.'],
    ['Date début (obligatoire) et Date fin : JJ/MM/AAAA HH:MM, par exemple 03/11/2026 08:00 (colonnes au format Texte : Excel ne les transforme pas).'],
    ['Si tu colles des dates venant d’ailleurs, vérifie l’aperçu : il écrit le mois en toutes lettres (Excel inverse parfois jour et mois).'],
    ['Titre de tâche : obligatoire.'],
    ['Salarié (email) : laisser vide pour le salarié dont la fiche est ouverte ; sinon l’email de son compte (onglet « Salariés »).'],
    ['Emplacement : l’exploitation est obligatoire si un niveau est rempli. Recopier les noms exacts de l’onglet « Emplacements », de gauche à droite.'],
    ['Chaque niveau est cherché dans celui de gauche : zone dans l’exploitation, base vie dans la zone, étage dans la base vie, pièce ou vestiaire dans l’étage.'],
    ['Une case vide veut dire « tout ce niveau » : zone vide = toute l’exploitation, base vie vide = toute la zone, étage vide = toute la base vie, pièce et vestiaire vides = tout l’étage.'],
    ['Après une case vide, les cases à droite doivent rester vides. Remplir la pièce ou le vestiaire, pas les deux.'],
    ['Avant l’enregistrement, l’application montre un aperçu : les lignes en erreur ne sont pas importées.'],
  ])
  aide['!cols'] = [{ wch: 120 }]
  const classeur = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(classeur, taches, 'Tâches')
  XLSX.utils.book_append_sheet(classeur, feuilleExemple, 'Exemple')
  XLSX.utils.book_append_sheet(classeur, feuilleEmplacements, 'Emplacements')
  XLSX.utils.book_append_sheet(classeur, feuilleSalaries, 'Salariés')
  XLSX.utils.book_append_sheet(classeur, aide, 'Aide')
  XLSX.writeFile(classeur, 'modele-import-taches.xlsx')
}
