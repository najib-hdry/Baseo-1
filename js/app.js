// Application « Casiers chantier » dans Grist : en-tête, menu « Mes pages »
// et les deux écrans (casiers, incidents), comme l'application Supabase.
/* global grist */
import { h, icone, afficherErreur, logoMarque } from './outils.js'
import { chargerTout, accesPage, PAGE_ACCUEIL, ROLE_SALARIE, ROLE_CHEF } from './donnees.js'
import { creerEcranCasiers } from './casiers.js'
import { creerEcranIncidents } from './incidents.js'
import { creerEcranRapport, NETTOYAGE, MAINTENANCE } from './rapports.js'
import { creerEcranAdmin } from './admin.js'
import { creerEcranAnnuaire, ENTREPRISES, SOUS_TRAITANTS } from './annuaire.js'
import { creerEcranPostes } from './postes.js'
import { creerEcranCandidats } from './candidats.js'
import { creerEcranUtilisateurs } from './utilisateurs.js'
import { creerEcranEmargements } from './emargements.js'
import { creerEcranAcomptes } from './acomptes.js'
import { creerEcranConges } from './conges.js'
import { creerEcranStocks } from './stocks.js'
import { creerEcranTableauDeBord } from './tableau_bord.js'
import { creerEcranCommunication } from './communication.js'
import { creerEcranCahiersCharge } from './cahiers_charge.js'
import { creerEcranFormation } from './formation.js'
import { creerEcranMesTaches } from './mes_taches.js'
import { creerEcranPresence } from './presence.js'
import { creerEcranActualites } from './actualites.js'
import { creerEcranDemandes } from './demandes.js'
import { creerEcranEquipe } from './equipe.js'
import { creerEcranPlanningChef } from './planning_chef.js'

