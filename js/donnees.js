// Accès aux tables du document Grist « Casiers chantier »
/* global grist */
import { versGrist, depuisGrist } from './outils.js'

const TABLES = ['Chantiers', 'Zones', 'Bases_vie', 'Etages', 'Vestiaires', 'Pieces', 'Casiers',
  'Entreprises', 'Intervenants', 'Attributions', 'Incidents', 'Controles_nettoyage', 'Maintenance', 'Postes', 'Sous_traitants', 'Candidats', 'Nationalites', 'Utilisateurs', 'Entretiens', 'Documents', 'Contacts', 'Contrats', 'Suivi_d_insertion', 'Emploi_du_temps', 'Emargement_Salarie', 'Acompte', 'Demande_de_conge', 'Chantier_Entreprise', 'Chantier_Sous_traitant', 'Stock', 'Stock_Source', 'Stock_Type', 'Stock_Reference', 'Stock_Elements', 'Stock_Transferes', 'Communication', 'Cahier_de_charge']
const OPTIONNELLES = ['Zones', 'Controles_nettoyage', 'Maintenance', 'Postes', 'Sous_traitants', 'Candidats', 'Nationalites', 'Utilisateurs', 'Entretiens', 'Documents', 'Contacts', 'Contrats', 'Suivi_d_insertion', 'Emploi_du_temps', 'Emargement_Salarie', 'Acompte', 'Demande_de_conge', 'Chantier_Entreprise', 'Chantier_Sous_traitant', 'Stock', 'Stock_Source', 'Stock_Type', 'Stock_Reference', 'Stock_Elements', 'Stock_Transferes', 'Communication', 'Cahier_de_charge'] // absentes des documents plus anciens

// Table au format colonnes ({ id: [...], Nom: [...] }) → liste d'objets
function enLignes(table) {
  return table.id.map((_, i) => Object.fromEntries(Object.keys(table).map((col) => [col, table[col][i]])))
}

// Profil de la personne connectée : { profil: 'Admin' | 'Chef d’équipe' | 'Salarié' | 'RH' | 'CIP' | 'Client', nom },
// { refus: message } si le profil ne peut pas être vérifié, ou null si aucun accès.
// - Acces_complet n'est lisible que par les admins (règles d'accès) : seule source du profil Admin.
//   Un rôle « Admin » écrit dans Utilisateurs sans cet accès est refusé (sinon un RH pourrait se le donner).
// - Sa ligne de Utilisateurs : celle dont la colonne repère `Compte_connecte` est lisible (les règles d'accès
//   la masquent sur les lignes des autres) ; sans cette colonne, la seule ligne visible.
// - Une erreur de lecture ne donne jamais l'accès : un second essai, puis un message.
async function lireProfil() {
  const admin = await grist.docApi.fetchTable('Acces_complet').then((t) => t.id.length > 0).catch(() => false)
  if (admin) return { profil: 'Admin', nom: null }
  const lire = () => grist.docApi.fetchTable('Utilisateurs')
  let lignes
  try {
    lignes = enLignes(await lire().catch(lire))
  } catch {
    return { refus: 'Impossible de vérifier ton profil. Recharge la page ; si le message reste, demande à l’administrateur de vérifier ton accès.' }
  }
  // Une valeur masquée par les règles d'accès n'est pas un texte (Grist envoie ['C'])
  const avecRepere = lignes.length > 0 && 'Compte_connecte' in lignes[0]
  const miennes = avecRepere ? lignes.filter((l) => typeof l.Compte_connecte === 'string' && l.Compte_connecte.trim()) : lignes
  if (miennes.length > 1) return { refus: 'Les règles d’accès de la table Utilisateurs sont à corriger : plusieurs lignes semblent être la tienne. Préviens l’administrateur.' }
  const moi = miennes[0]?.Actif ? miennes[0] : null
  if (moi?.Profil === 'Admin') return { refus: 'Ton compte a le rôle Admin dans Utilisateurs, mais pas l’accès administrateur du document. Préviens l’administrateur.' }
  return ROLES.includes(moi?.Profil) ? { profil: moi.Profil, nom: [moi.Prenom, moi.Nom].filter(Boolean).join(' ') || null, id: moi.id,
    incidents: Boolean(moi.Gestion_incidents_autorisee), casiers: Boolean(moi.Gestion_casiers_autorisee),
    nettoyage: moi.Gestion_nettoyage_autorisee === true, maintenance: moi.Gestion_maintenance_autorisee === true,
    emargement: Boolean(moi.Auto_emargement_autorise), chantiers: idsDeListe(moi.Chantiers),
    // `=== true` : une case masquée par les règles d'accès arrive en ['C'] et n'ouvre rien
    pagesClient: AUTORISATIONS_CLIENT.filter(([col]) => moi[col] === true).map(([, , page]) => page) } : null
}

// Chef d'équipe et admin : hors service, suivi des incidents ; les autres rôles déclarent seulement
export const peutGerer = (d) => ['Admin', 'Chef d’équipe'].includes(d.moi?.profil)
// Marquer un incident résolu : chef d'équipe, admin, ou salarié dont le compte a « Gestion des incidents autorisée »
// (l'autorisation ne compte que pour le profil Salarié)
export const peutResoudre = (d) => peutGerer(d) || (d.moi?.profil === ROLE_SALARIE && Boolean(d.moi.incidents))
// Pages et actions réservées au profil Admin (`d` peut être null avant le premier chargement)
export const estAdmin = (d) => d?.moi?.profil === 'Admin'

