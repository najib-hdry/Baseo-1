// Écran « Gestion des chantiers » (admin, première page) : tableau des chantiers par onglet de statut, changement de statut,
// création d'un chantier entier (zones → bases vie → étages → vestiaires avec casiers, pièces),
// fiche détail en onglets dans une popup (voir chantier.js), modification des informations, suppression avec tout son contenu.
import { h, depuisGrist, enFrancais, ouvrirPanneau, etiqueterLignes, fenetreSuppression, choixEtiquettes } from './outils.js'
import { ONGLETS_FICHE, contenuFiche } from './chantier.js'
import { creerEcranIncidents } from './incidents.js'
import { creerEcranRapport, NETTOYAGE, MAINTENANCE } from './rapports.js'
import { STATUTS_CHANTIER, TYPES_VESTIAIRE, TYPES_PIECE, creerChantier, modifierChantier, contenuChantier, supprimerChantier, structureDuChantier, modifierStructure, verifierNumerotation, nombreCasiers, numerosDuVestiaire, enLargeur, accesPage, idsDeListe, creerContact, nomContact, relireTable, equipeDuChantier, affecterEquipe, attribuerPartenaires, partenairesDuChantier, PARTENAIRES, ROLE_CHEF, ROLE_SALARIE, peutModifier, chantierDeIncident } from './donnees.js'
import { cartesChantiers } from './navigation.js'

const TITRES_CHANTIERS = ['Exploitation', 'Période', 'Structure', 'Détail de l’exploitation', '']
// Ordre des onglets de la page
const ONGLETS_CHANTIERS = ['En cours', 'Terminé', 'À venir', 'Nouveau']
// Onglets de la fiche que le chef d'équipe ne voit pas (pages qu'il n'a pas)
const ONGLETS_HORS_CHEF = ['entreprises', 'sous_traitants', 'postes']
const LIBELLES_CONTENU = {
  Zones: 'zones', Bases_vie: 'bases vie', Etages: 'étages', Vestiaires: 'vestiaires', Casiers: 'casiers', Pieces: 'pièces',
  Attributions: 'attributions', Incidents: 'incidents', Controles_nettoyage: 'contrôles nettoyage', Maintenance: 'interventions de maintenance',
}

// Nom d'étage proposé pour un niveau : -1 Sous-sol, 0 RDC, n R+n
const nomEtage = (niveau) => (niveau === 0 ? 'RDC' : niveau < 0 ? (niveau === -1 ? 'Sous-sol' : `Sous-sol ${-niveau}`) : `R+${niveau}`)
// Nouveau vestiaire : 20 casiers ; `auto` : sa plage de numéros suit celle des vestiaires précédents tant qu'on n'y touche pas
const nouveauVestiaire = () => ({ nom: 'Vestiaire hommes', type: 'hommes', prefixe: '', debut: '0001', fin: '0020', auto: true })
const nouvelEtage = (niveau) => ({ nom: nomEtage(niveau), niveau, vestiaires: [nouveauVestiaire()], pieces: [] })
const nouvelleBase = (n) => ({ nom: `Base vie ${n}`, etages: [nouvelEtage(0)] })
const nouvelleZone = (n) => ({ nom: n === 1 ? 'Zone principale' : `Zone ${n}`, bases: [nouvelleBase(1)] })