// Groupes du menu, dans l'ordre : titre et couleur (pastille, icônes, sur-titre de la page)
const GROUPES = [
  { cle: 'travail', titre: 'Mon travail', couleur: '#1d6b5e' },
  { cle: 'pilotage', titre: 'Pilotage', couleur: '#00A470' },
  { cle: 'chantiers', titre: 'Exploitations', couleur: '#007EBD' },
  { cle: 'rh', titre: 'Ressources humaines', couleur: '#946AAB' },
  { cle: 'communication', titre: 'Communication', couleur: '#C8456B' },
  { cle: 'stocks', titre: 'Stocks', couleur: '#C9861A' },
  { cle: 'partenaires', titre: 'Partenaires', couleur: '#7E9A12' },
  { cle: 'infos', titre: 'Communication', couleur: '#C8456B' }, // Communication du chef d'équipe, en fin de menu
]
// `groupe` : groupe du menu ; `profils` : page visible seulement par ces profils (et, avec `autorisation`, seulement si
// le compte a cette autorisation : clé de `moi`) ; sans `profils`, la matrice ACCES_PAGES (donnees.js) décide ;
// `parent` : sous-page, affichée décalée sous sa page ; `groupes` : groupe propre à un profil (place dans son menu).
// La première page visible s'ouvre au démarrage, sauf page d'accueil du profil (PAGE_ACCUEIL).
const PAGES = [
  { cle: 'mes_taches', libelle: 'Mes tâches', icone: 'emargements', groupe: 'travail', profils: [ROLE_SALARIE] },
  { cle: 'mon_planning', libelle: 'Mon planning', icone: 'conges', groupe: 'travail', profils: [ROLE_CHEF] },
  { cle: 'presence', libelle: 'Présence', icone: 'crayon', groupe: 'travail', profils: [ROLE_SALARIE, ROLE_CHEF], autorisation: 'emargement' },
  { cle: 'demandes', libelle: 'Congé et acompte', icone: 'conges', groupe: 'travail', profils: [ROLE_SALARIE, ROLE_CHEF] },
  { cle: 'actualites', libelle: 'Communication', icone: 'communication', groupe: 'travail', profils: [ROLE_SALARIE, ROLE_CHEF], groupes: { [ROLE_CHEF]: 'infos' } },
  { cle: 'tableau_bord', libelle: 'Tableau de bord', icone: 'tableau_bord', groupe: 'pilotage' },
  { cle: 'chantiers', libelle: 'Exploitations', icone: 'grue', groupe: 'chantiers' },
  { cle: 'casiers', libelle: 'Casiers', icone: 'total', groupe: 'chantiers' },
  { cle: 'incidents', libelle: 'Incidents', icone: 'hs', groupe: 'chantiers' },
  { cle: 'nettoyage', libelle: 'Nettoyage', icone: 'nettoyage', groupe: 'chantiers' },
  { cle: 'maintenance', libelle: 'Maintenance', icone: 'maintenance', groupe: 'chantiers' },
  { cle: 'cahiers_charge', libelle: 'Cahiers de charge', icone: 'note', groupe: 'chantiers' },
  { cle: 'entreprises', libelle: 'Entreprises', icone: 'entreprise', groupe: 'partenaires' },
  { cle: 'sous_traitants', libelle: 'Sous-traitants', icone: 'sous_traitant', groupe: 'partenaires' },
  { cle: 'equipe', libelle: 'Équipe', icone: 'utilisateurs', groupe: 'rh', profils: [ROLE_CHEF] },
  { cle: 'utilisateurs', libelle: 'Utilisateurs', icone: 'utilisateurs', groupe: 'rh' },
  { cle: 'postes', libelle: 'Postes', icone: 'poste', groupe: 'rh' },
  { cle: 'candidats', libelle: 'Candidats', icone: 'occupes', groupe: 'rh' },
  { cle: 'emargements', libelle: 'Émargements', icone: 'emargements', groupe: 'rh' },
  { cle: 'conges', libelle: 'Congés', icone: 'conges', groupe: 'rh' },
  { cle: 'acomptes', libelle: 'Acomptes', icone: 'acomptes', groupe: 'rh' },
  { cle: 'formation', libelle: 'Formation', icone: 'catalogue', groupe: 'rh' },
  { cle: 'communication', libelle: 'Communication', icone: 'communication', groupe: 'communication' },
  { cle: 'stocks', libelle: 'Stocks', icone: 'stock', groupe: 'stocks' },
  { cle: 'catalogue', libelle: 'Catalogue', icone: 'catalogue', groupe: 'stocks', parent: 'stocks' },
]
const groupeDe = (page) => GROUPES.find((g) => g.cle === (page.groupes?.[donnees?.moi?.profil] ?? page.groupe)) ?? GROUPES[0]
const pagesVisibles = () => PAGES.filter((p) => (p.profils ? p.profils.includes(donnees?.moi?.profil) && (!p.autorisation || donnees.moi[p.autorisation])
  : accesPage(donnees, p.cle)))

const principal = document.getElementById('app')
const zones = Object.fromEntries(PAGES.map((p) => [p.cle, h('div')]))
const ecrans = {
  casiers: creerEcranCasiers(zones.casiers, () => recharger()),
  incidents: creerEcranIncidents(zones.incidents, () => recharger()),
  nettoyage: creerEcranRapport(zones.nettoyage, () => recharger(), NETTOYAGE),
  maintenance: creerEcranRapport(zones.maintenance, () => recharger(), MAINTENANCE),
  chantiers: creerEcranAdmin(zones.chantiers, () => recharger()),
  entreprises: creerEcranAnnuaire(zones.entreprises, () => recharger(), ENTREPRISES),
  sous_traitants: creerEcranAnnuaire(zones.sous_traitants, () => recharger(), SOUS_TRAITANTS),
  postes: creerEcranPostes(zones.postes, () => recharger()),
  candidats: creerEcranCandidats(zones.candidats, () => recharger()),
  emargements: creerEcranEmargements(zones.emargements, () => recharger()),
  acomptes: creerEcranAcomptes(zones.acomptes, () => recharger()),
  conges: creerEcranConges(zones.conges, () => recharger()),
  stocks: creerEcranStocks(zones.stocks, () => recharger(), 'stocks'),
  tableau_bord: creerEcranTableauDeBord(zones.tableau_bord, () => recharger(), (cle, options) => allerA(cle, options)),
  catalogue: creerEcranStocks(zones.catalogue, () => recharger(), 'catalogue'),
  communication: creerEcranCommunication(zones.communication, () => recharger()),
  cahiers_charge: creerEcranCahiersCharge(zones.cahiers_charge, () => recharger()),
  formation: creerEcranFormation(zones.formation),
  mes_taches: creerEcranMesTaches(zones.mes_taches, (cle) => allerA(cle), () => recharger()),
  presence: creerEcranPresence(zones.presence, () => recharger()),
  actualites: creerEcranActualites(zones.actualites),
  demandes: creerEcranDemandes(zones.demandes, () => recharger()),
  equipe: creerEcranEquipe(zones.equipe, () => recharger()),
  mon_planning: creerEcranPlanningChef(zones.mon_planning),
  utilisateurs: creerEcranUtilisateurs(zones.utilisateurs, () => recharger(), (id, apres) => ecrans.candidats.modifier(donnees, id, apres)),
}
// Page choisie dans le menu ; tant qu'il n'y en a pas (ou si elle n'est pas visible), la page d'accueil du profil
// ou la première page visible (avant le premier chargement, aucune : Casiers, qui affiche « Chargement… »)
let choix = null
const pageCourante = () => {
  const visibles = pagesVisibles()
  if (visibles.some((p) => p.cle === choix)) return choix
  const accueil = PAGE_ACCUEIL[donnees?.moi?.profil]
  return visibles.some((p) => p.cle === accueil) ? accueil : visibles[0]?.cle ?? 'casiers'
}
let donnees = null

