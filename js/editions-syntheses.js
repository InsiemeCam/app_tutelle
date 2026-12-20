// =========================================================================
// 6. SYNTHÈSE ÉCONOMIQUE, EFFECTIFS & EMPRUNTS
// =========================================================================
function getExerciceScolaireEnCours() {
    const now = new Date();
    const anneeDebut = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    return `${anneeDebut}-${anneeDebut + 1}`;
}

async function loadAnneesScolairesSelect() {
    const { data } = await supabaseClient.from('T_ANNEESCOLAIRE').select('*');
    let annees = (data || []).map(a => a.ANNEESCOLAIRE || a.annee).filter(Boolean);
    const exerciceEnCours = getExerciceScolaireEnCours();

    if (!annees.length) {
        const y = parseInt(exerciceEnCours.split('-')[0], 10);
        annees = Array.from({ length: 6 }, (_, i) => `${y - i}-${y - i + 1}`);
    } else if (!annees.includes(exerciceEnCours)) {
        annees.push(exerciceEnCours);
    }

    annees.sort((a, b) => b.localeCompare(a));
    appState.cacheAnnees = annees;

    const html = annees.map(a => `<option value="${a}" ${a === exerciceEnCours ? 'selected' : ''}>${a}</option>`).join('');
    [
        'select-eco-annee',
        'select-fiche-recap-annee',
        'select-effpers-annee-ref',
        'select-effectifs-annee-ref',
        'select-div-annee-ref',
        'TARIF_anneescolaire',
        'select-facture-annee',
        'edit-enq-annee',
        'select-campagne-annee',
        'ET_ANNEE',
        'select-triennal-org-annee'
    ].forEach(id => {
        const el = $(id);
        if (el) el.innerHTML = html;
    });

    // Peuple également la liste des établissements de la fiche récapitulative
    await populateFicheRecapEtabSelect();
}

async function populateFicheRecapEtabSelect() {
    const select = $('select-fiche-recap-etab');
    if (!select) return;

    const { data: etabs, error } = await supabaseClient
        .from('T_ETABLISSEMENT')
        .select('ETAB_id, ETAB_nom, ETAB_ville')
        .order('ETAB_ville');

    if (error) {
        console.error("Erreur chargement établissements (fiche récap) :", error);
        return;
    }

    const currentVal = select.value;
    select.innerHTML = '<option value="">-- Sélectionner un établissement --</option>' +
        (etabs || []).map(e =>
            `<option value="${escapeHTML(e.ETAB_id)}">${escapeHTML(e.ETAB_ville || '')} — ${escapeHTML(e.ETAB_nom || '')}</option>`
        ).join('');

    if (currentVal) select.value = currentVal;
}

