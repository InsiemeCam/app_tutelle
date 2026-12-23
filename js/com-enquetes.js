// =========================================================================
// 7. CAMPAGNES D'ENQUÊTES, ÉDITION DIRECTE & COURRIELS COLLECTIFS
// =========================================================================
async function openCampagneForm(type) {
    appState.campagneType = type;
    const cfg = ENQUETES_CONFIG[type];
    $('lbl-campagne-type').innerText = `Enquête ${type.toUpperCase()}`;
    $('lbl-campagne-titre').innerText = cfg.titre;

    const exerciceEnCours = getExerciceScolaireEnCours();
    const annees = appState.cacheAnnees?.length ? appState.cacheAnnees : [exerciceEnCours];
    $('select-campagne-annee').innerHTML = annees
        .map(a => `<option value="${a}" ${a === exerciceEnCours ? 'selected' : ''}>${a}</option>`)
        .join('');

    const [{ data: chefs }, { data: etabs }, { data: ups }] = await Promise.all([
        supabaseClient.from('T_PERSONNES')
            .select('PERS_id, PERS_Civilite, PERS_NOM, PERS_Prenom, PERS_courriel1, PERS_etab')
            .eq('PERS_Type', "CHEF D'ETABLISSEMENT")
            .order('PERS_NOM'),
        supabaseClient.from('T_ETABLISSEMENT').select('ETAB_id, ETAB_nom, ETAB_ville'),
        supabaseClient.from('T_UNITE_PEDAGOGIQUE').select('UP_etablissement, UP_chefetablissement')
    ]);

    const etabMap = Object.fromEntries((etabs || []).map(e => [String(e.ETAB_id).trim(), e]));
    const campagneList = [];
    const dejaAjoutes = new Set(); // Clé unique "PERS_id|ETAB_id" pour éviter les doublons

    (chefs || []).forEach(c => {
        if (!c.PERS_courriel1) return;
        const pid = String(c.PERS_id).trim();

        // 1. Récupérer TOUS les établissements dirigés via T_UNITE_PEDAGOGIQUE
        const etabIds = new Set(
            (ups || [])
                .filter(u => String(u.UP_chefetablissement || '').trim() === pid && u.UP_etablissement)
                .map(u => String(u.UP_etablissement).trim())
        );

        // 2. Fallback sur PERS_etab si aucun rattachement trouvé dans T_UNITE_PEDAGOGIQUE
        if (etabIds.size === 0 && c.PERS_etab) {
            etabIds.add(String(c.PERS_etab).trim());
        }

        // 3. Créer une entrée d'enquête par couple (chef, établissement)
        etabIds.forEach(etabId => {
            const cle = `${pid}|${etabId}`;
            if (dejaAjoutes.has(cle) || !etabMap[etabId]) return;
            dejaAjoutes.add(cle);

            campagneList.push({
                ...c,
                PERS_etab: etabId, // Utilisé ensuite par buildCampagneMessage() pour le lien personnalisé
                etabNom: etabMap[etabId].ETAB_nom || 'Établissement',
                etabVille: etabMap[etabId].ETAB_ville || ''
            });
        });
    });

    // Tri par nom du chef puis par ville
    campagneList.sort((a, b) =>
        (a.PERS_NOM || '').localeCompare(b.PERS_NOM || '') ||
        (a.etabVille || '').localeCompare(b.etabVille || '')
    );

    appState.chefsCampagne = campagneList;

    $('lbl-nb-total').innerText = appState.chefsCampagne.length;
    $('container-chefs-list').innerHTML = appState.chefsCampagne.map((c, idx) => `
        <label class="flex items-center justify-between p-3 hover:bg-slate-50 cursor-pointer text-sm">
            <div class="flex items-center gap-3">
                <input type="checkbox" checked data-idx="${idx}" onchange="updateCampagneCount()" class="chef-checkbox w-4 h-4 text-red-900 rounded">
                <div>
                    <p class="font-bold text-slate-800">${escapeHTML(c.PERS_Civilite || '')} ${escapeHTML(c.PERS_NOM)} ${escapeHTML(c.PERS_Prenom)}</p>
                    <p class="text-xs text-slate-500">${escapeHTML(c.etabVille)} — ${escapeHTML(c.etabNom)}</p>
                </div>
            </div>
            <span class="text-xs font-mono text-blue-800">${escapeHTML(c.PERS_courriel1)}</span>
        </label>`).join('');

    updateCampagneCount();
    mettreAJourApercuMail();
    showView('view-campagne-runner');
}

