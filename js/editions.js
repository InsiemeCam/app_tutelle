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

// =========================================================================
// 5 BIS. CARTE INTERACTIVE DES ÉTABLISSEMENTS & EXPORT PDF
// =========================================================================
let leafletMapEtabs = null;
let leafletMarkersGroup = null;
let carteEtabsDataset = [];

async function geocodeEtablissementAdresse(etab, cache) {
    const cacheKey = `${etab.ETAB_id}|${etab.ETAB_adresse || ''}|${etab.ETAB_codepostal || ''}|${etab.ETAB_ville || ''}|${etab.ETAB_pays || ''}`;
    if (cache[cacheKey] && Array.isArray(cache[cacheKey]) && cache[cacheKey].length === 2) {
        return cache[cacheKey];
    }

    const pays = String(etab.ETAB_pays || 'FRANCE').trim().toUpperCase();
    const isFrance = !pays || pays === 'FRANCE';
    const fullQuery = [etab.ETAB_adresse, etab.ETAB_codepostal, etab.ETAB_ville].filter(Boolean).join(' ').trim();
    const cityQuery = [etab.ETAB_codepostal, etab.ETAB_ville].filter(Boolean).join(' ').trim();

    if (isFrance && (fullQuery || cityQuery)) {
        for (const q of [fullQuery, cityQuery].filter(Boolean)) {
            try {
                const res = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(q)}&limit=1`);
                if (res.ok) {
                    const json = await res.json();
                    if (json.features?.length) {
                        const [lon, lat] = json.features[0].geometry.coordinates;
                        cache[cacheKey] = [lat, lon];
                        return cache[cacheKey];
                    }
                }
            } catch { /* repli Nominatim */ }
        }
    }

    const nomQueries = [
        [etab.ETAB_adresse, etab.ETAB_codepostal, etab.ETAB_ville, etab.ETAB_pays].filter(Boolean).join(', '),
        [etab.ETAB_codepostal, etab.ETAB_ville, etab.ETAB_pays].filter(Boolean).join(', ')
    ].filter(Boolean);

    for (const q of nomQueries) {
        try {
            const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`);
            if (res.ok) {
                const json = await res.json();
                if (json?.length) {
                    const coords = [parseFloat(json[0].lat), parseFloat(json[0].lon)];
                    cache[cacheKey] = coords;
                    return coords;
                }
            }
        } catch { /* ignorer */ }
    }
    return null;
}