// ---- En-tête et menu ----

// Barre du haut : icône, groupe (sur-titre) et nom de la page ouverte
const iconeTitre = h('span', { className: 'entete-icone', 'aria-hidden': 'true' })
const surTitre = h('div', { className: 'entete-groupe' })
const titrePage = h('div', { className: 'entete-titre' })

// Liens des pages (communs au tiroir du téléphone et au menu latéral de l'ordinateur) ;
// `profil` : le tiroir affiche la personne connectée en tête, le menu latéral dans sa carte du bas
// Groupes pliés par l'utilisateur (clic sur le titre du groupe), gardés dans ce navigateur
const CLE_GROUPES_PLIES = 'id-pilote:groupes-plies'
const groupesPlies = new Set((() => { try { return JSON.parse(localStorage.getItem(CLE_GROUPES_PLIES)) ?? [] } catch { return [] } })())
function basculerGroupe(cle) {
  if (groupesPlies.has(cle)) groupesPlies.delete(cle); else groupesPlies.add(cle)
  try { localStorage.setItem(CLE_GROUPES_PLIES, JSON.stringify([...groupesPlies])) } catch {}
}

// Salarié : ses pages dans cet ordre, sans titres de groupe (celles qu'il n'a pas, selon ses autorisations, sont sautées)
const ORDRE_SALARIE = ['mes_taches', 'casiers', 'incidents', 'nettoyage', 'maintenance', 'presence', 'demandes', 'formation', 'actualites']
// Lien d'une page du menu, à la couleur de son groupe ; `avant()` : appelé avant d'ouvrir la page (fermer le tiroir)
const lienPage = (p, avant) => h('button', {
  className: `tiroir-lien${p.parent ? ' sous-lien' : ''}${p.cle === pageCourante() ? ' active' : ''}`,
  style: { '--groupe': groupeDe(p).couleur },
  'aria-current': p.cle === pageCourante() ? 'page' : null,
  title: p.libelle,
  onClick: () => { avant(); allerA(p.cle) },
}, h('span', { className: 'tiroir-icone' }, icone(p.icone)), h('span', { className: 'tiroir-libelle' }, p.libelle))