function updateCampagneCount() {
    $('lbl-nb-selectionnes').innerText = document.querySelectorAll('.chef-checkbox:checked').length;
}

function buildCampagneMessage(chef, annee) {
    const cfg = ENQUETES_CONFIG[appState.campagneType];
    const link = `${cfg.url}?${cfg.paramKey}=${encodeURIComponent(chef.PERS_etab)}&annee=${encodeURIComponent(annee)}`;
    const salutation = chef.PERS_Civilite ? `Bonjour ${chef.PERS_Civilite} ${chef.PERS_NOM},` : 'Bonjour,';
    return `${salutation}\n\nDans le cadre du suivi annuel de la Tutelle Méricienne pour l'exercice ${annee}, nous vous remercions de bien vouloir compléter l'enquête « ${cfg.titre} » concernant votre établissement (${chef.etabNom} - ${chef.etabVille}).\n\nAccès direct au formulaire pré-identifié :\n${link}\n\nDate limite de retour souhaitée : ${cfg.limite}.\n\nBien cordialement,\nLe Service de Tutelle Méricienne`;
}

function mettreAJourApercuMail() {
    const annee = $('select-campagne-annee').value;
    const sampleChef = appState.chefsCampagne[0] || { PERS_Civilite: 'Madame / Monsieur', PERS_NOM: 'DUPONT', PERS_etab: 'ETAB01', etabNom: 'Établissement', etabVille: 'Ville' };
    $('apercu-corps-mail').innerText = buildCampagneMessage(sampleChef, annee);
}

async function executerEnvoiCampagne(mode) {
    const selected = [...document.querySelectorAll('.chef-checkbox:checked')].map(cb => appState.chefsCampagne[parseInt(cb.dataset.idx, 10)]);
    if (!selected.length) return alert("Veuillez sélectionner au moins un destinataire.");
    const annee = $('select-campagne-annee').value;
    const cfg = ENQUETES_CONFIG[appState.campagneType];

    if (mode === 'outlook') {
        const c = selected[0];
        const subject = encodeURIComponent(`Tutelle Méricienne — ${cfg.titre} (${annee})`);
        const body = encodeURIComponent(buildCampagneMessage(c, annee));
        if (selected.length > 1) alert(`Le lien étant personnalisé par établissement, Outlook va s'ouvrir pour le premier destinataire sélectionné (${c.PERS_NOM}). Utilisez Resend pour un envoi groupé personnalisé.`);
        window.location.href = `mailto:${encodeURIComponent(c.PERS_courriel1)}?subject=${subject}&body=${body}`;
        return;
    }

    if (!confirm(`Envoyer ${selected.length} courriel(s) personnalisé(s) via Resend pour l'enquête "${cfg.titre}" (${annee}) ?`)) return;
    let okCount = 0;
    for (const chef of selected) {
        const text = buildCampagneMessage(chef, annee);
        const { error } = await supabaseClient.functions.invoke('send-emails', {
            body: {
                destinataires: [chef.PERS_courriel1],
                sujet: `Tutelle Méricienne — ${cfg.titre} (${annee})`,
                texte: text,
                html: text.replace(/\n/g, '<br>')
            }
        });
        if (!error) okCount++;
        await sleep(500);
    }
    alert(`✅ Campagne terminée : ${okCount} / ${selected.length} courriel(s) envoyé(s).`);
}