async function openCarteEtablissements(forceRefresh = false) {
    if (typeof L === 'undefined') {
        return alert("La bibliothèque cartographique est en cours de chargement, veuillez réessayer dans un instant.");
    }

    showView('view-carte-etablissements');
    $('lbl-carte-statut').innerText = "Chargement des établissements et géolocalisation en cours...";
    $('lbl-carte-compteur').innerText = "";

    const [{ data: etabs, error: e1 }, { data: ups, error: e2 }, personMap] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('*').order('ETAB_ville'),
        supabaseClient.from('T_UNITE_PEDAGOGIQUE').select('*'),
        getPersonMap()
    ]);

    if (e1 || e2) {
        return alert("Erreur lors du chargement des données : " + (e1?.message || e2?.message));
    }

    if (!leafletMapEtabs) {
        leafletMapEtabs = L.map('map-etablissements', { preferCanvas: true }).setView([46.603354, 1.888334], 6);
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
            maxZoom: 16,
            crossOrigin: true,
            attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ'
        }).addTo(leafletMapEtabs);
        leafletMarkersGroup = L.featureGroup().addTo(leafletMapEtabs);
    } else {
        leafletMarkersGroup.clearLayers();
    }

    setTimeout(() => leafletMapEtabs.invalidateSize(), 150);

    const storageKey = 'tutelle_geocode_etabs_v1';
    let geoCache = {};
    if (!forceRefresh) {
        try { geoCache = JSON.parse(localStorage.getItem(storageKey) || '{}'); } catch { geoCache = {}; }
    }

    const customIcon = L.divIcon({
        className: 'custom-etab-marker',
        html: `<div style="background:#7f1d1d;color:#ffffff;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2.5px solid #ffffff;box-shadow:0 3px 8px rgba(0,0,0,0.4);font-size:15px;cursor:pointer;" title="Cliquer pour voir la fiche">🏫</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        popupAnchor: [0, -14]
    });

    carteEtabsDataset = [];
    let countPlaced = 0;

    for (const etab of (etabs || [])) {
        const coords = await geocodeEtablissementAdresse(etab, geoCache);
        const eUps = (ups || []).filter(u => String(u.UP_etablissement || '').trim() === String(etab.ETAB_id).trim());

        carteEtabsDataset.push({ etab, ups: eUps, coords, personMap });
        if (!coords) continue;

        countPlaced++;
        const adresseComplete = [etab.ETAB_adresse, etab.ETAB_complémentadresse, `${etab.ETAB_codepostal || ''} ${etab.ETAB_ville || ''}`.trim()]
            .filter(Boolean).join(', ');

        const upsHtml = eUps.length
            ? `<div style="margin-top:8px;border-top:1px solid #e2e8f0;padding-top:6px;">
                <div style="font-weight:700;font-size:11px;color:#7f1d1d;text-transform:uppercase;margin-bottom:4px;">Unités Pédagogiques (${eUps.length})</div>
                <div style="max-height:170px;overflow-y:auto;display:flex;flex-direction:column;gap:4px;">
                    ${eUps.map(u => {
                        const chef = personMap[u.UP_chefetablissement] || 'Non renseigné';
                        return `<div style="background:#f8fafc;border-left:3px solid #7f1d1d;padding:4px 6px;border-radius:4px;font-size:11.5px;">
                            <div style="font-weight:700;color:#0f172a;">${escapeHTML(u.UP_NOM || '')} <span style="font-weight:400;color:#64748b;">(${escapeHTML(u.UP_type || 'N/C')})</span></div>
                            <div style="color:#475569;font-size:11px;"><strong>Chef d'étab. :</strong> ${escapeHTML(chef)}</div>
                            ${u.UP_rne ? `<div style="color:#64748b;font-size:10.5px;">RNE : ${escapeHTML(u.UP_rne)}</div>` : ''}
                        </div>`;
                    }).join('')}
                </div>
               </div>`
            : `<div style="margin-top:8px;border-top:1px solid #e2e8f0;padding-top:6px;font-size:11px;color:#64748b;font-style:italic;">Aucune unité pédagogique rattachée.</div>`;

        const popupHtml = `
            <div style="min-width:260px;max-width:330px;font-family:system-ui,-apple-system,sans-serif;line-height:1.4;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                    <span style="background:#7f1d1d;color:#fff;font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;text-transform:uppercase;">${escapeHTML(etab.ETAB_ville || '')}</span>
                    ${etab.ETAB_facturation ? `<span style="background:#f1f5f9;color:#334155;font-size:10px;font-weight:600;padding:2px 6px;border-radius:4px;border:1px solid #cbd5e1;">${escapeHTML(etab.ETAB_facturation)}</span>` : ''}
                </div>
                <div style="font-weight:800;font-size:14px;color:#0f172a;margin-bottom:4px;">${escapeHTML(etab.ETAB_nom || '')}</div>
                <div style="font-size:11.5px;color:#334155;space-y:2px;">
                    <div>📍 ${escapeHTML(adresseComplete || 'Adresse non renseignée')}</div>
                    ${etab.ETAB_telephone ? `<div>📞 ${escapeHTML(etab.ETAB_telephone)}</div>` : ''}
                    ${etab.ETAB_courriel ? `<div>✉️ <a href="mailto:${escapeHTML(etab.ETAB_courriel)}" style="color:#1e40af;text-decoration:underline;">${escapeHTML(etab.ETAB_courriel)}</a></div>` : ''}
                    ${etab.ETAB_siteinternet ? `<div>🌐 <a href="${escapeHTML(etab.ETAB_siteinternet.startsWith('http') ? etab.ETAB_siteinternet : 'https://' + etab.ETAB_siteinternet)}" target="_blank" rel="noopener" style="color:#1e40af;text-decoration:underline;">${escapeHTML(etab.ETAB_siteinternet)}</a></div>` : ''}
                </div>
                ${upsHtml}
            </div>`;

        const tooltipHtml = `
            <div style="font-family:system-ui,-apple-system,sans-serif;line-height:1.3;">
                <div style="font-weight:700;color:#7f1d1d;font-size:12px;">${escapeHTML(etab.ETAB_nom || '')}</div>
                <div style="color:#475569;font-size:11px;">${escapeHTML(etab.ETAB_ville || '')} — ${eUps.length} UP</div>
                <div style="color:#64748b;font-size:10px;font-style:italic;margin-top:2px;">Cliquer pour ouvrir la fiche</div>
            </div>`;

        const marker = L.marker(coords, { icon: customIcon })
            .bindTooltip(tooltipHtml, { direction: 'top', offset: [0, -14], opacity: 0.96 })
            .bindPopup(popupHtml, { maxWidth: 350 });
        leafletMarkersGroup.addLayer(marker);
    }

    try { localStorage.setItem(storageKey, JSON.stringify(geoCache)); } catch { /* quota */ }

    if (leafletMarkersGroup.getLayers().length > 0) {
        leafletMapEtabs.fitBounds(leafletMarkersGroup.getBounds(), { padding: [35, 35] });
    }

    $('lbl-carte-statut').innerText = "Cliquez sur l'icône d'un établissement pour afficher sa fiche détaillée et ses unités pédagogiques.";
    $('lbl-carte-compteur').innerText = `${countPlaced} / ${(etabs || []).length} établissement(s) localisé(s)`;
}

function recentrerCarteEtablissements() {
    if (leafletMapEtabs && leafletMarkersGroup && leafletMarkersGroup.getLayers().length > 0) {
        leafletMapEtabs.invalidateSize();
        leafletMapEtabs.fitBounds(leafletMarkersGroup.getBounds(), { padding: [35, 35] });
    }
}

async function exportCarteEtablissementsPDF() {
    if (!window.jspdf?.jsPDF) {
        return alert("La bibliothèque PDF est en cours de chargement, veuillez réessayer.");
    }
    if (!carteEtabsDataset.length) {
        return alert("Aucune donnée d'établissement à exporter.");
    }

    const btn = $('btn-export-carte-pdf');
    const originalText = btn ? btn.innerText : '';
    if (btn) {
        btn.disabled = true;
        btn.innerText = "⏳ Génération du PDF...";
    }

    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();   // 297 mm
        const pageH = doc.internal.pageSize.getHeight();  // 210 mm
        const dateStr = new Date().toLocaleDateString('fr-FR');

        // --- EN-TÊTE PAGE 1 ---
        doc.setFillColor(127, 29, 29);
        doc.rect(0, 0, pageW, 18, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text("TUTELLE MÉRICIENNE — CARTE DES ÉTABLISSEMENTS DU RÉSEAU", 12, 11.5);
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.text(`Édité le ${dateStr}`, pageW - 12, 11.5, { align: 'right' });

        // --- RENDU HAUTE RÉSOLUTION DU FOND DE CARTE (FRANCE, BELGIQUE & NORD ESPAGNE) ---
        const canvasW = 1680;
        const canvasH = 1760;
        const canvas = document.createElement('canvas');
        canvas.width = canvasW;
        canvas.height = canvasH;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#e8eef5';
        ctx.fillRect(0, 0, canvasW, canvasH);

        const zoom = 7;
        const lon2tile = (lon, z) => ((lon + 180) / 360) * Math.pow(2, z);
        const lat2tile = (lat, z) => {
            const rad = (lat * Math.PI) / 180;
            return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z);
        };

        // Cadrage centré sur la France (de la Belgique au nord de l'Espagne, et de la Bretagne aux Alpes)
        const centerLat = 46.85;
        const centerLon = 2.15;
        const centerTileX = lon2tile(centerLon, zoom);
        const centerTileY = lat2tile(centerLat, zoom);
        const tileSize = 256;

        const minTileX = Math.floor(centerTileX - canvasW / (2 * tileSize));
        const maxTileX = Math.ceil(centerTileX + canvasW / (2 * tileSize));
        const minTileY = Math.floor(centerTileY - canvasH / (2 * tileSize));
        const maxTileY = Math.ceil(centerTileY + canvasH / (2 * tileSize));

        const tilePromises = [];
        for (let tx = minTileX; tx <= maxTileX; tx++) {
            for (let ty = minTileY; ty <= maxTileY; ty++) {
                tilePromises.push(new Promise(resolve => {
                    const img = new Image();
                    img.crossOrigin = 'anonymous';
                    img.onload = () => {
                        const dx = (tx - centerTileX) * tileSize + canvasW / 2;
                        const dy = (ty - centerTileY) * tileSize + canvasH / 2;
                        ctx.drawImage(img, dx, dy, tileSize, tileSize);
                        resolve();
                    };
                    img.onerror = () => resolve();
                    img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/${zoom}/${ty}/${tx}`;
                }));
            }
        }
        await Promise.all(tilePromises);

        // 1. Calculer les points sur le canvas et dédoublonner les villes identiques proches
        const points = [];
        const uniqueCities = [];

        carteEtabsDataset.forEach(({ etab, coords }) => {
            if (!coords) return;
            const [lat, lon] = coords;
            const px = (lon2tile(lon, zoom) - centerTileX) * tileSize + canvasW / 2;
            const py = (lat2tile(lat, zoom) - centerTileY) * tileSize + canvasH / 2;
            if (px < 15 || px > canvasW - 15 || py < 15 || py > canvasH - 15) return;

            points.push({ px, py });

            const ville = String(etab.ETAB_ville || '').trim().toUpperCase();
            if (ville && !uniqueCities.some(c => c.ville === ville && Math.hypot(c.px - px, c.py - py) < 25)) {
                uniqueCities.push({ px, py, ville });
            }
        });

        // 2. Dessiner uniquement les marqueurs bordeaux sur le canvas de la carte
        points.forEach(({ px, py }) => {
            ctx.beginPath();
            ctx.arc(px, py, 9, 0, 2 * Math.PI);
            ctx.fillStyle = '#7f1d1d';
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
        });

        // 3. Positionner la carte au centre de la page A4 paysage (laissant de larges marges à gauche et à droite)
        const mapTop = 22;
        const mapH = pageH - 28; // 182 mm
        const mapW = (canvasW * mapH) / canvasH; // ~159.25 mm
        const mapX = (pageW - mapW) / 2; // ~68.87 mm de marge à gauche et à droite

        const imgData = canvas.toDataURL('image/png');
        doc.addImage(imgData, 'PNG', mapX, mapTop, mapW, mapH);
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.35);
        doc.rect(mapX, mapTop, mapW, mapH);

      // 4. Répartir les villes à l'EXTÉRIEUR de la carte : diagonale sans croisement sur la carte, puis horizontal hors de la carte
        const mappedCities = uniqueCities.map(c => ({
            ville: c.ville,
            mx: mapX + (c.px / canvasW) * mapW,
            my: mapTop + (c.py / canvasH) * mapH
        }));

        const midX = mapX + mapW / 2;
        const leftCities = mappedCities.filter(c => c.mx < midX).sort((a, b) => a.my - b.my);
        const rightCities = mappedCities.filter(c => c.mx >= midX).sort((a, b) => a.my - b.my);

        // Vérifie si deux segments [AB] et [CD] se croisent
        const segmentsIntersect = (ax, ay, bx, by, cx, cy, dx, dy) => {
            const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) =>
                (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
            return (ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy)) &&
                   (ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy));
        };

        const computeNonCrossingLabelsY = (items, borderX, minY, maxY) => {
            if (!items.length) return [];
            const availH = maxY - minY;
            const spacing = Math.min(6.4, availH / items.length);

            // Ordre initial par Y croissant
            const ordered = [...items];

            // Décroisement 2-opt : permute les paires dont les diagonales vers (borderX, ly) se croisent
            let changed = true;
            let guard = 0;
            while (changed && guard < 200) {
                changed = false;
                guard++;
                // Calcul des Y provisoires selon l'ordre courant
                const ysTemp = ordered.map(it => Math.max(minY, Math.min(maxY, it.my)));
                for (let i = 1; i < ysTemp.length; i++) {
                    if (ysTemp[i] < ysTemp[i - 1] + spacing) ysTemp[i] = ysTemp[i - 1] + spacing;
                }
                if (ysTemp[ysTemp.length - 1] > maxY) {
                    ysTemp[ysTemp.length - 1] = maxY;
                    for (let i = ysTemp.length - 2; i >= 0; i--) {
                        if (ysTemp[i] > ysTemp[i + 1] - spacing) ysTemp[i] = Math.max(minY, ysTemp[i + 1] - spacing);
                    }
                }

                for (let i = 0; i < ordered.length - 1; i++) {
                    for (let j = i + 1; j < ordered.length; j++) {
                        if (segmentsIntersect(
                            ordered[i].mx, ordered[i].my, borderX, ysTemp[i],
                            ordered[j].mx, ordered[j].my, borderX, ysTemp[j]
                        )) {
                            const tmp = ordered[i];
                            ordered[i] = ordered[j];
                            ordered[j] = tmp;
                            changed = true;
                        }
                    }
                }
            }

            // Calcul final des ordonnées Y sans chevauchement pour l'ordre décroisé
            const finalYs = ordered.map(it => Math.max(minY, Math.min(maxY, it.my)));
            for (let i = 1; i < finalYs.length; i++) {
                if (finalYs[i] < finalYs[i - 1] + spacing) {
                    finalYs[i] = finalYs[i - 1] + spacing;
                }
            }
            if (finalYs[finalYs.length - 1] > maxY) {
                finalYs[finalYs.length - 1] = maxY;
                for (let i = finalYs.length - 2; i >= 0; i--) {
                    if (finalYs[i] > finalYs[i + 1] - spacing) {
                        finalYs[i] = Math.max(minY, finalYs[i + 1] - spacing);
                    }
                }
            }

            return ordered.map((city, idx) => ({ city, ly: finalYs[idx] }));
        };

        const labelMinY = mapTop + 4;
        const labelMaxY = mapTop + mapH - 3;
        const leftBorderX = mapX;
        const rightBorderX = mapX + mapW;

        const leftLayout = computeNonCrossingLabelsY(leftCities, leftBorderX, labelMinY, labelMaxY);
        const rightLayout = computeNonCrossingLabelsY(rightCities, rightBorderX, labelMinY, labelMaxY);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);

        // Colonne GAUCHE : diagonale du point au bord gauche de la carte, puis horizontal vers le nom
        const leftTextX = mapX - 8;
        leftLayout.forEach(({ city, ly }) => {
            doc.setDrawColor(127, 29, 29);
            doc.setLineWidth(0.28);
            doc.line(city.mx, city.my, leftBorderX, ly);         // 1. Diagonale sur la carte
            doc.line(leftBorderX, ly, leftTextX + 1.2, ly);      // 2. Horizontal pur hors de la carte

            doc.setFillColor(127, 29, 29);
            doc.circle(leftTextX + 1.2, ly, 0.55, 'F');

            doc.setTextColor(15, 23, 42);
            doc.text(city.ville, leftTextX, ly + 0.9, { align: 'right' });
        });

        // Colonne DROITE : diagonale du point au bord droit de la carte, puis horizontal vers le nom
        const rightTextX = mapX + mapW + 8;
        rightLayout.forEach(({ city, ly }) => {
            doc.setDrawColor(127, 29, 29);
            doc.setLineWidth(0.28);
            doc.line(city.mx, city.my, rightBorderX, ly);        // 1. Diagonale sur la carte
            doc.line(rightBorderX, ly, rightTextX - 1.2, ly);    // 2. Horizontal pur hors de la carte

            doc.setFillColor(127, 29, 29);
            doc.circle(rightTextX - 1.2, ly, 0.55, 'F');

            doc.setTextColor(15, 23, 42);
            doc.text(city.ville, rightTextX, ly + 0.9, { align: 'left' });
        });

        // --- PAGE 2+ : RÉPERTOIRE DÉTAILLÉ DES ÉTABLISSEMENTS ET UP ---
        doc.addPage();
        let y = 16;
        const drawDirectoryHeader = () => {
            doc.setFillColor(127, 29, 29);
            doc.rect(0, 0, pageW, 14, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFontSize(11);
            doc.setFont('helvetica', 'bold');
            doc.text("RÉPERTOIRE DES ÉTABLISSEMENTS ET UNITÉS PÉDAGOGIQUES", 12, 9.2);
            doc.setFontSize(8.5);
            doc.setFont('helvetica', 'normal');
            doc.text(`Page ${doc.internal.getNumberOfPages()} — ${dateStr}`, pageW - 12, 9.2, { align: 'right' });
            y = 20;
        };

        drawDirectoryHeader();

        carteEtabsDataset.forEach(({ etab, ups, personMap }) => {
            const upLines = ups.length
                ? ups.map(u => `• ${u.UP_NOM || ''} (${u.UP_type || 'N/C'}) — Chef d'établissement : ${personMap[u.UP_chefetablissement] || 'Non renseigné'}`)
                : ["• Aucune unité pédagogique rattachée"];

            const blocHeight = 14 + upLines.length * 4.8 + 4;
            if (y + blocHeight > pageH - 12) {
                doc.addPage();
                drawDirectoryHeader();
            }

            doc.setFillColor(248, 250, 252);
            doc.setDrawColor(203, 213, 225);
            doc.roundedRect(12, y, pageW - 24, blocHeight - 2, 1.5, 1.5, 'FD');

            doc.setTextColor(127, 29, 29);
            doc.setFontSize(10);
            doc.setFont('helvetica', 'bold');
            doc.text(`${(etab.ETAB_ville || '').toUpperCase()} — ${etab.ETAB_nom || ''}`, 15, y + 5.5);

            doc.setTextColor(71, 85, 105);
            doc.setFontSize(8.5);
            doc.setFont('helvetica', 'normal');
            const infos = [
                [etab.ETAB_adresse, etab.ETAB_codepostal, etab.ETAB_ville].filter(Boolean).join(' '),
                etab.ETAB_telephone ? `Tél : ${etab.ETAB_telephone}` : '',
                etab.ETAB_courriel ? `Courriel : ${etab.ETAB_courriel}` : ''
            ].filter(Boolean).join('  |  ');
            doc.text(infos, 15, y + 10.5);

            let lineY = y + 15.5;
            doc.setTextColor(15, 23, 42);
            doc.setFontSize(8.5);
            upLines.forEach(line => {
                doc.text(line, 18, lineY);
                lineY += 4.6;
            });

            y += blocHeight;
        });

        doc.save(`carte_etablissements_tutelle_${new Date().toISOString().split('T')[0]}.pdf`);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = originalText;
        }
    }
}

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

