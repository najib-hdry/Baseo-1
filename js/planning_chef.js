// Planning des chefs d'équipe : créneaux de l'emploi du temps (table Emploi_du_temps, colonne Salarie = le chef),
// avec leurs émargements comme les tâches des salariés (le chef émarge lui-même, page Présence, si son compte a
// « Auto-émargement » ; son émargement est validé d'office).
// - Admin et RH, dans la fiche du chef (page Utilisateurs) : la semaine, ajout ponctuel (avec répétition chaque semaine),
//   modification, suppression, import en masse (Excel ou CSV) et modèle Excel ;
// - le chef d'équipe, page « Mon planning » : la même semaine, en lecture.
// Un créneau : Date_debut et Date_fin (même jour), Titre (intitulé), Chantier (exploitation, facultatif), Detail (commentaire).
import { h, icone, ouvrirPanneau, etiqueterLignes, fenetreSuppression, notifier } from './outils.js'
import { ajouterCreneaux, modifierCreneau, supprimerCreneaux, nomContact, idsDeListe, ROLE_CHEF } from './donnees.js'
import { chargerXlsx, normaliser } from './taches.js'

const JOURS_SEMAINE = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const MAX_REPETITIONS = 53 // créneau répété chaque semaine : un an au plus
const enDateCreneau = (v) => new Date(v * 1000) // colonnes Date et heure : secondes depuis 1970
const cleJourCreneau = (dt) => `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`
const heureCourte = (dt) => dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const deuxChiffresCreneau = (n) => String(n).padStart(2, '0')
// Lundi (0 h) de la semaine d'une date
const lundiDe = (dt) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - ((dt.getDay() + 6) % 7))
const plusJours = (dt, n) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n)
// « Semaine du 14 au 20 décembre 2026 » (« du 29 décembre au 4 janvier 2027 » à cheval sur deux mois)
function texteSemaine(lundi) {
  const dimanche = plusJours(lundi, 6)
  const debut = lundi.toLocaleDateString('fr-FR', lundi.getMonth() === dimanche.getMonth() ? { day: 'numeric' } : { day: 'numeric', month: 'long' })
  return `Semaine du ${debut} au ${dimanche.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`
}
const horairesCreneau = (t) => `${heureCourte(enDateCreneau(t.Date_debut))}${t.Date_fin ? ` – ${heureCourte(enDateCreneau(t.Date_fin))}` : ''}`
const creneauxDuChef = (d, chef) => (d.Emploi_du_temps ?? []).filter((t) => t.Salarie === chef.id && t.Date_debut).sort((a, b) => a.Date_debut - b.Date_debut)
const nomExploitation = (d, id) => (id ? d.parId.Chantiers?.get(id)?.Nom ?? '' : '')
// Même chef, même début et même intitulé : le créneau existe déjà
const memeCreneau = (a, b) => a.Date_debut === b.Date_debut && normaliser(a.Titre) === normaliser(b.Titre)

/**
 * Semaine du planning d'un chef d'équipe. `lire()` : données à jour ; `gestion` : ajout, import, modification et suppression
 * (Admin, RH) ; sinon lecture (le chef). `semaine` : une date de la semaine affichée (par défaut aujourd'hui) ;
 * `surSemaine(lundi)` : semaine changée ; `apresEcriture(creneaux)` : après un ajout, un import, une modification ou une suppression.
 * Autre usage (emploi du temps d'un salarié vu par son chef) : `taches(d)` donne les lignes affichées, `ouvrirCarte(t)` ouvre
 * une ligne touchée, `boutons()` remplace les boutons de gestion, `noms` adapte les textes (« tâche » au lieu de « créneau »).
 */