// --- Édition directe des données d'enquête ---
const ENQUETE_EDIT_SCHEMAS = {
    economique: {
        table: 'T_ECO', idCol: 'ECO_id', anneeCol: 'ECO_EXERCICE', badge: 'DONNÉES ÉCONOMIQUES',
        fields: [
            ['ECO_CC', 'Charges courantes de l’exercice (€)'],
            ['ECO_PROFONC', 'Produits courants de l’exercice (€)'],
            ['ECO_CAF', 'Capacité d’autofinancement (CAF) (€)'],
            ['ECO_PROVI', 'Total des provisions (€)'],
            ['ECO_REPPRO', 'Total des reprises de provisions (€)'],
            ['ECO_REX', 'Résultat exceptionnel (€)'],
            ['ECO_MSAL', 'Total de la masse salariale (€)'],
            ['ECO_ANNEMP', 'Capital d’emprunt remboursé (€)'],
            ['ECO_DETTEMCT', 'Dette à court terme (€)'],
            ['ECO_DETTE', 'Dette moyen / long terme (€)'],
            ['ECO_CAPEMPDU', 'Capital d’emprunt restant dû en fin d’exercice (€)'],
            ['ECO_FDR', 'Fonds de roulement (FDR) (€)'],
            ['ECO_TRESO', 'Trésorerie en fin d’exercice (€)'],
            ['ECO_FACTFAM', 'Montant total facturé aux familles (€)'],
            ['ECO-PARTFAM', 'Participation des familles hors annexes (€)'],
            ['ECO_IMPFAM', 'Total des impayés familles (€)'],
            ['ECO_NBREPAS', 'Nombre de repas servis aux élèves', 'T_ECO', 'int'],
            ['ECO_NBNUITE', 'Nombre de nuitées à l’internat', 'T_ECO', 'int'],
            ['ECO_FACTDP', 'Facturation repas demi-pension (€)'],
            ['ECO_FACTINT', 'Facturation internes hors DP (€)'],
            ['ECO_TXLIBAPP', 'Part libératoire taxe d’apprentissage (€)'],
            ['ECO_INVIMM', 'Investissements immobiliers (€)'],
            ['ECO_INVMOB', 'Investissements mobiliers (€)'],
            ['ECO_DONURS', 'Montant dons œuvres ursulines (€)'],
            ['ECO_DONURSDEST', 'Destinataires dons ursulines', 'T_ECO', 'text'],
            ['ECO_NBRAPPR', 'Nombre d’apprentis', 'T_ECO', 'int'],
            ['ECO_HEUREBPF', 'Heures déclarées au BPF', 'T_ECO', 'int'],
            ['ECO_PRODUITSFC', 'Produits formation continue (€)'],
            ['ECO_CHARGFC', 'Charges formation continue (€)']
        ]
    },
    effectif_eleves: {
        table: 'T_EFFECTIF', idCol: 'EFFECTIF_etab', anneeCol: 'EFFECTIF_anneescolaire', badge: 'EFFECTIFS ÉLÈVES & DIVISIONS',
        divTable: 'T_DIVISION', divIdCol: 'DIV_etab', divAnneeCol: 'DIV_anneescolaire',
        fields: [
            ['EFFECTIF_maternelle', 'Effectif Maternelle'],
            ['DIV_maternelle', 'Divisions Maternelle', 'T_DIVISION'],
            ['EFFECTIF_elementaire', 'Effectif Élémentaire'],
            ['DIV_elementaire', 'Divisions Élémentaire', 'T_DIVISION'],
            ['EFFECTIF_college', 'Effectif Collège'],
            ['DIV_college', 'Divisions Collège', 'T_DIVISION'],
            ['EFFECTIF_lyceegeneral et technologique', 'Effectif Lycée Général & Techno'],
            ['DIV_lgt', 'Divisions Lycée Général & Techno', 'T_DIVISION'],
            ['EFFECTIF_lyceeprofessionnel', 'Effectif Lycée Professionnel'],
            ['DIV_lp', 'Divisions Lycée Professionnel', 'T_DIVISION'],
            ['EFFECTIF_btsprepa', 'Effectif BTS & Prépa'],
            ['DIV_btsprepa', 'Divisions BTS & Prépa', 'T_DIVISION'],
            ['EFFECTIF_fcfa', 'Effectif FC / FA']
        ]
    },
    effectif_personnel: {
        table: 'T_EFFPERSONNEL', idCol: 'EFF_id', anneeCol: 'EFF_exercice', badge: 'EFFECTIFS PERSONNEL',
        fields: [
            ['EFF_DIRTOT', 'Direction — Effectif'], ['EFF_DIRETP', 'Direction — ETP'],
            ['EFF_ENSSCTOT', 'Enseignants sous contrat — Effectif'], ['EFF_ENSSCETP', 'Enseignants sous contrat — ETP'],
            ['EFF_ENSHCTOT', 'Enseignants hors contrat — Effectif'], ['EFF_ENHSCETP', 'Enseignants hors contrat — ETP'],
            ['EFF_PVSTOT', 'Vie scolaire / ASEM — Effectif'], ['EFF_PVSETP', 'Vie scolaire / ASEM — ETP'],
            ['EFF_GAITOT', 'Administration / Gestion — Effectif'], ['EFF_GAIETP', 'Administration / Gestion — ETP'],
            ['EFF_ENTTOT', 'Entretien — Effectif'], ['EFF_ENTETP', 'Entretien — ETP'],
            ['EFF_PASTOTOT', 'Pastorale — Effectif'], ['EFF_PASTOETP', 'Pastorale — ETP'],
            ['EFF_AUTTOT', 'Autres — Effectif'], ['EFF_AUTETP', 'Autres — ETP']
        ]
    }
};

