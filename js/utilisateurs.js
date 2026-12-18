// Écran « Gestion des utilisateurs » (admin) : onglets par rôle (Salarié en premier, Tous en dernier), tableau avec recherche,
// fiche de création / modification (identité, rôle, chantiers, actif), suppression,
// fiche salarié en onglets (infos du candidat lié à l'embauche, contrats et suivi d'insertion du salarié ;
// détail du salarié : le candidat en lecture ; emploi du temps : calendrier du mois et tableau des tâches ;
// émargements, demandes de congé et acomptes du salarié : tableaux des pages de suivi, filtrés sur lui ; compte).
import { h, ouvrirPanneau, etiqueterLignes, lienContact, fenetreSuppression, choixEtiquettes, dateAvecAlerte, enFrancais, depuisGrist, versGrist, aujourdhui, icone, zoneFichier, notifier, compte, menuPlus, reduirePhoto, dateHeure } from './outils.js'
import { blocsCandidatLecture, DOCUMENTS_EMBAUCHE } from './candidats.js'
import { ouvrirImportTaches, telechargerModeleTaches, ouvrirAjoutTache, listeEmargements } from './taches.js'
import { creerEcranEmargements } from './emargements.js'
import { creerEcranConges } from './conges.js'
import { creerEcranAcomptes } from './acomptes.js'
import { blocPlanningChef } from './planning_chef.js'
import { accesPage, ROLES, ROLE_SALARIE, ROLE_CHEF, ROLE_CLIENT, AUTORISATIONS_CLIENT, enregistrerUtilisateur, supprimerFiche, idsDeListe, nomContact, lienPhotos, envoyerPhoto, enregistrerContrat, ajouterSuiviInsertion, supprimerTaches, bilanEmargements, MOTIFS_SORTIE, desactiverSalarie, enregistrerLigne, POSTE_ARCHIVE, alertesSalaries } from './donnees.js'

const TITRES_UTILISATEURS = ['Utilisateur', 'Rôle', 'Téléphone', 'Email', 'Exploitations', 'Actif', 'Alertes', '']
const SANS_ROLE = '—' // onglet des utilisateurs sans rôle (ils n'ont pas accès à l'application)
const TITRES_DOCUMENTS = ['Type de document', 'Recto', 'Verso', 'Créé le', 'Ajouté par', '']
const TITRES_CONTRATS = ['N° de contrat', 'Sites', 'Intitulé de poste', 'Date début', 'Date fin', 'Contrat', 'DPAE', '']
// Fichiers d'un contrat : [colonne, libellé]
const FICHIERS_CONTRAT = [['Fichier_contrat', 'Contrat'], ['Fichier_DPAE', 'DPAE']]