async function generateSyntheseEco() {
    const etabId = $('select-eco-etab').value;
    const anneeN = $('select-eco-annee').value;
    const yN = parseInt(anneeN.split('-')[0], 10);
    const annees = [`${yN - 2}-${yN - 1}`, `${yN - 1}-${yN}`, anneeN];

    const [{ data: etab, error: e1 }, { data: ecos, error: e2 }, { data: effs, error: e3 }] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('*').eq('ETAB_id', etabId).maybeSingle(),
        supabaseClient.from('T_ECO').select('*').eq('ECO_id', etabId),
        supabaseClient.from('T_EFFECTIF').select('*').eq('EFFECTIF_etab', etabId)
    ]);

    if (e1 || e2 || e3) return alert("Erreur lors du chargement des données économiques : " + (e1?.message || e2?.message || e3?.message));

    $('lbl-eco-ville').innerText = etab?.ETAB_ville || '';
    $('lbl-eco-etab-nom').innerText = etab?.ETAB_nom || '';
    $('lbl-eco-annee-ref').innerText = anneeN;
    ['th-annee-n2', 'th-annee-n1', 'th-annee-n'].forEach((id, i) => $(id).innerText = annees[i]);

    const metrics = annees.map(an => {
        const r = (ecos || []).find(x => String(x.ECO_EXERCICE || x.ECO_exercice || '').trim() === an) || {};
        const e = (effs || []).find(x => String(x.EFFECTIF_anneescolaire || x.ANNEESCOLAIRE || '').trim() === an) || {};
        const cc = r.ECO_CC || 0, prod = r.ECO_PROFONC || 0, inv = r.ECO_INVIMM || 0, caf = r.ECO_CAF || 0;
        const msal = r.ECO_MSAL || 0, fdr = r.ECO_FDR || 0, dette = r.ECO_DETTE || 0, fact = r.ECO_FACTFAM || 0, imp = r.ECO_IMPFAM || 0;
        return { cc, prod, inv, pctInv: cc ? inv / cc : null, caf, pctCaf: prod ? caf / prod : null, mna: caf - (r.ECO_ANNEMP || 0), msal, pctMsal: prod ? msal / prod : null, fdr, fdrJ: cc ? (fdr / cc) * 365 : null, dette, remb: caf ? dette / caf : null, effTot: sumTotalEleves(e), fact, imp, pctImp: fact ? imp / fact : null, repas: r.ECO_NBREPAS || 0 };
    });

    const fmt = (v, t) => v === null || isNaN(v) ? '-' : t === 'pct' ? (v * 100).toFixed(1) + ' %' : t === 'days' ? Math.round(v) + ' j' : t === 'yrs' ? v.toFixed(1) + ' an(s)' : t === 'num' ? v : fmtCurrency(v);
    const rowsDef = [
        ['Charges de fonctionnement courant', 'cc', true, 'cur'], ['Produits de fonctionnement courant', 'prod', true, 'cur'],
        ['Investissements de l\'exercice', 'inv', false, 'cur'], ['% Entretien immo / charges', 'pctInv', false, 'pct'],
        ['Capacité d\'Autofinancement (CAF)', 'caf', true, 'cur'], ['CAF / Produits courants', 'pctCaf', false, 'pct'],
        ['MNA (CAF - Annuité Emprunt)', 'mna', false, 'cur'], ['Masse Salariale', 'msal', true, 'cur'],
        ['Masse Salariale / Produits courants', 'pctMsal', false, 'pct'], ['Fonds de Roulement (FDR)', 'fdr', true, 'cur'],
        ['FDR en jours de charges', 'fdrJ', false, 'days'], ['Restant dû emprunts', 'dette', false, 'cur'],
        ['Remboursement en fonction de la CAF', 'remb', false, 'yrs'], ['EFFECTIFS ELEVES TOTAUX', 'effTot', true, 'num'],
        ['Facturation Familles', 'fact', true, 'cur'], ['Montant des Impayés', 'imp', false, 'cur'],
        ['% Impayés / Facturation', 'pctImp', false, 'pct'], ['Nombre de repas servis', 'repas', false, 'num']
    ];

    exportStore.synthese_eco = rowsDef.map(([label, key]) => ({ Indicateur: label, N2: metrics[0][key], N1: metrics[1][key], N: metrics[2][key] }));
    $('tb-eco-body').innerHTML = rowsDef.map(([label, key, bold, type]) => `
        <tr class="${bold ? 'bg-slate-100 font-bold' : ''}"><td class="p-2.5">${label}</td>
        <td class="p-2.5 text-right font-mono">${fmt(metrics[0][key], type)}</td>
        <td class="p-2.5 text-right font-mono">${fmt(metrics[1][key], type)}</td>
        <td class="p-2.5 text-right font-mono font-bold bg-red-50/50">${fmt(metrics[2][key], type)}</td></tr>`
    ).join('');
    showView('view-synthese-eco-result');
}

