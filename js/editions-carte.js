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

            const ordered = [...items];
            let changed = true;
            let guard = 0;
            while (changed && guard < 200) {
                changed = false;
                guard++;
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
            doc.line(city.mx, city.my, leftBorderX, ly);
            doc.line(leftBorderX, ly, leftTextX + 1.2, ly);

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
            doc.line(city.mx, city.my, rightBorderX, ly);
            doc.line(rightBorderX, ly, rightTextX - 1.2, ly);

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
