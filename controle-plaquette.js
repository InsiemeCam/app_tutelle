// =========================================================================
// 8. CONTRÔLE DE COHÉRENCE : PLAQUETTE COMPTABLE PDF vs DONNÉES SAISIES (T_ECO)
// =========================================================================

// Correspondance entre les champs T_ECO et les libellés affichés
const CHAMPS_CONTROLE_PLAQUETTE = [
    { col: 'ECO_PROFONC', label: 'Produits courants de l’exercice' },
    { col: 'ECO_CC', label: 'Charges courantes de l’exercice' },
    { col: 'ECO_CAF', label: 'Capacité d’autofinancement (CAF)' },
    { col: 'ECO_MSAL', label: 'Total de la masse salariale' },
    { col: 'ECO_ANNEMP', label: 'Capital d’emprunt remboursé' },
    { col: 'ECO_DETTE', label: 'Dette moyen / long terme' },
    { col: 'ECO_CAPEMPDU', label: 'Capital d’emprunt restant dû' },
    { col: 'ECO_FDR', label: 'Fonds de roulement (FDR)' },
    { col: 'ECO_TRESO', label: 'Trésorerie en fin d’exercice' },
    { col: 'ECO_PARTFAM', label: 'Participation des familles' },
    { col: 'ECO_FACTFAM', label: 'Facturation totale aux familles' },
    { col: 'ECO_IMPFAM', label: 'Total des impayés familles' }
];

