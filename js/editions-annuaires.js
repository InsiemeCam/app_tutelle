// =========================================================================
// 5. ÉDITIONS & ANNUAIRES
// =========================================================================
async function generateAnnuairePersonnes() {
    const selectedType = $('filter-pers-type').value;
    let q = supabaseClient.from('T_PERSONNES').select('*').order('PERS_NOM');
    if (selectedType) q = q.eq('PERS_Type', selectedType);
    const { data: persons, error } = await q;
    if (error) return alert("Erreur : " + error.message);

    const [etabsRes, upsRes, ogecsRes, apelsRes] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('ETAB_id, ETAB_nom, ETAB_ville'),
        supabaseClient.from('T_UNITE_PEDAGOGIQUE').select('UP_id, UP_NOM, UP_type, UP_chefetablissement, UP_ville, UP_telephone'),
        supabaseClient.from('T_OGEC').select('OGEC_id, OGEC_nom, OGEC_ville, "OGEC_président", OGEC_vicepresident, OGEC_tresorier, OGEC_secretaire'),
        supabaseClient.from('T_APEL').select('APEL_id, APEL_nom, APEL_ville, "APEL_president", APEL_vicepresident, APEL_tresorier, APEL_secretaire')
    ]);

    const etabMap = Object.fromEntries((etabsRes.data || []).map(e => [e.ETAB_id, `${e.ETAB_nom} (${e.ETAB_ville})`]));
    exportStore.personnes = [];
    $('annuaire-pers-title').innerText = selectedType ? `Annuaire des Personnes - Type : ${selectedType}` : "Annuaire complet des Personnes";

    const photoEntries = await Promise.all((persons || []).map(async p => {
        try {
            const { data: blob } = await supabaseClient.storage.from('Photos_personnes').download(p.PERS_photo || `${p.PERS_id}.jpg`);
            return blob ? [p.PERS_id, URL.createObjectURL(blob)] : null;
        } catch { return null; }
    }));
    const photoMap = Object.fromEntries(photoEntries.filter(Boolean));

    $('annuaire-pers-container').innerHTML = !(persons?.length) ? `<p class="text-center text-slate-500 py-6">Aucune personne trouvée.</p>` : persons.map(p => {
        const pid = String(p.PERS_id).trim(), mandats = [], affectParts = [];
        const checkBureau = (list, prefix, nomKey, villeKey, roles) => (list || []).forEach(item => {
            const label = `${item[nomKey] || prefix}${item[villeKey] ? ' (' + item[villeKey] + ')' : ''}`;
            Object.entries(roles).forEach(([col, titre]) => { if (String(item[col] || '').trim() === pid) mandats.push({ poste: `${titre} ${prefix}`, structure: label }); });
        });
        checkBureau(ogecsRes.data, 'OGEC', 'OGEC_nom', 'OGEC_ville', { 'OGEC_président': 'PRÉSIDENT', OGEC_vicepresident: 'VICE-PRÉSIDENT', OGEC_tresorier: 'TRÉSORIER', OGEC_secretaire: 'SECRÉTAIRE' });
        checkBureau(apelsRes.data, 'APEL', 'APEL_nom', 'APEL_ville', { 'APEL_president': 'PRÉSIDENT', APEL_vicepresident: 'VICE-PRÉSIDENT', APEL_tresorier: 'TRÉSORIER', APEL_secretaire: 'SECRÉTAIRE' });

        const upList = p.PERS_Type === "CHEF D'ETABLISSEMENT" ? (upsRes.data || []).filter(u => String(u.UP_chefetablissement || '').trim() === pid) : [];
        if (upList.length) affectParts.push(upList.map(u => `${u.UP_NOM} (${u.UP_ville || ''})`).join(" / "));
        else if (p.PERS_Type === "CHEF D'ETABLISSEMENT" && etabMap[p.PERS_etab]) affectParts.push(etabMap[p.PERS_etab]);

        let badge = p.PERS_Type || 'Non défini';
        if (mandats.length) {
            const pStr = mandats.map(m => m.poste).join(' / ');
            badge = p.PERS_Type === "CHEF D'ETABLISSEMENT" ? `${p.PERS_Type} — ${pStr}` : pStr;
            affectParts.push(mandats.map(m => `${m.poste} — ${m.structure}`).join(' ; '));
        }
        if (!affectParts.length) affectParts.push(etabMap[p.PERS_etab] || 'Non rattaché');
        const affectText = affectParts.join(' | ');

        exportStore.personnes.push({ Civilite: p.PERS_Civilite || '', Nom: p.PERS_NOM || '', Prenom: p.PERS_Prenom || '', Fonction: badge, Affectation: affectText, Courriel: p.PERS_courriel1 || '', Telephone: p.PERS_Telephoneportable || p.PERS_Telephonebureau || '' });

        let affHtml = upList.length ? `<div class="mt-2 space-y-1"><span class="font-semibold text-xs text-red-900 uppercase">Unités Pédagogiques dirigées :</span>${upList.map(u => `<p class="text-sm text-slate-700 bg-slate-50 p-2 rounded border-l-4 border-red-950"><strong>${escapeHTML(u.UP_NOM)}</strong> — ${escapeHTML(u.UP_ville || '')}</p>`).join('')}</div>` : '';
        if (mandats.length) affHtml += `<div class="mt-2 space-y-1"><span class="font-semibold text-xs text-red-900 uppercase">Fonctions OGEC / APEL :</span>${mandats.map(m => `<p class="text-sm text-slate-700 bg-slate-50 p-2 rounded border-l-4 border-red-800"><strong>${escapeHTML(m.poste)}</strong> — ${escapeHTML(m.structure)}</p>`).join('')}</div>`;
        if (!affHtml) affHtml = `<p class="text-sm text-slate-600 mt-2">Affectation : <span class="font-medium">${escapeHTML(affectText)}</span></p>`;

        const photoHtml = photoMap[p.PERS_id] ? `<img src="${photoMap[p.PERS_id]}" class="w-24 h-32 object-cover rounded border shadow-sm">` : `<div class="w-24 h-32 bg-slate-100 border rounded flex items-center justify-center text-xs text-slate-400">Pas de photo</div>`;
        return `<div class="bg-white border rounded-xl p-5 shadow-sm flex flex-col md:flex-row gap-6 items-start">
            <div class="flex-shrink-0 mx-auto md:mx-0">${photoHtml}</div>
            <div class="flex-grow space-y-2">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-2">
                    <h3 class="text-lg font-bold text-red-900 uppercase">${escapeHTML(p.PERS_Civilite || '')} ${escapeHTML(p.PERS_NOM || '')} ${escapeHTML(p.PERS_Prenom || '')}</h3>
                    <span class="text-xs font-semibold bg-red-100 text-red-800 px-2.5 py-1 rounded-full">${escapeHTML(badge)}</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-slate-600">
                    <p><strong>Courriel :</strong> <a href="mailto:${escapeHTML(p.PERS_courriel1 || '')}" class="text-blue-800 underline">${escapeHTML(p.PERS_courriel1 || 'N/c')}</a></p>
                    <p><strong>Téléphone :</strong> ${escapeHTML(p.PERS_Telephoneportable || p.PERS_Telephonebureau || 'N/c')}</p>
                </div>${affHtml}
            </div>
        </div>`;
    }).join('');
    showView('view-annuaire-personnes-result');
}