// =========================================================================
// 6 BIS. FICHE RÉCAPITULATIVE ÉTABLISSEMENT RECTO / VERSO (PDF & ENVOI MAIL)
// =========================================================================
async function loadImageAsDataURL(url) {
    try {
        const resp = await fetch(url, { mode: 'cors' });
        if (!resp.ok) return null;
        const blob = await resp.blob();
        return await new Promise(resolve => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
        });
    } catch {
        return null;
    }
}

async function renderMiniCarteFranceDataURL(lat, lon, ville) {
    const canvasW = 360;
    const canvasH = 260;
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#e8eef5';
    ctx.fillRect(0, 0, canvasW, canvasH);

    const zoom = 5;
    const tileSize = 256;
    const lon2tile = (l, z) => ((l + 180) / 360) * Math.pow(2, z);
    const lat2tile = (la, z) => {
        const rad = (la * Math.PI) / 180;
        return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z);
    };

    const centerLat = 46.75;
    const centerLon = 2.55;
    const centerTileX = lon2tile(centerLon, zoom);
    const centerTileY = lat2tile(centerLat, zoom);

    const minTileX = Math.floor(centerTileX - canvasW / (2 * tileSize));
    const maxTileX = Math.ceil(centerTileX + canvasW / (2 * tileSize));
    const minTileY = Math.floor(centerTileY - canvasH / (2 * tileSize));
    const maxTileY = Math.ceil(centerTileY + canvasH / (2 * tileSize));

    const tilePromises = [];
    for (let tx = minTileX; tx <= maxTileX; tx++) {
        for (let ty = minTileY; ty <= maxTileY; ty++) {
            tilePromises.push(new Promise(resolve => {
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.onload = () => {
                    const dx = (tx - centerTileX) * tileSize + canvasW / 2;
                    const dy = (ty - centerTileY) * tileSize + canvasH / 2;
                    ctx.drawImage(img, dx, dy, tileSize, tileSize);
                    resolve();
                };
                img.onerror = () => resolve();
                img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/${zoom}/${ty}/${tx}`;
            }));
        }
    }
    await Promise.all(tilePromises);

    if (lat !== null && lon !== null && !isNaN(lat) && !isNaN(lon)) {
        const px = (lon2tile(lon, zoom) - centerTileX) * tileSize + canvasW / 2;
        const py = (lat2tile(lat, zoom) - centerTileY) * tileSize + canvasH / 2;

        if (px >= 8 && px <= canvasW - 8 && py >= 8 && py <= canvasH - 8) {
            ctx.beginPath();
            ctx.arc(px, py, 14, 0, 2 * Math.PI);
            ctx.fillStyle = 'rgba(127, 29, 29, 0.22)';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(px, py, 7.5, 0, 2 * Math.PI);
            ctx.fillStyle = '#7f1d1d';
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();

            if (ville) {
                const label = String(ville).trim().toUpperCase();
                ctx.font = 'bold 13px Helvetica, Arial, sans-serif';
                const tw = ctx.measureText(label).width;
                const bw = tw + 10;
                const bh = 19;
                let bx = px + 11;
                if (bx + bw > canvasW - 6) bx = px - bw - 11;
                let by = py - bh / 2;
                by = Math.max(6, Math.min(canvasH - bh - 6, by));

                ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
                ctx.fillRect(bx, by, bw, bh);
                ctx.strokeStyle = '#7f1d1d';
                ctx.lineWidth = 1.2;
                ctx.strokeRect(bx, by, bw, bh);
                ctx.fillStyle = '#7f1d1d';
                ctx.fillText(label, bx + 5, by + 13.5);
            }
        }
    }

    return canvas.toDataURL('image/png');
}

async function buildFicheRecapDoc(etabId, anneeN) {
    const yN = parseInt(anneeN.split('-')[0], 10);
    const annees = [`${yN - 2}-${yN - 1}`, `${yN - 1}-${yN}`, anneeN];
    const anneesEco = [`${yN - 3}-${yN - 2}`, `${yN - 2}-${yN - 1}`, `${yN - 1}-${yN}`];

    const [
        { data: etab, error: e1 },
        { data: ups },
        { data: ogecs },
        { data: apels },
        { data: dioceses },
        { data: vts },
        { data: effs },
        { data: divs },
        { data: pers },
        { data: ecos },
        { data: emprunts },
        personMap,
        logoDataUrl
    ] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('*').eq('ETAB_id', etabId).maybeSingle(),
        supabaseClient.from('T_UNITE_PEDAGOGIQUE').select('*').eq('UP_etablissement', etabId),
        supabaseClient.from('T_OGEC').select('*'),
        supabaseClient.from('T_APEL').select('*'),
        supabaseClient.from('T_DIOCESE').select('*'),
        supabaseClient.from('T_VT').select('*').eq('VT_etab', etabId),
        supabaseClient.from('T_EFFECTIF').select('*').eq('EFFECTIF_etab', etabId),
        supabaseClient.from('T_DIVISION').select('*').eq('DIV_etab', etabId),
        supabaseClient.from('T_EFFPERSONNEL').select('*').eq('EFF_id', etabId),
        supabaseClient.from('T_ECO').select('*').eq('ECO_id', etabId),
        supabaseClient.from('T_EMPRUNT').select('*').eq('T_EMPRUNT_ETAB', etabId),
        getPersonMap(),
        loadImageAsDataURL('https://insiemecam.github.io/app_tutelle/logo_tutelle.jpg')
    ]);

    if (e1 || !etab) {
        throw new Error("Erreur lors du chargement de l'établissement : " + (e1?.message || "introuvable"));
    }

    let lat = etab.ETAB_latitude !== null && etab.ETAB_latitude !== undefined && etab.ETAB_latitude !== ''
        ? parseFloat(String(etab.ETAB_latitude).replace(',', '.'))
        : null;
    let lon = etab.ETAB_longitude !== null && etab.ETAB_longitude !== undefined && etab.ETAB_longitude !== ''
        ? parseFloat(String(etab.ETAB_longitude).replace(',', '.'))
        : null;

    if (lat === null || lon === null || isNaN(lat) || isNaN(lon)) {
        const coords = await geocodeEtablissementAdresse(etab, {});
        if (coords) {
            [lat, lon] = coords;
        }
    }

    const miniMapDataUrl = await renderMiniCarteFranceDataURL(lat, lon, etab.ETAB_ville);

    const ogec = (ogecs || []).find(o => String(o.OGEC_id).trim() === String(etab.ETAB_OGEC || '').trim());
    const apel = (apels || []).find(a => String(a.APEL_id).trim() === String(etab.ETAB_apel || '').trim());
    const dio = (dioceses || []).find(d => String(d.DIO_id).trim() === String(etab.ETAB_DIO || '').trim());

    const pdtOgec = ogec
        ? (personMap[ogec['OGEC_président']] || (ogec.OGEC_pdtNOM ? `${ogec.OGEC_pdttitre || ''} ${ogec.OGEC_pdtNOM} ${ogec.OGEC_pdtprenom || ''}`.trim() : 'Non renseigné'))
        : 'Non renseigné';
    const pdtApel = apel ? (personMap[apel.APEL_president] || 'Non renseigné') : 'Non renseigné';
    const coordo = personMap[etab.ETAB_COORDO] || 'Non renseigné';
    const gestionnaire = personMap[etab.ETAB_GESTION] || 'Non renseigné';

    const sortedVts = [...(vts || [])].sort((a, b) => {
        const da = new Date(a['VT_dernière'] || a.VT_debut || 0).getTime();
        const db = new Date(b['VT_dernière'] || b.VT_debut || 0).getTime();
        return db - da;
    });
    const lastVt = sortedVts[0] || null;
    const rawVtDate = lastVt ? (lastVt['VT_dernière'] || lastVt.VT_debut) : null;
    const lastVtDateStr = rawVtDate && !isNaN(new Date(rawVtDate).getTime())
        ? new Date(rawVtDate).toLocaleDateString('fr-FR')
        : 'Aucune visite enregistrée';
    const prochaineVtStr = lastVt?.['VT_annéeprochaine'] || 'Non planifiée';

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 12;
    const contentW = pageW - margin * 2;
    const dateEdition = new Date().toLocaleDateString('fr-FR');

    // =================================================================
    // EN-TÊTE INSTITUTIONNEL AVEC MINI-CARTE (COMMUN RECTO / VERSO)
    // =================================================================
    const drawHeaderWithMiniMap = (pageLabel) => {
        doc.setFillColor(127, 29, 29);
        doc.rect(0, 0, pageW, 38, 'F');

        doc.setFillColor(255, 255, 255);
        doc.roundedRect(margin, 4.5, 24, 29, 1.5, 1.5, 'F');
        if (logoDataUrl) {
            try {
                doc.addImage(logoDataUrl, 'JPEG', margin + 1.5, 6, 21, 26);
            } catch { /* fallback texte */ }
        } else {
            doc.setTextColor(127, 29, 29);
            doc.setFontSize(7.5);
            doc.setFont('helvetica', 'bold');
            doc.text("TUTELLE\nMÉRICIENNE", margin + 12, 17, { align: 'center' });
        }

        const textX = margin + 28;
        doc.setTextColor(254, 202, 202);
        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'bold');
        doc.text("TUTELLE MÉRICIENNE — FICHE DE SYNTHÈSE ÉTABLISSEMENT", textX, 9.5);

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(13.5);
        doc.setFont('helvetica', 'bold');
        const titreEtab = `${(etab.ETAB_ville || '').toUpperCase()} — ${etab.ETAB_nom || ''}`;
        const titreLines = doc.splitTextToSize(titreEtab, 114);
        doc.text(titreLines.slice(0, 2), textX, 16.5);

        doc.setTextColor(241, 245, 249);
        doc.setFontSize(8);
        doc.setFont('helvetica', 'normal');
        const subY = titreLines.length > 1 ? 28.5 : 24.5;
        doc.text(`Période triennale : ${annees[0]} à ${annees[2]}  |  Édité le ${dateEdition}`, textX, subY);
        doc.text(`Dernière visite de tutelle : ${lastVtDateStr}  (Prochaine : ${prochaineVtStr})`, textX, subY + 4.8);

        const mapW = 39;
        const mapH = 31;
        const mapX = pageW - margin - mapW;
        const mapY = 3.5;
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(mapX - 0.8, mapY - 0.8, mapW + 1.6, mapH + 1.6, 1.5, 1.5, 'F');
        if (miniMapDataUrl) {
            doc.addImage(miniMapDataUrl, 'PNG', mapX, mapY, mapW, mapH);
        }

        doc.setDrawColor(203, 213, 225);
        doc.line(margin, pageH - 10, pageW - margin, pageH - 10);
        doc.setTextColor(100, 116, 139);
        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'normal');
        doc.text(`Tutelle Méricienne — ${etab.ETAB_nom || ''} (${etab.ETAB_ville || ''})`, margin, pageH - 6);
        doc.text(`${pageLabel} — Réf. ${annees[2]}`, pageW - margin, pageH - 6, { align: 'right' });
    };

    const drawSectionTitle = (title, yPos) => {
        doc.setFillColor(241, 245, 249);
        doc.setDrawColor(127, 29, 29);
        doc.rect(margin, yPos, contentW, 6.5, 'F');
        doc.setFillColor(127, 29, 29);
        doc.rect(margin, yPos, 2.2, 6.5, 'F');
        doc.setTextColor(127, 29, 29);
        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'bold');
        doc.text(title.toUpperCase(), margin + 5, yPos + 4.5);
        return yPos + 8.5;
    };

    const drawTable = (headers, rows, colWidths, startY, alignments = []) => {
        let curY = startY;
        const headerH = 6.5;

        doc.setFillColor(127, 29, 29);
        doc.rect(margin, curY, contentW, headerH, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');

        let curX = margin;
        headers.forEach((h, idx) => {
            const align = alignments[idx] || 'left';
            const tx = align === 'right' ? curX + colWidths[idx] - 2.5 : align === 'center' ? curX + colWidths[idx] / 2 : curX + 2.5;
            doc.text(String(h), tx, curY + 4.4, { align });
            curX += colWidths[idx];
        });
        curY += headerH;

        rows.forEach((rowObj, rIdx) => {
            const cells = Array.isArray(rowObj) ? rowObj : rowObj.cells;
            const isBold = !Array.isArray(rowObj) && rowObj.bold;
            const isHighlight = !Array.isArray(rowObj) && rowObj.highlight;
            const rowH = 5.6;

            if (isHighlight) {
                doc.setFillColor(254, 242, 242);
                doc.rect(margin, curY, contentW, rowH, 'F');
            } else if (isBold) {
                doc.setFillColor(241, 245, 249);
                doc.rect(margin, curY, contentW, rowH, 'F');
            } else if (rIdx % 2 === 1) {
                doc.setFillColor(248, 250, 252);
                doc.rect(margin, curY, contentW, rowH, 'F');
            }

            doc.setDrawColor(226, 232, 240);
            doc.line(margin, curY + rowH, margin + contentW, curY + rowH);

            doc.setTextColor(isHighlight ? 127 : 30, isHighlight ? 29 : 41, isHighlight ? 29 : 59);
            doc.setFontSize(7.8);
            doc.setFont('helvetica', isBold || isHighlight ? 'bold' : 'normal');

            let cellX = margin;
            cells.forEach((val, idx) => {
                const align = alignments[idx] || 'left';
                const tx = align === 'right' ? cellX + colWidths[idx] - 2.5 : align === 'center' ? cellX + colWidths[idx] / 2 : cellX + 2.5;
                doc.text(String(val ?? '-'), tx, curY + 3.9, { align });
                cellX += colWidths[idx];
            });

            curY += rowH;
        });

        doc.setDrawColor(203, 213, 225);
        doc.rect(margin, startY, contentW, curY - startY);
        return curY + 4;
    };

    // =================================================================
    // PAGE 1 (RECTO) : IDENTITÉ, VISITE DE TUTELLE, EFFECTIFS & E/D
    // =================================================================
    drawHeaderWithMiniMap("Recto (Page 1/2)");
    let y = 43;

    y = drawSectionTitle("1. Identité de l'établissement, gouvernance & vie de tutelle", y);

    const colLeftW = contentW * 0.52;
    const colRightW = contentW * 0.48;
    const boxH = 44;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, colLeftW - 2, boxH, 1.5, 1.5, 'FD');
    doc.roundedRect(margin + colLeftW + 2, y, colRightW - 2, boxH, 1.5, 1.5, 'FD');

    const adresseStr = [etab.ETAB_adresse, etab.ETAB_complémentadresse, `${etab.ETAB_codepostal || ''} ${etab.ETAB_ville || ''}`.trim()].filter(Boolean).join(', ');
    const leftItems = [
        ['Adresse :', adresseStr || 'Non renseignée'],
        ['Contact :', [etab.ETAB_telephone, etab.ETAB_courriel].filter(Boolean).join(' | ') || 'N/c'],
        ['Diocèse / Région :', `${dio?.DIO_NOM || 'N/c'} (${etab.ETAB_REGION || 'N/c'})`],
        ['Facturation :', `${etab.ETAB_facturation || 'N/c'}  |  Code : ${etab.ETAB_id}`],
        ['Dernière visite :', `${lastVtDateStr}  (Prochaine : ${prochaineVtStr})`]
    ];
    let ly = y + 5.5;
    leftItems.forEach(([k, v], idx) => {
        doc.setFontSize(7.8);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(idx === 4 ? 127 : 71, idx === 4 ? 29 : 85, idx === 4 ? 29 : 105);
        doc.text(k, margin + 3, ly);
        doc.setFont('helvetica', idx === 4 ? 'bold' : 'normal');
        doc.setTextColor(idx === 4 ? 127 : 15, idx === 4 ? 29 : 23, idx === 4 ? 29 : 42);
        const wrapped = doc.splitTextToSize(v, colLeftW - 31);
        doc.text(wrapped[0], margin + 29, ly);
        ly += 7.8;
    });

    const rightItems = [
        ['CE Coordonnateur :', coordo],
        ['Gestionnaire :', gestionnaire],
        ['OGEC :', ogec ? `${ogec.OGEC_nom || ''} (SIRET: ${ogec.OGEC_siret || 'N/c'})` : 'Non renseigné'],
        ['Président OGEC :', pdtOgec],
        ['Président APEL :', pdtApel]
    ];
    let ry = y + 5.5;
    rightItems.forEach(([k, v]) => {
        doc.setFontSize(7.8);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(71, 85, 105);
        doc.text(k, margin + colLeftW + 5, ry);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(15, 23, 42);
        const wrapped = doc.splitTextToSize(v, colRightW - 34);
        doc.text(wrapped[0], margin + colLeftW + 33, ry);
        ry += 7.8;
    });
    y += boxH + 4;

    y = drawSectionTitle("2. Unités pédagogiques rattachées", y);
    const upHeaders = ["Unité Pédagogique", "Type", "RNE / UAI", "Chef d'établissement"];
    const upWidths = [contentW * 0.36, contentW * 0.16, contentW * 0.16, contentW * 0.32];
    const upRows = (ups && ups.length)
        ? ups.map(u => [
            u.UP_NOM || '-',
            u.UP_type || '-',
            u.UP_rne || '-',
            personMap[u.UP_chefetablissement] || 'Non renseigné'
        ])
        : [["Aucune unité pédagogique rattachée", "-", "-", "-"]];
    y = drawTable(upHeaders, upRows, upWidths, y, ['left', 'left', 'center', 'left']);

    y = drawSectionTitle(`3. Effectifs élèves & taux d'encadrement pédagogique (E/D) — ${annees[0]} à ${annees[2]}`, y);

    const niveaux = [
        { label: 'Maternelle', getEff: r => Number(r.EFFECTIF_maternelle) || 0, getDiv: d => Number(d.DIV_maternelle) || 0 },
        { label: 'Élémentaire', getEff: r => Number(r.EFFECTIF_elementaire) || 0, getDiv: d => Number(d.DIV_elementaire) || 0 },
        { label: 'Collège', getEff: r => Number(r.EFFECTIF_college) || 0, getDiv: d => Number(d.DIV_college) || 0 },
        { label: 'Lycée Général & Techno', getEff: r => Number(r['EFFECTIF_lyceegeneral et technologique'] || r.EFFECTIF_lycee_general) || 0, getDiv: d => Number(d.DIV_lgt) || 0 },
        { label: 'Lycée Professionnel', getEff: r => Number(r.EFFECTIF_lyceeprofessionnel) || 0, getDiv: d => Number(d.DIV_lp) || 0 },
        { label: 'BTS & Classes Préparatoires', getEff: r => Number(r.EFFECTIF_btsprepa) || 0, getDiv: d => Number(d.DIV_btsprepa) || 0 }
    ];

    const effDivByAnnee = annees.map(an => {
        const effRec = (effs || []).find(x => String(x.EFFECTIF_anneescolaire || x.ANNEESCOLAIRE || '').trim() === an) || {};
        const divRec = (divs || []).find(x => String(x.DIV_anneescolaire || x.ANNEESCOLAIRE || '').trim() === an) || {};
        const sumHorsFcfa = niveaux.reduce((acc, n) => acc + n.getEff(effRec), 0);
        const fcfa = Number(effRec.EFFECTIF_fcfa) || 0;
        const totEleves = sumTotalEleves(effRec);
        const divTotal = divRec.DIV_total !== undefined && divRec.DIV_total !== null
            ? (Number(divRec.DIV_total) || 0)
            : niveaux.reduce((acc, n) => acc + n.getDiv(divRec), 0);
        return { an, effRec, divRec, sumHorsFcfa, fcfa, totEleves, divTotal };
    });

    const edHeaders = [
        "Niveau d'enseignement",
        `${annees[0]} (Él. / Div. / E/D)`,
        `${annees[1]} (Él. / Div. / E/D)`,
        `${annees[2]} (Él. / Div. / E/D)`
    ];
    const edWidths = [contentW * 0.34, contentW * 0.22, contentW * 0.22, contentW * 0.22];

    const fmtCellED = (eff, div) => {
        if (!eff && !div) return '-';
        const ratio = div > 0 ? (eff / div).toFixed(1) : '-';
        return `${eff} él. | ${div} d. | E/D ${ratio}`;
    };

    const edRows = niveaux.map(niv => ({
        cells: [
            niv.label,
            ...effDivByAnnee.map(d => fmtCellED(niv.getEff(d.effRec), niv.getDiv(d.divRec)))
        ]
    }));

    edRows.push({
        cells: [
            "Formation Continue / Apprentissage (FC/FA)",
            ...effDivByAnnee.map(d => d.fcfa ? `${d.fcfa} él.` : '-')
        ]
    });

    edRows.push({
        bold: true,
        cells: [
            "TOTAL ÉLÈVES ÉTABLISSEMENT",
            ...effDivByAnnee.map(d => d.totEleves ? `${d.totEleves} élèves` : '-')
        ]
    });

    edRows.push({
        highlight: true,
        cells: [
            "E/D GLOBAL ÉTABLISSEMENT (Hors FC/FA)",
            ...effDivByAnnee.map(d => {
                if (!d.sumHorsFcfa && !d.divTotal) return '-';
                const ratio = d.divTotal > 0 ? (d.sumHorsFcfa / d.divTotal).toFixed(2) : '-';
                return `${ratio}  (${d.sumHorsFcfa} / ${d.divTotal} div.)`;
            })
        ]
    });

    y = drawTable(edHeaders, edRows, edWidths, y, ['left', 'right', 'right', 'right']);

    y = drawSectionTitle(`4. Effectifs du personnel & taux d'encadrement global — ${annees[0]} à ${annees[2]}`, y);

    const persCats = [
        ['EFF_DIRTOT', 'EFF_DIRETP', 'Direction'],
        ['EFF_ENSSCTOT', 'EFF_ENSSCETP', 'Enseignants sous contrat'],
        ['EFF_ENSHCTOT', 'EFF_ENHSCETP', 'Enseignants hors contrat'],
        ['EFF_PVSTOT', 'EFF_PVSETP', 'Vie scolaire / ASEM'],
        ['EFF_GAITOT', 'EFF_GAIETP', 'Administration / Gestion'],
        ['EFF_ENTTOT', 'EFF_ENTETP', 'Entretien & Restauration'],
        ['EFF_PASTOTOT', 'EFF_PASTOETP', 'Animation Pastorale'],
        ['EFF_AUTTOT', 'EFF_AUTETP', 'Autres personnels']
    ];

    const persByAnnee = annees.map(an => {
        const r = (pers || []).find(x => String(x.EFF_exercice || x.EFF_ANNEE || '').trim() === an) || {};
        let sumPers = 0, sumEtp = 0;
        persCats.forEach(([kTot, kEtp]) => {
            sumPers += Number(r[kTot]) || 0;
            sumEtp += Number(r[kEtp]) || 0;
        });
        return { an, r, sumPers, sumEtp };
    });

    const persHeaders = [
        "Catégorie de personnel",
        `${annees[0]} (Eff. / ETP)`,
        `${annees[1]} (Eff. / ETP)`,
        `${annees[2]} (Eff. / ETP)`
    ];
    const persWidths = [contentW * 0.40, contentW * 0.20, contentW * 0.20, contentW * 0.20];

    const persRows = persCats.map(([kTot, kEtp, label]) => ({
        cells: [
            label,
            ...persByAnnee.map(p => {
                const tot = Number(p.r[kTot]) || 0;
                const etp = Number(p.r[kEtp]) || 0;
                return (!tot && !etp) ? '-' : `${tot} pers. (${etp.toFixed(2)} ETP)`;
            })
        ]
    }));

    persRows.push({
        bold: true,
        cells: [
            "TOTAL PERSONNEL (Physique / ETP)",
            ...persByAnnee.map(p => (!p.sumPers && !p.sumEtp) ? '-' : `${p.sumPers} pers. (${p.sumEtp.toFixed(2)} ETP)`)
        ]
    });

    persRows.push({
        highlight: true,
        cells: [
            "Taux d'encadrement global (Élèves / ETP)",
            ...persByAnnee.map((p, idx) => {
                const totEl = effDivByAnnee[idx].totEleves;
                return (p.sumEtp > 0 && totEl > 0) ? `${(totEl / p.sumEtp).toFixed(2)} élèves / ETP` : '-';
            })
        ]
    });

    drawTable(persHeaders, persRows, persWidths, y, ['left', 'right', 'right', 'right']);

    // =================================================================
    // PAGE 2 (VERSO) : INDICATEURS ÉCONOMIQUES (3 ANS : N-3 à N-1) & EMPRUNTS
    // =================================================================
    doc.addPage();
    drawHeaderWithMiniMap("Verso (Page 2/2)");
    let y2 = 43;

    y2 = drawSectionTitle(`5. Synthèse économique et financière sur 3 exercices (${anneesEco[0]} à ${anneesEco[2]})`, y2);

    const ecoMetrics = anneesEco.map(an => {
        const r = (ecos || []).find(x => String(x.ECO_EXERCICE || x.ECO_exercice || '').trim() === an) || {};
        const effRecAn = (effs || []).find(x => String(x.EFFECTIF_anneescolaire || x.ANNEESCOLAIRE || '').trim() === an) || {};
        const totEl = sumTotalEleves(effRecAn);

        const cc = Number(r.ECO_CC) || 0;
        const prod = Number(r.ECO_PROFONC) || 0;
        const caf = Number(r.ECO_CAF) || 0;
        const annemp = Number(r.ECO_ANNEMP) || 0;
        const msal = Number(r.ECO_MSAL) || 0;
        const fdr = Number(r.ECO_FDR) || 0;
        const treso = Number(r.ECO_TRESO) || 0;
        const dette = Number(r.ECO_DETTE) || 0;
        const capEmpDu = Number(r.ECO_CAPEMPDU) || dette;
        const invImm = Number(r.ECO_INVIMM) || 0;
        const invMob = Number(r.ECO_INVMOB) || 0;
        const fact = Number(r.ECO_FACTFAM) || 0;
        const imp = Number(r.ECO_IMPFAM) || 0;
        const repas = Number(r.ECO_NBREPAS) || 0;

        return {
            cc, prod,
            resCourant: prod - cc,
            caf,
            pctCaf: prod ? (caf / prod) * 100 : null,
            annemp,
            mna: caf - annemp,
            msal,
            pctMsal: prod ? (msal / prod) * 100 : null,
            fdr,
            fdrJours: cc ? (fdr / cc) * 365 : null,
            treso,
            capEmpDu,
            capRemb: caf > 0 ? capEmpDu / caf : null,
            invTot: invImm + invMob,
            fact,
            factParEleve: totEl > 0 && fact > 0 ? fact / totEl : null,
            imp,
            pctImp: fact > 0 ? (imp / fact) * 100 : null,
            repas
        };
    });

    // Formatage des milliers avec un espace classique (évite l'affichage "/" de l'espace insécable étroit en Helvetica jsPDF)
    const fmtSpacedInt = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const fmtEur = v => (v === null || v === undefined || isNaN(v)) ? '-' : fmtSpacedInt(v) + ' €';
    const fmtPct = v => (v === null || v === undefined || isNaN(v)) ? '-' : v.toFixed(1) + ' %';
    const fmtJrs = v => (v === null || v === undefined || isNaN(v)) ? '-' : fmtSpacedInt(v) + ' jours';
    const fmtAns = v => (v === null || v === undefined || isNaN(v)) ? '-' : v.toFixed(1) + ' an(s)';
    const fmtInt = v => (!v || isNaN(v)) ? '-' : fmtSpacedInt(v);

    const ecoRowsDef = [
        { label: "Produits de fonctionnement courant", key: "prod", fmt: fmtEur, bold: true },
        { label: "Charges de fonctionnement courant", key: "cc", fmt: fmtEur, bold: true },
        { label: "Solde d'exploitation courante (Produits - Charges)", key: "resCourant", fmt: fmtEur, highlight: true },
        { label: "Capacité d'Autofinancement (CAF)", key: "caf", fmt: fmtEur, bold: true },
        { label: "Ratio CAF / Produits courants", key: "pctCaf", fmt: fmtPct },
        { label: "Annuité des emprunts (Capital remboursé)", key: "annemp", fmt: fmtEur },
        { label: "Marge Nette d'Autofinancement (CAF - Annuité emprunt)", key: "mna", fmt: fmtEur, highlight: true },
        { label: "Masse salariale globale", key: "msal", fmt: fmtEur, bold: true },
        { label: "Poids de la masse salariale / Produits courants", key: "pctMsal", fmt: fmtPct },
        { label: "Fonds de Roulement (FDR)", key: "fdr", fmt: fmtEur, bold: true },
        { label: "Fonds de roulement en jours de charges courantes", key: "fdrJours", fmt: fmtJrs },
        { label: "Trésorerie en fin d'exercice", key: "treso", fmt: fmtEur },
        { label: "Capital d'emprunt restant dû en fin d'exercice", key: "capEmpDu", fmt: fmtEur },
        { label: "Capacité de remboursement (Dette / CAF)", key: "capRemb", fmt: fmtAns },
        { label: "Investissements totaux (Immobilier + Mobilier)", key: "invTot", fmt: fmtEur },
        { label: "Facturation totale aux familles", key: "fact", fmt: fmtEur, bold: true },
        { label: "Contribution moyenne facturée par élève", key: "factParEleve", fmt: fmtEur },
        { label: "Total des impayés familles", key: "imp", fmt: fmtEur },
        { label: "Taux d'impayés familles (%)", key: "pctImp", fmt: fmtPct },
        { label: "Nombre de repas servis aux élèves", key: "repas", fmt: fmtInt }
    ];

    const ecoHeaders = ["Indicateurs économiques & financiers", anneesEco[0], anneesEco[1], anneesEco[2]];
    const ecoWidths = [contentW * 0.49, contentW * 0.17, contentW * 0.17, contentW * 0.17];
    const ecoRows = ecoRowsDef.map(def => ({
        bold: def.bold,
        highlight: def.highlight,
        cells: [
            def.label,
            def.fmt(ecoMetrics[0][def.key]),
            def.fmt(ecoMetrics[1][def.key]),
            def.fmt(ecoMetrics[2][def.key])
        ]
    }));

    y2 = drawTable(ecoHeaders, ecoRows, ecoWidths, y2, ['left', 'right', 'right', 'right']);

    y2 = drawSectionTitle("6. État des emprunts en cours de l'établissement", y2);
    const empHeaders = ["Date début", "Motif / Nature de l'emprunt", "Durée", "Taux", "Montant initial"];
    const empWidths = [contentW * 0.15, contentW * 0.45, contentW * 0.12, contentW * 0.10, contentW * 0.18];

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activeEmprunts = (emprunts || []).filter(emp => {
        if (emp.T_EMPRUNT_DATEFIN) {
            const dFin = new Date(emp.T_EMPRUNT_DATEFIN);
            if (!isNaN(dFin.getTime())) {
                return dFin >= today;
            }
        }
        const dDebut = new Date(emp.T_EMPRUNT_DATE || emp.DATE);
        const dureeMois = Number(emp.T_EMPRUNT_DUREEMOIS || emp.DUREEMOIS) || 0;
        if (!isNaN(dDebut.getTime()) && dureeMois > 0) {
            const dFinCalc = new Date(dDebut);
            dFinCalc.setMonth(dFinCalc.getMonth() + dureeMois);
            return dFinCalc >= today;
        }
        return true;
    }).slice(0, 8);

    const empRows = activeEmprunts.length
        ? activeEmprunts.map(emp => {
            const rawD = emp.T_EMPRUNT_DATE ? String(emp.T_EMPRUNT_DATE).slice(0, 10) : '';
            const dFmt = /^\d{4}-\d{2}-\d{2}$/.test(rawD) ? rawD.split('-').reverse().join('/') : (rawD || '-');
            const duree = emp.T_EMPRUNT_DUREEMOIS ? `${emp.T_EMPRUNT_DUREEMOIS} mois` : '-';
            const taux = emp.T_EMPRUNT_TAUX !== null && emp.T_EMPRUNT_TAUX !== undefined ? `${Number(emp.T_EMPRUNT_TAUX).toFixed(2)} %` : '-';
            const cap = emp.T_EMPRUNT_CAPEMP ? fmtEur(Number(emp.T_EMPRUNT_CAPEMP)) : '-';
            return [dFmt, emp.T_EMPRUNT_MOTIF || 'Emprunt', duree, taux, cap];
        })
        : [["-", "Aucun emprunt en cours pour cet établissement", "-", "-", "-"]];

    y2 = drawTable(empHeaders, empRows, empWidths, y2, ['center', 'left', 'right', 'right', 'right']);

    if (y2 < pageH - 36) {
        y2 = drawSectionTitle("7. Observations & points de vigilance du service de tutelle", y2);
        const noteH = Math.max(18, pageH - y2 - 14);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(margin, y2, contentW, noteH, 1.5, 1.5, 'D');
        for (let lineY = y2 + 6.5; lineY < y2 + noteH - 2; lineY += 6.5) {
            doc.setDrawColor(241, 245, 249);
            doc.line(margin + 3, lineY, margin + contentW - 3, lineY);
        }
    }

    const safeVille = (etab.ETAB_ville || 'etablissement').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `Fiche_Synthese_${safeVille}_${anneeN}.pdf`;
    return { doc, fileName, etab };
}

async function generateFicheRecapEtablissementPDF() {
    if (!window.jspdf?.jsPDF) {
        return alert("La bibliothèque PDF est en cours de chargement, veuillez réessayer.");
    }

    const etabId = $('select-fiche-recap-etab')?.value;
    const anneeN = $('select-fiche-recap-annee')?.value;
    if (!etabId || !anneeN) {
        return alert("Veuillez sélectionner un établissement et une année scolaire de référence.");
    }

    const btn = $('btn-generate-fiche-recap');
    const origText = btn ? btn.innerText : '';
    if (btn) {
        btn.disabled = true;
        btn.innerText = "⏳ Génération de la fiche PDF...";
    }

    try {
        const { doc, fileName } = await buildFicheRecapDoc(etabId, anneeN);
        doc.save(fileName);
    } catch (err) {
        alert(err.message || "Erreur lors de la génération du PDF.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = origText;
        }
    }
}

async function getDestinatairesFicheRecap(etabId) {
    const [{ data: etab }, { data: ups }] = await Promise.all([
        supabaseClient.from('T_ETABLISSEMENT').select('ETAB_id, ETAB_nom, ETAB_ville, ETAB_OGEC').eq('ETAB_id', etabId).maybeSingle(),
        supabaseClient.from('T_UNITE_PEDAGOGIQUE').select('UP_NOM, UP_chefetablissement').eq('UP_etablissement', etabId)
    ]);

    if (!etab) return { etab: null, destinataires: [] };

    const rolesByPersonId = {};
    (ups || []).forEach(u => {
        const pid = String(u.UP_chefetablissement || '').trim();
        if (pid) {
            rolesByPersonId[pid] = rolesByPersonId[pid]
                ? `${rolesByPersonId[pid]} / CE ${u.UP_NOM}`
                : `Chef d'établissement (${u.UP_NOM})`;
        }
    });

    if (etab.ETAB_OGEC) {
        const { data: ogec } = await supabaseClient
            .from('T_OGEC')
            .select('OGEC_nom, "OGEC_président"')
            .eq('OGEC_id', etab.ETAB_OGEC)
            .maybeSingle();
        const pdtId = String(ogec?.['OGEC_président'] || '').trim();
        if (pdtId) {
            rolesByPersonId[pdtId] = rolesByPersonId[pdtId]
                ? `${rolesByPersonId[pdtId]} & Président OGEC`
                : `Président OGEC (${ogec.OGEC_nom || ''})`;
        }
    }

    const ids = Object.keys(rolesByPersonId);
    if (!ids.length) return { etab, destinataires: [] };

    const { data: persons } = await supabaseClient
        .from('T_PERSONNES')
        .select('PERS_id, PERS_Civilite, PERS_NOM, PERS_Prenom, PERS_courriel1')
        .in('PERS_id', ids);

    const destinataires = (persons || []).map(p => ({
        id: p.PERS_id,
        nom: `${p.PERS_Civilite || ''} ${p.PERS_Prenom || ''} ${p.PERS_NOM || ''}`.trim(),
        role: rolesByPersonId[String(p.PERS_id).trim()],
        email: (p.PERS_courriel1 || '').trim()
    }));

    return { etab, destinataires };
}

async function envoyerFicheRecapParMail() {
    if (!window.jspdf?.jsPDF) {
        return alert("La bibliothèque PDF est en cours de chargement, veuillez réessayer.");
    }

    const etabId = $('select-fiche-recap-etab')?.value;
    const anneeN = $('select-fiche-recap-annee')?.value;
    if (!etabId || !anneeN) {
        return alert("Veuillez sélectionner un établissement et une année scolaire de référence.");
    }

    const btn = $('btn-mail-fiche-recap');
    const origText = btn ? btn.innerText : '';
    if (btn) {
        btn.disabled = true;
        btn.innerText = "⏳ Recherche des destinataires...";
    }

    try {
        const { etab, destinataires } = await getDestinatairesFicheRecap(etabId);
        if (!etab) {
            return alert("Établissement introuvable.");
        }

        const valides = destinataires.filter(d => d.email && d.email.includes('@'));
        const sansMail = destinataires.filter(d => !d.email || !d.email.includes('@'));

        if (!valides.length) {
            return alert(
                "Aucune adresse e-mail valide trouvée pour le(s) chef(s) d'établissement ou le président OGEC.\n" +
                (sansMail.length
                    ? "Personnes identifiées sans courriel : " + sansMail.map(s => `${s.nom} (${s.role})`).join(', ')
                    : "Aucun chef d'établissement ni président OGEC n'est rattaché à cet établissement.")
            );
        }

        const resumeDest = valides.map(d => `• ${d.nom} [${d.role}] : ${d.email}`).join('\n');
        const alerteSansMail = sansMail.length
            ? `\n\n⚠️ Sans adresse mail renseignée :\n` + sansMail.map(s => `• ${s.nom} [${s.role}]`).join('\n')
            : '';

        if (!confirm(`Confirmez-vous l'envoi par e-mail de la fiche récapitulative aux destinataires suivants ?\n\n${resumeDest}${alerteSansMail}`)) {
            return;
        }

        if (btn) btn.innerText = "⏳ Génération & envoi du PDF...";

        const { doc, fileName } = await buildFicheRecapDoc(etabId, anneeN);
        const pdfBase64 = doc.output('datauristring').split(',')[1];

        const sujetMail = `Fiche de synthèse établissement — ${etab.ETAB_nom} (${etab.ETAB_ville}) — ${anneeN}`;
        const texteMail = `Bonjour,\n\nVeuillez trouver ci-joint la fiche récapitulative de synthèse de l'établissement ${etab.ETAB_nom} (${etab.ETAB_ville}) pour l'année scolaire de référence ${anneeN}.\n\nBien cordialement,\nLe Service de Tutelle`;
        const htmlMail = `
            <p>Bonjour,</p>
            <p>Veuillez trouver ci-joint la fiche récapitulative de synthèse de l'établissement <strong>${escapeHTML(etab.ETAB_nom)} (${escapeHTML(etab.ETAB_ville)})</strong> pour l'année scolaire de référence <strong>${escapeHTML(anneeN)}</strong>.</p>
            <p>Bien cordialement,<br><strong>Le Service de Tutelle</strong></p>
        `;

        const { data, error } = await supabaseClient.functions.invoke('send-emails', {
            body: {
                destinataires: valides.map(d => d.email),
                sujet: sujetMail,
                html: htmlMail,
                texte: texteMail,
                piecesJointes: [
                    {
                        filename: fileName,
                        content: pdfBase64
                    }
                ]
            }
        });

        if (error) {
            let detail = error.message;
            if (error.context && typeof error.context.json === 'function') {
                const errBody = await error.context.json().catch(() => null);
                if (errBody) detail = errBody.details ? JSON.stringify(errBody.details) : (errBody.error || JSON.stringify(errBody));
            }
            throw new Error(detail);
        }

        if (data?.error) {
            throw new Error(data.details ? JSON.stringify(data.details) : data.error);
        }

        alert(`✅ Fiche récapitulative envoyée avec succès à :\n${valides.map(d => `${d.nom} (${d.email})`).join('\n')}`);
    } catch (err) {
        alert("Erreur lors de l'envoi par mail : " + err.message);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = origText;
        }
    }
}

// Initialisation automatique de la liste des établissements pour la fiche récapitulative
document.addEventListener('DOMContentLoaded', () => {
    if (typeof supabaseClient !== 'undefined') {
        populateFicheRecapEtabSelect();
    }
});