// `modifierCandidat(id, apres)` : ouvre le formulaire du candidat (page Gestion des candidats) ; `apres()` après l'enregistrement
export function creerEcranUtilisateurs(racine, recharger, modifierCandidat) {
  let d = null
  let recherche = ''
  let onglet = ROLE_SALARIE // rôle affiché ; '' = tous
  let seulementAlertes = false // filtre « Seulement en alerte »

  const nom = (u) => nomContact(u) || 'Sans nom'
  // Alertes des salariés actifs, par compte : [[libellé, échéance]] (calculées une fois par affichage, `alertesSalaries`)
  let alertesParCompte = new Map()
  const alertesDe = (u) => alertesParCompte.get(u.id) ?? []
  const chantiers = (u) => idsDeListe(u.Chantiers).map((id) => d.parId.Chantiers.get(id)?.Nom).filter(Boolean).join(', ')
  const dansOnglet = (u, role) => !role || (role === SANS_ROLE ? !u.Profil : u.Profil === role)
  const estSalarie = (u) => u.Profil === ROLE_SALARIE
  const estChef = (u) => u.Profil === ROLE_CHEF
  // Clic sur une ligne : fiche salarié pour un salarié, fiche chef d'équipe (planning) pour un chef, sinon modification du compte
  const ouvrir = (u) => (estSalarie(u) ? ouvrirFicheSalarie(u) : estChef(u) ? ouvrirFicheChef(u) : ouvrirFiche(u))

  function rendre() {
    if (!d) return
    if (!accesPage(d, 'utilisateurs')) {
      racine.replaceChildren(h('p', { className: 'message' }, 'Cette page n’est pas disponible pour ton profil.'))
      return
    }
    if (d.absentes.has('Utilisateurs')) {
      racine.replaceChildren(h('p', { className: 'message' }, 'Ce document n’a pas de table Utilisateurs.'))
      return
    }
    // Salarié en premier, Tous en dernier ; l'onglet « Sans rôle » n'apparaît que s'il en reste
    const onglets = [[ROLE_SALARIE, ROLE_SALARIE], ...ROLES.filter((r) => r !== ROLE_SALARIE).map((r) => [r, r]),
      ...(d.Utilisateurs.some((u) => !u.Profil) ? [[SANS_ROLE, 'Sans rôle']] : []), ['', 'Tous']]
    if (!onglets.some(([r]) => r === onglet)) onglet = ROLE_SALARIE

    const corps = h('tbody')
    const compteur = h('p', { className: 'sous-texte' })
    alertesParCompte = new Map()
    for (const [id, libelle, echeance] of alertesSalaries(d)) alertesParCompte.set(id, [...(alertesParCompte.get(id) ?? []), [libelle, echeance]])
    // Ne redessine que les lignes : le champ de recherche garde le curseur
    const dessinerLignes = () => {
      const filtre = recherche.trim().toLowerCase()
      const deLOnglet = d.Utilisateurs.filter((u) => dansOnglet(u, onglet))
      // Résultats de la recherche ; « N en alerte » compte parmi eux, la case « Seulement en alerte » les réduit ensuite
      const trouves = deLOnglet
        .filter((u) => !filtre || [nom(u), u.Profil, u.Telephone, u.Email, chantiers(u)].some((v) => String(v ?? '').toLowerCase().includes(filtre)))
        .sort((a, b) => String(a.Nom).localeCompare(String(b.Nom)) || String(a.Prenom).localeCompare(String(b.Prenom)))
      const liste = trouves.filter((u) => !seulementAlertes || alertesDe(u).length > 0)
      const enAlerte = trouves.filter((u) => alertesDe(u).length > 0).length
      compteur.textContent = `${compte(liste.length, deLOnglet.length, 'utilisateur')}${enAlerte ? ` · ${enAlerte} en alerte` : ''}`
      corps.replaceChildren(...(liste.length === 0
        ? [h('tr', null, h('td', { className: 'tableau-vide', colSpan: TITRES_UTILISATEURS.length },
          seulementAlertes && !filtre ? 'Aucun utilisateur en alerte dans cet onglet.' : filtre ? 'Aucun résultat.' : 'Aucun utilisateur dans cet onglet.'))]
        : liste.map((u) => h('tr', { className: 'tableau-ligne', onClick: () => ouvrir(u) },
          h('td', { className: 'tableau-nom' }, nom(u)),
          h('td', null, u.Profil || 'Sans rôle'),
          h('td', null, lienContact('tel', u.Telephone)),
          h('td', null, lienContact('mailto', u.Email)),
          h('td', null, chantiers(u)),
          h('td', null, u.Actif ? 'Oui' : 'Non'),
          h('td', null, h('span', { className: 'alertes-utilisateur' }, alertesDe(u).map(([libelle, echeance]) =>
            h('span', { className: 'badge badge-ouvert', title: `Échéance : ${enFrancais(depuisGrist(echeance)) || 'non renseignée'}` }, libelle)))),
          h('td', { className: 'tableau-actions' },
            estSalarie(u) && h('button', { className: 'bouton bouton-compact bouton-principal', onClick: (ev) => { ev.stopPropagation(); ouvrirFicheSalarie(u) } }, 'Fiche salarié'),
            estChef(u) && h('button', { className: 'bouton bouton-compact bouton-principal', onClick: (ev) => { ev.stopPropagation(); ouvrirFicheChef(u) } }, 'Planning'),
            menuPlus([
              h('button', { className: 'bouton bouton-compact', role: 'menuitem', onClick: (ev) => { ev.stopPropagation(); ouvrirFiche(u) } }, 'Modifier'),
              h('button', { className: 'bouton bouton-compact bouton-danger', role: 'menuitem', onClick: (ev) => { ev.stopPropagation(); ouvrirSuppression(u) } }, 'Supprimer')]))))))
      etiqueterLignes(corps, TITRES_UTILISATEURS)
    }
    dessinerLignes()
    racine.replaceChildren(
      // Onglets, recherche et tableau dans une même carte blanche à bordure noire
      h('section', { className: 'carte-tableau' },
        h('div', { className: 'onglets onglets-statut onglets-candidats', role: 'tablist', 'aria-label': 'Rôle des utilisateurs' },
          onglets.map(([role, libelle]) => h('button', { className: 'onglet', role: 'tab', 'aria-selected': String(role === onglet),
            onClick: () => { onglet = role; rendre() } }, `${libelle} (${d.Utilisateurs.filter((u) => dansOnglet(u, role)).length})`))),
        h('div', { className: 'barre-outils' },
          h('input', { className: 'champ champ-compact', type: 'search', placeholder: 'Rechercher (nom, téléphone, email, exploitation…)', value: recherche,
            'aria-label': 'Rechercher un utilisateur', onInput: (e) => { recherche = e.target.value; dessinerLignes() } }),
          h('label', { className: 'case' }, h('input', { type: 'checkbox', checked: seulementAlertes, onChange: (e) => { seulementAlertes = e.target.checked; dessinerLignes() } }),
            'Seulement en alerte'),
          h('button', { className: 'bouton bouton-principal bouton-compact', onClick: () => ouvrirFiche(null) }, '＋ Nouvel utilisateur')),
        compteur,
        h('div', { className: 'tableau-defilant' },
          h('table', { className: 'tableau' },
            h('thead', null, h('tr', null, TITRES_UTILISATEURS.map((t) => h('th', null, t)))),
            corps))))
  }

  // ---- Fiche : création (`u` null) ou modification ----

  // `apres()` : appelé après l'enregistrement et le rechargement (ex. rouvrir la fiche salarié d'où vient la modification)
  function ouvrirFiche(u, apres = null) {
    const champs = {
      Prenom: u?.Prenom ?? '', Nom: u?.Nom ?? '', Email: u?.Email ?? '', Telephone: u?.Telephone ?? '',
      // Nouvel utilisateur : rôle de l'onglet ouvert, actif par défaut
      Profil: u ? u.Profil ?? '' : (ROLES.includes(onglet) ? onglet : ''),
      Actif: u ? Boolean(u.Actif) : true,
      ...Object.fromEntries(AUTORISATIONS_CLIENT.map(([col]) => [col, Boolean(u?.[col])])),
    }
    // Pages ouvertes au client : cases visibles seulement pour le rôle Client
    const casesClient = h('div', { className: 'champ-groupe', hidden: champs.Profil !== ROLE_CLIENT }, 'Pages autorisées au client',
      h('div', { className: 'cases-ligne' }, AUTORISATIONS_CLIENT.map(([col, libelle]) => h('label', { className: 'case' },
        h('input', { type: 'checkbox', checked: champs[col], onChange: (e) => { champs[col] = e.target.checked } }), libelle))))
    const choixChantiers = choixEtiquettes({
      elements: () => d.Chantiers.map((c) => ({ id: c.id, libelle: c.Nom || 'Sans nom' })),
      choisis: idsDeListe(u?.Chantiers),
      textes: { aucun: 'Aucune exploitation.', choisir: 'Ajouter une exploitation…', tous: 'Toutes les exploitations sont ajoutées', vide: 'Aucune exploitation dans l’application' },
    })
    const erreur = h('p', { className: 'erreur', hidden: true })
    const valider = h('button', { className: 'bouton bouton-principal', type: 'submit' }, u ? 'Enregistrer' : 'Créer l’utilisateur')
    const texte = (libelle, col, attributs = {}) => h('label', { className: 'champ-groupe' }, libelle,
      h('input', { className: 'champ', autocomplete: 'off', value: champs[col], ...attributs, onInput: (e) => { champs[col] = e.target.value } }))

    const formulaire = h('form', { className: 'formulaire', onSubmit: async (ev) => {
      ev.preventDefault()
      erreur.hidden = true
      valider.disabled = true
      try {
        const propres = Object.fromEntries(Object.entries(champs).map(([col, v]) => [col, typeof v === 'string' ? v.trim() : v]))
        if (propres.Profil !== ROLE_CLIENT) AUTORISATIONS_CLIENT.forEach(([col]) => delete propres[col]) // cases d'un autre rôle : inchangées
        await enregistrerUtilisateur(d, u?.id ?? null, { ...propres, Profil: propres.Profil || null, Chantiers: choixChantiers.ids() })
        fermer()
        await recharger()
        apres?.()
      } catch (err) {
        erreur.textContent = err.message || 'L’enregistrement a échoué.'
        erreur.hidden = false
        valider.disabled = false
      }
    } },
    h('div', { className: 'grille-2' },
      texte('Prénom', 'Prenom'),
      texte('Nom', 'Nom'),
      texte('Email (compte Grist)', 'Email', { type: 'email', required: true }),
      texte('Téléphone', 'Telephone', { type: 'tel' }),
      h('label', { className: 'champ-groupe' }, 'Rôle',
        h('select', { className: 'champ', onChange: (e) => { champs.Profil = e.target.value; casesClient.hidden = champs.Profil !== ROLE_CLIENT } },
          h('option', { value: '', selected: !champs.Profil }, 'Sans rôle (pas d’accès)'),
          ROLES.map((r) => h('option', { value: r, selected: r === champs.Profil }, r)))),
      h('label', { className: 'case' },
        h('input', { type: 'checkbox', checked: champs.Actif, onChange: (e) => { champs.Actif = e.target.checked } }), 'Actif (peut utiliser l’application)')),
    h('div', { className: 'champ-groupe' }, 'Exploitations', choixChantiers.element),
    casesClient,
    h('p', { className: 'sous-texte' }, 'L’email doit être celui du compte Grist de la personne : c’est lui qui donne son rôle et ses droits.'),
    erreur, valider,
    u && h('button', { className: 'bouton bouton-danger', type: 'button', onClick: () => ouvrirDepuis(() => ouvrirSuppression(u)) }, 'Supprimer cet utilisateur'))

    const { fermer, ouvrirDepuis } = ouvrirPanneau(u ? nom(u) : 'Nouvel utilisateur', formulaire)
  }

  // ---- Fiche chef d'équipe : onglets « Emploi du temps » (planning de la semaine : ajout, import, modification) et « Compte » ----

  // `ongletInitial` : onglet ouvert ; `semaine` : une date de la semaine affichée par le planning (par défaut aujourd'hui)
  // Interrupteur d'une case d'autorisation de la table Utilisateurs (fiches salarié et chef d'équipe),
  // enregistré dès qu'on le bascule (remis comme avant si l'écriture échoue)
  function interrupteurAutorisation(u, col, libelle) {
    const texte = h('span', null, u[col] ? 'Oui' : 'Non')
    const coche = h('input', { type: 'checkbox', role: 'switch', checked: Boolean(u[col]), 'aria-label': libelle, onChange: async (e) => {
      const oui = e.target.checked
      texte.textContent = oui ? 'Oui' : 'Non'
      coche.disabled = true
      try {
        await enregistrerLigne('Utilisateurs', u.id, { [col]: oui })
        notifier(`${libelle} : ${oui ? 'autorisé' : 'retiré'} ✓`)
        recharger()
      } catch (err) {
        coche.checked = !oui
        texte.textContent = !oui ? 'Oui' : 'Non'
        notifier(err.message || 'L’enregistrement a échoué.', 'erreur')
      } finally {
        coche.disabled = false
      }
    } })
    return h('label', { className: 'interrupteur' }, coche, h('span', { className: 'interrupteur-piste', 'aria-hidden': 'true' }), texte)
  }

  function ouvrirFicheChef(u, ongletInitial = 'planning', semaine = null) {
    const aJour = () => d.parId.Utilisateurs.get(u.id) ?? u
    let semaineAffichee = semaine
    // Après une écriture : données rechargées, fiche rouverte sur le planning, à la semaine du premier créneau ajouté
    const apresEcriture = async (creneaux) => {
      await recharger()
      const premier = [...creneaux].sort((a, b) => a.Date_debut - b.Date_debut)[0]
      fermer()
      ouvrirFicheChef(aJour(), 'planning', premier ? new Date(premier.Date_debut * 1000) : semaineAffichee)
    }
    const infos = (lignes) => h('dl', { className: 'fiche-infos' }, lignes.map(([terme, valeur]) => [h('dt', null, terme), h('dd', null, valeur)]))
    const ongletCompte = () => h('section', { className: 'bloc-candidat' },
      h('div', { className: 'compte-colonnes' },
        h('div', null, h('h3', { className: 'titre-section' }, 'Compte'),
          infos([['Email (compte Grist)', lienContact('mailto', u.Email) || '—'], ['Téléphone', lienContact('tel', u.Telephone) || '—'],
            ['Rôle', u.Profil || 'Sans rôle'], ['Exploitations', chantiers(u) || '—'], ['Actif', u.Actif ? 'Oui' : 'Non']])),
        // Auto-émargement : le chef émarge lui-même ses créneaux (page Présence), validés d'office
        h('div', null, h('h3', { className: 'titre-section' }, 'Autorisations'),
          infos([['Auto-émargement', interrupteurAutorisation(aJour(), 'Auto_emargement_autorise', 'Auto-émargement')]]))),
      h('div', { className: 'fiche-actions' },
        h('button', { className: 'bouton', onClick: () => ouvrirDepuis(() => ouvrirFiche(u, () => ouvrirFicheChef(aJour(), 'compte'))) }, 'Modifier le compte')))
    const ONGLETS_FICHE = [
      ['planning', 'Emploi du temps', () => blocPlanningChef(() => d, u, { gestion: accesPage(d, 'utilisateurs') === 'gestion', semaine: semaineAffichee,
        surSemaine: (lundi) => { semaineAffichee = lundi }, apresEcriture })],
      ['compte', 'Compte', ongletCompte]]
    const contenu = h('div', { className: 'fiche-contenu' })
    const barre = h('div', { className: 'onglets onglets-statut', role: 'tablist', 'aria-label': 'Fiche chef d’équipe' })
    const afficherOnglet = (cle) => {
      barre.replaceChildren(...ONGLETS_FICHE.map(([k, libelle]) =>
        h('button', { className: 'onglet', role: 'tab', 'aria-selected': String(k === cle), onClick: () => afficherOnglet(k) }, libelle)))
      contenu.replaceChildren(ONGLETS_FICHE.find(([k]) => k === cle)[2]())
    }
    afficherOnglet(ongletInitial)
    const titre = h('span', { className: 'titre-formulaire' }, h('span', { className: 'titre-icone' }, icone('occupes', 22)),
      nomContact(u) || u.Email || 'Sans nom', h('span', { className: 'sous-texte' }, ` · ${ROLE_CHEF}`))
    const { fermer, ouvrirDepuis, section } = ouvrirPanneau(titre, [barre, contenu])
    section.classList.add('panneau-large', 'panneau-fiche', 'panneau-onglets')
  }

  // ---- Fiche salarié (lecture) : onglets « Fiche salarié » (candidat lié à l'embauche) et « Compte » ----

  // `ongletInitial` : onglet ouvert ; `moisPlanning` : premier jour du mois affiché par l'emploi du temps (par défaut le mois en cours)
  async function ouvrirFicheSalarie(u, ongletInitial = 'salarie', moisPlanning = null) {
    const lien = await lienPhotos().catch(() => null) // adresse temporaire de la photo
    const c = (d.Candidats ?? []).find((x) => x.Utilisateur === u.id) // candidat lié à ce compte (fiche d'embauche)
    const infos = (lignes) => h('dl', { className: 'fiche-infos' }, lignes.map(([terme, valeur]) => [h('dt', null, terme), h('dd', null, valeur)]))
    const passIae = c && (c.Pass_IAE_debut || c.Pass_IAE_fin)
      ? [enFrancais(depuisGrist(c.Pass_IAE_debut)) || '—', ' → ', dateAvecAlerte(c.Pass_IAE_fin)] : '—'

    // Après un enregistrement dans un formulaire ouvert par-dessus : la fiche est redessinée avec les données à jour
    const rouvrir = () => { fermer(); ouvrirFicheSalarie(d.parId.Utilisateurs.get(u.id) ?? u) }

    const ongletSalarie = () => [infosSalarie(), blocContrats(u, lien, rouvrir), blocSuivi(u)]
    const infosSalarie = () => {
      if (!c) return h('section', { className: 'bloc-candidat' },
        infos([['Nom', u.Nom || '—'], ['Prénom', u.Prenom || '—'], ['Téléphone', lienContact('tel', u.Telephone) || '—']]),
        h('p', { className: 'message' }, 'Aucun candidat n’est lié à ce compte. Lie-le depuis la fiche d’embauche du candidat (Ressources humaines › Candidats).'))
      // Photo à gauche, informations au centre, bouton à droite
      return h('section', { className: 'bloc-candidat' },
        h('div', { className: 'fiche-salarie' },
          photoSalarie(),
          infos([
            ['Nom', c.Nom || '—'], ['Prénom', c.Prenom || '—'],
            ['Téléphone', lienContact('tel', c.Telephone) || '—'],
            ['Validité de la pièce d’identité', dateAvecAlerte(c.Date_validite_piece_identite)],
            ['Pass IAE', passIae],
            ['RQTH', c.RQTH || '—'],
          ]),
          // Après l'enregistrement, la fiche (fermée avec le formulaire) se rouvre à jour
          h('button', { className: 'bouton bouton-principal bouton-compact fiche-salarie-modifier',
            onClick: () => ouvrirDepuis(() => modifierCandidat(c.id, () => ouvrirFicheSalarie(d.parId.Utilisateurs.get(u.id) ?? u))) }, 'Modifier les infos')))
    }
    // Photo du candidat lié (lien vers la photo en grand), ou pictogramme
    const photoSalarie = () => {
      const photo = idsDeListe(c?.Photo)[0]
      return h('div', { className: 'fiche-salarie-photo' }, photo && lien
        ? h('a', { href: lien(photo), target: '_blank', rel: 'noreferrer', title: 'Ouvrir la photo en grand' },
          h('img', { className: 'photo-candidat', src: lien(photo), alt: `Photo de ${nom(u)}` }))
        : h('span', { className: 'photo-vide', 'aria-label': 'Pas de photo' }, icone('occupes', 48)))
    }

    // Tableau d'une page de suivi (émargements, congés, acomptes) limité à ce salarié ; après un enregistrement,
    // il se redessine avec les données rechargées (la fiche reste ouverte)
    const suiviDuSalarie = (creerEcran) => {
      const zone = h('div', { className: 'suivi-salarie' })
      const ecran = creerEcran(zone, async () => { await recharger(); ecran.afficher(d) }, { salarie: u.id })
      ecran.afficher(d)
      return zone
    }

    // Toutes les informations du candidat lié, en lecture, sans le suivi de la candidature ; la photo en tête
    const ongletDetail = () => (c
      ? [photoSalarie(), blocsCandidatLecture(d, c, lien, ['Suivi de la candidature', 'Photo'])]
      : h('p', { className: 'message' }, 'Aucun candidat n’est lié à ce compte. Lie-le depuis la fiche d’embauche du candidat (Ressources humaines › Candidats).'))

    // Compte à gauche, autorisations (cases de la table Utilisateurs) à droite : un interrupteur par case
    const autorisation = (col, libelle) => interrupteurAutorisation(u, col, libelle)
    const ongletCompte = () => h('section', { className: 'bloc-candidat' },
      h('div', { className: 'compte-colonnes' },
        h('div', null, h('h3', { className: 'titre-section' }, 'Compte'), infos([
          ['Email (compte Grist)', lienContact('mailto', u.Email) || '—'], ['Rôle', u.Profil || 'Sans rôle'],
          ['Exploitations', chantiers(u) || '—'], ['Actif', u.Actif ? 'Oui' : 'Non'],
        ])),
        h('div', null, h('h3', { className: 'titre-section' }, 'Autorisations'), infos([
          ['Auto-émargement', autorisation('Auto_emargement_autorise', 'Auto-émargement')],
          ['Gestion des casiers', autorisation('Gestion_casiers_autorisee', 'Gestion des casiers')],
          ['Gestion des incidents', autorisation('Gestion_incidents_autorisee', 'Gestion des incidents')],
          ['Gestion du nettoyage', autorisation('Gestion_nettoyage_autorisee', 'Gestion du nettoyage')],
          ['Gestion de la maintenance', autorisation('Gestion_maintenance_autorisee', 'Gestion de la maintenance')],
        ]))),
      h('div', { className: 'fiche-actions' },
        // Après l'enregistrement, la fiche (fermée avec le formulaire) se rouvre sur cet onglet
        h('button', { className: 'bouton', onClick: () => ouvrirDepuis(() => ouvrirFiche(u, () => ouvrirFicheSalarie(d.parId.Utilisateurs.get(u.id) ?? u, 'compte'))) }, 'Modifier le compte')))

    // Motif de sortie (colonne du candidat lié, CDDI uniquement) et désactivation du compte, après confirmation
    const ongletSortie = () => {
      let motif = c?.Motif_sortie || ''
      const erreur = h('p', { className: 'erreur', hidden: true })
      const enregistrer = c && h('button', { className: 'bouton', type: 'button', onClick: async () => {
        erreur.hidden = true
        enregistrer.disabled = true
        try {
          await enregistrerLigne('Candidats', c.id, { Motif_sortie: motif || null })
          notifier('Motif enregistré ✓')
          await recharger()
          fermer()
          ouvrirFicheSalarie(d.parId.Utilisateurs.get(u.id) ?? u, 'sortie')
        } catch (err) {
          erreur.textContent = err.message || 'L’enregistrement a échoué.'
          erreur.hidden = false
          enregistrer.disabled = false
        }
      } }, 'Enregistrer le motif')
      return h('section', { className: 'bloc-candidat' },
        h('p', null, 'Compte : ', h('span', { className: `badge ${u.Actif ? 'badge-resolu' : 'badge-termine'}` }, u.Actif ? 'Actif' : 'Désactivé')),
        c ? [
          h('h3', { className: 'titre-section' }, 'Sélectionner un motif de sortie (CDDI uniquement)'),
          h('div', { className: 'choix-motifs', role: 'radiogroup', 'aria-label': 'Motif de sortie' },
            MOTIFS_SORTIE.map((m) => h('label', { className: 'choix-motif' },
              h('input', { type: 'radio', name: `motif-${u.id}`, value: m, checked: m === motif, onChange: () => { motif = m } }), h('span', null, m)))),
        ] : h('p', { className: 'message' }, 'Aucun candidat n’est lié à ce compte : le motif de sortie ne peut pas être noté (il se range dans la fiche d’embauche du candidat).'),
        erreur,
        h('div', { className: 'fiche-actions' }, enregistrer,
          u.Actif && h('button', { className: 'bouton bouton-danger', type: 'button', onClick: () => ouvrirDepuis(() => ouvrirDesactivation(u, c, motif)) }, 'Désactiver l’utilisateur')))
    }

    // Changer d'onglet ne redessine que le contenu
    const ONGLETS_FICHE = [['salarie', 'Fiche salarié', ongletSalarie], ['detail', 'Détail du salarié', ongletDetail],
      // Après un import : fiche rouverte sur l'emploi du temps, au mois de la première tâche importée
      ['documents', 'Documents', () => blocDocuments(u, c, lien, () => { fermer(); ouvrirFicheSalarie(d.parId.Utilisateurs.get(u.id) ?? u, 'documents') })],
      ['planning', 'Emploi du temps', () => blocEmploiDuTemps(u, moisPlanning, (mois) => { fermer(); ouvrirFicheSalarie(d.parId.Utilisateurs.get(u.id) ?? u, 'planning', mois) })],
      ['emargements', 'Suivi des émargements', () => suiviDuSalarie(creerEcranEmargements)],
      ['conges', 'Demandes de congé', () => suiviDuSalarie(creerEcranConges)],
      ['acomptes', 'Acomptes', () => suiviDuSalarie(creerEcranAcomptes)],
      ['sortie', 'Motif de sortie', ongletSortie],
      ['compte', 'Compte et autorisations', ongletCompte]]
    const contenu = h('div', { className: 'fiche-contenu' })
    const barre = h('div', { className: 'onglets onglets-statut', role: 'tablist', 'aria-label': 'Fiche salarié' })
    const afficherOnglet = (cle) => {
      barre.replaceChildren(...ONGLETS_FICHE.map(([k, libelle]) =>
        h('button', { className: 'onglet', role: 'tab', 'aria-selected': String(k === cle), onClick: () => afficherOnglet(k) }, libelle)))
      contenu.replaceChildren(...[ONGLETS_FICHE.find(([k]) => k === cle)[2]()].flat())
    }
    afficherOnglet(ongletInitial)

    // Compte sans prénom ni nom : nom du candidat lié, sinon email
    const titre = h('span', { className: 'titre-formulaire' }, h('span', { className: 'titre-icone' }, icone('occupes', 22)),
      nomContact(u) || (c && nomContact(c)) || u.Email || 'Sans nom')
    const { fermer, ouvrirDepuis, section } = ouvrirPanneau(titre, [barre, contenu])
    section.classList.add('panneau-large', 'panneau-fiche', 'panneau-onglets')
  }

  // Confirmation de la désactivation : motif enregistré sur le candidat lié et compte désactivé ; la fiche se rouvre à jour
  function ouvrirDesactivation(u, c, motif) {
    const erreur = h('p', { className: 'erreur', hidden: true })
    const confirmer = h('button', { className: 'bouton bouton-danger', type: 'button', onClick: async () => {
      erreur.hidden = true
      confirmer.disabled = true
      try {
        await desactiverSalarie(u, c, motif)
        fermer()
        notifier('Utilisateur désactivé ✓')
        await recharger()
        ouvrirFicheSalarie(d.parId.Utilisateurs.get(u.id) ?? u, 'sortie')
      } catch (err) {
        erreur.textContent = err.message || 'La désactivation a échoué.'
        erreur.hidden = false
        confirmer.disabled = false
      }
    } }, 'Désactiver')
    const { fermer, annuler } = ouvrirPanneau(`Désactiver ${nom(u)} ?`, [
      h('p', null, 'Le compte ne sera plus actif : la personne ne pourra plus ouvrir ID PILOTE et n’apparaîtra plus parmi les salariés actifs. Ses données sont conservées ; le compte se réactive depuis « Modifier le compte ».'),
      c && h('p', null, h('strong', null, 'Motif de sortie : '), motif || 'aucun'),
      erreur, confirmer,
      h('button', { className: 'bouton', type: 'button', onClick: () => annuler() }, 'Annuler'),
    ].filter(Boolean))
  }

  // ---- Contrats du salarié (dans la fiche salarié) : contrat actuel / contrats précédents, ajout, modification, suppression ----

  // Contrat en cours (ou à venir) : sans date de fin ou date de fin pas encore passée
  const estActuel = (k) => { const fin = depuisGrist(k.Date_fin); return !fin || fin >= aujourdhui() }

  function blocContrats(u, lien, rouvrir) {
    if (d.absentes.has('Contrats')) return h('section', { className: 'bloc-candidat' }, h('h3', null, 'Contrats'),
      h('p', { className: 'message' }, 'Ce document n’a pas de table Contrats.'))
    const tous = d.Contrats.filter((k) => k.Salarie === u.id)
      .sort((a, b) => (b.Date_debut ?? 0) - (a.Date_debut ?? 0))
    let vue = 'actuel'
    let recherche = ''
    const sites = (k) => idsDeListe(k.Chantiers).map((id) => d.parId.Chantiers.get(id)?.Nom).filter(Boolean).join(', ')
    const poste = (k) => d.parId.Postes?.get(k.Poste)?.Titre ?? ''
    const fichier = (k, col) => {
      const id = idsDeListe(k[col])[0]
      if (!id) return '—'
      return lien ? h('a', { href: lien(id), target: '_blank', rel: 'noreferrer', onClick: (e) => e.stopPropagation() }, 'Voir') : 'Enregistré'
    }

    const onglets = h('div', { className: 'onglets onglets-statut', role: 'tablist', 'aria-label': 'Contrats' })
    const compteur = h('p', { className: 'sous-texte' })
    const corps = h('tbody')
    const dessiner = () => {
      onglets.replaceChildren(...[['actuel', 'Contrat actuel', tous.filter(estActuel)], ['precedents', 'Contrats précédents', tous.filter((k) => !estActuel(k))]]
        .map(([cle, libelle, liste]) => h('button', { className: 'onglet', role: 'tab', 'aria-selected': String(cle === vue),
          onClick: () => { vue = cle; dessiner() } }, `${libelle} (${liste.length})`)))
      const filtre = recherche.trim().toLowerCase()
      const liste = tous.filter((k) => (vue === 'actuel') === estActuel(k))
        .filter((k) => !filtre || [k.Numero, sites(k), poste(k)].some((v) => String(v ?? '').toLowerCase().includes(filtre)))
      compteur.textContent = `${liste.length} résultat${liste.length > 1 ? 's' : ''}`
      corps.replaceChildren(...(liste.length === 0
        ? [h('tr', null, h('td', { className: 'tableau-vide', colSpan: TITRES_CONTRATS.length }, 'Aucun contrat à afficher.'))]
        : liste.map((k) => h('tr', { className: 'tableau-ligne', onClick: () => ouvrirContrat(u, k, lien, rouvrir) },
          h('td', { className: 'tableau-nom' }, k.Numero || '—'),
          h('td', null, sites(k) || '—'),
          h('td', null, poste(k) || '—'),
          h('td', null, enFrancais(depuisGrist(k.Date_debut)) || '—'),
          h('td', null, enFrancais(depuisGrist(k.Date_fin)) || '—'),
          FICHIERS_CONTRAT.map(([col]) => h('td', null, fichier(k, col))),
          h('td', { className: 'tableau-actions' },
            h('button', { className: 'bouton bouton-compact', onClick: (e) => { e.stopPropagation(); ouvrirContrat(u, k, lien, rouvrir) } }, 'Modifier'),
            h('button', { className: 'bouton bouton-compact bouton-danger', onClick: (e) => { e.stopPropagation(); supprimerContrat(k, rouvrir) } }, 'Supprimer'))))))
      etiqueterLignes(corps, TITRES_CONTRATS)
    }
    dessiner()

    return h('section', { className: 'bloc-candidat bloc-contrats' },
      h('div', { className: 'contrats-haut' }, h('h3', null, 'Contrats'),
        h('button', { className: 'bouton bouton-principal bouton-compact', onClick: () => ouvrirContrat(u, null, lien, rouvrir) }, '＋ Nouveau contrat')),
      onglets,
      h('div', { className: 'barre-outils' }, compteur,
        h('input', { className: 'champ champ-compact', type: 'search', placeholder: 'Rechercher (n°, site, poste…)', 'aria-label': 'Rechercher un contrat',
          onInput: (e) => { recherche = e.target.value; dessiner() } })),
      h('div', { className: 'tableau-defilant' },
        h('table', { className: 'tableau' }, h('thead', null, h('tr', null, TITRES_CONTRATS.map((t) => h('th', null, t)))), corps)))
  }

  // Formulaire d'un contrat (`k` null : nouveau contrat du salarié `u`), ouvert par-dessus la fiche salarié
  function ouvrirContrat(u, k, lien, rouvrir) {
    const champs = {
      Numero: k?.Numero ?? '', Poste: Number(k?.Poste) || 0,
      Date_debut: depuisGrist(k?.Date_debut) ?? '', Date_fin: depuisGrist(k?.Date_fin) ?? '', Date_signature: depuisGrist(k?.Date_signature) ?? '',
    }
    const nouveaux = {} // fichiers choisis, par colonne
    const choixSites = choixEtiquettes({
      elements: () => d.Chantiers.map((x) => ({ id: x.id, libelle: x.Nom || 'Sans nom' })),
      choisis: k ? idsDeListe(k.Chantiers) : idsDeListe(u.Chantiers), // nouveau contrat : chantiers du salarié
      textes: { aucun: 'Aucun site.', choisir: 'Ajouter un site…', tous: 'Tous les sites sont ajoutés', vide: 'Aucune exploitation dans l’application' },
    })
    const erreur = h('p', { className: 'erreur', hidden: true })
    const valider = h('button', { className: 'bouton bouton-principal', type: 'submit' }, k ? 'Enregistrer' : 'Ajouter le contrat')
    const date = (libelle, col) => h('label', { className: 'champ-groupe' }, libelle,
      h('input', { className: 'champ', type: 'date', value: champs[col], onInput: (e) => { champs[col] = e.target.value } }))

    const formulaire = h('form', { className: 'formulaire', onSubmit: async (e) => {
      e.preventDefault()
      erreur.hidden = true
      if (champs.Date_debut && champs.Date_fin && champs.Date_fin < champs.Date_debut) {
        erreur.textContent = 'La date de fin est avant la date de début.'
        erreur.hidden = false
        return
      }
      valider.disabled = true
      valider.textContent = 'Enregistrement…'
      try {
        const valeurs = {
          Numero: champs.Numero.trim(), Poste: champs.Poste || 0, Salarie: u.id,
          Chantiers: choixSites.ids().length > 0 ? ['L', ...choixSites.ids()] : null,
          Date_debut: versGrist(champs.Date_debut), Date_fin: versGrist(champs.Date_fin), Date_signature: versGrist(champs.Date_signature),
        }
        // Un nouveau fichier remplace l'ancien ; sans nouveau fichier, l'ancien reste
        for (const [col, f] of Object.entries(nouveaux)) valeurs[col] = ['L', await envoyerPhoto(f, f.name)]
        await enregistrerContrat(k?.id ?? null, valeurs)
        fermerContrat()
        await recharger()
        rouvrir()
      } catch (err) {
        erreur.textContent = err.message || 'L’enregistrement a échoué.'
        erreur.hidden = false
        valider.disabled = false
        valider.textContent = k ? 'Enregistrer' : 'Ajouter le contrat'
      }
    } },
    h('div', { className: 'grille-2' },
      h('label', { className: 'champ-groupe' }, 'N° de contrat',
        h('input', { className: 'champ', autocomplete: 'off', value: champs.Numero, onInput: (e) => { champs.Numero = e.target.value } })),
      h('label', { className: 'champ-groupe' }, 'Intitulé de poste',
        h('select', { className: 'champ', onChange: (e) => { champs.Poste = Number(e.target.value) || 0 } },
          h('option', { value: '0', selected: !champs.Poste }, '-- Choisissez --'),
          // Postes archivés : plus proposés, sauf celui du contrat
          [...(d.Postes ?? [])].filter((p) => p.Statut !== POSTE_ARCHIVE || p.id === champs.Poste).sort((a, b) => String(a.Titre).localeCompare(String(b.Titre)))
            .map((p) => h('option', { value: String(p.id), selected: p.id === champs.Poste }, p.Titre || 'Sans titre')))),
      date('Date début', 'Date_debut'), date('Date fin', 'Date_fin'), date('Date signature', 'Date_signature')),
    h('div', { className: 'champ-groupe' }, 'Sites (exploitations)', choixSites.element),
    h('div', { className: 'grille-2 grille-fichiers' }, FICHIERS_CONTRAT.map(([col, libelle]) => {
      const id = idsDeListe(k?.[col])[0]
      return h('div', { className: 'champ-groupe' }, `Fichier ${libelle}`,
        zoneFichier((f) => { nouveaux[col] = f }, { deja: Boolean(id), lien: id && lien ? lien(id) : null }))
    })),
    erreur, valider)

    const titre = k ? `Contrat ${k.Numero || ''}`.trim() : `Nouveau contrat · ${nom(u)}`
    const { fermer: fermerContrat, section } = ouvrirPanneau(titre, formulaire)
    section.classList.add('panneau-large')
  }

  function supprimerContrat(k, rouvrir) {
    fenetreSuppression(`Supprimer le contrat ${k.Numero || ''} ?`.replace('  ', ' '), [
      h('p', null, 'Le contrat et ses fichiers (contrat, DPAE) seront retirés de la fiche du salarié.'),
    ], [['Supprimer définitivement', 'bouton-danger', () => supprimerFiche('Contrats', k.id)]], async () => { await recharger(); rouvrir() })
  }

  // ---- Documents du salarié (onglet de la fiche) : pièces du candidat lié (table Documents, une ligne par type) ----

  function blocDocuments(u, c, lien, rouvrir) {
    if (d.absentes.has('Documents')) return h('p', { className: 'message' }, 'Ce document n’a pas de table Documents.')
    if (!c) return h('p', { className: 'message' }, 'Aucun candidat n’est lié à ce compte : ses documents se rangent sur la fiche d’embauche du candidat (Ressources humaines › Candidats).')
    const ordre = (type) => { const i = DOCUMENTS_EMBAUCHE.findIndex(([t]) => t === type); return i < 0 ? DOCUMENTS_EMBAUCHE.length : i }
    const liste = d.Documents.filter((r) => r.Candidat === c.id).sort((a, b) => ordre(a.Type_document) - ordre(b.Type_document))
    const fichier = (r, face) => {
      const id = idsDeListe(r[face])[0]
      if (!id) return '—'
      return lien ? h('a', { href: lien(id), target: '_blank', rel: 'noreferrer', onClick: (e) => e.stopPropagation() }, 'Voir') : 'Enregistré'
    }
    const corps = etiqueterLignes(h('tbody', null, liste.length === 0
      ? h('tr', null, h('td', { className: 'tableau-vide', colSpan: TITRES_DOCUMENTS.length }, 'Aucun document enregistré.'))
      : liste.map((r) => h('tr', { className: 'tableau-ligne', onClick: () => ouvrirDocument(c, r.Type_document, lien, rouvrir) },
        h('td', { className: 'tableau-nom' }, r.Type_document || 'Sans type'),
        h('td', null, fichier(r, 'Recto')),
        h('td', null, fichier(r, 'Verso')),
        h('td', null, dateHeure(r.Cree_le) || '—'),
        h('td', null, r.Cree_par || '—'),
        h('td', { className: 'tableau-actions' },
          menuPlus([
            h('button', { className: 'bouton bouton-compact', role: 'menuitem', onClick: (e) => { e.stopPropagation(); ouvrirDocument(c, r.Type_document, lien, rouvrir) } }, 'Remplacer les fichiers'),
            h('button', { className: 'bouton bouton-compact bouton-danger', role: 'menuitem', onClick: (e) => { e.stopPropagation(); supprimerDocument(r, rouvrir) } }, 'Supprimer')]))))), TITRES_DOCUMENTS)
    return h('section', { className: 'bloc-candidat bloc-contrats' },
      h('div', { className: 'contrats-haut' }, h('h3', null, 'Documents'),
        h('button', { className: 'bouton bouton-principal bouton-compact', onClick: () => ouvrirDocument(c, null, lien, rouvrir) }, '＋ Nouveau document')),
      h('p', { className: 'sous-texte' }, compte(liste.length, liste.length, 'document')),
      h('div', { className: 'tableau-defilant' },
        h('table', { className: 'tableau' }, h('thead', null, h('tr', null, TITRES_DOCUMENTS.map((t) => h('th', null, t)))), corps)))
  }

  // Ajout d'un document (`typeInitial` null) ou remplacement de ses fichiers : une seule ligne par type et par candidat,
  // seules les faces choisies sont remplacées
  function ouvrirDocument(c, typeInitial, lien, rouvrir) {
    let type = typeInitial ?? ''
    const fichiers = {} // { Recto: fichier, Verso: fichier }
    const envoyes = {} // identifiants déjà envoyés pour ces fichiers (un nouvel essai ne renvoie rien)
    const existant = () => d.Documents.find((r) => r.Candidat === c.id && r.Type_document === type)
    const faces = () => DOCUMENTS_EMBAUCHE.find(([t]) => t === type)?.[3] ?? ['Recto', 'Verso']
    const erreur = h('p', { className: 'erreur', hidden: true })
    const libelleValider = typeInitial ? 'Enregistrer' : 'Ajouter le document'
    const valider = h('button', { className: 'bouton bouton-principal', type: 'submit' }, libelleValider)
    const zones = h('div', { className: 'grille-2 grille-fichiers' })
    const note = h('p', { className: 'sous-texte' })
    // Changer de type efface les fichiers déjà choisis
    const dessinerFaces = () => {
      for (const face of Object.keys(fichiers)) { delete fichiers[face]; delete envoyes[face] }
      const r = existant()
      note.textContent = r && !typeInitial ? 'Ce document existe déjà : les fichiers choisis remplaceront ceux enregistrés.' : ''
      zones.replaceChildren(...(type ? faces().map((face) => {
        const id = idsDeListe(r?.[face])[0]
        return h('div', { className: 'champ-groupe' }, face === 'Recto' ? 'Recto *' : 'Verso',
          zoneFichier((f) => { fichiers[face] = f; delete envoyes[face] }, { deja: Boolean(id), lien: id && lien ? lien(id) : null }))
      }) : []))
    }
    dessinerFaces()

    const formulaire = h('form', { className: 'formulaire', onSubmit: async (e) => {
      e.preventDefault()
      erreur.hidden = true
      const r = existant()
      const probleme = !type ? 'Choisis le type de document.'
        : Object.keys(fichiers).length === 0 ? 'Choisis au moins un fichier.'
          : !fichiers.Recto && !idsDeListe(r?.Recto)[0] ? 'Le recto est obligatoire.'
            : null
      if (probleme) {
        erreur.textContent = probleme
        erreur.hidden = false
        return
      }
      valider.disabled = true
      valider.textContent = 'Enregistrement…'
      try {
        const valeurs = {}
        for (const [face, f] of Object.entries(fichiers)) {
          envoyes[face] ??= f.type.startsWith('image/') ? await envoyerPhoto(await reduirePhoto(f), `${type} ${face}.jpg`) : await envoyerPhoto(f, f.name)
          valeurs[face] = ['L', envoyes[face]]
        }
        await enregistrerLigne('Documents', r?.id ?? null, r ? valeurs : { Candidat: c.id, Type_document: type, ...valeurs })
        fermerDocument()
        await recharger()
        rouvrir()
      } catch (err) {
        erreur.textContent = err.message || 'L’enregistrement a échoué.'
        erreur.hidden = false
        valider.disabled = false
        valider.textContent = libelleValider
      }
    } },
    h('label', { className: 'champ-groupe' }, 'Type de document *',
      h('select', { className: 'champ', disabled: Boolean(typeInitial), onChange: (e) => { type = e.target.value; dessinerFaces() } },
        h('option', { value: '', selected: !type }, '-- Choisissez --'),
        DOCUMENTS_EMBAUCHE.map(([t]) => h('option', { value: t, selected: t === type }, t)))),
    note, zones, erreur, valider)

    const { fermer: fermerDocument } = ouvrirPanneau(typeInitial ? `Document · ${typeInitial}` : `Nouveau document · ${nomContact(c) || 'candidat'}`, formulaire)
  }

  function supprimerDocument(r, rouvrir) {
    fenetreSuppression(`Supprimer « ${r.Type_document || 'ce document'} » ?`, [
      h('p', null, 'Le document et ses fichiers (recto, verso) seront retirés de la fiche du salarié et de la fiche d’embauche du candidat.'),
    ], [['Supprimer définitivement', 'bouton-danger', () => supprimerFiche('Documents', r.id)]], async () => { await recharger(); rouvrir() })
  }

  // ---- Emploi du temps du salarié (onglet de la fiche) : calendrier du mois, puis tableau des tâches de ce mois ----

  const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
  const TITRES_TACHES = ['', 'Date début', 'Date fin', 'Emplacement', 'Titre de tâche', 'Action', 'Détail', '']
  const enDate = (v) => (v ? new Date(v * 1000) : null) // colonnes Date et heure : secondes depuis 1970
  const cleJour = (dt) => `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`
  const heure = (dt) => dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  // Emplacement lisible : niveaux remplis, du chantier au vestiaire
  const emplacement = (t) => [['Chantiers', t.Chantier], ['Zones', t.Zone], ['Bases_vie', t.Base_vie], ['Etages', t.Etage], ['Pieces', t.Piece], ['Vestiaires', t.Vestiaire]]
    .map(([table, id]) => id && d.parId[table]?.get(id)?.Nom).filter(Boolean).join(' › ')

  // `moisInitial` : premier jour du mois affiché (null : mois en cours) ; `rouvrir(mois)` : redessine la fiche à ce mois
  function blocEmploiDuTemps(u, moisInitial, rouvrir) {
    if (d.absentes.has('Emploi_du_temps')) return h('p', { className: 'message' }, 'Ce document n’a pas de table Emploi du temps.')
    const taches = d.Emploi_du_temps.filter((t) => t.Salarie === u.id && t.Date_debut).sort((a, b) => a.Date_debut - b.Date_debut)
    const auj = new Date()
    let mois = moisInitial ?? new Date(auj.getFullYear(), auj.getMonth(), 1)
    const choisies = new Set() // tâches cochées du mois affiché (suppression en masse)
    const moisDe = (t) => { const dt = enDate(t.Date_debut); return new Date(dt.getFullYear(), dt.getMonth(), 1) }
    // Fiche de la tâche (même formulaire que l'ajout, pré-rempli)
    const modifier = (t) => ouvrirAjoutTache(d, u, apresAjout, t)
    // Suppression d'une ou plusieurs tâches, après confirmation ; la fiche est ensuite redessinée au même mois.
    // Les jours qui n'ont plus de tâche : on propose de supprimer aussi leurs émargements non validés
    const confirmerSuppression = (liste) => {
      const ids = liste.map((t) => t.id)
      const { orphelins, valides } = bilanEmargements(d, ids)
      const n = orphelins.length
      fenetreSuppression(
        liste.length === 1 ? `Supprimer la tâche « ${liste[0].Titre || 'sans titre'} » ?` : `Supprimer ${liste.length} tâches ?`,
        [h('p', null, liste.length === 1 ? `Le ${dateHeure(liste[0].Date_debut)}.` : 'Les tâches cochées de ce mois seront supprimées de l’emploi du temps.'),
          ...(n > 0 ? [h('p', null, `Le salarié n’aura plus de tâche ${n > 1 ? 'ces jours-là' : 'ce jour-là'}. ${n > 1 ? `${n} émargements non validés` : 'Un émargement non validé'} :`),
            listeEmargements(orphelins)] : []),
          valides.length > 0 && h('p', { className: 'sous-texte' }, `${valides.length > 1 ? `${valides.length} émargements déjà validés restent` : 'Un émargement déjà validé reste'} tel quel.`)],
        n > 0
          ? [[`Supprimer aussi ${n > 1 ? `les ${n} émargements` : 'l’émargement'}`, 'bouton-danger', () => supprimerTaches(d, ids, true)],
            ['Supprimer, garder les émargements', 'bouton-danger', () => supprimerTaches(d, ids, false)]]
          : [['Supprimer définitivement', 'bouton-danger', () => supprimerTaches(d, ids)]],
        async () => { await recharger(); rouvrir(mois) })
    }
    // Après un ajout ou un import : la fiche est rouverte sur cet onglet, au mois de la première nouvelle tâche
    const apresAjout = async (nouvelles) => {
      await recharger()
      const premiere = [...nouvelles].sort((a, b) => a.Date_debut - b.Date_debut)[0]
      rouvrir(premiere ? moisDe(premiere) : mois)
    }
    const zone = h('div', { className: 'planning' })
    const remplir = (...parties) => zone.replaceChildren(...parties.filter((p) => p !== false && p != null))

    const dessiner = () => {
      const annee = mois.getFullYear()
      const m = mois.getMonth()
      const duMois = taches.filter((t) => { const dt = enDate(t.Date_debut); return dt.getFullYear() === annee && dt.getMonth() === m })
      const parJour = new Map()
      for (const t of duMois) {
        const cle = cleJour(enDate(t.Date_debut))
        parJour.set(cle, [...(parJour.get(cle) ?? []), t])
      }
      // Grille du lundi précédant le 1er au dimanche suivant le dernier jour du mois
      const debut = new Date(annee, m, 1 - ((new Date(annee, m, 1).getDay() + 6) % 7))
      const nbJours = Math.ceil(((new Date(annee, m + 1, 0) - debut) / 86400000 + 1) / 7) * 7
      const cases = Array.from({ length: nbJours }, (_, i) => new Date(debut.getFullYear(), debut.getMonth(), debut.getDate() + i))
      const changer = (n) => { mois = new Date(annee, m + n, 1); choisies.clear(); dessiner() }

      // Les parties absentes (false) sont ignorées : replaceChildren les écrirait en texte
      remplir(
        h('div', { className: 'planning-haut' },
          h('button', { className: 'bouton bouton-compact', type: 'button', 'aria-label': 'Mois précédent', onClick: () => changer(-1) }, '‹'),
          h('h3', null, mois.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })),
          h('button', { className: 'bouton bouton-compact', type: 'button', 'aria-label': 'Mois suivant', onClick: () => changer(1) }, '›'),
          h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => { mois = new Date(auj.getFullYear(), auj.getMonth(), 1); choisies.clear(); dessiner() } }, 'Aujourd’hui'),
          h('span', { className: 'planning-actions' },
            h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => telechargerModeleTaches(d).catch((err) => notifier(err.message, 'erreur')) }, 'Modèle Excel'),
            h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => ouvrirImportTaches(d, u, apresAjout) }, 'Importer des tâches'),
            h('button', { className: 'bouton bouton-principal bouton-compact', type: 'button', onClick: () => ouvrirAjoutTache(d, u, apresAjout) }, '＋ Nouvelle tâche'))),
        h('div', { className: 'calendrier' },
          JOURS.map((j) => h('div', { className: 'calendrier-jour-nom' }, j)),
          cases.map((jour) => h('div', { className: `calendrier-case${jour.getMonth() !== m ? ' hors-mois' : ''}${cleJour(jour) === cleJour(auj) ? ' aujourdhui' : ''}` },
            h('span', { className: 'calendrier-numero' }, jour.getDate()),
            (parJour.get(cleJour(jour)) ?? []).map((t) => h('div', { className: 'calendrier-tache', title: [t.Titre, emplacement(t), t.Action].filter(Boolean).join(' · ') },
              h('strong', null, heure(enDate(t.Date_debut))), ' ', t.Incident ? h('span', { className: 'badge badge-ouvert badge-incident' }, 'Incident') : null, ' ', t.Titre || 'Tâche'))))),
        h('h3', null, `Tâches du mois (${duMois.length})`),
        // Mois sans tâche : raccourcis vers la tâche précédente et la suivante
        duMois.length === 0 && taches.length > 0 && (() => {
          const precedente = [...taches].reverse().find((t) => enDate(t.Date_debut) < mois)
          const suivante = taches.find((t) => enDate(t.Date_debut) >= new Date(annee, m + 1, 1))
          const aller = (t) => { mois = moisDe(t); choisies.clear(); dessiner() }
          const date = (t) => enDate(t.Date_debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
          return h('div', { className: 'planning-saut' },
            precedente && h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => aller(precedente) }, `‹ Tâche précédente : ${date(precedente)}`),
            suivante && h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => aller(suivante) }, `Tâche suivante : ${date(suivante)} ›`))
        })(),
        // Suppression en masse des tâches cochées
        duMois.length > 0 && h('div', { className: 'planning-saut' },
          h('button', { className: 'bouton bouton-compact bouton-danger', type: 'button', disabled: choisies.size === 0,
            onClick: () => confirmerSuppression(duMois.filter((t) => choisies.has(t.id))) },
          `Supprimer la sélection (${choisies.size})`)),
        h('div', { className: 'tableau-defilant' },
          h('table', { className: 'tableau' },
            h('thead', null, h('tr', null, TITRES_TACHES.map((t, i) => h('th', null, i === 0 && duMois.length > 0
              ? h('input', { type: 'checkbox', 'aria-label': 'Tout sélectionner', checked: duMois.every((x) => choisies.has(x.id)),
                onChange: (e) => { for (const x of duMois) e.target.checked ? choisies.add(x.id) : choisies.delete(x.id); dessiner() } })
              : t)))),
            (() => {
              const corps = h('tbody', null, duMois.length === 0
                ? h('tr', null, h('td', { className: 'tableau-vide', colSpan: TITRES_TACHES.length }, 'Aucune tâche ce mois-ci.'))
                : duMois.map((t) => h('tr', { className: 'tableau-ligne', onClick: () => modifier(t) },
                  h('td', { onClick: (e) => e.stopPropagation() },
                    h('input', { type: 'checkbox', 'aria-label': `Sélectionner ${t.Titre || 'la tâche'}`, checked: choisies.has(t.id),
                      onChange: (e) => { e.target.checked ? choisies.add(t.id) : choisies.delete(t.id); dessiner() } })),
                  h('td', { className: 'tableau-nom' }, dateHeure(t.Date_debut)),
                  h('td', null, dateHeure(t.Date_fin)),
                  h('td', null, emplacement(t) || '—'),
                  h('td', null, t.Incident ? h('span', { className: 'badge badge-ouvert badge-incident' }, 'Incident') : null, t.Incident ? ' ' : null, t.Titre || '—'),
                  h('td', null, t.Action || '—'),
                  h('td', { className: 'cellule-detail' }, t.Detail || '—'),
                  h('td', { className: 'tableau-actions' },
                    h('button', { className: 'bouton bouton-compact', type: 'button', onClick: (e) => { e.stopPropagation(); modifier(t) } }, 'Modifier'),
                    h('button', { className: 'bouton bouton-compact bouton-danger', type: 'button', onClick: (e) => { e.stopPropagation(); confirmerSuppression([t]) } }, 'Supprimer')))))
              etiqueterLignes(corps, TITRES_TACHES)
              return corps
            })())))
    }
    dessiner()
    return zone
  }

  // ---- Suivi d'insertion du salarié (dans la fiche salarié) : nouveau commentaire, puis historique du plus récent au plus ancien ----

  const dateHeure = (v) => (v ? new Date(v * 1000).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—')

  function blocSuivi(u) {
    if (d.absentes.has('Suivi_d_insertion')) return h('section', { className: 'bloc-candidat bloc-contrats' }, h('h3', null, 'Suivi insertion'),
      h('p', { className: 'message' }, 'Ce document n’a pas de table Suivi d’insertion.'))
    const commentaires = d.Suivi_d_insertion.filter((s) => s.Salarie === u.id).sort((a, b) => (b.Cree_le ?? 0) - (a.Cree_le ?? 0))
    const texte = h('textarea', { className: 'champ champ-texte suivi-texte', placeholder: 'Écrire un commentaire de suivi…', 'aria-label': 'Nouveau commentaire de suivi' })
    const prive = h('input', { type: 'checkbox' })
    const erreur = h('p', { className: 'erreur', hidden: true })
    const ajouter = h('button', { className: 'bouton bouton-principal', type: 'button', onClick: async () => {
      erreur.hidden = true
      if (!texte.value.trim()) {
        erreur.textContent = 'Le commentaire est vide.'
        erreur.hidden = false
        return
      }
      ajouter.disabled = true
      try {
        await ajouterSuiviInsertion(u.id, texte.value.trim(), prive.checked)
        await recharger()
        section.replaceWith(blocSuivi(u)) // seule cette partie est redessinée : la fiche garde sa position
      } catch (err) {
        erreur.textContent = err.message || 'L’enregistrement a échoué.'
        erreur.hidden = false
        ajouter.disabled = false
      }
    } }, 'Ajouter commentaire')

    const section = h('section', { className: 'bloc-candidat bloc-contrats' },
      h('h3', null, 'Suivi insertion'),
      h('div', { className: 'suivi-saisie' },
        texte,
        h('div', { className: 'suivi-options' }, ajouter,
          h('label', { className: 'case' }, prive, 'Cochez cette case pour que le commentaire ne soit visible que par l’équipe Admin'))),
      erreur,
      h('div', { className: 'suivi-historique' }, commentaires.length === 0
        ? h('p', { className: 'sous-texte' }, 'Aucun commentaire pour l’instant.')
        : commentaires.map((s) => h('article', { className: 'suivi-commentaire' },
          h('div', { className: 'suivi-entete' },
            h('span', null, h('strong', null, 'De '), d.parId.Utilisateurs.get(s.Fait_par) ? nomContact(d.parId.Utilisateurs.get(s.Fait_par)) || d.parId.Utilisateurs.get(s.Fait_par).Email : 'Inconnu'),
            s.Pas_visible_pour_tous && h('span', { className: 'badge badge-termine' }, 'Équipe Admin uniquement'),
            h('span', { className: 'suivi-date' }, `Le ${dateHeure(s.Cree_le)}`)),
          h('p', { className: 'suivi-texte-lu' }, s.Commentaire || '')))))
    return section
  }

  // ---- Suppression ----

  function ouvrirSuppression(u) {
    const suivis = d.Candidats.filter((c) => c.CIP_responsable === u.id).length
    fenetreSuppression(`Supprimer ${nom(u)} ?`, [
      h('p', null, 'La personne n’aura plus accès à l’application. Pour couper l’accès sans effacer la fiche, décoche plutôt « Actif ».'),
      suivis > 0 && h('p', null, `${suivis} candidat(s) l’ont comme CIP responsable : ils resteront, sans CIP.`),
    ], [['Supprimer définitivement', 'bouton-danger', () => supprimerFiche('Utilisateurs', u.id)]], recharger)
  }

  return {
    afficher(donnees) {
      d = donnees
      rendre()
    },
    // `chantierId` (tuile du Tableau de bord) : recherche préremplie avec le nom du chantier
    accueil({ chantierId } = {}) {
      recherche = (chantierId && d?.parId.Chantiers.get(chantierId)?.Nom) || ''
      onglet = ROLE_SALARIE
      rendre()
    },
  }
}