export function blocPlanningChef(lire, chef, { gestion = false, semaine = null, surSemaine = () => {}, apresEcriture = async () => {},
  taches = null, ouvrirCarte = null, boutons = null, noms = { un: 'créneau', plusieurs: 'créneaux', defaut: 'Créneau' } } = {}) {
  if (lire().absentes.has('Emploi_du_temps')) return h('p', { className: 'message' }, 'Ce document n’a pas de table Emploi du temps.')
  let lundi = lundiDe(semaine ?? new Date())
  const zone = h('div', { className: 'planning planning-chef' })
  const aller = (dt) => { lundi = lundiDe(dt); surSemaine(lundi); dessiner() }
  const ouvrir = ouvrirCarte ?? ((t) => (gestion ? ouvrirCreneauChef(lire, chef, apresEcriture, t) : ouvrirDetailCreneau(lire(), t)))
  const Un = noms.un[0].toUpperCase() + noms.un.slice(1)

  const carte = (d, t) => h('button', { className: 'creneau', type: 'button', onClick: () => ouvrir(t) },
    h('strong', { className: 'creneau-heure' }, horairesCreneau(t)),
    h('span', { className: 'creneau-titre' }, t.Titre || noms.defaut),
    nomExploitation(d, t.Chantier) && h('span', { className: 'creneau-lieu' }, icone('grue', 14), nomExploitation(d, t.Chantier)))

  function dessiner() {
    const d = lire()
    const tous = taches ? taches(d) : creneauxDuChef(d, chef)
    const jours = Array.from({ length: 7 }, (_, i) => plusJours(lundi, i))
    const finSemaine = plusJours(lundi, 7)
    const deLaSemaine = tous.filter((t) => { const dt = enDateCreneau(t.Date_debut); return dt >= lundi && dt < finSemaine })
    const auj = cleJourCreneau(new Date())
    // Semaine sans créneau : raccourcis vers le créneau précédent et le suivant
    const precedent = deLaSemaine.length === 0 && [...tous].reverse().find((t) => enDateCreneau(t.Date_debut) < lundi)
    const suivant = deLaSemaine.length === 0 && tous.find((t) => enDateCreneau(t.Date_debut) >= finSemaine)
    const dateLongue = (t) => enDateCreneau(t.Date_debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
    zone.replaceChildren(...[
      h('div', { className: 'planning-haut' },
        h('button', { className: 'bouton bouton-compact', type: 'button', 'aria-label': 'Semaine précédente', onClick: () => aller(plusJours(lundi, -7)) }, '‹'),
        h('h3', { className: 'planning-semaine' }, texteSemaine(lundi)),
        h('button', { className: 'bouton bouton-compact', type: 'button', 'aria-label': 'Semaine suivante', onClick: () => aller(plusJours(lundi, 7)) }, '›'),
        h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => aller(new Date()) }, 'Cette semaine'),
        boutons ? h('span', { className: 'planning-actions' }, ...boutons())
          : gestion && h('span', { className: 'planning-actions' },
            h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => telechargerModeleCreneaux(lire()).catch((err) => notifier(err.message, 'erreur')) }, 'Modèle Excel'),
            h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => ouvrirImportCreneaux(lire, chef, apresEcriture) }, 'Importer un fichier'),
            h('button', { className: 'bouton bouton-principal bouton-compact', type: 'button', onClick: () => ouvrirCreneauChef(lire, chef, apresEcriture) }, '＋ Nouveau créneau'))),
      h('p', { className: 'sous-texte' }, deLaSemaine.length === 0 ? `Aucun${noms.un === 'tâche' ? 'e' : ''} ${noms.un} cette semaine.`
        : `${deLaSemaine.length} ${deLaSemaine.length > 1 ? noms.plusieurs : noms.un} cette semaine.`),
      (precedent || suivant) && h('div', { className: 'planning-saut' },
        precedent && h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => aller(enDateCreneau(precedent.Date_debut)) }, `‹ ${Un} précédent${noms.un === 'tâche' ? 'e' : ''} : ${dateLongue(precedent)}`),
        suivant && h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => aller(enDateCreneau(suivant.Date_debut)) }, `${Un} suivant${noms.un === 'tâche' ? 'e' : ''} : ${dateLongue(suivant)} ›`)),
      h('div', { className: 'semaine' }, jours.map((jour, i) => {
        const duJour = deLaSemaine.filter((t) => cleJourCreneau(enDateCreneau(t.Date_debut)) === cleJourCreneau(jour))
        return h('section', { className: `semaine-jour${cleJourCreneau(jour) === auj ? ' aujourdhui' : ''}${duJour.length ? '' : ' vide'}` },
          h('h4', { className: 'semaine-jour-nom' }, `${JOURS_SEMAINE[i]} ${jour.getDate()}`),
          duJour.length ? duJour.map((t) => carte(d, t)) : h('p', { className: 'semaine-vide' }, '—'))
      })),
    ].filter(Boolean))
  }
  dessiner()
  return zone
}