let currentEditEnqueteCtx = null;
let editEmpruntsList = [];
let deletedEmpruntIds = [];

async function openEnqueteEditSelector() {
    const { data: etabs } = await supabaseClient.from('T_ETABLISSEMENT').select('ETAB_id, ETAB_nom, ETAB_ville').order('ETAB_ville');
    $('edit-enq-etab').innerHTML = (etabs || []).map(e => `<option value="${e.ETAB_id}">${escapeHTML(e.ETAB_ville)} — ${escapeHTML(e.ETAB_nom)}</option>`).join('');

    const exerciceEnCours = getExerciceScolaireEnCours();
    const annees = appState.cacheAnnees?.length ? appState.cacheAnnees : [exerciceEnCours];
    $('edit-enq-annee').innerHTML = annees
        .map(a => `<option value="${a}" ${a === exerciceEnCours ? 'selected' : ''}>${a}</option>`)
        .join('');

    showView('view-enquete-edit-selector');
}

async function chargerFormulaireEditionEnquete() {
    const type = $('edit-enq-type').value;
    const etabId = $('edit-enq-etab').value;
    const annee = $('edit-enq-annee').value;
    const schema = ENQUETE_EDIT_SCHEMAS[type];

    const queries = [
        supabaseClient.from('T_ETABLISSEMENT').select('ETAB_nom, ETAB_ville').eq('ETAB_id', etabId).maybeSingle(),
        supabaseClient.from(schema.table).select('*').eq(schema.idCol, etabId).eq(schema.anneeCol, annee).maybeSingle()
    ];
    if (schema.divTable) {
        queries.push(supabaseClient.from(schema.divTable).select('*').eq(schema.divIdCol, etabId).eq(schema.divAnneeCol, annee).maybeSingle());
    }
    if (type === 'economique') {
        queries.push(supabaseClient.from('T_EMPRUNT').select('*').eq('T_EMPRUNT_ETAB', etabId).order('T_EMPRUNT_DATE', { ascending: false }));
    }

    const results = await Promise.all(queries);
    const etab = results[0]?.data;
    const existing = results[1]?.data;
    const existingDiv = schema.divTable ? results[2]?.data : null;
    const existingEmprunts = type === 'economique' ? (results[schema.divTable ? 3 : 2]?.data || []) : [];

    currentEditEnqueteCtx = { type, etabId, annee, schema, isNew: !existing, isNewDiv: !existingDiv };
    editEmpruntsList = existingEmprunts.map(e => ({ ...e }));
    deletedEmpruntIds = [];

    $('lbl-edit-enq-badge').innerText = schema.badge;
    $('lbl-edit-enq-titre').innerText = `${etab?.ETAB_ville || ''} — ${etab?.ETAB_nom || ''}`;
    $('lbl-edit-enq-sous-titre').innerText = `Exercice : ${annee}`;
    $('lbl-edit-enq-mode').innerText = (existing || existingDiv) ? "Modification d'une fiche existante" : "Création d'une nouvelle fiche";

    let fieldsHtml = schema.fields.map(([col, label, targetTable, fieldType]) => {
        const isDiv = targetTable === 'T_DIVISION';
        const src = isDiv ? existingDiv : existing;
        const badgeDiv = isDiv ? `<span class="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-100 text-sky-900">Divisions</span>` : '';

        if (fieldType === 'text') {
            return `
            <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">${label}</label>
                <input type="text" data-col="${col}" data-type="text" data-table="${targetTable || schema.table}" value="${escapeHTML(src?.[col] ?? '')}" class="enq-dyn-field w-full p-2.5 border bg-white rounded-lg">
            </div>`;
        }

        const step = isDiv ? '0.5' : (type === 'effectif_eleves' || fieldType === 'int' ? '1' : '0.01');
        return `
        <div>
            <label class="block text-xs font-medium text-slate-700 mb-1">${label}${badgeDiv}</label>
            <input type="number" step="${step}" ${type !== 'economique' ? 'min="0"' : ''} data-col="${col}" data-type="${fieldType || 'float'}" data-table="${targetTable || schema.table}" value="${src?.[col] ?? ''}" class="enq-dyn-field w-full p-2.5 border ${isDiv ? 'border-sky-300 bg-sky-50/30' : 'bg-white'} rounded-lg font-mono">
        </div>`;
    }).join('');

    if (type === 'economique') {
        fieldsHtml += `
        <div class="col-span-full mt-4 pt-4 border-t border-slate-200">
            <div class="flex items-center justify-between mb-3">
                <h4 class="text-sm font-bold text-slate-800 uppercase tracking-wide">Emprunts de l'établissement (T_EMPRUNT)</h4>
                <button type="button" onclick="ajouterEmpruntEdition()" class="px-3 py-1.5 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg shadow-sm">+ Ajouter un emprunt</button>
            </div>
            <div id="container-edit-emprunts" class="space-y-3"></div>
        </div>`;
    }

    $('container-edit-enq-fields').innerHTML = fieldsHtml;

   if (type === 'economique') {
        renderEditEmprunts();
        if (typeof injecterBlocControlePlaquette === 'function') {
            injecterBlocControlePlaquette();
        }
    }

    showView('view-enquete-edit-form');
}