async function generateAnnuaireEtablissements() {
    const [{ data: etabs }, { data: ups }, personMap] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('*').order('ETAB_ville'),
        supabaseClient.from('T_UNITE_PEDAGOGIQUE').select('*'),
        getPersonMap()
    ]);
    exportStore.etablissements = [];
    $('annuaire-etabs-container').innerHTML = (etabs || []).map(e => {
        const eUps = (ups || []).filter(u => u.UP_etablissement === e.ETAB_id);
        exportStore.etablissements.push({ Ville: e.ETAB_ville || '', Etablissement: e.ETAB_nom || '', Adresse: `${e.ETAB_adresse || ''} ${e.ETAB_codepostal || ''}`, Courriel: e.ETAB_courriel || '', Telephone: e.ETAB_telephone || '', Site: e.ETAB_siteinternet || '', NbUP: eUps.length });
        const upsHtml = eUps.length ? `<div class="mt-4 border-t pt-3 grid grid-cols-1 md:grid-cols-2 gap-3">${eUps.map(u => `<div class="bg-slate-50 border p-3 rounded-lg text-sm"><p class="font-bold text-red-900">${escapeHTML(u.UP_NOM)} (${escapeHTML(u.UP_type || 'N/C')})</p><p class="text-xs text-slate-600"><strong>Chef :</strong> ${escapeHTML(personMap[u.UP_chefetablissement] || 'Non renseigné')}</p></div>`).join('')}</div>` : '';
        return `<div class="bg-white border rounded-xl p-6 shadow-sm"><span class="text-xs font-semibold bg-red-900 text-white px-2.5 py-1 rounded uppercase">${escapeHTML(e.ETAB_ville || '')}</span><h3 class="text-xl font-bold text-slate-900 mt-1">${escapeHTML(e.ETAB_nom || '')}</h3><p class="text-sm text-slate-600 mt-2">${escapeHTML(e.ETAB_adresse || '')} ${escapeHTML(e.ETAB_codepostal || '')} ${escapeHTML(e.ETAB_ville || '')} — Tél : ${escapeHTML(e.ETAB_telephone || 'N/c')}</p>${upsHtml}</div>`;
    }).join('');
    showView('view-annuaire-etabs-result');
}