// Injection du bloc d'upload PDF dans le formulaire d'édition économique
function injecterBlocControlePlaquette() {
    const formContainer = document.getElementById('container-edit-enq-fields');
    if (!formContainer || document.getElementById('bloc-controle-plaquette')) return;

    const div = document.createElement('div');
    div.id = 'bloc-controle-plaquette';
    div.className = 'col-span-full mt-4 pt-4 border-t border-slate-200';
    div.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-3 p-3 bg-indigo-50 border border-indigo-200 rounded-xl">
            <p class="text-sm font-semibold text-indigo-900">
                📄 Voulez-vous vérifier la cohérence des données avec la plaquette comptable ?
            </p>
            <button type="button" id="btn-toggle-controle-plaquette" onclick="togglePanneauControlePlaquette()" class="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded-lg shadow-sm">
                Ouvrir le contrôle PDF (IA)
            </button>
        </div>

        <div id="panneau-controle-plaquette" class="hidden mt-3 p-4 bg-slate-50 border border-slate-300 rounded-xl">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h4 class="text-sm font-bold text-slate-800">Analyse de la plaquette comptable (PDF)</h4>
                    <p class="text-xs text-slate-500">Déposez le PDF de l'exercice pour comparer automatiquement avec les valeurs affichées ci-dessus.</p>
                </div>
                <div class="flex items-center gap-2">
                    <input type="file" id="input-plaquette-pdf" accept="application/pdf" class="text-xs text-slate-700 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-red-900 file:text-white file:text-xs file:font-semibold hover:file:bg-red-800 cursor-pointer">
                    <button type="button" id="btn-lancer-controle-plaquette" onclick="lancerControlePlaquette()" class="px-3 py-1.5 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg shadow-sm">
                        Vérifier la cohérence
                    </button>
                </div>
            </div>
            <div id="resultat-controle-plaquette" class="mt-3"></div>
        </div>
    `;
    formContainer.appendChild(div);
}

function togglePanneauControlePlaquette() {
    const panneau = document.getElementById('panneau-controle-plaquette');
    const btn = document.getElementById('btn-toggle-controle-plaquette');
    if (!panneau || !btn) return;
    const isHidden = panneau.classList.contains('hidden');
    panneau.classList.toggle('hidden', !isHidden);
    btn.innerText = isHidden ? 'Masquer le contrôle PDF' : 'Ouvrir le contrôle PDF (IA)';
}

async function lancerControlePlaquette() {
    const fileInput = document.getElementById('input-plaquette-pdf');
    const resultDiv = document.getElementById('resultat-controle-plaquette');
    const btn = document.getElementById('btn-lancer-controle-plaquette');

    if (!fileInput?.files?.length) {
        return alert("Veuillez d'abord sélectionner une plaquette comptable au format PDF.");
    }

    const file = fileInput.files[0];
    const origText = btn.innerText;
    btn.disabled = true;
    btn.innerText = "⏳ Analyse du PDF...";
    resultDiv.innerHTML = `<p class="text-xs text-slate-500 italic">Extraction et comparaison des données en cours...</p>`;

    try {
        // 1. Lire les valeurs actuellement saisies dans le formulaire
        const valeursSaisies = {};
        document.querySelectorAll('.enq-dyn-field').forEach(inp => {
            if (inp.dataset.table === 'T_ECO' || !inp.dataset.table) {
                const v = inp.value !== '' ? parseFloat(inp.value) : null;
                valeursSaisies[inp.dataset.col] = isNaN(v) ? null : v;
            }
        });

        // 2. Conversion du PDF en base64 (réutilise votre utilitaire existant)
        const base64Obj = await fileToBase64(file);

        // 3. Appel de l'Edge Function Supabase d'extraction (à déployer côté backend)
        const { data, error } = await supabaseClient.functions.invoke('analyse-plaquette', {
            body: {
                filename: file.name,
                content: base64Obj.content,
                exercice: currentEditEnqueteCtx?.annee || ''
            }
        });

       if (error) {
            let detail = error.message;
            if (error.context && typeof error.context.json === 'function') {
                const errBody = await error.context.json().catch(() => null);
                if (errBody?.error) detail = errBody.error;
            }
            throw new Error(detail);
        }
        const valeursPdf = data?.indicateurs || {};

        // 4. Construction du tableau de contrôle de cohérence
        const fmt = n => (n === null || n === undefined || isNaN(n))
            ? '-'
            : Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €';

        const rowsHtml = CHAMPS_CONTROLE_PLAQUETTE.map(({ col, label }) => {
            const saisi = valeursSaisies[col];
            const pdf = (valeursPdf[col] !== undefined && valeursPdf[col] !== null) ? Number(valeursPdf[col]) : null;
            const ecart = (saisi !== null && pdf !== null) ? saisi - pdf : null;
            const absEcart = ecart !== null ? Math.abs(ecart) : null;

            let badge = `<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">Non trouvé</span>`;
            if (ecart !== null) {
                if (absEcart <= 10) {
                    badge = `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-bold">OK</span>`;
                } else if (absEcart <= 500) {
                    badge = `<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-bold">Écart faible</span>`;
                } else {
                    badge = `<span class="px-2 py-0.5 rounded bg-red-100 text-red-800 text-[11px] font-bold">Anomalie</span>`;
                }
            }

            const btnCorriger = (pdf !== null && absEcart > 10)
                ? `<button type="button" onclick="appliquerValeurPlaquette('${col}', ${pdf})" class="text-[11px] text-blue-700 hover:underline font-semibold">Appliquer</button>`
                : '';

            return `
                <tr class="border-t border-slate-200 text-xs">
                    <td class="py-1.5 pr-2 font-medium text-slate-700">${escapeHTML(label)}</td>
                    <td class="py-1.5 px-2 text-right font-mono">${fmt(saisi)}</td>
                    <td class="py-1.5 px-2 text-right font-mono">${fmt(pdf)}</td>
                    <td class="py-1.5 px-2 text-right font-mono ${absEcart > 10 ? 'text-red-700 font-bold' : 'text-slate-500'}">${ecart !== null ? fmt(ecart) : '-'}</td>
                    <td class="py-1.5 px-2 text-center">${badge}</td>
                    <td class="py-1.5 pl-2 text-right">${btnCorriger}</td>
                </tr>
            `;
        }).join('');

        resultDiv.innerHTML = `
            <div class="overflow-x-auto bg-white border border-slate-200 rounded-lg p-2">
                <table class="w-full">
                    <thead>
                        <tr class="text-[11px] uppercase text-slate-500 text-left">
                            <th class="pb-1.5">Indicateur</th>
                            <th class="pb-1.5 text-right">Saisi (T_ECO)</th>
                            <th class="pb-1.5 text-right">Plaquette PDF</th>
                            <th class="pb-1.5 text-right">Écart</th>
                            <th class="pb-1.5 text-center">Statut</th>
                            <th class="pb-1.5 text-right">Action</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        `;
    } catch (err) {
        resultDiv.innerHTML = `<p class="text-xs text-red-700 font-semibold">Erreur lors du contrôle : ${escapeHTML(err.message)}</p>`;
    } finally {
        btn.disabled = false;
        btn.innerText = origText;
    }
}

function appliquerValeurPlaquette(col, val) {
    const inp = document.querySelector(`.enq-dyn-field[data-col="${col}"]`);
    if (inp) {
        inp.value = val;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
}