function syncEditEmpruntsFromDOM() {
    editEmpruntsList.forEach((emp, idx) => {
        const motifEl = document.getElementById(`edit-emp-motif-${idx}`);
        if (!motifEl) return;
        emp.T_EMPRUNT_MOTIF = motifEl.value;
        emp.T_EMPRUNT_DATE = document.getElementById(`edit-emp-date-${idx}`)?.value || null;
        const dureeVal = document.getElementById(`edit-emp-duree-${idx}`)?.value;
        emp.T_EMPRUNT_DUREEMOIS = dureeVal !== '' ? parseInt(dureeVal, 10) : null;
        const tauxVal = document.getElementById(`edit-emp-taux-${idx}`)?.value;
        emp.T_EMPRUNT_TAUX = tauxVal !== '' ? parseFloat(tauxVal) : null;
        const capVal = document.getElementById(`edit-emp-cap-${idx}`)?.value;
        emp.T_EMPRUNT_CAPEMP = capVal !== '' ? parseFloat(capVal) : null;
    });
}

function ajouterEmpruntEdition() {
    syncEditEmpruntsFromDOM();
    editEmpruntsList.push({
        T_EMPRUNT_MOTIF: '',
        T_EMPRUNT_DATE: '',
        T_EMPRUNT_DUREEMOIS: '',
        T_EMPRUNT_TAUX: '',
        T_EMPRUNT_CAPEMP: ''
    });
    renderEditEmprunts();
}