// Créneau en lecture (le chef d'équipe) : date, horaires, exploitation, commentaire
function ouvrirDetailCreneau(d, t) {
  const ligne = (picto, libelle, valeur) => h('div', { className: 'tache-info' },
    h('span', { className: 'tache-info-picto' }, icone(picto, 26)),
    h('div', null, h('span', { className: 'tache-info-libelle' }, libelle), h('strong', null, valeur)))
  ouvrirPanneau(t.Titre || 'Créneau', h('div', { className: 'tache-fiche' },
    ligne('conges', 'Date', enDateCreneau(t.Date_debut).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })),
    ligne('en_cours', 'Horaires', horairesCreneau(t)),
    nomExploitation(d, t.Chantier) && ligne('grue', 'Exploitation', nomExploitation(d, t.Chantier)),
    t.Detail && ligne('note', 'Commentaire', t.Detail)))
}

/**
 * Fiche d'un créneau du chef `chef` : ajout (`creneau` absent, avec « Répéter chaque semaine jusqu'au… ») ou modification
 * et suppression. Un créneau déjà présent (même début, même intitulé) n'est pas ajouté deux fois. `apres(creneaux)` : après l'écriture.
 */
export function ouvrirCreneauChef(lire, chef, apres, creneau = null) {
  const d = lire()
  const debut0 = creneau ? enDateCreneau(creneau.Date_debut) : null
  const fin0 = creneau?.Date_fin ? enDateCreneau(creneau.Date_fin) : null
  const jourSaisie = (dt) => `${dt.getFullYear()}-${deuxChiffresCreneau(dt.getMonth() + 1)}-${deuxChiffresCreneau(dt.getDate())}`
  const heureSaisie = (dt) => `${deuxChiffresCreneau(dt.getHours())}:${deuxChiffresCreneau(dt.getMinutes())}`
  const champs = {
    jour: debut0 ? jourSaisie(debut0) : '', debut: debut0 ? heureSaisie(debut0) : '', fin: fin0 ? heureSaisie(fin0) : '',
    Titre: creneau?.Titre ?? '', Chantier: creneau?.Chantier || 0, Detail: creneau?.Detail ?? '', repeter: false, jusquau: '',
  }
  const nomChef = nomContact(chef) || chef.Email || 'ce chef d’équipe'

  // Exploitations : d'abord celles du chef, puis les autres
  const siennes = new Set(idsDeListe(chef.Chantiers))
  const parNom = (a, b) => String(a.Nom).localeCompare(String(b.Nom), 'fr', { numeric: true })
  const options = (liste) => liste.map((c) => h('option', { value: String(c.id), selected: c.id === champs.Chantier }, c.Nom || 'Sans nom'))
  const sesExploitations = d.Chantiers.filter((c) => siennes.has(c.id)).sort(parNom)
  const autres = d.Chantiers.filter((c) => !siennes.has(c.id)).sort(parNom)
  const exploitation = h('select', { className: 'champ', onChange: (e) => { champs.Chantier = Number(e.target.value) || 0 } },
    h('option', { value: '', selected: !champs.Chantier }, '— Aucune —'),
    sesExploitations.length && autres.length
      ? [h('optgroup', { label: `Exploitations de ${nomChef}` }, options(sesExploitations)), h('optgroup', { label: 'Autres exploitations' }, options(autres))]
      : options([...sesExploitations, ...autres]))

  const champ = (libelle, cle, attributs = {}) => h('label', { className: 'champ-groupe' }, libelle,
    h('input', { className: 'champ', autocomplete: 'off', value: champs[cle], ...attributs, onInput: (e) => { champs[cle] = e.target.value } }))
  const jusquau = h('label', { className: 'champ-groupe', hidden: true }, 'Jusqu’au (inclus) *',
    h('input', { className: 'champ', type: 'date', onInput: (e) => { champs.jusquau = e.target.value } }))
  const repetition = !creneau && h('div', { className: 'champ-groupe' },
    h('label', { className: 'case' }, h('input', { type: 'checkbox', onChange: (e) => { champs.repeter = e.target.checked; jusquau.hidden = !e.target.checked } }),
      'Répéter chaque semaine (même jour, mêmes heures)'),
    jusquau)

  const erreur = h('p', { className: 'erreur', hidden: true })
  const libelleValider = creneau ? 'Enregistrer' : 'Ajouter le créneau'
  const valider = h('button', { className: 'bouton bouton-principal', type: 'submit' }, libelleValider)
  const echec = (texte) => { erreur.textContent = texte; erreur.hidden = false }

  const formulaire = h('form', { className: 'formulaire', onSubmit: async (e) => {
    e.preventDefault()
    erreur.hidden = true
    const [a, m, j] = champs.jour.split('-').map(Number)
    const minutes = (heure) => { const [hh, mi] = String(heure).split(':').map(Number); return hh * 60 + mi }
    const probleme = !champs.jour ? 'La date est obligatoire.'
      : !champs.debut ? 'L’heure de début est obligatoire.'
        : !champs.fin ? 'L’heure de fin est obligatoire.'
          : minutes(champs.fin) <= minutes(champs.debut) ? 'L’heure de fin doit être après l’heure de début.'
            : !champs.Titre.trim() ? 'L’intitulé est obligatoire.'
              : champs.repeter && !champs.jusquau ? 'Indique jusqu’à quelle date répéter le créneau.'
                : champs.repeter && champs.jusquau < champs.jour ? 'La date de fin de répétition est avant la date du créneau.' : null
    if (probleme) return echec(probleme)
    // Une date par semaine, du jour choisi jusqu'au jour indiqué (inclus)
    const semaines = []
    const [fa, fm, fj] = (champs.repeter ? champs.jusquau : champs.jour).split('-').map(Number)
    const limite = new Date(fa, fm - 1, fj, 23, 59)
    for (let k = 0; new Date(a, m - 1, j + 7 * k) <= limite; k++) {
      if (k >= MAX_REPETITIONS) return echec(`Au plus ${MAX_REPETITIONS} semaines : choisis une date de fin plus proche.`)
      semaines.push(k)
    }
    const aLHeure = (k, heure) => new Date(a, m - 1, j + 7 * k, Math.floor(minutes(heure) / 60), minutes(heure) % 60).getTime() / 1000
    const valeurs = (k) => ({ Date_debut: aLHeure(k, champs.debut), Date_fin: aLHeure(k, champs.fin), Chantier: champs.Chantier || 0,
      Titre: champs.Titre.trim(), Detail: champs.Detail.trim() })
    const existants = creneauxDuChef(d, chef).filter((t) => t.id !== creneau?.id)
    let nouveaux = []
    let ignores = 0
    if (creneau) {
      if (existants.some((t) => memeCreneau(t, valeurs(0)))) return echec('Un créneau avec le même début et le même intitulé existe déjà.')
    } else {
      const candidats = semaines.map((k) => ({ Salarie: chef.id, ...valeurs(k) }))
      nouveaux = candidats.filter((c) => !existants.some((t) => memeCreneau(t, c)))
      ignores = candidats.length - nouveaux.length
      if (nouveaux.length === 0) return echec(candidats.length > 1 ? 'Tous ces créneaux existent déjà.' : 'Ce créneau existe déjà (même début, même intitulé).')
    }
    valider.disabled = true
    valider.textContent = 'Enregistrement…'
    try {
      if (creneau) await modifierCreneau(d, creneau.id, { Salarie: chef.id, ...valeurs(0) })
      else await ajouterCreneaux(d, nouveaux)
    } catch (err) {
      echec(err.message || 'L’enregistrement a échoué.')
      valider.disabled = false
      valider.textContent = libelleValider
      return
    }
    fermer()
    notifier(creneau ? 'Créneau enregistré ✓'
      : `${nouveaux.length > 1 ? `${nouveaux.length} créneaux ajoutés` : 'Créneau ajouté'} ✓${ignores ? ` (${ignores} déjà présent${ignores > 1 ? 's' : ''}, non ajouté${ignores > 1 ? 's' : ''})` : ''}`)
    await apres(creneau ? [{ ...creneau, ...valeurs(0) }] : nouveaux)
      .catch((err) => notifier(`Le créneau est enregistré, mais l’affichage n’a pas pu être mis à jour : ${err.message}`, 'erreur'))
  } },
  h('p', { className: 'sous-texte' }, `Planning de ${nomChef}.`),
  h('div', { className: 'grille-3' },
    champ('Date *', 'jour', { type: 'date', required: true }),
    champ('De *', 'debut', { type: 'time', required: true }),
    champ('À *', 'fin', { type: 'time', required: true })),
  champ('Intitulé *', 'Titre', { required: true, placeholder: 'Ex. : Réunion de chantier' }),
  h('label', { className: 'champ-groupe' }, 'Exploitation', exploitation),
  h('label', { className: 'champ-groupe' }, 'Commentaire',
    h('textarea', { className: 'champ champ-texte', value: champs.Detail, onInput: (e) => { champs.Detail = e.target.value } })),
  repetition, erreur,
  h('div', { className: 'fiche-actions fiche-actions-creneau' },
    creneau && h('button', { className: 'bouton bouton-danger', type: 'button', onClick: () => ouvrirDepuis(() => fenetreSuppression(
      `Supprimer le créneau « ${creneau.Titre || 'sans intitulé'} » ?`,
      [h('p', null, `${enDateCreneau(creneau.Date_debut).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}, ${horairesCreneau(creneau)}.`)],
      [['Supprimer définitivement', 'bouton-danger', () => supprimerCreneaux(lire(), [creneau.id])]],
      () => apres([]))) }, 'Supprimer'),
    valider))

  const { fermer, ouvrirDepuis } = ouvrirPanneau(creneau ? 'Modifier le créneau' : 'Nouveau créneau', formulaire)
}