async function generateAnnuaireOGEC() {
    const [{ data: ogecs }, personMap] = await Promise.all([supabaseClient.from('T_OGEC').select('*').order('OGEC_ville'), getPersonMap()]);
    exportStore.ogec = [];
    $('annuaire-ogec-container').innerHTML = (ogecs || []).map(o => {
        const pdt = personMap[o.OGEC_président] || (o.OGEC_pdtNOM ? `${o.OGEC_pdttitre || ''} ${o.OGEC_pdtNOM} ${o.OGEC_pdtprenom || ''}` : 'N/c');
        const vp = personMap[o.OGEC_vicepresident] || 'N/c', tres = personMap[o.OGEC_tresorier] || 'N/c', sec = personMap[o.OGEC_secretaire] || 'N/c';
        exportStore.ogec.push({ Ville: o.OGEC_ville || '', Nom: o.OGEC_nom || '', Siret: o.OGEC_siret || '', Adresse: `${o.OGEC_adresse || ''} ${o.OGEC_codepostal || ''} ${o.OGEC_ville || ''}`, President: pdt, VicePresident: vp, Tresorier: tres, Secretaire: sec });
        return `<div class="bg-white border rounded-xl p-6 shadow-sm"><div class="flex justify-between border-b pb-2 mb-3"><div><span class="text-xs font-semibold bg-red-900 text-white px-2.5 py-1 rounded uppercase">${escapeHTML(o.OGEC_ville || '')}</span><h3 class="text-xl font-bold mt-1">${escapeHTML(o.OGEC_nom || '')}</h3></div><span class="text-xs font-mono">SIRET : ${escapeHTML(o.OGEC_siret || 'N/c')}</span></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm"><div>${escapeHTML(o.OGEC_adresse || '')}<br>${escapeHTML(o.OGEC_codepostal || '')} ${escapeHTML(o.OGEC_ville || '')}</div><div class="bg-slate-50 p-3 rounded border"><p><strong>Président :</strong> ${escapeHTML(pdt)}</p><p><strong>VP :</strong> ${escapeHTML(vp)} | <strong>Trés. :</strong> ${escapeHTML(tres)} | <strong>Sec. :</strong> ${escapeHTML(sec)}</p></div></div></div>`;
    }).join('');
    showView('view-annuaire-ogec-result');
}