function supprimerEmpruntEdition(idx) {
    syncEditEmpruntsFromDOM();
    const removed = editEmpruntsList.splice(idx, 1)[0];
    if (removed && removed.T_EMPRUNT_id !== undefined && removed.T_EMPRUNT_id !== null) {
        deletedEmpruntIds.push(removed.T_EMPRUNT_id);
    }
    renderEditEmprunts();
}

function renderEditEmprunts() {
    const container = $('container-edit-emprunts');
    if (!container) return;
    if (!editEmpruntsList.length) {
        container.innerHTML = `<p class="text-xs text-slate-400 italic py-2">Aucun emprunt enregistré pour cet établissement.</p>`;
        return;
    }
    container.innerHTML = editEmpruntsList.map((emp, idx) => `
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
            <div class="md:col-span-4">
                <label class="block text-[11px] font-medium text-slate-600 mb-1">Motif / Nature</label>
                <input type="text" id="edit-emp-motif-${idx}" value="${escapeHTML(emp.T_EMPRUNT_MOTIF ?? '')}" placeholder="Ex: Travaux..." class="w-full p-2 border bg-white rounded text-xs">
            </div>
            <div class="md:col-span-2">
                <label class="block text-[11px] font-medium text-slate-600 mb-1">Date début</label>
                <input type="date" id="edit-emp-date-${idx}" value="${escapeHTML(emp.T_EMPRUNT_DATE ?? '')}" class="w-full p-2 border bg-white rounded text-xs font-mono">
            </div>
            <div class="md:col-span-2">
                <label class="block text-[11px] font-medium text-slate-600 mb-1">Durée (mois)</label>
                <input type="number" step="1" min="0" id="edit-emp-duree-${idx}" value="${emp.T_EMPRUNT_DUREEMOIS ?? ''}" class="w-full p-2 border bg-white rounded text-xs font-mono">
            </div>
            <div class="md:col-span-1">
                <label class="block text-[11px] font-medium text-slate-600 mb-1">Taux (%)</label>
                <input type="number" step="0.01" id="edit-emp-taux-${idx}" value="${emp.T_EMPRUNT_TAUX ?? ''}" class="w-full p-2 border bg-white rounded text-xs font-mono">
            </div>
            <div class="md:col-span-2">
                <label class="block text-[11px] font-medium text-slate-600 mb-1">Montant (€)</label>
                <input type="number" step="0.01" id="edit-emp-cap-${idx}" value="${emp.T_EMPRUNT_CAPEMP ?? ''}" class="w-full p-2 border bg-white rounded text-xs font-mono">
            </div>
            <div class="md:col-span-1 flex justify-end">
                <button type="button" onclick="supprimerEmpruntEdition(${idx})" title="Supprimer cet emprunt" class="px-2.5 py-2 bg-red-100 hover:bg-red-200 text-red-800 rounded text-xs font-bold">✕</button>
            </div>
        </div>
    `).join('');
}