async function generateTableauEffectifs() {
    const anneeRef = $('select-effectifs-annee-ref').value;
    const perimetre = $('select-effectifs-perimetre').value;
    $('lbl-effectifs-annee-ref').innerText = anneeRef;
    const yRef = parseInt(anneeRef.split('-')[0], 10);
    const periodes = Array.from({ length: 6 }, (_, i) => `${yRef - 5 + i}-${yRef - 4 + i}`);

    let [{ data: etabs }, { data: allEffs }] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('*').order('ETAB_ville'),
        supabaseClient.from('T_EFFECTIF').select('*')
    ]);
    if (perimetre === 'france_uniquement') etabs = (etabs || []).filter(isFranceEtab);

    exportStore.effectifs_6ans = [];
    $('container-effectifs-villes').innerHTML = (etabs || []).map(e => {
        const eEffs = (allEffs || []).filter(r => String(r.EFFECTIF_etab || r.EFFECTIF_id || '').trim() === String(e.ETAB_id).trim());
        let prevTot = 0;
        const rowsHtml = periodes.map((p, idx) => {
            const r = eEffs.find(x => String(x.EFFECTIF_anneescolaire || x.ANNEESCOLAIRE || '').trim() === p) || {};
            const tot = sumTotalEleves(r);
            const evol = idx > 0 && prevTot > 0 ? (((tot - prevTot) / prevTot) * 100).toFixed(1) + ' %' : '-';
            prevTot = tot;
            exportStore.effectifs_6ans.push({ Ville: e.ETAB_ville, Etablissement: e.ETAB_nom, Periode: p, Total: tot, Evolution: evol });
            return `<tr class="${p === anneeRef ? 'bg-amber-50 font-bold' : ''}"><td class="p-2 border">${p}</td><td class="p-2 text-right border font-mono">${r.EFFECTIF_ecole || '-'}</td><td class="p-2 text-right border font-mono">${r.EFFECTIF_college || '-'}</td><td class="p-2 text-right border font-mono font-bold bg-slate-100">${tot || '-'}</td><td class="p-2 text-right border font-mono">${evol}</td></tr>`;
        }).join('');
        return `<div class="bg-white border rounded-xl shadow-sm p-4 mb-6"><div class="bg-red-900 text-white p-2.5 rounded-t-lg font-bold uppercase">${escapeHTML(e.ETAB_ville)} — ${escapeHTML(e.ETAB_nom)}</div><table class="w-full text-xs border-collapse mt-2"><thead><tr class="bg-slate-100"><th class="p-2 border">Période</th><th class="p-2 text-right border">École</th><th class="p-2 text-right border">Collège</th><th class="p-2 text-right border">Total</th><th class="p-2 text-right border">Évol %</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
    }).join('');
    showView('view-effectifs-result');
}

function openEmprunteurForm() {
    $('input-emprunteur-date').value = new Date().toISOString().split('T')[0];
    showView('view-emprunteur-filter');
}

async function generateEtatEmprunteur() {
    const etabId = $('select-emprunteur-etab').value;
    const dateEtat = new Date($('input-emprunteur-date').value);
    $('lbl-emp-date-ref').innerText = dateEtat.toLocaleDateString('fr-FR');

    const [{ data: etab }, { data: emprunts }] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('*').eq('ETAB_id', etabId).maybeSingle(),
        supabaseClient.from('T_EMPRUNT').select('*').eq('T_EMPRUNT_ETAB', etabId)
    ]);
    $('lbl-emp-etab-ville').innerText = etab?.ETAB_ville || '';
    $('lbl-emp-etab-nom').innerText = etab?.ETAB_nom || '';

    exportStore.emprunteur = [];
    let totCap = 0, totAnn = 0, totCrd = 0;
    const rows = (emprunts || []).map(emp => {
        const dEmp = new Date(emp.T_EMPRUNT_DATE || emp.DATE);
        const duree = Number(emp.T_EMPRUNT_DUREEMOIS || emp.DUREEMOIS) || 0;
        const taux = (Number(emp.T_EMPRUNT_TAUX || emp.TAUX) || 0) / 100;
        const cap = Number(emp.T_EMPRUNT_CAPEMP || emp.CAPEMP) || 0;
        const ann = Number(emp.T_EMPRUNT_ANNUITE || emp.ANNUITE) || 0;
        const tRest = (duree - ((dateEtat.getFullYear() - dEmp.getFullYear()) * 12 + (dateEtat.getMonth() - dEmp.getMonth()))) / 12;
        if (tRest <= 0) return '';
        const crd = taux > 0 ? ann * (1 - Math.pow(1 + taux, -tRest)) / taux : ann * tRest;
        totCap += cap; totAnn += ann; totCrd += crd;
        const dateFin = emp.T_EMPRUNT_DATEFIN || '';
        exportStore.emprunteur.push({ Date: emp.T_EMPRUNT_DATE, DateFin: dateFin, Motif: emp.T_EMPRUNT_MOTIF, Duree: (duree / 12).toFixed(1), Taux: (taux * 100).toFixed(2) + '%', Capital: cap, Annuite: ann, RestantDu: crd.toFixed(2) });
        return `<tr><td class="p-3 border font-mono">${emp.T_EMPRUNT_DATE}</td><td class="p-3 border font-mono">${dateFin}</td><td class="p-3 border">${escapeHTML(emp.T_EMPRUNT_MOTIF || 'Emprunt')}</td><td class="p-3 border text-right font-mono">${fmtCurrency(cap)}</td><td class="p-3 border text-right font-mono">${fmtCurrency(ann)}</td><td class="p-3 border text-right font-mono font-bold bg-red-50/30">${fmtCurrency(crd)}</td></tr>`;
    }).join('');

    $('container-emprunteur-table').innerHTML = `<table class="w-full text-sm border-collapse"><thead><tr class="bg-red-900 text-white"><th class="p-3 border">Date</th><th class="p-3 border">Date de fin</th><th class="p-3 border">Motif</th><th class="p-3 border text-right">Capital</th><th class="p-3 border text-right">Annuité</th><th class="p-3 border text-right">Restant Dû</th></tr></thead><tbody>${rows}</tbody><tfoot><tr class="bg-slate-100 font-bold"><td colspan="3" class="p-3 text-right">TOTAL :</td><td class="p-3 text-right font-mono">${fmtCurrency(totCap)}</td><td class="p-3 text-right font-mono">${fmtCurrency(totAnn)}</td><td class="p-3 text-right font-mono bg-red-100">${fmtCurrency(totCrd)}</td></tr></tfoot></table>`;
    showView('view-emprunteur-result');
}

async function generateTableauEffectifPersonnel() {
    const etabId = $('select-effpers-etab').value;
    const anneeRef = $('select-effpers-annee-ref').value;
    const yRef = parseInt(anneeRef.split('-')[0], 10);
    const periodes = Array.from({ length: 6 }, (_, i) => `${yRef - 5 + i}-${yRef - 4 + i}`);

    const [{ data: etab }, { data: recs }, { data: effEleves }] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('*').eq('ETAB_id', etabId).maybeSingle(),
        supabaseClient.from('T_EFFPERSONNEL').select('*').eq('EFF_id', etabId),
        supabaseClient.from('T_EFFECTIF').select('*').eq('EFFECTIF_etab', etabId)
    ]);

    $('lbl-effpers-ville').innerText = etab?.ETAB_ville || '';
    $('lbl-effpers-etab-nom').innerText = etab?.ETAB_nom || '';
    $('lbl-effpers-annee-ref').innerText = anneeRef;
    $('tr-effpers-headers').innerHTML = `<th class="p-3">Catégorie</th>` + periodes.map(p => `<th class="p-3 text-right">${p}</th>`).join('');

    const cats = [
        ['EFF_DIRTOT', 'EFF_DIRETP', 'Direction'], ['EFF_ENSSCTOT', 'EFF_ENSSCETP', 'Enseignants sous contrat'],
        ['EFF_ENSHCTOT', 'EFF_ENHSCETP', 'Enseignants hors contrat'], ['EFF_PVSTOT', 'EFF_PVSETP', 'Vie scolaire / ASEM'],
        ['EFF_GAITOT', 'EFF_GAIETP', 'Administration / Gestion'], ['EFF_ENTTOT', 'EFF_ENTETP', 'Entretien'],
        ['EFF_PASTOTOT', 'EFF_PASTOETP', 'Pastorale'], ['EFF_AUTTOT', 'EFF_AUTETP', 'Autres']
    ];

    exportStore.eff_personnel = [];
    const rowsHtml = cats.map(([kTot, kEtp, label]) => {
        const rowExp = { Categorie: label };
        const cells = periodes.map(p => {
            const r = (recs || []).find(x => String(x.EFF_exercice || x.EFF_ANNEE || '').trim() === p) || {};
            rowExp[p] = `${r[kTot] || 0} (${r[kEtp] || 0} ETP)`;
            return `<td class="p-2.5 text-right font-mono">${r[kTot] || '-'} <span class="text-xs text-slate-400">(${r[kEtp] || 0})</span></td>`;
        }).join('');
        exportStore.eff_personnel.push(rowExp);
        return `<tr><td class="p-2.5 font-medium">${label}</td>${cells}</tr>`;
    }).join('');

    const totPersExp = { Categorie: "TOTAL PERSONNEL (ETP)" }, totElevesExp = { Categorie: "TOTAL ELEVES" }, tauxEncExp = { Categorie: "Taux encadrement (Eleves / ETP)" };
    const totPersCells = [], totElevesCells = [], tauxEncCells = [];

    periodes.forEach(p => {
        const rPers = (recs || []).find(x => String(x.EFF_exercice || x.EFF_ANNEE || '').trim() === p) || {};
        const rEleves = (effEleves || []).find(x => String(x.EFFECTIF_anneescolaire || x.ANNEESCOLAIRE || '').trim() === p) || {};
        let sumPers = 0, sumEtp = 0;
        cats.forEach(([kTot, kEtp]) => { sumPers += Number(rPers[kTot]) || 0; sumEtp += Number(rPers[kEtp]) || 0; });
        const sumEleves = sumTotalEleves(rEleves);
        const ratio = (sumEtp > 0 && sumEleves > 0) ? (sumEleves / sumEtp).toFixed(2) : '-';

        totPersExp[p] = `${sumPers} (${sumEtp.toFixed(2)} ETP)`;
        totElevesExp[p] = sumEleves || '-';
        tauxEncExp[p] = ratio !== '-' ? `${ratio} eleves/ETP` : '-';

        totPersCells.push(`<td class="p-2.5 text-right font-mono">${sumPers || '-'} <span class="text-xs text-slate-500">(${sumEtp.toFixed(2)})</span></td>`);
        totElevesCells.push(`<td class="p-2.5 text-right font-mono">${sumEleves || '-'}</td>`);
        tauxEncCells.push(`<td class="p-2.5 text-right font-mono text-red-900">${ratio !== '-' ? ratio + ' el./ETP' : '-'}</td>`);
    });

    exportStore.eff_personnel.push(totPersExp, totElevesExp, tauxEncExp);
    $('tb-effpers-body').innerHTML = rowsHtml + `
        <tr class="bg-slate-100 font-bold border-t-2 border-slate-300"><td class="p-2.5">TOTAL PERSONNEL (dont ETP)</td>${totPersCells.join('')}</tr>
        <tr class="bg-slate-50 font-semibold"><td class="p-2.5">Effectif total élèves</td>${totElevesCells.join('')}</tr>
        <tr class="bg-red-50 font-bold text-red-900 border-t border-red-200"><td class="p-2.5">Taux d'encadrement (Élèves / ETP)</td>${tauxEncCells.join('')}</tr>`;
    showView('view-effectif-personnel-result');
}

async function generateSyntheseReseauFrance() {
    const [{ data: allEtabs, error: e1 }, { data: allEffs, error: e2 }, { data: allPers, error: e3 }, { data: allEcos, error: e4 }, { data: allAnnees }] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('ETAB_id, ETAB_nom, ETAB_ville, ETAB_pays'),
        supabaseClient.from('T_EFFECTIF').select('*'),
        supabaseClient.from('T_EFFPERSONNEL').select('*'),
        supabaseClient.from('T_ECO').select('*'),
        supabaseClient.from('T_ANNEESCOLAIRE').select('*')
    ]);

    if (e1 || e2 || e3 || e4) return alert("Erreur lors du chargement des données réseau : " + (e1?.message || e2?.message || e3?.message || e4?.message));

    const etabsFrance = (allEtabs || []).filter(isFranceEtab);
    const validEtabIds = new Set(etabsFrance.map(e => String(e.ETAB_id).trim()));
    $('lbl-reseau-nb-etabs').innerText = etabsFrance.length;

    const anneesSet = new Set((allAnnees || []).map(a => String(a.ANNEESCOLAIRE || a.annee || '').trim()).filter(Boolean));
    (allEffs || []).forEach(r => { const a = String(r.EFFECTIF_anneescolaire || r.ANNEESCOLAIRE || '').trim(); if (a) anneesSet.add(a); });
    (allPers || []).forEach(r => { const a = String(r.EFF_exercice || r.EFF_ANNEE || '').trim(); if (a) anneesSet.add(a); });
    (allEcos || []).forEach(r => { const a = String(r.ECO_EXERCICE || r.ECO_exercice || '').trim(); if (a) anneesSet.add(a); });

    const annees = [...anneesSet].sort((a, b) => a.localeCompare(b));
    const sum = (arr, fn) => arr.reduce((acc, item) => acc + (Number(fn(item)) || 0), 0);

    const statsByAnnee = annees.map(an => {
        const effRows = (allEffs || []).filter(r => validEtabIds.has(String(r.EFFECTIF_etab || r.EFFECTIF_id || '').trim()) && String(r.EFFECTIF_anneescolaire || r.ANNEESCOLAIRE || '').trim() === an);
        const persRows = (allPers || []).filter(r => validEtabIds.has(String(r.EFF_id || '').trim()) && String(r.EFF_exercice || r.EFF_ANNEE || '').trim() === an);
        const ecoRows = (allEcos || []).filter(r => validEtabIds.has(String(r.ECO_id || '').trim()) && String(r.ECO_EXERCICE || r.ECO_exercice || '').trim() === an);

        const ecole = sum(effRows, r => r.EFFECTIF_ecole);
        const college = sum(effRows, r => r.EFFECTIF_college);
        const lgt = sum(effRows, r => r['EFFECTIF_lyceegeneral et technologique'] || r.EFFECTIF_lycee_general);
        const lp = sum(effRows, r => r.EFFECTIF_lyceeprofessionnel);
        const bts = sum(effRows, r => r.EFFECTIF_btsprepa);
        const fcfa = sum(effRows, r => r.EFFECTIF_fcfa);

        const ensEff = sum(persRows, r => (Number(r.EFF_ENSSCTOT) || 0) + (Number(r.EFF_ENSHCTOT) || 0));
        const ensEtp = sum(persRows, r => (Number(r.EFF_ENSSCETP) || 0) + (Number(r.EFF_ENHSCETP) || 0));
        const ogecEff = sum(persRows, r => (Number(r.EFF_DIRTOT) || 0) + (Number(r.EFF_PVSTOT) || 0) + (Number(r.EFF_GAITOT) || 0) + (Number(r.EFF_ENTTOT) || 0) + (Number(r.EFF_PASTOTOT) || 0) + (Number(r.EFF_AUTTOT) || 0));
        const ogecEtp = sum(persRows, r => (Number(r.EFF_DIRETP) || 0) + (Number(r.EFF_PVSETP) || 0) + (Number(r.EFF_GAIETP) || 0) + (Number(r.EFF_ENTETP) || 0) + (Number(r.EFF_PASTOETP) || 0) + (Number(r.EFF_AUTETP) || 0));

        return {
            annee: an, ecole, college, lgt, lp, bts, fcfa,
            totEleves: ecole + college + lgt + lp + bts + fcfa,
            ensEff, ensEtp, ogecEff, ogecEtp,
            totPersEff: ensEff + ogecEff, totPersEtp: ensEtp + ogecEtp,
            cc: sum(ecoRows, r => r.ECO_CC), prod: sum(ecoRows, r => r.ECO_PROFONC),
            inv: sum(ecoRows, r => r.ECO_INVIMM), caf: sum(ecoRows, r => r.ECO_CAF),
            msal: sum(ecoRows, r => r.ECO_MSAL), fdr: sum(ecoRows, r => r.ECO_FDR),
            dette: sum(ecoRows, r => r.ECO_DETTE), fact: sum(ecoRows, r => r.ECO_FACTFAM),
            imp: sum(ecoRows, r => r.ECO_IMPFAM), repas: sum(ecoRows, r => r.ECO_NBREPAS)
        };
    });

    $('tr-reseau-headers').innerHTML = `<th class="p-3 min-w-[270px] sticky left-0 bg-red-900 z-10">Rubriques / Indicateurs consolidés</th>` +
        statsByAnnee.map(s => `<th class="p-3 text-right whitespace-nowrap">${escapeHTML(s.annee)}</th>`).join('');

    const fmtVal = (v, type) => {
        if (!v || Math.abs(v) < 0.0001) return '-';
        if (type === 'cur') return fmtCurrency(v);
        if (type === 'etp') return v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return Math.round(v).toLocaleString('fr-FR');
    };

    const sections = [
        { title: '1. EFFECTIFS ÉLÈVES PAR UNITÉ PÉDAGOGIQUE', rows: [['École (Maternelle & Élémentaire)', 'ecole', 'int', false], ['Collège', 'college', 'int', false], ['Lycée Général et Technologique', 'lgt', 'int', false], ['Lycée Professionnel', 'lp', 'int', false], ['BTS & Classes Préparatoires', 'bts', 'int', false], ['Formation Continue / Apprentissage (FC/FA)', 'fcfa', 'int', false], ['TOTAL ÉLÈVES RÉSEAU FRANCE', 'totEleves', 'int', true]] },
        { title: '2. EFFECTIFS DU PERSONNEL (PERSONNEL ENSEIGNANT & PERSONNEL OGEC)', rows: [['Personnel Enseignant — Effectif physique', 'ensEff', 'int', false], ['Personnel Enseignant — Équivalent Temps Plein (ETP)', 'ensEtp', 'etp', false], ['Personnel OGEC (Dir., Vie scol., Admin., Ent., Pasto., Autres) — Effectif', 'ogecEff', 'int', false], ['Personnel OGEC — Équivalent Temps Plein (ETP)', 'ogecEtp', 'etp', false], ['TOTAL PERSONNEL — Effectif physique cumulé', 'totPersEff', 'int', true], ['TOTAL PERSONNEL — ETP cumulés', 'totPersEtp', 'etp', true]] },
        { title: '3. DONNÉES ÉCONOMIQUES ET FINANCIÈRES CUMULÉES', rows: [['Charges de fonctionnement courant', 'cc', 'cur', false], ['Produits de fonctionnement courant', 'prod', 'cur', false], ['Investissements immobiliers de l\'exercice', 'inv', 'cur', false], ['Capacité d\'Autofinancement (CAF)', 'caf', 'cur', true], ['Masse salariale globale', 'msal', 'cur', false], ['Fonds de Roulement (FDR)', 'fdr', 'cur', true], ['Capital restant dû des emprunts', 'dette', 'cur', false], ['Facturation aux familles', 'fact', 'cur', false], ['Montant des impayés familles', 'imp', 'cur', false], ['Nombre total de repas servis', 'repas', 'int', false]] }
    ];

    exportStore.synthese_reseau = [];
    let tbodyHtml = '';
    sections.forEach(sec => {
        tbodyHtml += `<tr class="bg-red-950 text-white font-bold text-xs uppercase tracking-wider"><td colspan="${statsByAnnee.length + 1}" class="p-2.5">${sec.title}</td></tr>`;
        sec.rows.forEach(([label, key, type, isBold]) => {
            const expRow = { Rubrique: label };
            statsByAnnee.forEach(s => { expRow[s.annee] = type === 'cur' ? Number((s[key] || 0).toFixed(2)) : type === 'etp' ? Number((s[key] || 0).toFixed(2)) : Math.round(s[key] || 0); });
            exportStore.synthese_reseau.push(expRow);
            tbodyHtml += `<tr class="${isBold ? 'bg-amber-50/80 font-bold text-slate-900 border-t border-slate-300' : 'hover:bg-slate-50'}"><td class="p-2.5 sticky left-0 ${isBold ? 'bg-amber-50' : 'bg-white'} border-r">${label}</td>${statsByAnnee.map(s => `<td class="p-2.5 text-right font-mono whitespace-nowrap">${fmtVal(s[key], type)}</td>`).join('')}</tr>`;
        });
    });

    $('tb-reseau-body').innerHTML = tbodyHtml;
    showView('view-synthese-reseau-result');
}