async function generateAnnuaireAPEL() {
    const [{ data: apels }, personMap] = await Promise.all([supabaseClient.from('T_APEL').select('*').order('APEL_ville'), getPersonMap()]);
    exportStore.apel = [];
    $('annuaire-apel-container').innerHTML = (apels || []).map(a => {
        const pdt = personMap[a.APEL_president] || 'N/c', vp = personMap[a.APEL_vicepresident] || 'N/c', tres = personMap[a.APEL_tresorier] || 'N/c', sec = personMap[a.APEL_secretaire] || 'N/c';
        exportStore.apel.push({ Ville: a.APEL_ville || '', Nom: a.APEL_nom || '', President: pdt, VicePresident: vp, Tresorier: tres, Secretaire: sec });
        return `<div class="bg-white border rounded-xl p-6 shadow-sm"><span class="text-xs font-semibold bg-red-900 text-white px-2.5 py-1 rounded uppercase">${escapeHTML(a.APEL_ville || '')}</span><h3 class="text-xl font-bold mt-1 mb-3">${escapeHTML(a.APEL_nom || '')}</h3><div class="bg-slate-50 p-3 rounded border text-sm grid grid-cols-2 gap-2"><p><strong>Président :</strong> ${escapeHTML(pdt)}</p><p><strong>VP :</strong> ${escapeHTML(vp)}</p><p><strong>Trésorier :</strong> ${escapeHTML(tres)}</p><p><strong>Secrétaire :</strong> ${escapeHTML(sec)}</p></div></div>`;
    }).join('');
    showView('view-annuaire-apel-result');
}

async function generateAnnuaireDioceses() {
    const { data: dioceses } = await supabaseClient.from('T_DIOCESE').select('*').order('DIO_NOM');
    exportStore.dioceses = [];
    $('annuaire-dioceses-container').innerHTML = (dioceses || []).map(d => {
        const ev = `${d.DIO_EV_PRE || ''} ${d.DIO_EV_NOM || ''}`.trim() || 'N/c';
        const dd = `${d.DIO_DD_TITRE || ''} ${d.DIO_DD_PRE || ''} ${d.DIO_DD_NOM || ''}`.trim() || 'N/c';
        exportStore.dioceses.push({ Diocese: d.DIO_NOM || '', Pays: d.DIO_PAYS || 'FRANCE', Eveque: ev, EvequeMail: d.DIO_EV_MAIL || '', EvequeTel: d.DIO_EV_TEL || '', EvequeAdr: `${d.DIO_EV_ADR || ''} ${d.DIO_EV_CP || ''} ${d.DIO_EV_VILLE || ''}`, Directeur: dd, DirecteurMail: d.DIO_DD_MAIL || '', DirecteurMob: d.DIO_DD_MOB || '', DirecteurTel: d.DIO_DD_TEL || '', DirecteurAdr: `${d.DIO_DD_ADR || ''} ${d.DIO_DD_CP || ''} ${d.DIO_DD_VILLE || ''}` });
        return `<div class="bg-white border rounded-xl p-6 shadow-sm"><h3 class="text-xl font-bold text-red-900 border-b pb-2 mb-3">${escapeHTML(d.DIO_NOM || '')}</h3><div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm"><div class="bg-slate-50 p-3 rounded border"><p class="font-bold text-red-900">Évêque : Mgr ${escapeHTML(ev)}</p><p>${escapeHTML(d.DIO_EV_MAIL || '')} | ${escapeHTML(d.DIO_EV_TEL || '')}</p></div><div class="bg-slate-50 p-3 rounded border"><p class="font-bold text-red-900">Directeur : ${escapeHTML(dd)}</p><p>${escapeHTML(d.DIO_DD_MAIL || '')} | ${escapeHTML(d.DIO_DD_MOB || '')}</p></div></div></div>`;
    }).join('');
    showView('view-annuaire-dioceses-result');
}