async function sauvegarderEditionEnquete(event) {
    event.preventDefault();
    if (!currentEditEnqueteCtx) return;
    const { type, etabId, annee, schema, isNew, isNewDiv } = currentEditEnqueteCtx;
    const payload = { [schema.idCol]: etabId, [schema.anneeCol]: annee };
    const divPayload = schema.divTable ? { [schema.divIdCol]: etabId, [schema.divAnneeCol]: annee } : null;

    document.querySelectorAll('.enq-dyn-field').forEach(inp => {
        if (inp.dataset.type === 'text') {
            payload[inp.dataset.col] = inp.value.trim();
            return;
        }
        const val = inp.value !== '' ? (inp.dataset.type === 'int' ? parseInt(inp.value, 10) : parseFloat(inp.value)) : 0;
        if (inp.dataset.table === 'T_DIVISION' && divPayload) {
            divPayload[inp.dataset.col] = Math.round(val * 100) / 100;
        } else {
            payload[inp.dataset.col] = val;
        }
    });

    const ops = [
        isNew
            ? supabaseClient.from(schema.table).insert([payload])
            : supabaseClient.from(schema.table).update(payload).eq(schema.idCol, etabId).eq(schema.anneeCol, annee)
    ];

    if (schema.divTable && divPayload) {
        ops.push(
            isNewDiv
                ? supabaseClient.from(schema.divTable).insert([divPayload])
                : supabaseClient.from(schema.divTable).update(divPayload).eq(schema.divIdCol, etabId).eq(schema.divAnneeCol, annee)
        );
    }

    if (type === 'economique') {
        syncEditEmpruntsFromDOM();

        if (deletedEmpruntIds.length > 0) {
            ops.push(supabaseClient.from('T_EMPRUNT').delete().in('T_EMPRUNT_id', deletedEmpruntIds));
        }

        const toUpdate = editEmpruntsList.filter(e => e.T_EMPRUNT_id !== undefined && e.T_EMPRUNT_id !== null);
        const toInsert = editEmpruntsList.filter(e => e.T_EMPRUNT_id === undefined || e.T_EMPRUNT_id === null);

        toUpdate.forEach(emp => {
            ops.push(
                supabaseClient.from('T_EMPRUNT').update({
                    T_EMPRUNT_MOTIF: emp.T_EMPRUNT_MOTIF || '',
                    T_EMPRUNT_DATE: emp.T_EMPRUNT_DATE || null,
                    T_EMPRUNT_DUREEMOIS: emp.T_EMPRUNT_DUREEMOIS !== '' ? emp.T_EMPRUNT_DUREEMOIS : null,
                    T_EMPRUNT_TAUX: emp.T_EMPRUNT_TAUX !== '' ? emp.T_EMPRUNT_TAUX : null,
                    T_EMPRUNT_CAPEMP: emp.T_EMPRUNT_CAPEMP !== '' ? emp.T_EMPRUNT_CAPEMP : null
                }).eq('T_EMPRUNT_id', emp.T_EMPRUNT_id)
            );
        });

        if (toInsert.length > 0) {
            const insertRows = toInsert
                .filter(emp => (emp.T_EMPRUNT_MOTIF && emp.T_EMPRUNT_MOTIF.trim() !== '') || emp.T_EMPRUNT_CAPEMP !== null)
                .map(emp => ({
                    T_EMPRUNT_ETAB: etabId,
                    T_EMPRUNT_MOTIF: emp.T_EMPRUNT_MOTIF || '',
                    T_EMPRUNT_DATE: emp.T_EMPRUNT_DATE || null,
                    T_EMPRUNT_DUREEMOIS: emp.T_EMPRUNT_DUREEMOIS !== '' ? emp.T_EMPRUNT_DUREEMOIS : null,
                    T_EMPRUNT_TAUX: emp.T_EMPRUNT_TAUX !== '' ? emp.T_EMPRUNT_TAUX : null,
                    T_EMPRUNT_CAPEMP: emp.T_EMPRUNT_CAPEMP !== '' ? emp.T_EMPRUNT_CAPEMP : null
                }));
            if (insertRows.length > 0) {
                ops.push(supabaseClient.from('T_EMPRUNT').insert(insertRows));
            }
        }
    }

    const results = await Promise.all(ops);
    const err = results.find(r => r.error)?.error;
    if (err) return alert("Erreur lors de l'enregistrement : " + err.message);
    alert("✅ Données d'enquête enregistrées avec succès !");
    showView('view-courriels-enquetes');
}