function exportDataToExcel(storeKey) {
    const data = exportStore[storeKey];
    if (!data?.length) return alert("Aucune donnée à exporter.");
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Export");
    XLSX.writeFile(wb, `export_${storeKey}_${new Date().toISOString().split('T')[0]}.xlsx`);
}

async function generateTableauElevesDivisions() {
    const etabId = $('select-div-etab').value;
    const anneeN = $('select-div-annee-ref').value;
    if (!etabId || !anneeN) return alert("Veuillez sélectionner un établissement et une année scolaire.");

    const yN = parseInt(anneeN.split('-')[0], 10);
    const annees = [`${yN - 2}-${yN - 1}`, `${yN - 1}-${yN}`, anneeN];

    const [{ data: etab, error: e1 }, { data: effs, error: e2 }, { data: divs, error: e3 }] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('*').eq('ETAB_id', etabId).maybeSingle(),
        supabaseClient.from('T_EFFECTIF').select('*').eq('EFFECTIF_etab', etabId),
        supabaseClient.from('T_DIVISION').select('*').eq('DIV_etab', etabId)
    ]);

    if (e1 || e2 || e3) {
        return alert("Erreur lors du chargement des données élèves / divisions : " + (e1?.message || e2?.message || e3?.message));
    }

    $('lbl-div-ville').innerText = etab?.ETAB_ville || '';
    $('lbl-div-etab-nom').innerText = etab?.ETAB_nom || '';
    $('lbl-div-annee-ref').innerText = anneeN;

    $('tr-div-headers').innerHTML = `<th class="p-3 text-left">Niveau / Unité pédagogique</th>` +
        annees.map((an, idx) => `<th class="p-3 text-right ${idx === 2 ? 'bg-red-800' : ''}">${escapeHTML(an)}<br><span class="text-[11px] font-normal opacity-90">Élèves / Div. (E/D)</span></th>`).join('');

    const niveaux = [
        { label: 'Maternelle', getEff: r => Number(r.EFFECTIF_maternelle) || 0, getDiv: d => Number(d.DIV_maternelle) || 0 },
        { label: 'Élémentaire', getEff: r => Number(r.EFFECTIF_elementaire) || 0, getDiv: d => Number(d.DIV_elementaire) || 0 },
        { label: 'Collège', getEff: r => Number(r.EFFECTIF_college) || 0, getDiv: d => Number(d.DIV_college) || 0 },
        { label: 'Lycée Général et Technologique', getEff: r => Number(r['EFFECTIF_lyceegeneral et technologique'] || r.EFFECTIF_lycee_general) || 0, getDiv: d => Number(d.DIV_lgt) || 0 },
        { label: 'Lycée Professionnel', getEff: r => Number(r.EFFECTIF_lyceeprofessionnel) || 0, getDiv: d => Number(d.DIV_lp) || 0 },
        { label: 'BTS et Classes Préparatoires', getEff: r => Number(r.EFFECTIF_btsprepa) || 0, getDiv: d => Number(d.DIV_btsprepa) || 0 }
    ];

    const dataByAnnee = annees.map(an => {
        const effRec = (effs || []).find(x => String(x.EFFECTIF_anneescolaire || x.ANNEESCOLAIRE || '').trim() === an) || {};
        const divRec = (divs || []).find(x => String(x.DIV_anneescolaire || x.ANNEESCOLAIRE || '').trim() === an) || {};
        const sumEffSansFcfa = niveaux.reduce((acc, n) => acc + n.getEff(effRec), 0);
        const divTotal = divRec.DIV_total !== undefined && divRec.DIV_total !== null
            ? (Number(divRec.DIV_total) || 0)
            : niveaux.reduce((acc, n) => acc + n.getDiv(divRec), 0);
        return { annee: an, effRec, divRec, sumEffSansFcfa, divTotal };
    });

    exportStore.eleves_divisions = [];

    const rowsHtml = niveaux.map(niv => {
        const expRow = { Niveau: niv.label };
        const cells = dataByAnnee.map((d, idx) => {
            const eff = niv.getEff(d.effRec);
            const div = niv.getDiv(d.divRec);
            const ratio = div > 0 ? (eff / div).toFixed(2) : '-';
            expRow[`${d.annee}_Effectif`] = eff;
            expRow[`${d.annee}_Divisions`] = div;
            expRow[`${d.annee}_E_sur_D`] = ratio !== '-' ? Number(ratio) : '';
            const display = (eff === 0 && div === 0)
                ? '-'
                : `<span class="font-bold text-slate-900">${ratio}</span> <span class="text-xs text-slate-500">(${eff} él. / ${div} div.)</span>`;
            return `<td class="p-2.5 text-right font-mono ${idx === 2 ? 'bg-red-50/40' : ''}">${display}</td>`;
        }).join('');
        exportStore.eleves_divisions.push(expRow);
        return `<tr class="hover:bg-slate-50"><td class="p-2.5 font-medium">${niv.label}</td>${cells}</tr>`;
    }).join('');

    const totRowExp = { Niveau: 'E/D ÉTABLISSEMENT (Total élèves hors FCFA / DIV_total)' };
    const totCells = dataByAnnee.map((d, idx) => {
        const ratioEtab = d.divTotal > 0 ? (d.sumEffSansFcfa / d.divTotal).toFixed(2) : '-';
        totRowExp[`${d.annee}_Effectif`] = d.sumEffSansFcfa;
        totRowExp[`${d.annee}_Divisions`] = d.divTotal;
        totRowExp[`${d.annee}_E_sur_D`] = ratioEtab !== '-' ? Number(ratioEtab) : '';
        const display = (d.sumEffSansFcfa === 0 && d.divTotal === 0)
            ? '-'
            : `<span class="text-base font-extrabold text-red-900">${ratioEtab}</span> <span class="text-xs text-slate-600">(${d.sumEffSansFcfa} él. / ${d.divTotal} div.)</span>`;
        return `<td class="p-3 text-right font-mono ${idx === 2 ? 'bg-red-100/70' : 'bg-red-50/60'}">${display}</td>`;
    }).join('');
    exportStore.eleves_divisions.push(totRowExp);

    $('tb-div-body').innerHTML = rowsHtml + `
        <tr class="bg-red-50 font-bold text-red-950 border-t-2 border-red-300">
            <td class="p-3">E/D ÉTABLISSEMENT <span class="block text-[11px] font-normal text-slate-600">Somme des effectifs (hors FCFA) / DIV_total</span></td>
            ${totCells}
        </tr>`;

    showView('view-eleves-divisions-result');
}