// ---- Import en masse : Excel (.xlsx) ou CSV, une ligne par créneau ----

// Colonnes du fichier : [clé, titre dans le modèle, autres titres acceptés (normalisés)]
const COLONNES_CRENEAUX = [
  ['jour', 'Date', ['jour']],
  ['debut', 'Début', ['heure debut', 'de']],
  ['fin', 'Fin', ['heure fin', 'a']],
  ['Titre', 'Intitulé', ['titre', 'intitule du creneau']],
  ['Chantier', 'Exploitation', ['chantier']],
  ['Detail', 'Commentaire', ['detail', 'commentaires']],
]

// Date d'une cellule : nombre Excel ou texte « JJ/MM/AAAA » / « AAAA-MM-JJ » → Date locale à 0 h (null si vide, undefined si illisible)
function lireJourCreneau(v) {
  if (v === '' || v == null) return null
  const date = (a, m, j) => { const dt = new Date(a, m - 1, j); return dt.getFullYear() === a && dt.getMonth() === m - 1 && dt.getDate() === j ? dt : undefined }
  if (typeof v === 'number') {
    const jour = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000)
    return date(jour.getUTCFullYear(), jour.getUTCMonth() + 1, jour.getUTCDate())
  }
  const t = String(v).trim()
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (m) return date(+m[3], +m[2], +m[1])
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) return date(+m[1], +m[2], +m[3])
  return undefined
}
// Heure d'une cellule : fraction de jour Excel ou texte « 7:30 », « 07h30 », « 7h » → minutes depuis minuit (null si vide, undefined si illisible)
function lireHeureCreneau(v) {
  if (v === '' || v == null) return null
  if (typeof v === 'number') {
    const minutes = Math.round((v - Math.floor(v)) * 1440)
    return minutes < 1440 ? minutes : undefined
  }
  const m = String(v).trim().match(/^(\d{1,2})\s*[:hH]\s*(\d{2})?(?::\d{2})?$/)
  if (!m || +m[1] > 23 || +(m[2] ?? 0) > 59) return undefined
  return +m[1] * 60 + +(m[2] ?? 0)
}