// --- Courriels Collectifs ---
function openCourrielsCollectifs() {
    $('select-collectif-type').value = '';
    $('container-collectif-list').innerHTML = `<p class="text-center text-slate-400 text-sm py-4">Veuillez d'abord sélectionner un type de personne.</p>`;
    $('lbl-collectif-selectionnes').innerText = '0';
    $('lbl-collectif-total').innerText = '0';
    $('input-collectif-objet').value = '';
    $('editor-collectif-corps').innerHTML = '';
    $('file-collectif-pieces').value = '';
    showView('view-courriels-collectifs');
}

async function chargerPersonnesPourCollectif() {
    const pType = $('select-collectif-type').value;
    if (!pType) return;
    const { data } = await supabaseClient.from('T_PERSONNES').select('PERS_id, PERS_Civilite, PERS_NOM, PERS_Prenom, PERS_courriel1').eq('PERS_Type', pType).order('PERS_NOM');
    appState.personnesCollectif = (data || []).filter(p => p.PERS_courriel1);
    $('lbl-collectif-total').innerText = appState.personnesCollectif.length;

    $('container-collectif-list').innerHTML = !appState.personnesCollectif.length
        ? '<p class="text-center text-slate-400 text-sm py-4">Aucun destinataire avec adresse courriel trouvé.</p>'
        : appState.personnesCollectif.map((p, i) => `
            <label class="flex items-center justify-between p-2 hover:bg-slate-50 cursor-pointer text-sm">
                <span class="flex items-center gap-2">
                    <input type="checkbox" checked data-idx="${i}" onchange="updateCollectifCount()" class="collectif-checkbox w-4 h-4 text-red-900 rounded">
                    <strong>${escapeHTML(p.PERS_Civilite || '')} ${escapeHTML(p.PERS_NOM)} ${escapeHTML(p.PERS_Prenom)}</strong>
                </span>
                <span class="text-xs font-mono text-blue-800">${escapeHTML(p.PERS_courriel1)}</span>
            </label>`).join('');
    updateCollectifCount();
}

function updateCollectifCount() {
    $('lbl-collectif-selectionnes').innerText = document.querySelectorAll('.collectif-checkbox:checked').length;
}

function transformCollectifCase(mode) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const text = sel.toString();
    const converted = mode === 'upper' ? text.toUpperCase() : text.toLowerCase();
    document.execCommand('insertText', false, converted);
}

async function executerCourrielCollectif(mode) {
    const selected = [...document.querySelectorAll('.collectif-checkbox:checked')].map(cb => appState.personnesCollectif[parseInt(cb.dataset.idx, 10)]);
    if (!selected.length) return alert("Veuillez sélectionner au moins un destinataire.");
    const objet = $('input-collectif-objet').value.trim();
    const htmlBody = $('editor-collectif-corps').innerHTML.trim();
    const textBody = $('editor-collectif-corps').innerText.trim();
    if (!objet || !textBody) return alert("Veuillez saisir un objet et un message.");

    if (mode === 'outlook') {
        const bcc = selected.map(p => p.PERS_courriel1).join(';');
        window.location.href = `mailto:?bcc=${encodeURIComponent(bcc)}&subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(textBody)}`;
        return;
    }

    if (!confirm(`Envoyer ce message à ${selected.length} destinataire(s) via Resend ?`)) return;
    const files = [...($('file-collectif-pieces')?.files || [])];
    const attachments = await Promise.all(files.map(fileToBase64));

    let okCount = 0;
    for (const p of selected) {
        const { error } = await supabaseClient.functions.invoke('send-emails', {
            body: {
                destinataires: [p.PERS_courriel1],
                sujet: objet,
                html: htmlBody,
                texte: textBody,
                piecesJointes: attachments
            }
        });
        if (!error) okCount++;
        await sleep(500);
    }
    alert(`✅ Envoi collectif terminé : ${okCount} / ${selected.length} courriel(s) envoyé(s).`);
}