// `redessiner()` : redessine ce menu après avoir plié ou déplié un groupe
const liensMenu = (avant = () => {}, profil = true, redessiner = () => {}) => [
  profil && donnees?.moi && h('p', { className: 'tiroir-profil' }, [donnees.moi.nom, donnees.moi.profil].filter(Boolean).join(' · ')),
  donnees?.moi?.profil === ROLE_SALARIE
    ? ORDRE_SALARIE.map((cle) => pagesVisibles().find((p) => p.cle === cle)).filter(Boolean).map((p) => lienPage(p, avant))
    // Un titre par groupe qui a au moins une page visible (cliquable : plie / déplie), puis ses pages si le groupe est déplié ;
    // la couleur du groupe passe par --groupe ; un groupe plié qui contient la page ouverte garde son titre en couleur
    : GROUPES.map((g) => {
      const pages = pagesVisibles().filter((p) => groupeDe(p) === g)
      if (pages.length === 0) return []
      const plie = groupesPlies.has(g.cle)
      const contientActive = pages.some((p) => p.cle === pageCourante())
      return [
        h('button', { className: `menu-groupe${plie ? ' plie' : ''}${plie && contientActive ? ' contient-active' : ''}`, type: 'button',
          style: { '--groupe': g.couleur }, 'aria-expanded': String(!plie), title: `${plie ? 'Déplier' : 'Replier'} ${g.titre}`,
          onClick: () => { basculerGroupe(g.cle); redessiner() } },
        h('span', { className: 'menu-groupe-titre' }, g.titre), h('span', { className: 'menu-chevron', 'aria-hidden': 'true' })),
        plie ? [] : pages.map((p) => lienPage(p, avant)),
      ]
    }),
]

// Téléphone : menu en tiroir, ouvert par le bouton ☰
function ouvrirMenu() {
  const fermer = () => {
    voile.remove()
    window.removeEventListener('keydown', touche)
  }
  const touche = (e) => e.key === 'Escape' && fermer()
  const liste = h('div', { className: 'tiroir-liste' })
  const voile = h('div', { className: 'voile voile-tiroir', onClick: fermer },
    h('nav', { className: 'tiroir', 'aria-label': 'Mes pages', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'tiroir-haut' },
        h('span', { className: 'tiroir-titre' }, logoMarque()),
        h('button', { className: 'bouton bouton-fermer', 'aria-label': 'Fermer', onClick: fermer }, '✕')),
      liste))
  const dessiner = () => liste.replaceChildren(...liensMenu(fermer, true, dessiner).flat(Infinity).filter(Boolean))
  dessiner()
  document.body.append(voile)
  window.addEventListener('keydown', touche)
}

// Ordinateur : la flèche à côté du logo replie le menu latéral en une colonne d'icônes (choix gardé dans ce navigateur) ;
// téléphone : le bouton ☰ de la barre du haut ouvre le menu en tiroir
const CLE_MENU_REPLIE = 'id-pilote:menu-replie'
const ecranLarge = () => window.matchMedia('(min-width: 900px)').matches
function basculerMenu() {
  if (!ecranLarge()) return ouvrirMenu()
  const replie = document.body.classList.toggle('menu-replie')
  menuLateral.querySelector('.menu-replier')?.setAttribute('aria-expanded', String(!replie))
  try { localStorage.setItem(CLE_MENU_REPLIE, replie ? '1' : '') } catch {}
}
// Flèche « ‹ » (menu déplié) ; le CSS la retourne quand le menu est replié
const boutonReplier = () => {
  const b = h('button', { className: 'menu-replier', type: 'button', 'aria-label': 'Replier ou déplier le menu', title: 'Replier ou déplier le menu',
    'aria-expanded': String(!document.body.classList.contains('menu-replie')), onClick: basculerMenu })
  b.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>'
  return b
}
try { if (localStorage.getItem(CLE_MENU_REPLIE)) document.body.classList.add('menu-replie') } catch {}

// Ordinateur : menu latéral toujours ouvert (le CSS l'affiche à partir de 900 px et masque alors le bouton ☰) :
// logo, pages, puis la carte de la personne connectée
const menuLateral = h('nav', { className: 'menu-lateral', 'aria-label': 'Mes pages' })
// Redessiné à chaque changement de page : sur un petit écran, la liste des pages garde sa position de défilement
// et la page active est ramenée dans la partie visible (sans faire défiler le reste de l'écran)
function dessinerMenuLateral() {
  const position = menuLateral.querySelector('.menu-liens')?.scrollTop ?? 0
  const liste = h('div', { className: 'menu-liens' }, liensMenu(undefined, false, dessinerMenuLateral))
  menuLateral.replaceChildren(
    h('div', { className: 'menu-logo' }, logoMarque(), h('span', { className: 'menu-sous-titre' }, 'Gestion des exploitations'), boutonReplier()),
    liste,
    ...(donnees?.moi ? [h('div', { className: 'menu-utilisateur' },
      h('span', { className: 'menu-avatar' }, icone('occupes', 22)),
      h('span', { className: 'menu-utilisateur-texte' }, h('strong', null, donnees.moi.nom || donnees.moi.profil),
        donnees.moi.nom && h('span', null, donnees.moi.profil)))] : []))
  liste.scrollTop = position
  const actif = liste.querySelector('.tiroir-lien.active')
  if (!actif) return
  const zone = liste.getBoundingClientRect()
  const lien = actif.getBoundingClientRect()
  if (lien.top < zone.top) liste.scrollTop -= zone.top - lien.top + 8
  else if (lien.bottom > zone.bottom) liste.scrollTop += lien.bottom - zone.bottom + 8
}