// Lignes du premier onglet (« Créneaux » s'il existe) : la ligne de titres est la première qui contient « Date » et « Début »
async function lireFichierCreneaux(fichier) {
  const XLSX = await chargerXlsx()
  const octets = await fichier.arrayBuffer()
  // CSV : UTF-8 (avec ou sans BOM) ou, à défaut, Windows-1252 (CSV d'Excel « ANSI »), pour garder les accents
  const csv = /\.(csv|txt)$/i.test(fichier.name)
  let texteCsv = null
  if (csv) try { texteCsv = new TextDecoder('utf-8', { fatal: true }).decode(octets) } catch { texteCsv = new TextDecoder('windows-1252').decode(octets) }
  const classeur = csv ? XLSX.read(texteCsv, { type: 'string', raw: true }) : XLSX.read(octets, { type: 'array', raw: true })
  const feuille = classeur.Sheets[classeur.SheetNames.find((n) => normaliser(n) === 'creneaux') ?? classeur.SheetNames[0]]
  const lignes = XLSX.utils.sheet_to_json(feuille, { header: 1, raw: true, defval: '' })
  const iTitres = lignes.findIndex((l) => l.some((c) => normaliser(c) === 'date') && l.some((c) => ['debut', 'heure debut'].includes(normaliser(c))))
  if (iTitres < 0) throw new Error('Colonnes « Date » et « Début » introuvables : utilise le modèle.')
  const titres = lignes[iTitres].map(normaliser)
  const position = Object.fromEntries(COLONNES_CRENEAUX.map(([cle, titre, autres]) => [cle, titres.findIndex((t) => t === normaliser(titre) || autres.includes(t))]))
  return lignes.slice(iTitres + 1)
    .map((cellules, i) => ({ numero: iTitres + i + 2, ...Object.fromEntries(COLONNES_CRENEAUX.map(([cle]) => [cle, position[cle] >= 0 ? cellules[position[cle]] : ''])) }))
    .filter((l) => COLONNES_CRENEAUX.some(([cle]) => String(l[cle] ?? '').trim() !== '')) // lignes vides ignorées
}