// Matrice des pages par profil : 'gestion' (tout) ou 'lecture' ; un profil absent n'a pas la page.
// Les pages du terrain (Mes tâches, Présence…) sont réservées par `profils` dans PAGES (app.js).
// Chef d'équipe et Salarié gardent les pages du chantier ; leurs boutons dépendent de peutGerer et des autorisations.
export const ROLE_CHEF = 'Chef d’équipe'
export const ROLE_SALARIE = 'Salarié'
export const ROLE_CLIENT = 'Client'
// Profils qui font leurs propres demandes de congé et d'acompte (page « Congé et acompte »)
export const PROFILS_DEMANDEURS = [ROLE_SALARIE, ROLE_CHEF]
const GESTION = 'gestion'
const LECTURE = 'lecture'
const ACCES_PAGES = {
  tableau_bord: { Admin: GESTION, RH: LECTURE, [ROLE_CLIENT]: LECTURE },
  chantiers: { Admin: GESTION, RH: LECTURE, 'Chef d’équipe': LECTURE },
  casiers: { Admin: GESTION, 'Chef d’équipe': GESTION, Salarié: GESTION, [ROLE_CLIENT]: LECTURE },
  incidents: { Admin: GESTION, RH: LECTURE, 'Chef d’équipe': GESTION, Salarié: GESTION, [ROLE_CLIENT]: LECTURE }, // RH : lecture et attribution
  nettoyage: { Admin: GESTION, 'Chef d’équipe': GESTION, Salarié: GESTION, [ROLE_CLIENT]: LECTURE },
  maintenance: { Admin: GESTION, 'Chef d’équipe': GESTION, Salarié: GESTION, [ROLE_CLIENT]: LECTURE },
  communication: { Admin: GESTION, RH: GESTION, CIP: LECTURE },
  cahiers_charge: { Admin: GESTION, RH: GESTION, 'Chef d’équipe': LECTURE }, // Chef : ses cahiers de charge, en lecture
  formation: { Admin: GESTION, RH: GESTION, CIP: LECTURE, 'Chef d’équipe': LECTURE, Salarié: LECTURE }, // page en préparation
  utilisateurs: { Admin: GESTION, RH: GESTION },
  postes: { Admin: GESTION, RH: GESTION, CIP: GESTION },
  candidats: { Admin: GESTION, RH: GESTION, CIP: GESTION },
  emargements: { Admin: GESTION, RH: GESTION, CIP: LECTURE, 'Chef d’équipe': GESTION }, // Chef : son équipe, vue téléphone
  conges: { Admin: GESTION, RH: GESTION },
  acomptes: { Admin: GESTION, RH: GESTION },
  stocks: { Admin: GESTION, 'Chef d’équipe': GESTION, [ROLE_CLIENT]: LECTURE }, // Chef : entrées / sorties, articles, pas les stocks eux-mêmes
  catalogue: { Admin: GESTION, 'Chef d’équipe': GESTION }, // Chef : ajouter et modifier des articles, pas les supprimer (stocks.js)
  entreprises: { Admin: GESTION },
  sous_traitants: { Admin: GESTION },
}
// Accès de la personne connectée à la page `cle` : 'gestion', 'lecture' ou null.
// Client : Casiers, Incidents, Stocks, Maintenance et Nettoyage seulement si la case de son compte est cochée ;
// Salarié : Casiers, Incidents, Nettoyage et Maintenance seulement avec la case « Gestion des … » de son compte
// (comme ses raccourcis de Mes tâches)
const AUTORISATION_PAGE_SALARIE = { casiers: 'casiers', incidents: 'incidents', nettoyage: 'nettoyage', maintenance: 'maintenance' }
export const accesPage = (d, cle) => {
  const acces = ACCES_PAGES[cle]?.[d?.moi?.profil] ?? null
  const refuseAuClient = d?.moi?.profil === ROLE_CLIENT && PAGES_CASE_CLIENT.has(cle) && !d.moi.pagesClient?.includes(cle)
  const refuseAuSalarie = d?.moi?.profil === ROLE_SALARIE && AUTORISATION_PAGE_SALARIE[cle] && !d.moi[AUTORISATION_PAGE_SALARIE[cle]]
  return refuseAuClient || refuseAuSalarie ? null : acces
}
// Blocs du tableau de bord qui dépendent d'une page : affichés seulement si la page est ouverte à la personne
export const PAGE_DU_BLOC = { casiers: 'casiers', incidents: 'incidents', stock: 'stocks' }
// Page `cle` en gestion : boutons d'ajout, de modification et de suppression ; en lecture, la page se consulte seulement
export const peutModifier = (d, cle) => accesPage(d, cle) === GESTION
// Attribuer un incident à des salariés : chef d'équipe, admin et RH
export const peutAttribuer = (d) => peutGerer(d) || d?.moi?.profil === 'RH'
// Source de stock « propreté » (accents et majuscules ignorés) : les seuls articles que voit le Client
export const estSourceProprete = (d, sourceId) =>
  /propret/i.test((d.parId.Stock_Source?.get(sourceId)?.Source ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
// Profils limités à leurs chantiers et au stock de propreté (tableau de bord, stocks) ; les autres voient tout
const PROFILS_LIMITES = [ROLE_CLIENT]
// Chantiers de la personne connectée (ensemble d'identifiants) si son profil y est limité, sinon null : tous les chantiers
export const chantiersLimites = (d) => (PROFILS_LIMITES.includes(d?.moi?.profil) ? new Set(d.moi.chantiers) : null)
export const limiteAuStockProprete = (d) => PROFILS_LIMITES.includes(d?.moi?.profil)
// Blocs du tableau de bord par profil (tuile et section) ; l'Admin les voit tous
export const BLOCS_TABLEAU_BORD = {
  RH: ['salaries', 'alertes', 'conges', 'acomptes'],
  [ROLE_CLIENT]: ['casiers', 'incidents', 'stock'],
}

// Page ouverte au démarrage quand ce n'est pas la première du menu
export const PAGE_ACCUEIL = { CIP: 'postes', 'Chef d’équipe': 'chantiers' }
// Chantier d'un incident : celui de son casier ou de sa pièce, sinon celui noté sur l'incident
export const chantierDeIncident = (d, i) => d.parId.Casiers.get(i.Casier)?.Chantier ?? d.parId.Pieces.get(i.Piece)?.Chantier ?? i.Chantier

// Charge toutes les tables et prépare les index utiles aux écrans ; `moi` null = pas d'accès
export async function chargerTout() {
  const moi = await lireProfil()
  if (!moi?.profil) return { moi: null, refus: moi?.refus }
  const absentes = new Set()
  // Table interdite en lecture par les règles d'accès (ex. Casiers pour le CIP) : vide, comme une table absente ;
  // une autre erreur sur une table obligatoire arrête le chargement
  const brutes = await Promise.all(TABLES.map((t) => grist.docApi.fetchTable(t).catch((e) => {
    if (!OPTIONNELLES.includes(t) && !/access rules/i.test(e?.message ?? '')) throw e
    absentes.add(t)
    return { id: [] }
  })))
  const d = Object.fromEntries(TABLES.map((t, i) => [t, enLignes(brutes[i])]))
  d.absentes = absentes
  d.moi = moi
  // Chef d'équipe : seulement ses chantiers (colonne Chantiers de sa fiche), sur toutes ses pages
  if (moi.profil === ROLE_CHEF) d.Chantiers = d.Chantiers.filter((c) => moi.chantiers.includes(c.id))

  d.parId = Object.fromEntries(TABLES.map((t) => [t, new Map(d[t].map((r) => [r.id, r]))]))
  d.Zones.sort((a, b) => String(a.Nom).localeCompare(String(b.Nom)))
  d.Etages.sort((a, b) => (a.Niveau ?? 0) - (b.Niveau ?? 0))
  d.Vestiaires.sort((a, b) => String(a.Nom).localeCompare(String(b.Nom)))
  d.Pieces.sort((a, b) => String(a.Nom).localeCompare(String(b.Nom)))
  d.Casiers.sort((a, b) => String(a.Numero).localeCompare(String(b.Numero), 'fr', { numeric: true }))

  // Attribution en cours (sans date de fin) par casier et par intervenant
  d.actives = d.Attributions.filter((a) => !a.Date_fin)
  d.activeParCasier = new Map(d.actives.map((a) => [a.Casier, a]))
  d.activeParIntervenant = new Map(d.actives.map((a) => [a.Intervenant, a]))
  return d
}

// Casier enrichi : statut, occupant, entreprise, date de début
export function detailCasier(d, c) {
  const a = d.activeParCasier.get(c.id)
  const i = a && d.parId.Intervenants.get(a.Intervenant)
  const statut = c.Hors_service ? 'hors_service' : a ? 'occupe' : 'disponible'
  return {
    ...c,
    statut,
    attributionId: a?.id ?? null,
    dateDebut: depuisGrist(a?.Date_debut),
    prenom: i?.Prenom ?? '',
    nom: i?.Nom ?? '',
    entreprise: (i && d.parId.Entreprises.get(i.Entreprise)?.Nom) || '',
    employeur: (i && d.parId.Sous_traitants.get(i.Employeur)?.Nom) || '',
    coffre: a?.Coffre ?? '',
    cle: a?.Numero_cle ?? '',
  }
}

// Dernière date de libération d'un casier (pour interdire les chevauchements)
export function derniereLiberation(d, casierId) {
  const fins = d.Attributions.filter((a) => a.Casier === casierId && a.Date_fin).map((a) => depuisGrist(a.Date_fin))
  return fins.sort().at(-1) ?? null
}

const action = (actions) => grist.docApi.applyUserActions(actions)

// Crée l'entreprise et le sous-traitant si besoin (nom identique sans tenir compte des majuscules), puis l'intervenant, puis l'attribution
export async function creerEtAttribuer(d, casierId, form, dateDebut) {
  if (d.activeParCasier.has(casierId)) throw new Error('Ce casier vient d’être attribué. Ferme la fenêtre pour voir le plan à jour.')
  // On crée toujours un nouvel intervenant ; un badge n'est refusé que si son titulaire occupe déjà un casier
  const badge = form.badge.trim()
  const titulaire = badge && d.Intervenants.find((i) =>
    (i.Badge ?? '').toLowerCase() === badge.toLowerCase() && d.activeParIntervenant.has(i.id))
  if (titulaire)
    throw new Error(`Ce badge appartient à ${titulaire.Prenom ?? ''} ${titulaire.Nom ?? ''}, qui occupe déjà un casier. Il faut d’abord libérer l’ancien.`)

  // Un seul envoi, appliqué en entier ou pas du tout : pas d'intervenant orphelin si l'attribution échoue.
  // Les nouvelles lignes reçoivent un identifiant choisi ici (le suivant du plus grand) pour pouvoir
  // y faire référence ; si quelqu'un l'a pris entre-temps, Grist refuse tout l'envoi.
  const actions = []
  let entrepriseId = null
  const nomEntreprise = form.entreprise.trim()
  if (nomEntreprise) {
    const existante = d.Entreprises.find((e) => (e.Nom ?? '').toLowerCase() === nomEntreprise.toLowerCase())
    entrepriseId = existante?.id ?? compteur(d, 'Entreprises')()
    if (!existante) actions.push(['AddRecord', 'Entreprises', entrepriseId, { Nom: nomEntreprise }])
  }
  // Employeur : sous-traitant choisi, ou nouveau sous-traitant (retrouvé par son nom s'il existe déjà), rattaché à l'entreprise
  let employeurId = form.employeur || null
  const nomEmployeur = (form.employeurNom ?? '').trim()
  if (nomEmployeur) {
    const existant = d.Sous_traitants.find((s) => (s.Nom ?? '').toLowerCase() === nomEmployeur.toLowerCase())
    employeurId = existant?.id ?? compteur(d, 'Sous_traitants')()
    if (!existant) actions.push(['AddRecord', 'Sous_traitants', employeurId, { Nom: nomEmployeur, Entreprise: entrepriseId || 0 }])
  }
  const intervenantId = compteur(d, 'Intervenants')()
  actions.push(
    ['AddRecord', 'Intervenants', intervenantId, {
      Prenom: form.prenom.trim(), Nom: form.nom.trim(), Entreprise: entrepriseId, Badge: badge || null, Employeur: employeurId,
    }],
    ['AddRecord', 'Attributions', null, {
      Casier: casierId, Intervenant: intervenantId, Date_debut: versGrist(dateDebut),
      Coffre: form.coffre, Numero_cle: form.coffre === 'Oui' ? form.cle.trim() : '',
    }])
  try {
    await action(actions)
  } catch (e) {
    // Refus des règles d'accès : on le dit (sinon : identifiant pris entre-temps, un nouvel essai suffit)
    if (/access|blocked|accès|permission/i.test(e?.message ?? ''))
      throw new Error(`Ton compte n’a pas le droit d’enregistrer cette attribution (règles d’accès). Préviens l’administrateur. Détail : ${e.message}`)
    throw new Error(`L’attribution n’a pas pu être enregistrée (données modifiées entre-temps ?). Réessaie dans un instant.${e?.message ? ` Détail : ${e.message}` : ''}`)
  }
}

export const liberer = (attributionId, dateFin) =>
  action([['UpdateRecord', 'Attributions', attributionId, { Date_fin: versGrist(dateFin) }]])

export async function horsService(d, casierId, valeur) {
  if (valeur && d.activeParCasier.has(casierId)) throw new Error('Ce casier est occupé : libère-le avant de le signaler hors service.')
  await action([['UpdateRecord', 'Casiers', casierId, { Hors_service: valeur }]])
}

// ---- Incidents ----

export const CATEGORIES = ['Plomberie', 'Électricité', 'Serrure', 'Propreté', 'Sécurité', 'Autre']

// Envoie un fichier dans les pièces jointes du document ; renvoie son identifiant.
// `nom` : nom du fichier enregistré (une photo réduite est toujours un JPEG)
export async function envoyerPhoto(blob, nom = 'photo.jpg') {
  const { token, baseUrl } = await grist.docApi.getAccessToken({ readOnly: false })
  const formulaire = new FormData()
  formulaire.append('upload', blob, nom)
  const rep = await fetch(`${baseUrl}/attachments?auth=${token}`, {
    method: 'POST', body: formulaire, headers: { 'X-Requested-With': 'XMLHttpRequest' },
  })
  if (!rep.ok) throw new Error(`Le fichier « ${nom} » n’a pas pu être envoyé.`)
  return (await rep.json())[0]
}

// Candidat : nouvelle ligne (`candidatId` null) ou modification ; `champs` déjà au format Grist
export const enregistrerCandidat = (candidatId, champs) =>
  action([candidatId == null ? ['AddRecord', 'Candidats', null, champs] : ['UpdateRecord', 'Candidats', candidatId, champs]])

// Supprime le candidat avec ses documents (pièces d'identité, RIB…) et ses entretiens, en un seul envoi
export async function supprimerCandidat(d, candidatId) {
  const lies = (table) => d[table].filter((r) => r.Candidat === candidatId).map((r) => r.id)
  await action([
    ...['Documents', 'Entretiens'].map((t) => [t, lies(t)]).filter(([, ids]) => ids.length > 0).map(([t, ids]) => ['BulkRemoveRecord', t, ids]),
    ['RemoveRecord', 'Candidats', candidatId],
  ])
}

/**
 * Fiche d'embauche : met à jour le candidat (`champs` au format Grist) et ses documents en un seul envoi.
 * `documents` : { type: { Recto?: idPièceJointe, Verso?: idPièceJointe } } ; une ligne Documents par type et par candidat
 * (créée si besoin) ; seules les faces envoyées sont remplacées.
 */
export async function enregistrerEmbauche(d, candidatId, champs, documents) {
  const actions = [['UpdateRecord', 'Candidats', candidatId, champs]]
  for (const [type, faces] of Object.entries(documents)) {
    const valeurs = Object.fromEntries(Object.entries(faces).map(([face, id]) => [face, ['L', id]]))
    const existant = d.Documents.find((r) => r.Candidat === candidatId && r.Type_document === type)
    actions.push(existant
      ? ['UpdateRecord', 'Documents', existant.id, valeurs]
      : ['AddRecord', 'Documents', null, { Candidat: candidatId, Type_document: type, ...valeurs }])
  }
  await action(actions)
}

// Nouvel entretien d'un candidat ; « Créé le » est rempli par Grist (date et heure de création)
export const creerEntretien = (candidatId, texte) => action([['AddRecord', 'Entretiens', null, { Candidat: candidatId, Entretien: texte }]])

// Adresse temporaire pour afficher une pièce jointe
export async function lienPhotos() {
  const { token, baseUrl } = await grist.docApi.getAccessToken({ readOnly: true })
  return (id) => `${baseUrl}/attachments/${id}/download?auth=${token}`
}

export async function signaler({ casierId, pieceId, element, categorie, description, photos = [] }) {
  await action([['AddRecord', 'Incidents', null, {
    Casier: casierId ?? 0,
    Piece: pieceId ?? 0,
    Element: element || null,
    Categorie: categorie,
    Description: description,
    Statut: 'Ouvert',
    Photo: photos.length > 0 ? ['L', ...photos] : null,
  }]])
}

// ---- Gestion des chantiers (admin) ----

export const STATUTS_CHANTIER = ['Nouveau', 'À venir', 'En cours', 'Terminé']
export const TYPES_VESTIAIRE = ['hommes', 'femmes', 'mixte']
export const TYPES_PIECE = ['wc', 'sanitaire', 'cuisine', 'bureau', 'couloir', 'escalier', 'autre']

// Identifiants des nouvelles lignes, choisis d'avance pour relier les niveaux dans un seul envoi
function compteur(d, table) {
  let suivant = Math.max(0, ...d[table].map((r) => r.id)) + 1
  return () => suivant++
}

// Lignes [{ id, Col: v }] → BulkAddRecord avec les identifiants choisis (rien si la liste est vide)
function ajoutGroupe(table, liste) {
  if (liste.length === 0) return []
  const colonnes = Object.keys(liste[0]).filter((c) => c !== 'id')
  return [['BulkAddRecord', table, liste.map((l) => l.id), Object.fromEntries(colonnes.map((c) => [c, liste.map((l) => l[c])]))]]
}

// Colonnes `infos` (Nom, Adresse, Statut, Actif, dates ISO, jours travaillés, prix, Contacts = ids) au format Grist ;
// seules les colonnes présentes sont écrites
const infosVersGrist = (infos) => Object.fromEntries(Object.entries(infos).map(([col, v]) =>
  [col, col.startsWith('Date_') ? versGrist(v) : col === 'Contacts' ? (v.length > 0 ? ['L', ...v] : null) : v]))

// Relit une seule table dans Grist (lignes ajoutées ailleurs, ex. directement dans le tableau Grist,
// que le widget ne voit pas : il ne se recharge que sur les changements de sa table liée)
export async function relireTable(d, table) {
  d[table] = enLignes(await grist.docApi.fetchTable(table))
  d.parId[table] = new Map(d[table].map((r) => [r.id, r]))
}

// Nouveau contact ; renvoie son identifiant
export async function creerContact(champs) {
  if (!champs.Nom && !champs.Prenom) throw new Error('Indique au moins le nom ou le prénom du contact.')
  const { retValues } = await action([['AddRecord', 'Contacts', null, champs]])
  return retValues[0]
}

// ---- Équipe d'un chantier : utilisateurs dont la colonne Chantiers (référence multiple) contient ce chantier ----

// Rôles de la colonne Utilisateurs.Profil (libellé « Rôle »), dans l'ordre des onglets
export const ROLES = ['Admin', ROLE_CHEF, ROLE_SALARIE, 'RH', 'CIP', ROLE_CLIENT]

// Pages ouvertes à un client (cases de la table Utilisateurs) : [colonne, libellé, page]
export const AUTORISATIONS_CLIENT = [['Client_casiers_autorise', 'Casiers', 'casiers'], ['Client_incident_autorise', 'Incidents', 'incidents'],
  ['Client_stock_autorise', 'Stocks', 'stocks'], ['Client_maintenance_autorise', 'Maintenance', 'maintenance'], ['Client_nettoyage_autorise', 'Nettoyage', 'nettoyage']]
const PAGES_CASE_CLIENT = new Set(AUTORISATIONS_CLIENT.map(([, , page]) => page))

// Création (`id` null) ou modification d'un utilisateur ; renvoie son identifiant. L'email sert à reconnaître
// la personne connectée (règles d'accès et profil) : il est obligatoire et unique.
export async function enregistrerUtilisateur(d, id, { Chantiers, ...champs }) {
  const email = champs.Email.toLowerCase()
  if (!email) throw new Error('L’email du compte Grist est obligatoire.')
  if (d.Utilisateurs.some((u) => u.id !== id && String(u.Email ?? '').trim().toLowerCase() === email))
    throw new Error(`L’email « ${champs.Email} » est déjà utilisé par un autre utilisateur.`)
  const valeurs = { ...champs, Email: email, Chantiers: Chantiers.length > 0 ? ['L', ...Chantiers] : null }
  const { retValues } = await action([id == null ? ['AddRecord', 'Utilisateurs', null, valeurs] : ['UpdateRecord', 'Utilisateurs', id, valeurs]])
  return id ?? retValues[0]
}

// Contrat d'un salarié : nouveau (`id` null) ou modification ; `champs` déjà au format Grist
export const enregistrerContrat = (id, champs) => action([id == null ? ['AddRecord', 'Contrats', null, champs] : ['UpdateRecord', 'Contrats', id, champs]])

// Commentaire de suivi d'insertion d'un salarié ; « Fait par » (personne connectée) et « Créé le » sont remplis par Grist
export const ajouterSuiviInsertion = (salarieId, commentaire, prive) =>
  action([['AddRecord', 'Suivi_d_insertion', null, { Salarie: salarieId, Commentaire: commentaire, Pas_visible_pour_tous: prive }]])

// Ajout groupé de lignes (objets au format Grist) dans `table` ; colonnes : celles du premier objet
const ajoutGroupeLignes = (table, lignes) => {
  const colonnes = Object.keys(lignes[0])
  return ['BulkAddRecord', table, lignes.map(() => null), Object.fromEntries(colonnes.map((c) => [c, lignes.map((l) => l[c] ?? null)]))]
}

// Jour local d'une date Grist (secondes) : « AAAA-M-J »
const jourDe = (s) => { const dt = new Date(s * 1000); return `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}` }
// Journée d'une tâche : « salarié|AAAA-M-J »
const journeeDe = (t) => `${t.Salarie}|${jourDe(t.Date_debut)}`

/**
 * Émargements des journées touchées par des tâches enregistrées : deux par salarié et par jour, jamais en double.
 * - Arrivée : Heure début = début de la première tâche du jour ; Départ : Heure fin = fin de la dernière (son début si elle n'a pas de fin).
 * - État « Présent » par défaut à la création.
 * - Un émargement qui existe déjà pour ce salarié, ce jour et ce type n'est pas recréé : son heure est seulement mise à jour
 *   (sauf s'il est validé, auquel cas on n'y touche pas).
 * `nouvelles` : tâches qui vont être enregistrées ; `remplacee` : tâche modifiée (son ancienne version ne compte plus).
 * `deplaces` : émargements de l'ancienne journée de la tâche modifiée, déplacés sur la journée de `nouvelles[0]`
 * au lieu d'en créer de nouveaux ; ceux qui feraient doublon (la journée en a déjà un du même type) sont supprimés.
 */
function actionsEmargements(d, nouvelles, remplacee = null, deplaces = []) {
  if (d.absentes?.has('Emargement_Salarie') || !d.Emargement_Salarie) return []
  const journees = new Set(nouvelles.filter((t) => t.Salarie && t.Date_debut).map((t) => `${t.Salarie}|${jourDe(t.Date_debut)}`))
  const toutes = [...d.Emploi_du_temps.filter((t) => t.id !== remplacee), ...nouvelles]
  const misesAJour = []
  const ajouts = []
  const restants = [...deplaces] // pas encore déplacés
  const journeeDeplacee = nouvelles[0]?.Salarie && nouvelles[0]?.Date_debut ? journeeDe(nouvelles[0]) : null
  for (const journee of journees) {
    const [salarie, jour] = [Number(journee.split('|')[0]), journee.split('|')[1]]
    const duJour = toutes.filter((t) => t.Salarie === salarie && t.Date_debut && jourDe(t.Date_debut) === jour)
    const arrivee = Math.min(...duJour.map((t) => t.Date_debut))
    const depart = Math.max(...duJour.map((t) => t.Date_fin || t.Date_debut))
    for (const [type, col, heure] of [['Arrivée', 'Heure_debut', arrivee], ['Départ', 'Heure_fin', depart]]) {
      // Même salarié, même type, même jour (un départ après minuit compte pour le jour de la tâche ou celui de son heure)
      const existant = d.Emargement_Salarie.find((e) => e.Salarie === salarie && e.Arrivee_Depart === type && e[col]
        && [jour, jourDe(heure)].includes(jourDe(e[col])))
      if (existant && restants.includes(existant)) restants.splice(restants.indexOf(existant), 1) // déjà sur la nouvelle journée
      const aDeplacer = !existant && journee === journeeDeplacee ? restants.find((e) => e.Arrivee_Depart === type) : null
      if (aDeplacer) {
        restants.splice(restants.indexOf(aDeplacer), 1)
        misesAJour.push(['UpdateRecord', 'Emargement_Salarie', aDeplacer.id, { Salarie: salarie, [col]: heure }])
      } else if (!existant) ajouts.push({ Salarie: salarie, Arrivee_Depart: type, Heure_debut: null, Heure_fin: null, [col]: heure, Etat: 'Présent' })
      else if (!existant.Emargement_valide && existant[col] !== heure) misesAJour.push(['UpdateRecord', 'Emargement_Salarie', existant.id, { [col]: heure }])
    }
  }
  return [...misesAJour, ...(ajouts.length ? [ajoutGroupeLignes('Emargement_Salarie', ajouts)] : []),
    ...(restants.length ? [['BulkRemoveRecord', 'Emargement_Salarie', restants.map((e) => e.id)]] : [])]
}

/**
 * Effet sur les émargements du retrait des tâches `ids` (suppression, ou modification : `nouvelles` = leurs nouvelles versions).
 * Pour chaque ancienne journée que `actionsEmargements` ne traite pas déjà :
 * - elle garde des tâches : heures d'arrivée et de départ recalculées (`recalculs`, émargements non validés) ;
 * - elle n'a plus de tâche : ses émargements sont `orphelins` (non validés : à supprimer, déplacer ou garder) ou `valides` (jamais touchés).
 */
export function bilanEmargements(d, ids, nouvelles = []) {
  const bilan = { recalculs: [], orphelins: [], valides: [] }
  if (d.absentes?.has('Emargement_Salarie') || !d.Emargement_Salarie) return bilan
  const avecDate = (t) => t.Salarie && t.Date_debut
  const retirees = d.Emploi_du_temps.filter((t) => ids.includes(t.id) && avecDate(t))
  const toutes = [...d.Emploi_du_temps.filter((t) => !ids.includes(t.id)), ...nouvelles].filter(avecDate)
  const traitees = new Set(nouvelles.filter(avecDate).map(journeeDe))
  for (const journee of new Set(retirees.map(journeeDe))) {
    if (traitees.has(journee)) continue
    const [salarie, jour] = [Number(journee.split('|')[0]), journee.split('|')[1]]
    const avant = d.Emploi_du_temps.filter((t) => avecDate(t) && journeeDe(t) === journee)
    const apres = toutes.filter((t) => journeeDe(t) === journee)
    // Un départ après minuit compte pour le jour de la tâche ou celui de son heure (comme à la création)
    const ancienDepart = Math.max(...avant.map((t) => t.Date_fin || t.Date_debut))
    const heures = { 'Arrivée': Math.min(...apres.map((t) => t.Date_debut)), 'Départ': Math.max(...apres.map((t) => t.Date_fin || t.Date_debut)) }
    for (const [type, col] of [['Arrivée', 'Heure_debut'], ['Départ', 'Heure_fin']]) {
      const jours = type === 'Départ' ? [jour, jourDe(ancienDepart)] : [jour]
      for (const e of d.Emargement_Salarie.filter((e) => e.Salarie === salarie && e.Arrivee_Depart === type && e[col] && jours.includes(jourDe(e[col])))) {
        if (apres.length === 0) (e.Emargement_valide ? bilan.valides : bilan.orphelins).push(e)
        else if (!e.Emargement_valide && e[col] !== heures[type]) bilan.recalculs.push(['UpdateRecord', 'Emargement_Salarie', e.id, { [col]: heures[type] }])
      }
    }
  }
  return bilan
}

// Tâches ajoutées (formulaire ou import) et leurs émargements, en un seul envoi ; `taches` : objets au format Grist
export const importerTaches = (d, taches) => action([ajoutGroupeLignes('Emploi_du_temps', taches), ...actionsEmargements(d, taches)])

// Planning d'un chef d'équipe (planning_chef.js) : créneaux de l'emploi du temps à son nom, avec leurs émargements
// (pour son auto-émargement), comme les tâches d'un salarié. Créneau modifié : les émargements de l'ancienne journée
// restée sans créneau sont déplacés sur la nouvelle ; créneau supprimé : ceux de sa journée restée vide sont supprimés
// (jamais les validés)
export const ajouterCreneaux = (d, creneaux) => importerTaches(d, creneaux)
export const modifierCreneau = (d, id, valeurs) => modifierTache(d, id, valeurs, [], 'deplacer')
export const supprimerCreneaux = (d, ids) => supprimerTaches(d, ids, true)

/**
 * Attribue l'incident `i` aux salariés `salaries` (ids) : une tâche par salarié dans l'emploi du temps, de `debut` à `fin`
 * (secondes), à l'emplacement de l'incident, liée à lui (colonne Incident), avec ses émargements du jour ;
 * un incident « Ouvert » passe « En cours ». Un seul envoi.
 */
export function attribuerIncident(d, i, salaries, debut, fin, consigne) {
  // Un salarié n'est attribué qu'une fois à un incident
  const deja = salaries.filter((s) => (d.Emploi_du_temps ?? []).some((t) => t.Incident === i.id && t.Salarie === s))
  if (deja.length) throw new Error(`${deja.map((s) => nomContact(d.parId.Utilisateurs.get(s)) || 'Ce salarié').join(', ')} : déjà attribué à cet incident.`)
  const casier = d.parId.Casiers.get(i.Casier)
  const lieu = { Chantier: i.Chantier || 0, Zone: i.Zone || 0, Base_vie: i.Base_vie || 0, Etage: i.Etage || 0,
    Piece: i.Piece || 0, Vestiaire: casier?.Vestiaire || 0 }
  const titre = `Incident : ${[i.Categorie, i.Element].filter(Boolean).join(' – ') || 'à traiter'}`
  const detail = [i.Description, consigne && `Consigne : ${consigne}`].filter(Boolean).join('\n')
  const taches = salaries.map((s) => ({ Salarie: s, Date_debut: debut, Date_fin: fin, ...lieu, Titre: titre, Action: 'Réparation incident', Detail: detail, Incident: i.id }))
  return action([ajoutGroupeLignes('Emploi_du_temps', taches), ...actionsEmargements(d, taches),
    ...(!i.Statut || i.Statut === 'Ouvert' ? [['UpdateRecord', 'Incidents', i.id, { Statut: 'En cours' }]] : [])])
}

/**
 * Tâche modifiée (`id`, `champs`), ses copies pour d'autres salariés (`copies`, même format) et les émargements, en un seul envoi.
 * `choix` : sort des émargements de l'ancienne journée restée sans tâche — 'deplacer' (vers la nouvelle), 'supprimer', 'garder',
 * ou 'nonEmarges' : supprimer seulement ceux que le salarié n'a pas encore signés (tâche confiée à un autre par le chef d'équipe).
 */
export function modifierTache(d, id, champs, copies = [], choix = 'garder') {
  const nouvelles = [champs, ...copies]
  const { recalculs, orphelins } = bilanEmargements(d, [id], nouvelles)
  const aSupprimer = choix === 'supprimer' ? orphelins : choix === 'nonEmarges' ? orphelins.filter((e) => !e.Emarge_le) : []
  return action([['UpdateRecord', 'Emploi_du_temps', id, champs],
    ...(copies.length ? [ajoutGroupeLignes('Emploi_du_temps', copies)] : []),
    ...recalculs,
    ...(aSupprimer.length ? [['BulkRemoveRecord', 'Emargement_Salarie', aSupprimer.map((e) => e.id)]] : []),
    ...actionsEmargements(d, nouvelles, id, choix === 'deplacer' ? orphelins : [])])
}

// Tâches supprimées ; les émargements des journées restées sans tâche sont supprimés aussi si `avecEmargements`
// (jamais les validés), ceux des journées qui gardent des tâches sont remis à l'heure
export function supprimerTaches(d, ids, avecEmargements = false) {
  const { recalculs, orphelins } = bilanEmargements(d, ids)
  return action([['BulkRemoveRecord', 'Emploi_du_temps', ids], ...recalculs,
    ...(avecEmargements && orphelins.length ? [['BulkRemoveRecord', 'Emargement_Salarie', orphelins.map((e) => e.id)]] : [])])
}

/**
 * Partenaires d'un chantier (entreprises, sous-traitants), chacun dans sa table de liaison « Chantier+… » (une ligne par couple) :
 * - table / col : table de liaison et colonne de la référence ; cible : table référencée ;
 * - occupant : colonne d'Intervenants qui rattache l'occupant d'un casier au partenaire ;
 * - textes de l'écran (genre et nombre).
 */
export const PARTENAIRES = {
  entreprises: { cle: 'entreprises', table: 'Chantier_Entreprise', col: 'Entreprise', cible: 'Entreprises', occupant: 'Entreprise',
    titre: 'Entreprises', nom: 'entreprise', attribue: 'attribuée', aucun: 'Aucune entreprise', tous: 'Toutes les entreprises', un: 'une entreprise',
    page: 'Partenaires › Entreprises' },
  sous_traitants: { cle: 'sous_traitants', table: 'Chantier_Sous_traitant', col: 'Sous_traitant', cible: 'Sous_traitants', occupant: 'Employeur',
    titre: 'Sous-traitants', nom: 'sous-traitant', attribue: 'attribué', aucun: 'Aucun sous-traitant', tous: 'Tous les sous-traitants', un: 'un sous-traitant',
    page: 'Partenaires › Sous-traitants' },
}

// Lignes de la table de liaison du partenaire `p` pour un chantier
export const partenairesDuChantier = (d, p, chantierId) => (d[p.table] ?? []).filter((l) => l.Chantier === chantierId)

/**
 * Attribue au chantier exactement les partenaires `ids` dans la table de liaison de `p`, en un seul envoi :
 * une ligne est créée pour chaque nouveau partenaire (jamais en double), celles des partenaires retirés sont supprimées,
 * ainsi que les doublons éventuels déjà présents.
 */
export async function attribuerPartenaires(d, p, chantierId, ids) {
  const gardes = new Set()
  const aSupprimer = []
  for (const l of partenairesDuChantier(d, p, chantierId)) {
    if (ids.includes(l[p.col]) && !gardes.has(l[p.col])) gardes.add(l[p.col])
    else aSupprimer.push(l.id) // partenaire retiré, ou doublon
  }
  const aAjouter = [...new Set(ids)].filter((id) => !gardes.has(id))
  const actions = [
    ...(aSupprimer.length ? [['BulkRemoveRecord', p.table, aSupprimer]] : []),
    ...(aAjouter.length ? [['BulkAddRecord', p.table, aAjouter.map(() => null), { Chantier: aAjouter.map(() => chantierId), [p.col]: aAjouter }]] : []),
  ]
  if (actions.length > 0) await action(actions)
}

export const equipeDuChantier = (d, chantierId) => d.Utilisateurs.filter((u) => idsDeListe(u.Chantiers).includes(chantierId))
// Équipe du chef d'équipe connecté : salariés actifs d'au moins un de ses chantiers (d.Chantiers ne contient que les siens), par nom
export const equipeDuChef = (d) => d.Utilisateurs
  .filter((u) => u.Actif && u.Profil === ROLE_SALARIE && idsDeListe(u.Chantiers).some((id) => d.parId.Chantiers.has(id)))
  .sort((a, b) => nomContact(a).localeCompare(nomContact(b)))

// Affecte au chantier exactement les utilisateurs `ids` : le chantier est ajouté à la liste de chacun d'eux
// et retiré de celle des autres, en un seul envoi (les autres chantiers de chaque personne ne changent pas)
export async function affecterEquipe(d, chantierId, ids) {
  const actions = d.Utilisateurs.flatMap((u) => {
    const liste = idsDeListe(u.Chantiers)
    const veut = ids.includes(u.id)
    if (liste.includes(chantierId) === veut) return []
    const nouvelle = veut ? [...liste, chantierId] : liste.filter((x) => x !== chantierId)
    return [['UpdateRecord', 'Utilisateurs', u.id, { Chantiers: nouvelle.length > 0 ? ['L', ...nouvelle] : null }]]
  })
  if (actions.length > 0) await action(actions)
}

// « Prénom Nom » d'un contact (ou d'un utilisateur)
export const nomContact = (r) => [r?.Prenom, r?.Nom].filter(Boolean).join(' ')

// ---- Numérotation des casiers : préfixe facultatif (lettres et chiffres, commençant par une lettre) et numéro
// (« LD-0001 », « C1-102 », ou « 0001 »). Le numéro garde le nombre de chiffres saisi dans « Du » : « 102 » → C1-102, « 0001 » → LD-0001.
// Chaque vestiaire a une plage { prefixe, debut, fin } (textes de 1 à 4 chiffres ; debut et fin vides = aucun casier).
export const CASIERS_MAX_PAR_VESTIAIRE = 500
export const PREFIXE_CASIER = /^([A-Za-z][A-Za-z0-9]{0,3})?$/
// Nombre complété par des zéros à gauche jusqu'à `largeur` chiffres
export const enLargeur = (n, largeur) => String(n).padStart(largeur, '0')
export const numeroCasier = (prefixe, n, largeur = 4) => `${prefixe ? `${prefixe}-` : ''}${enLargeur(n, largeur)}`
// « C1-102 », « LD-0001 », « LD0001 » ou « 001 » → { prefixe, n, largeur } ; autre forme → null
// (un préfixe qui contient un chiffre est toujours suivi d'un tiret, sinon « C1102 » serait ambigu)
export function lireNumeroCasier(numero) {
  const s = String(numero ?? '').trim()
  const m = s.match(/^([A-Za-z][A-Za-z0-9]*)-(\d+)$/) || s.match(/^([A-Za-z]*)-?(\d+)$/)
  return m ? { prefixe: m[1].toUpperCase(), n: Number(m[2]), largeur: m[2].length } : null
}
export const nombreCasiers = (v) => (v.debut === '' && v.fin === '' ? 0 : Math.max(0, Number(v.fin) - Number(v.debut) + 1))
export const numerosDuVestiaire = (v) => Array.from({ length: nombreCasiers(v) },
  (_, i) => numeroCasier(v.prefixe, Number(v.debut) + i, String(v.debut).length))
// Plage d'un vestiaire existant d'après ses casiers (même préfixe partout, du plus petit au plus grand numéro,
// avec le nombre de chiffres du plus petit : des casiers « C1-102 » restent « C1-102 », « LD-0001 » restent « LD-0001 »)
function plageDesCasiers(casiers) {
  if (casiers.length === 0) return { prefixe: '', debut: '', fin: '' }
  const lus = casiers.map((c) => lireNumeroCasier(c.Numero))
  const prefixe = lus.every((l) => l && l.prefixe === lus[0].prefixe) ? lus[0].prefixe : ''
  const valides = lus.filter(Boolean)
  const premier = valides.reduce((min, l) => (min && min.n <= l.n ? min : l), null)
  const largeur = premier?.largeur ?? 4
  const debut = premier?.n ?? 1
  const fin = valides.length ? Math.max(...valides.map((l) => l.n)) : debut + casiers.length - 1
  return { prefixe, debut: enLargeur(debut, largeur), fin: enLargeur(fin, largeur) }
}
// Vérifie la numérotation de toute une exploitation : préfixe, plages valides, numéros uniques
// (C1-102 et C1-0102 comptent comme le même numéro)
export function verifierNumerotation(structure) {
  const vus = new Map() // préfixe + numéro → nom du vestiaire
  for (const v of structure.zones.flatMap((z) => z.bases.flatMap((b) => b.etages.flatMap((e) => e.vestiaires)))) {
    const nom = v.nom.trim() || 'sans nom'
    if (!PREFIXE_CASIER.test(v.prefixe ?? ''))
      return `Vestiaire « ${nom} » : le préfixe compte 1 à 4 caractères, lettres et chiffres, et commence par une lettre (ex. LD ou C1), sans espace ni accent (ou reste vide).`
    if (v.debut === '' && v.fin === '') continue
    if (!/^\d{1,4}$/.test(v.debut) || !/^\d{1,4}$/.test(v.fin) || Number(v.debut) < 1)
      return `Vestiaire « ${nom} » : indique le premier et le dernier numéro de casier (de 1 à 9999), ou laisse les deux vides.`
    if (Number(v.fin) < Number(v.debut)) return `Vestiaire « ${nom} » : le dernier numéro doit être après le premier.`
    if (nombreCasiers(v) > CASIERS_MAX_PAR_VESTIAIRE) return `Vestiaire « ${nom} » : ${CASIERS_MAX_PAR_VESTIAIRE} casiers au plus.`
    for (const numero of numerosDuVestiaire(v)) {
      const lu = lireNumeroCasier(numero)
      const cle = `${lu.prefixe}-${lu.n}`
      const autre = vus.get(cle)
      if (autre != null) return `Le numéro ${numero} est à la fois dans « ${autre} » et dans « ${nom} » : chaque numéro de casier doit être unique dans l’exploitation.`
      vus.set(cle, nom)
    }
  }
  return null
}

/**
 * Crée un chantier et toute sa structure en un seul envoi (tout ou rien).
 * structure : { zones: [{ nom, bases: [{ nom, etages: [{ nom, niveau, vestiaires: [{ nom, type, prefixe, debut, fin }], pieces: [{ nom, type }] }] }] }] }
 * Sans table Zones, les bases vie de toutes les zones sont rattachées directement au chantier.
 */
export async function creerChantier(d, infos, structure) {
  const probleme = verifierNumerotation(structure)
  if (probleme) throw new Error(probleme)
  const id = { Chantiers: compteur(d, 'Chantiers'), Zones: compteur(d, 'Zones'), Bases_vie: compteur(d, 'Bases_vie'),
    Etages: compteur(d, 'Etages'), Vestiaires: compteur(d, 'Vestiaires'), Casiers: compteur(d, 'Casiers'), Pieces: compteur(d, 'Pieces') }
  const lignes = { Zones: [], Bases_vie: [], Etages: [], Vestiaires: [], Casiers: [], Pieces: [] }
  const avecZones = !d.absentes.has('Zones')
  const chantierId = id.Chantiers()

  for (const z of structure.zones) {
    const zoneId = avecZones ? id.Zones() : null
    if (avecZones) lignes.Zones.push({ id: zoneId, Nom: z.nom.trim(), Chantier: chantierId })
    for (const b of z.bases) {
      const baseId = id.Bases_vie()
      lignes.Bases_vie.push({ id: baseId, Nom: b.nom.trim(), ...(avecZones ? { Zone: zoneId } : { Chantier: chantierId }) })
      for (const e of b.etages) {
        const etageId = id.Etages()
        lignes.Etages.push({ id: etageId, Base_vie: baseId, Nom: e.nom.trim(), Niveau: Number(e.niveau) || 0 })
        for (const v of e.vestiaires) {
          const vestiaireId = id.Vestiaires()
          lignes.Vestiaires.push({ id: vestiaireId, Etage: etageId, Nom: v.nom.trim(), Type: v.type })
          for (const numero of numerosDuVestiaire(v))
            lignes.Casiers.push({ id: id.Casiers(), Vestiaire: vestiaireId, Numero: numero, Hors_service: false })
        }
        for (const p of e.pieces) lignes.Pieces.push({ id: id.Pieces(), Etage: etageId, Nom: p.nom.trim(), Type: p.type })
      }
    }
  }

  await action([
    ['AddRecord', 'Chantiers', chantierId, infosVersGrist(infos)],
    ...Object.entries(lignes).flatMap(([table, liste]) => ajoutGroupe(table, liste)),
  ])
}

// Structure existante d'un chantier, au format de l'éditeur ; chaque élément garde son `id`.
// Sans zone, une zone fictive (id null) regroupe les bases vie rattachées directement au chantier.
export function structureDuChantier(d, chantierId) {
  const parNom = (a, b) => String(a.Nom).localeCompare(String(b.Nom))
  const zones = d.Zones.filter((z) => z.Chantier === chantierId).sort(parNom)
  const basesDe = (zoneId) => (zoneId == null
    ? d.Bases_vie.filter((b) => b.Chantier === chantierId && !b.Zone)
    : d.Bases_vie.filter((b) => b.Zone === zoneId)).sort(parNom)
  const etage = (e) => ({
    id: e.id, nom: e.Nom ?? '', niveau: e.Niveau ?? 0,
    vestiaires: d.Vestiaires.filter((v) => v.Etage === e.id).map((v) => ({
      id: v.id, nom: v.Nom ?? '', type: v.Type || 'mixte', ...plageDesCasiers(d.Casiers.filter((k) => k.Vestiaire === v.id)) })),
    pieces: d.Pieces.filter((p) => p.Etage === e.id).map((p) => ({ id: p.id, nom: p.Nom ?? '', type: p.Type || 'autre' })),
  })
  const base = (b) => ({ id: b.id, nom: b.Nom ?? '', etages: d.Etages.filter((e) => e.Base_vie === b.id).map(etage) })
  const groupes = zones.length > 0 ? zones : [{ id: null, Nom: 'Zone principale' }]
  return { zones: groupes.map((z) => ({ id: z.id, nom: z.Nom ?? '', bases: basesDe(z.id).map(base) })) }
}

/**
 * Enregistre la structure modifiée d'un chantier en un seul envoi (tout ou rien) :
 * renommages et types, nouveaux éléments, éléments retirés (avec leurs casiers),
 * numérotation des casiers par vestiaire (préfixe, premier et dernier numéro) : un casier dont le numéro reste dans la plage
 * le garde ; les autres sont renumérotés dans l'ordre (attributions et historique suivent : ils visent le casier, pas son numéro),
 * puis les numéros manquants sont créés, ou les casiers en trop (les derniers) retirés.
 * `avant` : structure prise à l'ouverture de l'éditeur ; si elle a changé depuis (autre admin), rien n'est écrit.
 * Refuse de retirer un casier occupé ; si des lignes d'historique perdent leur lieu, demande `confirme`.
 */
export async function modifierStructure(d, chantierId, structure, { avant, confirme = false }) {
  const probleme = verifierNumerotation(structure)
  if (probleme) throw new Error(probleme)
  if (JSON.stringify(structureDuChantier(d, chantierId)) !== JSON.stringify(avant))
    throw new Error('Les composants de cette exploitation ont été modifiés entre-temps (par quelqu’un d’autre ?). Ferme cette fenêtre et rouvre-la pour repartir de la version à jour.')
  const id = { Zones: compteur(d, 'Zones'), Bases_vie: compteur(d, 'Bases_vie'), Etages: compteur(d, 'Etages'),
    Vestiaires: compteur(d, 'Vestiaires'), Casiers: compteur(d, 'Casiers'), Pieces: compteur(d, 'Pieces') }
  const avecZones = !d.absentes.has('Zones')
  const ajouts = { Zones: [], Bases_vie: [], Etages: [], Vestiaires: [], Casiers: [], Pieces: [] }
  const mises = [] // [table, id, champs]
  const gardes = { Zones: new Set(), Bases_vie: new Set(), Etages: new Set(), Vestiaires: new Set(), Pieces: new Set() }
  const casiersRetires = []
  const occupe = (c) => d.activeParCasier.has(c.id)

  // Élément existant : mise à jour si un champ a changé ; nouvel élément : ajout avec un identifiant choisi
  const traiter = (table, el, champs) => {
    if (el.id != null) {
      gardes[table].add(el.id)
      const actuel = d.parId[table].get(el.id)
      const changes = Object.fromEntries(Object.entries(champs).filter(([col, v]) => (actuel?.[col] ?? '') !== v))
      if (Object.keys(changes).length > 0) mises.push([table, el.id, changes])
      return el.id
    }
    const nouvel = id[table]()
    ajouts[table].push({ id: nouvel, ...champs })
    return nouvel
  }

  for (const z of structure.zones) {
    // Avec la table Zones, une zone fictive (chantier sans zone) devient une vraie zone
    const zoneId = avecZones ? traiter('Zones', z, { Nom: z.nom.trim() || 'Zone principale', Chantier: chantierId }) : null
    for (const b of z.bases) {
      const baseId = traiter('Bases_vie', b, { Nom: b.nom.trim(), ...(zoneId != null ? { Zone: zoneId } : { Chantier: chantierId }) })
      for (const e of b.etages) {
        const etageId = traiter('Etages', e, { Nom: e.nom.trim(), Niveau: Number(e.niveau) || 0, Base_vie: baseId })
        for (const v of e.vestiaires) {
          const vestiaireId = traiter('Vestiaires', v, { Nom: v.nom.trim(), Type: v.type, Etage: etageId })
          // Numérotation : un casier dont le numéro reste dans la plage le garde ; les autres reprennent, dans l'ordre, les numéros
          // encore libres de la plage ; s'il en manque, ils sont créés ; s'il y a trop de casiers, les derniers sont retirés
          const existants = v.id != null ? d.Casiers.filter((k) => k.Vestiaire === v.id)
            .sort((a, b) => String(a.Numero).localeCompare(String(b.Numero), 'fr', { numeric: true })) : []
          const voulus = numerosDuVestiaire(v)
          const libres = new Set(voulus)
          const aRenumeroter = existants.filter((k) => !libres.delete(k.Numero))
          const restants = voulus.filter((n) => libres.has(n))
          aRenumeroter.forEach((k, i) => (i < restants.length ? mises.push(['Casiers', k.id, { Numero: restants[i] }]) : casiersRetires.push(k)))
          for (const numero of restants.slice(aRenumeroter.length))
            ajouts.Casiers.push({ id: id.Casiers(), Vestiaire: vestiaireId, Numero: numero, Hors_service: false })
        }
        for (const p of e.pieces) traiter('Pieces', p, { Nom: p.nom.trim(), Type: p.type, Etage: etageId })
      }
    }
  }

  // Éléments présents avant et absents maintenant : retirés, avec les casiers des vestiaires retirés
  const anciens = { Zones: [], Bases_vie: [], Etages: [], Vestiaires: [], Pieces: [] }
  for (const z of avant.zones) {
    if (z.id != null) anciens.Zones.push(z.id)
    for (const b of z.bases) {
      anciens.Bases_vie.push(b.id)
      for (const e of b.etages) {
        anciens.Etages.push(e.id)
        anciens.Vestiaires.push(...e.vestiaires.map((v) => v.id))
        anciens.Pieces.push(...e.pieces.map((p) => p.id))
      }
    }
  }
  const retraits = Object.fromEntries(Object.entries(anciens).map(([t, ids]) => [t, ids.filter((i) => !gardes[t].has(i))]))
  casiersRetires.push(...d.Casiers.filter((k) => retraits.Vestiaires.includes(k.Vestiaire)))
  const occupes = casiersRetires.filter(occupe)
  if (occupes.length > 0)
    throw new Error(`Impossible : ${occupes.length} casier(s) à retirer sont occupés (${occupes.slice(0, 5).map((c) => c.Numero).join(', ')}…). Libère-les d’abord.`)

  // Historique qui perdrait son lieu : attributions passées, incidents, contrôles nettoyage, maintenances
  const dans = (ids) => { const s = new Set(ids); return (v) => s.has(v) }
  const [casier, piece, vestiaire, etage, base] = [casiersRetires.map((c) => c.id), retraits.Pieces, retraits.Vestiaires, retraits.Etages, retraits.Bases_vie].map(dans)
  const historique = d.Attributions.filter((a) => casier(a.Casier)).length
    + d.Incidents.filter((i) => casier(i.Casier) || piece(i.Piece)).length
    + [...d.Controles_nettoyage, ...d.Maintenance].filter((r) => vestiaire(r.Vestiaire) || piece(r.Piece) || etage(r.Etage) || base(r.Base_vie)).length
  if (historique > 0 && !confirme) {
    const err = new Error(`${historique} ligne(s) d’historique (attributions passées, incidents, contrôles, maintenances) concernent les éléments retirés : elles resteront dans Grist, mais sans lieu. Clique sur « Confirmer et enregistrer » pour continuer.`)
    err.historique = true
    throw err
  }

  const retrait = (table, ids) => (ids.length > 0 ? [['BulkRemoveRecord', table, ids]] : [])
  const actions = [
    ...Object.entries(ajouts).flatMap(([t, liste]) => ajoutGroupe(t, liste)),
    ...mises.map(([t, i, champs]) => ['UpdateRecord', t, i, champs]),
    ...retrait('Casiers', casiersRetires.map((c) => c.id)),
    ...retrait('Pieces', retraits.Pieces), ...retrait('Vestiaires', retraits.Vestiaires),
    ...retrait('Etages', retraits.Etages), ...retrait('Bases_vie', retraits.Bases_vie), ...retrait('Zones', retraits.Zones),
  ]
  if (actions.length > 0) await action(actions)
  return actions.length
}

export const modifierChantier = (chantierId, infos) => action([['UpdateRecord', 'Chantiers', chantierId, infosVersGrist(infos)]])


// Tout ce qui appartient à un chantier (pour l'annoncer avant suppression, puis le supprimer)
export function contenuChantier(d, chantierId) {
  const casiers = d.Casiers.filter((c) => c.Chantier === chantierId).map((c) => c.id)
  const dans = (table) => d[table].filter((r) => r.Chantier === chantierId).map((r) => r.id)
  return {
    Attributions: d.Attributions.filter((a) => casiers.includes(a.Casier)).map((a) => a.id),
    Incidents: dans('Incidents'),
    Controles_nettoyage: dans('Controles_nettoyage'),
    Maintenance: dans('Maintenance'),
    Casiers: casiers,
    Pieces: dans('Pieces'),
    Vestiaires: dans('Vestiaires'),
    Etages: dans('Etages'),
    Bases_vie: dans('Bases_vie'),
    Zones: dans('Zones'),
  }
}

// Supprime le chantier et tout son contenu en un seul envoi (annulable dans l'historique Grist)
export async function supprimerChantier(d, chantierId) {
  const contenu = contenuChantier(d, chantierId)
  await action([
    ...Object.entries(contenu).filter(([, ids]) => ids.length > 0).map(([table, ids]) => ['BulkRemoveRecord', table, ids]),
    ['RemoveRecord', 'Chantiers', chantierId],
  ])
}

// ---- Annuaires (admin) : entreprises, sous-traitants ----

// Fiche d'un annuaire : le nom est obligatoire et unique dans sa table (sans tenir compte des majuscules)
function verifierNom(d, table, nom, sauf) {
  if (!nom) throw new Error('Le nom est obligatoire.')
  if (d[table].some((r) => r.id !== sauf && (r.Nom ?? '').trim().toLowerCase() === nom.toLowerCase()))
    throw new Error(`« ${nom} » existe déjà.`)
}

// `ligneId` null : nouvelle fiche ; sinon modification
export async function enregistrerFiche(d, table, ligneId, champs) {
  verifierNom(d, table, champs.Nom, ligneId)
  await action([ligneId == null ? ['AddRecord', table, null, champs] : ['UpdateRecord', table, ligneId, champs]])
}

// Les lignes qui y font référence restent, sans cette référence (Grist la vide)
export const supprimerFiche = (table, ligneId) => action([['RemoveRecord', table, ligneId]])

// ---- Gestion des postes (admin) ----

export const STATUTS_POSTE = ['À venir', 'En cours', 'Archives']
export const POSTE_ARCHIVE = 'Archives' // poste qui n'est plus proposé dans les formulaires (candidat, contrat)
const HORAIRES_AUTRE = 'Autre'
export const HORAIRES_POSTE = ['4', '5', '6', '7', HORAIRES_AUTRE]
// Horaires lisibles d'un poste : la précision quand le choix est « Autre » ; `vide` sans horaires
export const libelleHoraires = (p, vide = '') => (p.Horaires === HORAIRES_AUTRE ? p.Horaires_precision || HORAIRES_AUTRE : p.Horaires || vide)

// Liste de références Grist (['L', 1, 2]) ↔ tableau d'identifiants
export const idsDeListe = (v) => (Array.isArray(v) ? v.filter((x) => x !== 'L') : [])
/**
 * Alertes des salariés **actifs** (un compte désactivé n'est plus à suivre), calculées par Grist un mois avant l'échéance
 * et après : fin du dernier contrat, du Pass IAE et de la pièce d'identité du candidat lié.
 * Renvoie [[salarieId, libellé, échéance]] ; utilisé par le Tableau de bord et le tableau Utilisateurs (mêmes libellés).
 */
export function alertesSalaries(d) {
  const actifs = new Set(d.Utilisateurs.filter((u) => u.Actif).map((u) => u.id))
  const candidats = (d.Candidats ?? []).filter((c) => actifs.has(c.Utilisateur))
  return [
    ...(d.Contrats ?? []).filter((k) => k.Alerte_fin_contrat && actifs.has(k.Salarie)).map((k) => [k.Salarie, 'Fin de contrat', k.Date_fin]),
    ...candidats.filter((c) => c.Alerte_Pass_IAE).map((c) => [c.Utilisateur, 'Fin du Pass IAE', c.Pass_IAE_fin]),
    ...candidats.filter((c) => c.Alerte_piece_identite).map((c) => [c.Utilisateur, 'Fin de la pièce d’identité', c.Date_validite_piece_identite]),
  ]
}

// Chantiers d'une communication (colonne liste de chantiers ; une ancienne valeur seule est acceptée aussi)
export const chantiersCommunication = (c) => (Array.isArray(c.Chantier) ? idsDeListe(c.Chantier) : c.Chantier ? [c.Chantier] : [])

// `champs` : Titre, Date_demarrage (ISO), Nb_personnes, Statut, Chantiers (ids), Mission, Horaires, Horaires_precision
const posteVersGrist = (champs) => ({
  ...champs,
  Date_demarrage: versGrist(champs.Date_demarrage),
  Chantiers: champs.Chantiers.length > 0 ? ['L', ...champs.Chantiers] : null,
  Horaires_precision: champs.Horaires === HORAIRES_AUTRE ? champs.Horaires_precision : '',
})

function verifierPoste(champs) {
  if (!champs.Titre) throw new Error('Le titre du poste est obligatoire.')
  if (champs.Nb_personnes != null && !(Number.isInteger(champs.Nb_personnes) && champs.Nb_personnes >= 0))
    throw new Error('Le nombre de personnes doit être un entier positif.')
  if (champs.Horaires === HORAIRES_AUTRE && !champs.Horaires_precision) throw new Error('Précise les horaires (choix « Autre »).')
}

export async function creerPoste(champs) {
  verifierPoste(champs)
  await action([['AddRecord', 'Postes', null, posteVersGrist(champs)]])
}

export async function modifierPoste(posteId, champs) {
  verifierPoste(champs)
  await action([['UpdateRecord', 'Postes', posteId, posteVersGrist(champs)]])
}

export const archiverPoste = (posteId) => action([['UpdateRecord', 'Postes', posteId, { Statut: 'Archives' }]])

export const supprimerPoste = (posteId) => action([['RemoveRecord', 'Postes', posteId]])

// ---- Contrôles nettoyage et maintenance ----

export const enregistrer = (table, champs) => action([['AddRecord', table, null, champs]])

// Modifie une ligne d'un contrôle nettoyage ou d'une maintenance (`champs` au format Grist)
export const modifierLigne = (table, ligneId, champs) => action([['UpdateRecord', table, ligneId, champs]])
export const supprimerLignes = (table, ids) => action([['BulkRemoveRecord', table, ids]])
/**
 * Articles du catalogue mis dans le stock `stockId`, en un seul envoi. `choix` : [{ reference, quantite, seuil }].
 * - Article absent du stock : un élément est créé (source, type, article, photo du catalogue ; quantité entrée = quantite ; seuil).
 * - Article déjà dans le stock : sa quantité entrée augmente (jamais de doublon), son seuil est remplacé s'il est donné.
 * Ensuite, les colonnes temporaires du catalogue (Quantité initiale, Quantité seuil) sont remises à 0 pour tous les articles.
 */
export function ajouterElementsStock(d, stockId, choix) {
  const existants = new Map((d.Stock_Elements ?? []).filter((e) => e.Stock === stockId && e.Descriptif).map((e) => [e.Descriptif, e]))
  const misesAJour = []
  const ajouts = []
  for (const { reference: r, quantite, seuil } of choix) {
    const existant = existants.get(r.id)
    if (existant) {
      const champs = { ...(quantite ? { Quantite_entree: (existant.Quantite_entree || 0) + quantite } : {}), ...(seuil ? { Quantite_seuil: seuil } : {}) }
      if (Object.keys(champs).length) misesAJour.push(['UpdateRecord', 'Stock_Elements', existant.id, champs])
    } else {
      const photos = idsDeListe(r.Photo)
      ajouts.push({ Stock: stockId, Source: r.Source || 0, Type: r.Type || 0, Descriptif: r.id, Photo: photos.length ? ['L', ...photos] : null,
        Quantite_entree: quantite || 0, Quantite_sortie: 0, Quantite_seuil: seuil || 0 })
    }
  }
  const aVider = d.Stock_Reference.filter((r) => r.Quantite_initiale || r.Quantite_seuil).map((r) => r.id)
  return action([...misesAJour, ...(ajouts.length ? [ajoutGroupeLignes('Stock_Elements', ajouts)] : []),
    ...(aVider.length ? [['BulkUpdateRecord', 'Stock_Reference', aVider, { Quantite_initiale: aVider.map(() => 0), Quantite_seuil: aVider.map(() => 0) }]] : [])])
}

/**
 * Transfert d'articles du stock `origineId` vers le stock `cibleId`, en un seul envoi : `lignes` = [{ element, quantite }].
 * - la quantité s'ajoute aux sorties de l'article dans le stock d'origine ;
 * - elle s'ajoute aux entrées du même article (même référence du catalogue) dans le stock cible, créé s'il n'y est pas (même seuil) ;
 * - une ligne d'historique par article dans Stock_Transferes (Stock = cible, Quantite_entree = quantité transférée ;
 *   date et auteur remplis par Grist).
 * Refus : même stock, quantité négative ou supérieure à ce qu'il y a.
 */
export function transfererStock(d, origineId, cibleId, lignes) {
  if (!cibleId) throw new Error('Choisis le stock qui reçoit les articles.')
  if (cibleId === origineId) throw new Error('Le stock cible doit être différent du stock d’origine.')
  const aTransferer = lignes.filter((l) => l.quantite)
  if (aTransferer.length === 0) throw new Error('Indique au moins une quantité à transférer.')
  for (const { element: e, quantite } of aTransferer) {
    const actuelle = (e.Quantite_entree || 0) - (e.Quantite_sortie || 0)
    if (quantite < 0) throw new Error('Les quantités doivent être positives.')
    if (quantite > actuelle) throw new Error(`Trop de « ${e.libelle ?? 'cet article'} » : il n’y en a que ${actuelle}.`)
  }
  const dansCible = new Map((d.Stock_Elements ?? []).filter((e) => e.Stock === cibleId && e.Descriptif).map((e) => [e.Descriptif, e]))
  const misesAJourCible = []
  const ajoutsCible = []
  for (const { element: e, quantite } of aTransferer) {
    const existant = e.Descriptif && dansCible.get(e.Descriptif)
    if (existant) misesAJourCible.push(['UpdateRecord', 'Stock_Elements', existant.id, { Quantite_entree: (existant.Quantite_entree || 0) + quantite }])
    else ajoutsCible.push({ Stock: cibleId, Source: e.Source || 0, Type: e.Type || 0, Descriptif: e.Descriptif || 0,
      Photo: idsDeListe(e.Photo).length ? ['L', ...idsDeListe(e.Photo)] : null, Quantite_entree: quantite, Quantite_sortie: 0, Quantite_seuil: e.Quantite_seuil || 0 })
  }
  return action([
    ['BulkUpdateRecord', 'Stock_Elements', aTransferer.map((l) => l.element.id), {
      Quantite_sortie: aTransferer.map((l) => (l.element.Quantite_sortie || 0) + l.quantite) }],
    ...misesAJourCible,
    ...(ajoutsCible.length ? [ajoutGroupeLignes('Stock_Elements', ajoutsCible)] : []),
    ajoutGroupeLignes('Stock_Transferes', aTransferer.map(({ element: e, quantite }) => ({
      Stock: cibleId, Stock_origine: origineId, Source: e.Source || 0, Type: e.Type || 0, Descriptif: e.Descriptif || 0, Quantite_entree: quantite }))),
  ])
}

/**
 * Entrées et sorties de plusieurs articles d'un stock, en un seul envoi : `saisies` = [{ element, entree, sortie }].
 * Les quantités s'ajoutent aux totaux (Quantité entrée, Quantité sortie) ; refus si une sortie dépasse ce qu'il y a.
 */
export function entreesSortiesStock(saisies) {
  const lignes = saisies.filter((s) => s.entree || s.sortie)
  for (const { element: e, entree, sortie } of lignes) {
    const actuelle = (e.Quantite_entree || 0) - (e.Quantite_sortie || 0)
    if (entree < 0 || sortie < 0) throw new Error('Les quantités doivent être positives.')
    if (sortie > actuelle + entree) throw new Error(`Sortie trop grande pour « ${e.libelle} » : il n’y en a que ${actuelle + entree}.`)
  }
  if (lignes.length === 0) return Promise.resolve()
  return action([['BulkUpdateRecord', 'Stock_Elements', lignes.map((s) => s.element.id), {
    Quantite_entree: lignes.map((s) => (s.element.Quantite_entree || 0) + s.entree),
    Quantite_sortie: lignes.map((s) => (s.element.Quantite_sortie || 0) + s.sortie),
  }]])
}

// Nouvelle ligne (`id` null) ou modification
// Motifs de sortie d'un salarié (CDDI) : choix de la colonne Candidats.Motif_sortie, dans l'ordre du formulaire officiel
export const MOTIFS_SORTIE = [
  'Embauche en CDI non aidé par un autre employeur',
  'Embauche en CDI aidé par un autre employeur',
  'Embauche en CDI au sein de la structure IAE ou d’une de ses filiales',
  'Embauche en CDD de 6 mois ou plus, sans aide publique à l’emploi, par un autre employeur',
  'Embauche en CDD de moins de 6 mois, sans aide publique à l’emploi, par un autre employeur',
  'Embauche en contrat aidé à durée déterminée par un autre employeur (hors IAE)',
  'Embauche en contrat à durée déterminée dans une autre structure de l’IAE',
  'Création ou reprise d’entreprise à son compte',
  'Intégration dans la fonction publique',
  'Entrée en formation qualifiante ou poursuite d’une formation qualifiante',
  'Autre sortie reconnue comme positive',
  'Prise des droits à la retraite',
  'Inscription ou retour au chômage',
  'Sans nouvelle / personne non joignable',
  'Rupture de la période d’essai à l’initiative de l’employeur',
  'Rupture de la période d’essai à l’initiative du salarié',
  'Rupture du contrat à l’initiative de l’employeur pour faute grave',
  'Décès',
  'Décision administrative ou décision de justice',
]

// Sortie d'un salarié : motif sur le candidat lié (s'il y en a un), puis compte désactivé, en un seul envoi
export const desactiverSalarie = (u, c, motif) => action([
  ...(c ? [['UpdateRecord', 'Candidats', c.id, { Motif_sortie: motif || null }]] : []),
  ['UpdateRecord', 'Utilisateurs', u.id, { Actif: false }],
])

export const enregistrerLigne = (table, id, champs) => action([id == null ? ['AddRecord', table, null, champs] : ['UpdateRecord', table, id, champs]])
// Validation en masse des émargements `ids`
export const validerEmargements = (ids) => action([['BulkUpdateRecord', 'Emargement_Salarie', ids, { Emargement_valide: ids.map(() => true) }]])

// Résolution d'un incident : photos d'après (identifiants de pièces jointes) et commentaire, tous deux facultatifs
export const resoudreIncident = (incidentId, { photos, commentaire }, aujourdhuiIso) =>
  action([['UpdateRecord', 'Incidents', incidentId, {
    Statut: 'Résolu',
    Resolu_le: versGrist(aujourdhuiIso),
    Photos_resolution: photos.length > 0 ? ['L', ...photos] : null,
    Commentaire_resolution: commentaire || null,
  }]])

export const changerStatut = (incidentId, statut, aujourdhuiIso) =>
  action([['UpdateRecord', 'Incidents', incidentId, {
    Statut: statut,
    Resolu_le: statut === 'Résolu' ? versGrist(aujourdhuiIso) : null,
  }]])

/**
 * Modifie un incident : `champs` = { Categorie, Element, Description, Statut, Commentaire_resolution, photos et
 * photosResolution (identifiants de pièces jointes, ou null pour ne pas toucher à la colonne Photo / Photos_resolution) }.
 * La date de résolution est gardée si l'incident était déjà résolu, posée à aujourd'hui s'il le devient, effacée sinon.
 */
export function modifierIncident(incident, { photos, photosResolution, ...champs }, aujourdhuiIso) {
  if (!champs.Categorie) throw new Error('Choisis une catégorie.')
  if (!champs.Description) throw new Error('La description est obligatoire.')
  const resolu = champs.Statut === 'Résolu' ? (incident.Statut === 'Résolu' && incident.Resolu_le) || versGrist(aujourdhuiIso) : null
  const photo = photos ? { Photo: photos.length > 0 ? ['L', ...photos] : null } : {}
  const apres = photosResolution ? { Photos_resolution: photosResolution.length > 0 ? ['L', ...photosResolution] : null } : {}
  return action([['UpdateRecord', 'Incidents', incident.id, { ...champs, Resolu_le: resolu, ...photo, ...apres }]])
}

export const supprimerIncident = (incidentId) => action([['RemoveRecord', 'Incidents', incidentId]])
