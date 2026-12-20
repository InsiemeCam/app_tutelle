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