// Ligne du fichier → { creneau } ou { erreurs }
function analyserCreneau(d, chef, l) {
  const erreurs = []
  const texte = (cle) => String(l[cle] ?? '').trim()
  const jour = lireJourCreneau(l.jour)
  const debut = lireHeureCreneau(l.debut)
  const fin = lireHeureCreneau(l.fin)
  if (!jour) erreurs.push(jour === undefined ? `Date illisible (« ${texte('jour')} »)` : 'Date manquante')
  if (debut == null) erreurs.push(debut === undefined ? `Début illisible (« ${texte('debut')} »)` : 'Début manquant')
  if (fin == null) erreurs.push(fin === undefined ? `Fin illisible (« ${texte('fin')} »)` : 'Fin manquante')
  if (debut != null && fin != null && fin <= debut) erreurs.push('Fin avant ou égale au début')
  if (!texte('Titre')) erreurs.push('Intitulé manquant')
  let chantier = 0
  if (texte('Chantier')) {
    const trouves = d.Chantiers.filter((c) => normaliser(c.Nom) === normaliser(texte('Chantier')))
    if (trouves.length !== 1) erreurs.push(`Exploitation « ${texte('Chantier')} » ${trouves.length ? 'existe plusieurs fois' : 'introuvable'}`)
    else chantier = trouves[0].id
  }
  if (erreurs.length) return { erreurs }
  const aLHeure = (minutes) => new Date(jour.getFullYear(), jour.getMonth(), jour.getDate(), Math.floor(minutes / 60), minutes % 60).getTime() / 1000
  return { creneau: { Salarie: chef.id, Date_debut: aLHeure(debut), Date_fin: aLHeure(fin), Chantier: chantier, Titre: texte('Titre'), Detail: texte('Detail') } }
}

/**
 * Fenêtre d'import des créneaux du chef `chef` : choix du fichier, aperçu ligne par ligne (prêt, déjà présent ou erreurs),
 * puis import des lignes prêtes. `apres(creneaux)` : après l'import.
 */