const entete = h('header', { className: 'entete' },
  // Téléphone seulement (le CSS le masque sur ordinateur, où la flèche du menu latéral le remplace)
  h('button', { className: 'burger', 'aria-label': 'Menu', title: 'Ouvrir le menu', onClick: ouvrirMenu },
    (() => {
      const span = document.createElement('span')
      span.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>'
      return span.firstChild
    })()),
  iconeTitre,
  h('div', { className: 'entete-centre' }, surTitre, titrePage),
  h('span', { className: 'entete-logo' }, logoMarque()))

// ---- Navigation entre les écrans ----

// Choisir une page dans le menu la ramène toujours à son accueil
// `options` : transmis à l'accueil de la page (ex. { chantierId } depuis une tuile du Tableau de bord)
function allerA(cle, options = {}) {
  choix = cle
  afficherPage()
  if (donnees?.moi) ecrans[cle].accueil(options)
  window.scrollTo(0, 0) // la nouvelle page s'ouvre en haut, pas au défilement de la précédente
}

function afficherPage() {
  const page = pageCourante()
  const infos = PAGES.find((p) => p.cle === page)
  titrePage.textContent = infos.libelle
  surTitre.textContent = groupeDe(infos).titre
  entete.style.setProperty('--groupe', groupeDe(infos).couleur) // couleur du groupe : icône et sur-titre
  iconeTitre.replaceChildren(icone(infos.icone, 24))
  dessinerMenuLateral() // page active et pages visibles (selon le profil) à jour
  if (donnees && !donnees.moi) {
    principal.replaceChildren(h('h1', null, donnees.refus ? 'Profil non vérifié' : 'Accès non configuré'),
      h('p', { className: 'message' }, donnees.refus ?? 'Ton compte n’a pas encore de profil actif dans l’application. Demande à l’administrateur de t’ajouter dans la table Utilisateurs.'))
    return
  }
  // Avant le premier chargement : un message plutôt qu'une page vide
  principal.replaceChildren(donnees ? zones[page] : h('p', { className: 'attente' }, 'Chargement des données…'))
  if (donnees) ecrans[page].afficher(donnees)
}

// ---- Chargement et suivi des changements ----

// Un appel pendant un chargement en demande un nouveau à la suite : le chargement en cours
// a pu lire les tables avant la dernière écriture
let enCours = null
let aRefaire = false
function recharger() {
  if (enCours) {
    aRefaire = true
    return enCours
  }
  enCours = (async () => {
    document.body.classList.add('synchro') // barre animée sous l'en-tête pendant la mise à jour
    try {
      do {
        aRefaire = false
        donnees = await chargerTout()
        afficherPage()
      } while (aRefaire)
    } catch (e) {
      afficherErreur(e)
    } finally {
      enCours = null
      document.body.classList.remove('synchro')
    }
  })()
  return enCours
}

try {
  // Menu latéral sur toute la hauteur à gauche ; à droite, la barre du haut puis la page (le menu n'apparaît que sur grand écran)
  const disposition = h('div', { className: 'disposition' })
  principal.replaceWith(disposition)
  disposition.append(menuLateral, h('div', { className: 'colonne-principale' }, entete, principal))
  // Hauteur de la barre du haut, pour coller les cartes de tableau juste en dessous (--hauteur-entete, style.css)
  new ResizeObserver(() => document.documentElement.style.setProperty('--hauteur-entete', `${entete.offsetHeight}px`)).observe(entete)
  afficherPage()
  grist.ready({ requiredAccess: 'full' })
  grist.onRecords(() => recharger()) // toute modification de la table liée relance l'affichage
  recharger()
} catch (e) {
  afficherErreur(e)
}