// Écran affiché dans `racine` ; `recharger()` relit les données après une écriture
export function creerEcranAdmin(racine, recharger) {
  let d = null
  let onglet = 'En cours' // un statut, ou '' pour les chantiers sans statut

  function rendre() {
    if (!d) return
    if (!accesPage(d, 'chantiers')) {
      racine.replaceChildren(h('p', { className: 'message' }, 'Cette page n’est pas disponible pour ton profil.'))
      return
    }
    // Chef d'équipe (téléphone) : une carte par chantier (les siens), qui ouvre la fiche en lecture
    if (d.moi.profil === ROLE_CHEF) {
      racine.replaceChildren(...cartesChantiers(d, {
        stats: (c) => {
          const casiers = d.Casiers.filter((k) => k.Chantier === c.id)
          return [
            { type: 'libres', valeur: casiers.filter((k) => !k.Hors_service && !d.activeParCasier.has(k.id)).length, libelle: 'Casiers libres' },
            { type: 'ouverts', valeur: d.Incidents.filter((i) => i.Statut !== 'Résolu' && chantierDeIncident(d, i) === c.id).length, libelle: 'Incidents' },
            { type: 'occupes', valeur: equipeDuChantier(d, c.id).filter((u) => u.Actif && u.Profil === ROLE_SALARIE).length, libelle: 'Salariés' },
          ]
        },
        onOuvrir: (c) => ouvrirFiche(c, 'informations'),
      }))
      return
    }
    // Onglets dans l'ordre demandé ; « Sans statut » n'apparaît que s'il en reste
    const parStatut = (s) => d.Chantiers.filter((c) => (c.Statut || '') === s).sort((a, b) => String(a.Nom).localeCompare(String(b.Nom)))
    const onglets = [...ONGLETS_CHANTIERS.map((s) => [s, s]), ...(parStatut('').length > 0 ? [['', 'Sans statut']] : [])]
    if (!onglets.some(([s]) => s === onglet)) onglet = onglets[0][0]
    const chantiers = parStatut(onglet)

    racine.replaceChildren(
      // Onglets, bouton et tableau dans une même carte bordée
      h('section', { className: 'carte-tableau' },
        h('div', { className: 'barre-outils' },
          h('div', { className: 'onglets onglets-statut', role: 'tablist', 'aria-label': 'Statut des exploitations' },
            onglets.map(([s, libelle]) => h('button', { className: 'onglet', role: 'tab', 'aria-selected': String(s === onglet),
              onClick: () => { onglet = s; rendre() } }, `${libelle} (${parStatut(s).length})`))),
          peutModifier(d, 'chantiers') && h('button', { className: 'bouton bouton-principal bouton-compact', onClick: () => ouvrirEdition(null) }, '＋ Nouvelle exploitation')),
        h('div', { className: 'tableau-defilant' },
          h('table', { className: 'tableau' },
            h('thead', null, h('tr', null, TITRES_CHANTIERS.map((t) => h('th', null, t)))),
            etiqueterLignes(h('tbody', null, chantiers.length === 0
              ? h('tr', null, h('td', { className: 'tableau-vide', colSpan: TITRES_CHANTIERS.length }, 'Aucune exploitation avec ce statut.'))
              : chantiers.map(ligne)), TITRES_CHANTIERS)))))
  }

  function ligne(c) {
    const contenu = contenuChantier(d, c.id)
    const structure = [['Bases_vie', 'bases vie'], ['Etages', 'étages'], ['Casiers', 'casiers']]
      .map(([t, libelle]) => `${contenu[t].length} ${libelle}`).join(' · ')
    const periode = [depuisGrist(c.Date_contrat), depuisGrist(c.Date_fin)].map(enFrancais)
    return h('tr', { className: 'tableau-ligne', title: 'Ouvrir la fiche de l’exploitation', onClick: () => ouvrirFiche(c) },
      h('td', null,
        h('div', { className: 'tableau-nom' }, c.Nom || 'Sans nom'),
        h('div', { className: 'sous-texte' }, c.Adresse || 'Adresse non renseignée')),
      h('td', null, periode.some(Boolean) ? `${periode[0] || '?'} → ${periode[1] || '?'}` : '—'),
      h('td', { className: 'sous-texte' }, structure),
      h('td', null, h('button', { className: 'bouton bouton-compact bouton-detail', onClick: (e) => { e.stopPropagation(); ouvrirFiche(c) } }, 'Voir le détail')),
      // Lecture (RH) : la cellule reste, vide, pour garder les colonnes
      h('td', { className: 'tableau-actions' }, peutModifier(d, 'chantiers') && [
        h('button', { className: 'bouton bouton-compact', onClick: (e) => { e.stopPropagation(); ouvrirEdition(c) } }, 'Modifier'),
        h('button', { className: 'bouton bouton-compact bouton-danger', onClick: (e) => { e.stopPropagation(); ouvrirSuppression(c) } }, 'Supprimer')]))
  }

  // ---- Fiche détail (popup) ----

  // Onglets Incidents, Nettoyage, Maintenance de la fiche : les tableaux de leurs pages (filtres, recherche, fiche, modification,
  // suppression), redessinés avec des données à jour après chaque écriture
  let redessinerFiche = () => {}
  const apresEcriture = async () => {
    await recharger()
    redessinerFiche()
  }
  const TABLEAUX_FICHE = {
    incidents: creerEcranIncidents(null, apresEcriture),
    nettoyage: creerEcranRapport(null, apresEcriture, NETTOYAGE),
    maintenance: creerEcranRapport(null, apresEcriture, MAINTENANCE),
  }
  const tableauFiche = (cle, c) => {
    const zone = h('div')
    TABLEAUX_FICHE[cle].tableauDuChantier(zone, d, c.id)
    return zone
  }

  // `ongletInitial` : onglet affiché à l'ouverture (par défaut le premier)
  function ouvrirFiche(c, ongletInitial = ONGLETS_FICHE[0][0]) {
    const onglets = h('div', { className: 'onglets onglets-statut', role: 'tablist', 'aria-label': 'Fiche de l’exploitation' })
    const contenu = h('div', { className: 'fiche-contenu' })
    // Changer d'onglet ne redessine que le contenu de la popup
    let ongletCourant = ongletInitial
    const afficherOnglet = (cle) => {
      ongletCourant = cle
      onglets.replaceChildren(...ONGLETS_FICHE.filter(([k]) => d.moi.profil !== ROLE_CHEF || !ONGLETS_HORS_CHEF.includes(k)).map(([k, libelle]) => h('button', { className: 'onglet', role: 'tab', 'aria-selected': String(k === cle),
        onClick: () => afficherOnglet(k) }, libelle)))
      contenu.replaceChildren(...[
        cle === 'composants' && peutModifier(d, 'chantiers') && h('div', { className: 'fiche-actions' },
          h('button', { className: 'bouton bouton-compact bouton-principal', onClick: () => ouvrirDepuis(() => ouvrirComposants(c)) }, 'Modifier les composants')),
        cle === 'equipe' && peutModifier(d, 'chantiers') && !d.absentes.has('Utilisateurs') && h('div', { className: 'fiche-actions' },
          h('button', { className: 'bouton bouton-compact bouton-principal', onClick: () => ouvrirDepuis(() => ouvrirEquipe(c)) }, 'Gérer les salariés')),
        PARTENAIRES[cle] && peutModifier(d, 'chantiers') && !d.absentes.has(PARTENAIRES[cle].table) && h('div', { className: 'fiche-actions' },
          h('button', { className: 'bouton bouton-compact bouton-principal', onClick: () => ouvrirDepuis(() => ouvrirPartenaires(c, PARTENAIRES[cle])) },
            `Gérer les ${PARTENAIRES[cle].titre.toLowerCase()}`)),
        TABLEAUX_FICHE[cle] ? tableauFiche(cle, c) : contenuFiche(d, c, cle),
      ].flat().filter(Boolean))
    }
    redessinerFiche = () => { if (contenu.isConnected && TABLEAUX_FICHE[ongletCourant]) afficherOnglet(ongletCourant) }
    // « Modifier les composants » / « Gérer les salariés » : la fiche attend derrière ; elle réapparaît si on annule,
    // et se rouvre avec des données à jour après un enregistrement
    let ouvrirDepuis = () => {}
    afficherOnglet(ongletInitial)
    const panneau = ouvrirPanneau(c.Nom || 'Exploitation', [onglets, contenu])
    ouvrirDepuis = panneau.ouvrirDepuis
    panneau.section.classList.add('panneau-large', 'panneau-fiche', 'panneau-onglets')
  }

  // ---- Entreprises / sous-traitants du chantier (`p` : PARTENAIRES) : attribution, un partenaire pouvant l'être à plusieurs chantiers ----

  async function ouvrirPartenaires(c, p) {
    // Partenaires et attributions ajoutés directement dans Grist
    await Promise.all([p.cible, p.table].map((t) => relireTable(d, t).catch(() => {})))
    const choix = choixEtiquettes({
      elements: () => (d[p.cible] ?? []).map((x) => ({ id: x.id, libelle: x.Nom || 'Sans nom' })),
      choisis: [...new Set(partenairesDuChantier(d, p, c.id).map((l) => l[p.col]))],
      textes: { aucun: `${p.aucun} ${p.attribue}.`, choisir: `-- Ajouter ${p.un} --`, tous: `${p.tous} sont ${p.attribue}s`,
        vide: `${p.aucun} : ajoute-en dans « ${p.page} »` },
    })
    const erreur = h('p', { className: 'erreur', hidden: true })
    const valider = h('button', { className: 'bouton bouton-principal', type: 'submit' }, 'Enregistrer')
    const formulaire = h('form', { className: 'formulaire', onSubmit: async (e) => {
      e.preventDefault()
      erreur.hidden = true
      valider.disabled = true
      valider.textContent = 'Enregistrement…'
      try {
        await attribuerPartenaires(d, p, c.id, choix.ids())
        fermer()
        await recharger()
        const aJour = d.parId.Chantiers.get(c.id)
        if (aJour) ouvrirFiche(aJour, p.cle) // rouvre la fiche sur l'onglet du partenaire
      } catch (err) {
        erreur.textContent = err.message || 'L’attribution a échoué.'
        erreur.hidden = false
        valider.disabled = false
        valider.textContent = 'Enregistrer'
      }
    } },
    h('p', { className: 'sous-texte' }, `${p.un[0].toUpperCase()}${p.un.slice(1)} peut être ${p.attribue} à plusieurs exploitations.`),
    h('fieldset', { className: 'groupe' }, h('legend', null, p.titre), choix.element),
    erreur, valider)
    const { fermer, section } = ouvrirPanneau(`${p.titre} sur ${c.Nom || 'l’exploitation'}`, formulaire)
    section.classList.add('panneau-large')
  }

  // ---- Salariés sur le chantier : affectation des chefs d'équipe et des salariés ----

  // Les personnes d'un autre rôle déjà affectées (Admin, RH, CIP, Client) le restent : elles ne sont pas proposées ici
  async function ouvrirEquipe(c) {
    await relireTable(d, 'Utilisateurs').catch(() => {}) // utilisateurs ajoutés directement dans Grist
    const actuels = equipeDuChantier(d, c.id)
    const libelle = (u) => `${nomContact(u) || u.Email || 'Sans nom'}${u.Actif ? '' : ' (inactif)'}`
    const role = (r) => () => d.Utilisateurs.filter((u) => u.Profil === r).map((u) => ({ id: u.id, libelle: libelle(u) }))
    const autres = actuels.filter((u) => u.Profil !== ROLE_CHEF && u.Profil !== ROLE_SALARIE).map((u) => u.id)
    const choix = (r, un, plusieurs) => choixEtiquettes({ elements: role(r), choisis: actuels.filter((u) => u.Profil === r).map((u) => u.id),
      textes: { aucun: `Aucun ${un} affecté.`, choisir: `-- Ajouter un ${un} --`, tous: `Tous les ${plusieurs} sont affectés`,
        vide: `Aucun utilisateur avec le rôle « ${r} » dans la table Utilisateurs` } })
    const chefs = choix(ROLE_CHEF, 'chef d’équipe', 'chefs d’équipe')
    const salaries = choix(ROLE_SALARIE, 'salarié', 'salariés')
    const erreur = h('p', { className: 'erreur', hidden: true })
    const valider = h('button', { className: 'bouton bouton-principal', type: 'submit' }, 'Enregistrer')
    const formulaire = h('form', { className: 'formulaire', onSubmit: async (e) => {
      e.preventDefault()
      erreur.hidden = true
      valider.disabled = true
      valider.textContent = 'Enregistrement…'
      try {
        await affecterEquipe(d, c.id, [...chefs.ids(), ...salaries.ids(), ...autres])
        fermer()
        await recharger()
        const aJour = d.parId.Chantiers.get(c.id)
        if (aJour) ouvrirFiche(aJour, 'equipe') // rouvre la fiche sur l'onglet de l'équipe
      } catch (err) {
        erreur.textContent = err.message || 'L’affectation a échoué.'
        erreur.hidden = false
        valider.disabled = false
        valider.textContent = 'Enregistrer'
      }
    } },
    h('p', { className: 'sous-texte' }, 'Une personne peut être affectée à plusieurs exploitations : ses autres exploitations ne changent pas.'),
    h('fieldset', { className: 'groupe' }, h('legend', null, 'Chefs d’équipe'), chefs.element),
    h('fieldset', { className: 'groupe' }, h('legend', null, 'Salariés'), salaries.element),
    autres.length > 0 && h('p', { className: 'sous-texte' }, `${autres.length} personne(s) d’un autre rôle reste(nt) affectée(s) à cette exploitation.`),
    erreur, valider)
    const { fermer, section } = ouvrirPanneau(`Salariés sur ${c.Nom || 'l’exploitation'}`, formulaire)
    section.classList.add('panneau-large')
  }

  // ---- Modification des composants d'un chantier existant ----

  function ouvrirComposants(c) {
    const structure = structureDuChantier(d, c.id) // modifiée par l'éditeur
    const avant = structureDuChantier(d, c.id) // état à l'ouverture, pour repérer les changements faits entre-temps
    let confirme = false // historique annoncé et accepté
    const erreur = h('p', { className: 'erreur', hidden: true })
    const valider = h('button', { className: 'bouton bouton-principal', type: 'submit' }, 'Enregistrer les composants')
    const formulaire = h('form', { className: 'formulaire', onSubmit: async (e) => {
      e.preventDefault()
      const probleme = verifierStructure(structure)
      if (probleme) {
        erreur.textContent = probleme
        erreur.hidden = false
        return
      }
      erreur.hidden = true
      valider.disabled = true
      valider.textContent = 'Enregistrement…'
      try {
        await modifierStructure(d, c.id, structure, { avant, confirme })
        fermer()
        await recharger()
        const aJour = d.parId.Chantiers.get(c.id)
        if (aJour) ouvrirFiche(aJour) // rouvre la fiche avec la structure à jour
      } catch (err) {
        erreur.textContent = err.message || 'L’enregistrement a échoué.'
        erreur.hidden = false
        valider.disabled = false
        confirme = Boolean(err.historique) // le clic suivant confirme la perte de lieu de l'historique
        valider.textContent = confirme ? 'Confirmer et enregistrer' : 'Enregistrer les composants'
        if (!confirme) recharger() // un nouvel essai partira d'identifiants à jour
      }
    } },
    h('p', { className: 'sous-texte' },
      'Renomme, ajoute (＋) ou retire (✕) des éléments, et change la numérotation des casiers (préfixe, premier et dernier numéro). Changer le préfixe ou le premier numéro renumérote les casiers, sans toucher à leurs attributions. Retirer un élément retire aussi son contenu ; un casier occupé ne peut pas être retiré.'),
    editeurStructure(structure),
    erreur, valider)
    const { fermer, section } = ouvrirPanneau(`Composants de ${c.Nom || 'cette exploitation'}`, formulaire)
    section.classList.add('panneau-large', 'panneau-fiche')
  }

  // ---- Création / modification ----

  // `c` null : nouveau chantier avec sa structure ; sinon modification des informations
  function ouvrirEdition(c) {
    const infos = {
      Nom: c?.Nom ?? '', Adresse: c?.Adresse ?? '', Statut: c?.Statut || 'Nouveau', Actif: c ? Boolean(c.Actif) : true,
      Date_contrat: depuisGrist(c?.Date_contrat) ?? '', Date_fin: depuisGrist(c?.Date_fin) ?? '',
      Samedi_travaille: Boolean(c?.Samedi_travaille), Dimanche_travaille: Boolean(c?.Dimanche_travaille), Prix_casier: c?.Prix_casier ?? null,
      ...(d.absentes.has('Contacts') ? {} : { Contacts: idsDeListe(c?.Contacts) }),
    }
    const structure = { zones: [nouvelleZone(1)] }
    const erreur = h('p', { className: 'erreur', hidden: true })
    const valider = h('button', { className: 'bouton bouton-principal', type: 'submit' }, c ? 'Enregistrer' : 'Créer l’exploitation')

    const champ = (libelle, cle, attributs = {}) => h('label', { className: 'champ-groupe' }, libelle,
      h('input', { className: 'champ', value: infos[cle] ?? '', ...attributs,
        onInput: (e) => { infos[cle] = attributs.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value } }))
    const coche = (libelle, cle) => h('label', { className: 'case' },
      h('input', { type: 'checkbox', checked: infos[cle], onChange: (e) => { infos[cle] = e.target.checked } }), libelle)

    // Sur un écran large, les champs se placent côte à côte (grille-2 : colonnes de 200 px minimum)
    const blocInfos = h('div', { className: 'formulaire' },
      h('div', { className: 'grille-2' },
        champ('Nom de l’exploitation', 'Nom', { required: true, autocomplete: 'off' }),
        champ('Adresse', 'Adresse', { autocomplete: 'off' }),
        h('label', { className: 'champ-groupe' }, 'Statut',
          h('select', { className: 'champ', onChange: (e) => { infos.Statut = e.target.value } },
            STATUTS_CHANTIER.map((s) => h('option', { value: s, selected: infos.Statut === s }, s))))),
      h('div', { className: 'grille-2' },
        champ('Date de contrat', 'Date_contrat', { type: 'date' }),
        champ('Date de fin', 'Date_fin', { type: 'date' }),
        champ('Prix du casier (€)', 'Prix_casier', { type: 'number', min: 0, step: 0.01 })),
      h('div', { className: 'cases-ligne' },
        coche('Samedi jour travaillé', 'Samedi_travaille'),
        coche('Dimanche jour travaillé', 'Dimanche_travaille'),
        coche('Visible dans l’application (actif)', 'Actif')),
      !d.absentes.has('Contacts') && blocContacts(infos))

    const formulaire = h('form', { className: 'formulaire', onSubmit: async (e) => {
      e.preventDefault()
      const probleme = !infos.Nom.trim() ? 'Le nom de l’exploitation est obligatoire.' : c ? null : verifierStructure(structure)
      if (probleme) {
        erreur.textContent = probleme
        erreur.hidden = false
        return
      }
      erreur.hidden = true
      valider.disabled = true
      valider.textContent = c ? 'Enregistrement…' : 'Création…'
      try {
        const donneesInfos = { ...infos, Nom: infos.Nom.trim(), Adresse: infos.Adresse.trim() }
        if (c) await modifierChantier(c.id, donneesInfos)
        else await creerChantier(d, donneesInfos, structure)
        fermer()
        await recharger()
      } catch (err) {
        erreur.textContent = err.message || 'L’enregistrement a échoué.'
        erreur.hidden = false
        valider.disabled = false
        valider.textContent = c ? 'Enregistrer' : 'Créer l’exploitation'
        recharger() // un nouvel essai partira d'identifiants à jour
      }
    } },
    h('h3', { className: 'titre-section' }, 'Informations'),
    blocInfos,
    !c && h('h3', { className: 'titre-section' }, 'Structure'),
    !c && editeurStructure(structure),
    !c && h('p', { className: 'sous-texte' }, 'La structure d’une exploitation existante se modifie ensuite avec « Modifier les composants » dans sa fiche détail.'),
    erreur, valider)

    const { fermer, section } = ouvrirPanneau(c ? `Modifier ${c.Nom}` : 'Nouvelle exploitation', formulaire)
    section.classList.add('panneau-large', 'panneau-chantier')
  }

  // Contacts du chantier (référence multiple) : choix d'un contact existant dans une liste, contacts choisis en étiquettes
  // retirables, et ajout d'un nouveau contact sans quitter le formulaire
  function blocContacts(infos) {
    const libelle = (k) => [nomContact(k) || 'Sans nom', k.Fonction].filter(Boolean).join(' · ')
    const choix = choixEtiquettes({
      elements: () => d.Contacts.map((k) => ({ id: k.id, libelle: libelle(k) })),
      choisis: infos.Contacts,
      textes: { aucun: 'Aucun contact choisi.', choisir: '-- Choisir un contact existant --', tous: 'Tous les contacts sont choisis', vide: 'Aucun contact existant' },
      onChange: (ids) => { infos.Contacts = ids },
    })
    // Contacts ajoutés directement dans Grist depuis le dernier chargement : relus à l'ouverture du formulaire
    relireTable(d, 'Contacts').then(choix.dessiner, () => {})

    // Mini-formulaire (pas de <form> imbriqué) : le contact créé est ajouté à la liste et coché
    const nouveau = { Prenom: '', Nom: '', Fonction: '', Telephone: '', Email: '' }
    const erreur = h('p', { className: 'erreur', hidden: true })
    const saisie = (libelle, cle, type = 'text') => h('label', { className: 'champ-groupe' }, libelle,
      h('input', { className: 'champ', type, autocomplete: 'off', onInput: (e) => { nouveau[cle] = e.target.value } }))
    const ajouter = h('button', { className: 'bouton bouton-principal bouton-compact', type: 'button' }, 'Ajouter ce contact')
    const zone = h('div', { className: 'nouveau-contact', hidden: true },
      h('div', { className: 'grille-2' }, saisie('Prénom', 'Prenom'), saisie('Nom', 'Nom'), saisie('Fonction', 'Fonction'),
        saisie('Téléphone', 'Telephone', 'tel'), saisie('Email', 'Email', 'email')),
      erreur,
      h('div', { className: 'fiche-actions' }, ajouter,
        h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => { zone.hidden = true; bouton.hidden = false } }, 'Annuler')))
    ajouter.addEventListener('click', async () => {
      erreur.hidden = true
      ajouter.disabled = true
      try {
        const champs = Object.fromEntries(Object.entries(nouveau).map(([col, v]) => [col, v.trim()]))
        const id = await creerContact(champs)
        d.Contacts.push({ id, ...champs })
        d.parId.Contacts.set(id, d.Contacts.at(-1))
        choix.ajouter(id)
        zone.hidden = true
        bouton.hidden = false
        zone.querySelectorAll('input').forEach((i) => { i.value = '' })
        Object.keys(nouveau).forEach((k) => { nouveau[k] = '' })
      } catch (err) {
        erreur.textContent = err.message || 'Le contact n’a pas pu être ajouté.'
        erreur.hidden = false
      }
      ajouter.disabled = false
    })
    const bouton = h('button', { className: 'bouton bouton-compact', type: 'button', onClick: () => { zone.hidden = false; bouton.hidden = true } }, '＋ Nouveau contact')
    return h('fieldset', { className: 'groupe' }, h('legend', null, 'Contacts'), choix.element, bouton, zone)
  }

  // ---- Éditeur de structure ----

  function verifierStructure(structure) {
    for (const z of structure.zones) {
      if (!z.nom.trim()) return 'Chaque zone doit avoir un nom.'
      for (const b of z.bases) {
        if (!b.nom.trim()) return 'Chaque base vie doit avoir un nom.'
        for (const e of b.etages) {
          if (!e.nom.trim()) return 'Chaque étage doit avoir un nom.'
          if ([...e.vestiaires, ...e.pieces].some((x) => !x.nom.trim())) return 'Chaque vestiaire et chaque pièce doit avoir un nom.'
        }
      }
    }
    return verifierNumerotation(structure)
  }

  function editeurStructure(structure) {
    const avecZones = !d.absentes.has('Zones')
    const conteneur = h('div', { className: 'structure' })
    const resume = h('p', { className: 'structure-resume' })

    const majResume = () => {
      const bases = structure.zones.flatMap((z) => z.bases)
      const etages = bases.flatMap((b) => b.etages)
      const vestiaires = etages.flatMap((e) => e.vestiaires)
      resume.textContent = [
        avecZones && `${structure.zones.length} zone${structure.zones.length > 1 ? 's' : ''}`,
        `${bases.length} base${bases.length > 1 ? 's' : ''} vie`,
        `${etages.length} étage${etages.length > 1 ? 's' : ''}`,
        `${vestiaires.length} vestiaire${vestiaires.length > 1 ? 's' : ''}`,
        `${vestiaires.reduce((n, v) => n + nombreCasiers(v), 0)} casiers`,
        `${etages.reduce((n, e) => n + e.pieces.length, 0)} pièces`,
      ].filter(Boolean).join(' · ')
    }

    // Champ texte / nombre / choix relié à obj[cle] ; ne redessine pas (garde le curseur)
    const texte = (obj, cle, libelle, attributs = {}) => h('input', { className: 'champ champ-compact', value: obj[cle], 'aria-label': libelle,
      placeholder: libelle, ...attributs, onInput: (e) => { obj[cle] = attributs.type === 'number' ? Number(e.target.value) : e.target.value; majResume() } })
    const choix = (obj, cle, valeurs, libelle) => h('select', { className: 'champ champ-compact', 'aria-label': libelle, onChange: (e) => { obj[cle] = e.target.value } },
      valeurs.map((v) => h('option', { value: v, selected: obj[cle] === v }, v)))
    // Boutons qui changent la structure : modifient le modèle puis redessinent
    const ajouter = (libelle, fn) => h('button', { className: 'lien-ajout', type: 'button', onClick: () => { fn(); dessiner() } }, `＋ ${libelle}`)
    const retirer = (liste, el, libelle) => liste.length > 1 || libelle === 'vestiaire' || libelle === 'pièce'
      ? h('button', { className: 'retirer', type: 'button', 'aria-label': `Retirer ${libelle}`, onClick: () => { liste.splice(liste.indexOf(el), 1); dessiner() } }, '✕')
      : null

    // Numérotation d'un vestiaire : préfixe (lettres et chiffres, majuscules), premier et dernier numéro (1 à 4 chiffres,
    // gardés tels que saisis : « 102 » → C1-102, « 0001 » → LD-0001), aperçu de la plage
    const apercuPlage = (v) => {
      if (v.debut === '' && v.fin === '') return 'aucun casier'
      if (!/^\d{1,4}$/.test(v.debut) || !/^\d{1,4}$/.test(v.fin) || Number(v.fin) < Number(v.debut)) return 'plage à corriger'
      const numeros = numerosDuVestiaire(v)
      return `${numeros.length} casier${numeros.length > 1 ? 's' : ''} : ${numeros[0]}${numeros.length > 1 ? ` → ${numeros.at(-1)}` : ''}`
    }
    // Champs Préfixe / Du / Au, puis le bouton ✕ du vestiaire, puis l'aperçu sur sa propre ligne
    const numerotation = (v, boutonRetirer) => {
      const apercu = h('span', { className: 'sous-texte apercu-plage' }, apercuPlage(v))
      const champ = (cle, libelle, nettoyer, attributs) => h('label', { className: 'champ-plage' }, h('span', { className: 'sous-texte' }, libelle),
        h('input', { className: 'champ champ-compact', value: v[cle], 'aria-label': `${libelle} (${v.nom || 'vestiaire'})`, autocomplete: 'off', ...attributs,
          onInput: (ev) => {
            const propre = nettoyer(ev.target.value)
            if (propre !== ev.target.value) ev.target.value = propre
            v[cle] = propre
            v.auto = false
            apercu.textContent = apercuPlage(v)
            majResume()
          } }))
      return [
        champ('prefixe', 'Préfixe', (s) => s.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4), { className: 'champ champ-compact champ-prefixe', placeholder: '—', maxLength: 4 }),
        champ('debut', 'Du', (s) => s.replace(/\D/g, '').slice(0, 4), { className: 'champ champ-compact champ-numero', placeholder: '0001', inputMode: 'numeric', maxLength: 4 }),
        champ('fin', 'Au', (s) => s.replace(/\D/g, '').slice(0, 4), { className: 'champ champ-compact champ-numero', placeholder: '0030', inputMode: 'numeric', maxLength: 4 }),
        boutonRetirer,
        apercu,
      ]
    }
    // Nouveaux vestiaires non retouchés : préfixe et nombre de chiffres du vestiaire précédent, numéros à la suite des plus grands déjà pris
    const numeroterNouveaux = () => {
      const tous = structure.zones.flatMap((z) => z.bases.flatMap((b) => b.etages.flatMap((e) => e.vestiaires)))
      const plusGrand = new Map() // préfixe → plus grand numéro déjà pris
      const prendre = (v) => { if (nombreCasiers(v) > 0) plusGrand.set(v.prefixe, Math.max(plusGrand.get(v.prefixe) ?? 0, Number(v.fin))) }
      tous.filter((v) => !v.auto).forEach(prendre)
      let prefixe = ''
      let largeur = 4
      for (const v of tous) {
        if (v.auto) {
          const debut = Math.min((plusGrand.get(prefixe) ?? 0) + 1, 9999)
          Object.assign(v, { prefixe, debut: enLargeur(debut, largeur), fin: enLargeur(Math.min(debut + 19, 9999), largeur) })
          prendre(v)
        }
        prefixe = v.prefixe
        if (/^\d{1,4}$/.test(v.debut)) largeur = v.debut.length
      }
    }

    const blocEtage = (b, e) => h('div', { className: 'niveau niveau-etage' },
      h('div', { className: 'niveau-haut' },
        h('span', { className: 'niveau-type' }, 'Étage'),
        texte(e, 'nom', 'Nom de l’étage'),
        texte(e, 'niveau', 'Niveau', { type: 'number', step: 1, className: 'champ champ-compact champ-niveau' }),
        retirer(b.etages, e, 'étage')),
      e.vestiaires.map((v) => h('div', { className: 'ligne-element' },
        h('span', { className: 'niveau-type' }, 'Vestiaire'),
        texte(v, 'nom', 'Nom du vestiaire'),
        choix(v, 'type', TYPES_VESTIAIRE, 'Type de vestiaire'),
        ...numerotation(v, retirer(e.vestiaires, v, 'vestiaire')))),
      e.pieces.map((p) => h('div', { className: 'ligne-element' },
        h('span', { className: 'niveau-type' }, 'Pièce'),
        texte(p, 'nom', 'Nom de la pièce'),
        choix(p, 'type', TYPES_PIECE, 'Type de pièce'),
        retirer(e.pieces, p, 'pièce'))),
      h('div', { className: 'ajouts' },
        ajouter('Vestiaire', () => e.vestiaires.push(nouveauVestiaire())),
        ajouter('Pièce', () => e.pieces.push({ nom: 'WC', type: 'wc' }))))

    const blocBase = (z, b) => h('div', { className: 'niveau niveau-base' },
      h('div', { className: 'niveau-haut' },
        h('span', { className: 'niveau-type' }, 'Base vie'),
        texte(b, 'nom', 'Nom de la base vie'),
        retirer(z.bases, b, 'base vie')),
      b.etages.map((e) => blocEtage(b, e)),
      h('div', { className: 'ajouts' },
        ajouter('Étage', () => b.etages.push(nouvelEtage(Math.max(-1, ...b.etages.map((e) => Number(e.niveau) || 0)) + 1)))))

    const blocZone = (z) => h('div', { className: avecZones ? 'niveau niveau-zone' : '' },
      avecZones && h('div', { className: 'niveau-haut' },
        h('span', { className: 'niveau-type' }, 'Zone'),
        texte(z, 'nom', 'Nom de la zone'),
        retirer(structure.zones, z, 'zone')),
      z.bases.map((b) => blocBase(z, b)),
      h('div', { className: 'ajouts' }, ajouter('Base vie', () => z.bases.push(nouvelleBase(z.bases.length + 1)))))

    function dessiner() {
      numeroterNouveaux()
      conteneur.replaceChildren(...[resume,
        ...structure.zones.map(blocZone),
        avecZones && h('div', { className: 'ajouts' }, ajouter('Zone', () => structure.zones.push(nouvelleZone(structure.zones.length + 1))))].filter(Boolean))
      majResume()
    }
    dessiner()
    return conteneur
  }

  // ---- Suppression ----

  function ouvrirSuppression(c) {
    const contenu = contenuChantier(d, c.id)
    const liste = Object.entries(contenu).filter(([, ids]) => ids.length > 0).map(([t, ids]) => `${ids.length} ${LIBELLES_CONTENU[t]}`)
    // Suppression possible seulement après avoir tapé le nom du chantier
    const saisie = h('input', { className: 'champ', autocomplete: 'off', 'aria-label': 'Nom de l’exploitation',
      onInput: (e) => { confirmer.disabled = e.target.value.trim() !== String(c.Nom).trim() } })
    const [confirmer] = fenetreSuppression(`Supprimer ${c.Nom}`, [
      h('p', null, liste.length > 0
        ? `Seront supprimés avec l’exploitation : ${liste.join(', ')}. L’historique des attributions et des incidents sera perdu.`
        : 'Cette exploitation est vide.'),
      h('label', { className: 'champ-groupe' }, `Pour confirmer, tape le nom de l’exploitation : ${c.Nom}`, saisie),
    ], [
      ['Supprimer définitivement', 'bouton-danger', () => supprimerChantier(d, c.id)],
      ['Plutôt passer en « Terminé » et masquer', '', () => modifierChantier(c.id, { Statut: 'Terminé', Actif: false })],
    ], recharger)
    confirmer.disabled = true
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