export function ouvrirImportCreneaux(lire, chef, apres) {
  const zone = h('div', { className: 'formulaire' })
  const nomChef = nomContact(chef) || chef.Email || 'ce chef d’équipe'

  const choix = () => zone.replaceChildren(
    h('p', null, `Importe un fichier Excel (.xlsx) ou CSV au format du modèle : chaque ligne devient un créneau du planning de ${nomChef}.`),
    h('label', { className: 'zone-fichier' },
      h('span', { className: 'bouton bouton-compact' }, 'Choisir le fichier'),
      h('span', { className: 'sous-texte' }, 'Excel (.xlsx) ou CSV'),
      h('input', { type: 'file', hidden: true, accept: '.xlsx,.xls,.csv', onChange: (e) => e.target.files?.[0] && apercu(e.target.files[0]) })),
    h('button', { className: 'bouton', type: 'button', onClick: () => telechargerModeleCreneaux(lire()).catch((err) => notifier(err.message, 'erreur')) }, 'Télécharger le modèle Excel'))

  async function apercu(fichier) {
    const d = lire()
    zone.replaceChildren(h('p', { className: 'attente' }, `Lecture de ${fichier.name}…`))
    let lignes
    try {
      lignes = await lireFichierCreneaux(fichier)
    } catch (err) {
      zone.replaceChildren(h('p', { className: 'erreur' }, err.message || 'Le fichier n’a pas pu être lu.'),
        h('button', { className: 'bouton', type: 'button', onClick: choix }, 'Choisir un autre fichier'))
      return
    }
    // Déjà présent : dans le planning ou plus haut dans le fichier (même début, même intitulé)
    const existants = creneauxDuChef(d, chef)
    const vus = []
    const resultats = lignes.map((l) => {
      const r = { numero: l.numero, ...analyserCreneau(d, chef, l) }
      if (r.creneau && [...existants, ...vus].some((t) => memeCreneau(t, r.creneau))) r.deja = true
      else if (r.creneau) vus.push(r.creneau)
      return r
    })
    const pretes = resultats.filter((r) => r.creneau && !r.deja)
    const dejaPresents = resultats.filter((r) => r.deja).length
    const enErreur = resultats.filter((r) => r.erreurs).length
    const titres = ['Ligne', 'Date', 'Horaires', 'Intitulé', 'Exploitation', 'Statut']
    const corps = h('tbody', null, resultats.length === 0
      ? h('tr', null, h('td', { className: 'tableau-vide', colSpan: titres.length }, 'Aucun créneau dans le fichier.'))
      : resultats.map((r) => h('tr', { className: r.erreurs ? 'ligne-erreur' : '' },
        h('td', null, r.numero),
        h('td', null, r.creneau ? enDateCreneau(r.creneau.Date_debut).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : '—'),
        h('td', null, r.creneau ? horairesCreneau(r.creneau) : '—'),
        h('td', null, r.creneau?.Titre || '—'),
        h('td', null, r.creneau ? nomExploitation(d, r.creneau.Chantier) || '—' : '—'),
        h('td', null, r.erreurs ? h('span', { className: 'erreur-import' }, r.erreurs.join(' · '))
          : r.deja ? h('span', { className: 'badge badge-termine' }, 'Déjà présent') : h('span', { className: 'badge badge-resolu' }, 'Prêt')))))
    etiqueterLignes(corps, titres)
    const erreur = h('p', { className: 'erreur', hidden: true })
    const libelle = pretes.length ? `Importer ${pretes.length} créneau${pretes.length > 1 ? 'x' : ''}` : 'Aucun créneau à importer'
    const importer = h('button', { className: 'bouton bouton-principal', type: 'button', disabled: pretes.length === 0, onClick: async () => {
      importer.disabled = true
      importer.textContent = 'Import en cours…'
      const creneaux = pretes.map((r) => r.creneau)
      try {
        await ajouterCreneaux(lire(), creneaux)
      } catch (err) {
        erreur.textContent = err.message || 'L’import a échoué.'
        erreur.hidden = false
        importer.disabled = false
        importer.textContent = libelle
        return
      }
      fermer()
      notifier(`${creneaux.length} créneau${creneaux.length > 1 ? 'x importés' : ' importé'} ✓`)
      await apres(creneaux).catch((err) => notifier(`Les créneaux sont importés, mais l’affichage n’a pas pu être mis à jour : ${err.message}`, 'erreur'))
    } }, libelle)
    zone.replaceChildren(
      h('p', { className: 'sous-texte' }, 'Vérifie les dates (mois en toutes lettres) : Excel inverse parfois le jour et le mois.'),
      h('p', null, h('strong', null, `${resultats.length} ligne${resultats.length > 1 ? 's' : ''} : `),
        `${pretes.length} prête${pretes.length > 1 ? 's' : ''}`,
        dejaPresents ? `, ${dejaPresents} déjà présente${dejaPresents > 1 ? 's' : ''} (non importée${dejaPresents > 1 ? 's' : ''})` : '',
        enErreur ? `, ${enErreur} en erreur (non importée${enErreur > 1 ? 's' : ''} ; corrige le fichier et recommence pour les ajouter)` : ''),
      h('div', { className: 'tableau-defilant' }, h('table', { className: 'tableau' }, h('thead', null, h('tr', null, titres.map((t) => h('th', null, t)))), corps)),
      erreur,
      h('div', { className: 'fiche-actions' }, importer, h('button', { className: 'bouton', type: 'button', onClick: choix }, 'Choisir un autre fichier')))
  }

  choix()
  const { fermer, section } = ouvrirPanneau(`Importer le planning · ${nomChef}`, zone)
  section.classList.add('panneau-large')
}

/**
 * Modèle Excel : onglet « Créneaux » (titres seuls ; Date, Début et Fin au format Texte), « Exemple » (jamais importé),
 * « Exploitations » (noms exacts à recopier) et « Aide ».
 */
export async function telechargerModeleCreneaux(d) {
  const XLSX = await chargerXlsx()
  const titres = COLONNES_CRENEAUX.map(([, titre]) => titre)
  const largeurs = [14, 10, 10, 34, 24, 40].map((wch) => ({ wch }))
  const exploitations = d.Chantiers.map((c) => c.Nom).filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
  // Date, Début et Fin au format Texte (@) sur 300 lignes : Excel garde « 15/12/2026 » et « 07:30 » tels quels
  const creneaux = XLSX.utils.aoa_to_sheet([titres])
  for (let r = 1; r < 300; r++) for (const c of [0, 1, 2]) creneaux[XLSX.utils.encode_cell({ r, c })] = { t: 's', v: '', z: '@' }
  creneaux['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 299, c: titres.length - 1 } })
  creneaux['!cols'] = largeurs
  const exemple = XLSX.utils.aoa_to_sheet([titres,
    ['15/12/2026', '07:30', '09:00', 'Réunion de chantier', exploitations[0] ?? '', ''],
    ['16/12/2026', '10:00', '12:00', 'Tournée des vestiaires', exploitations[0] ?? '', 'Bâtiment B'],
    [], ['Exemple seulement : cet onglet n’est jamais importé. Recopie les créneaux dans l’onglet « Créneaux ».']])
  exemple['!cols'] = largeurs
  const feuilleExploitations = XLSX.utils.aoa_to_sheet([['Exploitation (nom exact à recopier)'], ...exploitations.map((n) => [n])])
  feuilleExploitations['!cols'] = [{ wch: 40 }]
  const aide = XLSX.utils.aoa_to_sheet([
    ['Import du planning d’un chef d’équipe'], [''],
    ['Une ligne = un créneau, dans l’onglet « Créneaux ». Les lignes vides sont ignorées. L’onglet « Exemple » n’est jamais importé.'],
    ['Date (obligatoire) : JJ/MM/AAAA, par exemple 15/12/2026.'],
    ['Début et Fin (obligatoires) : HH:MM, par exemple 07:30. La fin doit être après le début, le même jour.'],
    ['Intitulé : obligatoire. Exploitation : facultative, nom exact de l’onglet « Exploitations ». Commentaire : facultatif.'],
    ['Les créneaux sont ajoutés au planning du chef d’équipe dont la fiche est ouverte.'],
    ['Un créneau déjà présent (même date, même heure de début, même intitulé) n’est pas ajouté deux fois.'],
    ['Avant l’enregistrement, l’application montre un aperçu : les lignes en erreur ne sont pas importées.'],
  ])
  aide['!cols'] = [{ wch: 110 }]
  const classeur = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(classeur, creneaux, 'Créneaux')
  XLSX.utils.book_append_sheet(classeur, exemple, 'Exemple')
  XLSX.utils.book_append_sheet(classeur, feuilleExploitations, 'Exploitations')
  XLSX.utils.book_append_sheet(classeur, aide, 'Aide')
  XLSX.writeFile(classeur, 'modele-planning-chef-equipe.xlsx')
}

// ---- Page « Mon planning » (chef d'équipe) : sa semaine, en lecture ----

export function creerEcranPlanningChef(racine) {
  let d = null
  let semaine = null // semaine affichée, gardée quand les données se rechargent

  function rendre() {
    if (!d) return
    if (d.moi.profil !== ROLE_CHEF) {
      racine.replaceChildren(h('p', { className: 'message' }, 'Page réservée aux chefs d’équipe.'))
      return
    }
    const chef = d.parId.Utilisateurs?.get(d.moi.id) ?? { id: d.moi.id }
    racine.replaceChildren(h('section', { className: 'carte-tableau carte-planning' },
      blocPlanningChef(() => d, chef, { semaine, surSemaine: (lundi) => { semaine = lundi } })))
  }

  return {
    afficher(donnees) {
      d = donnees
      rendre()
    },
    accueil() {
      rendre()
    },
  }
}
