const LOCATIONS_STORAGE_KEY = 'maarif_locations_v1';
const QUIZZES_STORAGE_KEY = 'maarif_quizzes_v1';

const SUBJECT_ORDER = [
  'Din Kültürü ve Ahlak Bilgisi',
  'Türkçe',
  'Sosyal Bilgiler',
  'Matematik',
  'Fen Bilimleri'
];

const CITY_DISTRICTS = {
  'Tekirdağ': [
    'Süleymanpaşa', 'Çorlu', 'Çerkezköy', 'Kapaklı', 'Saray',
    'Muratlı', 'Marmaraereğlisi', 'Malkara', 'Şarköy', 'Hayrabolu', 'Ergene'
  ],
  'Ankara': [
    'Altındağ', 'Çankaya', 'Çubuk', 'Etimesgut', 'Gölbaşı',
    'Keçiören', 'Kızılcahamam', 'Mamak', 'Nallıhan', 'Polatlı',
    'Pursaklar', 'Sincan', 'Yenimahalle'
  ]
};

let locationsData = [];
let quizzesData = [];
let mapInstances = {};
let toastTimer = null;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(text) {
  const el = document.getElementById('toast-msg');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.style.display = 'none';
  }, 3200);
}

function showError(text) {
  const el = document.getElementById('admin-error-banner');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
}

function readFromLocalStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function fetchJsonWithCacheBust(path) {
  const res = await fetch(`${path}?v=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`${path} yüklenemedi (HTTP ${res.status})`);
  }
  return res.json();
}

async function loadData() {
  let locs = readFromLocalStorage(LOCATIONS_STORAGE_KEY);
  let quizzes = readFromLocalStorage(QUIZZES_STORAGE_KEY);

  if (!locs) {
    locs = await fetchJsonWithCacheBust('./data/locations.json');
  }
  if (!quizzes) {
    quizzes = await fetchJsonWithCacheBust('./data/quizzes.json');
  }

  locationsData = locs;
  quizzesData = quizzes;
}

function saveData(msg = 'Değişiklikler yerel depolamaya kaydedildi.') {
  localStorage.setItem(LOCATIONS_STORAGE_KEY, JSON.stringify(locationsData));
  localStorage.setItem(QUIZZES_STORAGE_KEY, JSON.stringify(quizzesData));
  updateStatsStrip();
  showToast(msg);
}

function getAllSubjects() {
  const present = new Set(quizzesData.map(q => q.subject));
  const ordered = SUBJECT_ORDER.filter(s => present.has(s));
  const extras = [...present].filter(s => !SUBJECT_ORDER.includes(s)).sort((a, b) => a.localeCompare(b, 'tr'));
  return [...ordered, ...extras];
}

function populateNewLocationDistricts() {
  const cityEl = document.getElementById('new-city');
  const districtEl = document.getElementById('new-district');
  if (!cityEl || !districtEl) return;
  const city = cityEl.value;
  const list = CITY_DISTRICTS[city] || [];
  districtEl.innerHTML = '';
  list.forEach(d => districtEl.add(new Option(d, d)));
}

function populateFilters(changedCity = false) {
  const citySel = document.getElementById('filter-city');
  const districtSel = document.getElementById('filter-district');
  const subjectSel = document.getElementById('filter-subject');
  const prevCity = citySel.value || 'ALL';
  const prevDistrict = changedCity ? 'ALL' : (districtSel.value || 'ALL');
  const prevSubject = subjectSel.value || 'ALL';

  const cities = [...new Set(locationsData.map(l => l.city))].sort((a, b) => a.localeCompare(b, 'tr'));
  citySel.innerHTML = '<option value="ALL">Tüm İller</option>';
  cities.forEach(c => citySel.add(new Option(c, c)));
  citySel.value = cities.includes(prevCity) ? prevCity : 'ALL';

  const activeCity = citySel.value;
  const cityLocations = activeCity === 'ALL'
    ? locationsData
    : locationsData.filter(l => l.city === activeCity);
  const districts = [...new Set(cityLocations.map(l => l.district))].sort((a, b) => a.localeCompare(b, 'tr'));
  districtSel.innerHTML = '<option value="ALL">Tüm İlçeler</option>';
  districts.forEach(d => districtSel.add(new Option(d, d)));
  districtSel.value = districts.includes(prevDistrict) ? prevDistrict : 'ALL';

  const subjects = getAllSubjects();
  subjectSel.innerHTML = '<option value="ALL">Tüm Dersler (Ders Bazlı Gruplu)</option>';
  subjects.forEach(s => subjectSel.add(new Option(s, s)));
  subjectSel.value = subjects.includes(prevSubject) ? prevSubject : 'ALL';
}

function updateStatsStrip() {
  const totalLocs = locationsData.length;
  const pubLocs = locationsData.filter(l => l.published !== false).length;
  const hiddenLocs = totalLocs - pubLocs;
  const totalQuizzes = quizzesData.length;

  document.getElementById('stats-strip').innerHTML = `
    <div>
      📍 Toplam Nokta: <strong>${totalLocs}</strong> &nbsp;|&nbsp;
      🟢 Yayında: <strong>${pubLocs}</strong> &nbsp;|&nbsp;
      🔴 Gizli / Taslak: <strong>${hiddenLocs}</strong> &nbsp;|&nbsp;
      🏆 Toplam Rozet Görevi: <strong>${totalQuizzes}</strong>
    </div>
    <div class="tip-text">İpucu: Mini haritadaki kırmızı pini sürükleyerek koordinatı anında güncelleyebilirsiniz.</div>
  `;

  const printDate = document.getElementById('print-date-meta');
  if (printDate) {
    printDate.textContent = `Yayındaki Nokta: ${pubLocs} • Toplam Görev: ${totalQuizzes} • Yazdırma Tarihi: ${new Date().toLocaleDateString('tr-TR')}`;
  }
}

function createMiniMap(mapId, locIndex, lat, lng) {
  const m = L.map(mapId, {
    zoomControl: true,
    attributionControl: false
  }).setView([lat, lng], 15);

  const baseTiles = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 16 }
  ).addTo(m);

  const refTiles = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 16 }
  ).addTo(m);

  let fallbackUsed = false;
  baseTiles.on('tileerror', () => {
    if (fallbackUsed) return;
    fallbackUsed = true;
    if (m.hasLayer(baseTiles)) m.removeLayer(baseTiles);
    if (m.hasLayer(refTiles)) m.removeLayer(refTiles);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(m);
  });

  const pinIcon = L.divIcon({
    className: '',
    html: '<div style="width:18px;height:18px;background:#dc2626;border:2.5px solid #ffffff;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,0.4);cursor:grab;"></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  });

  const marker = L.marker([lat, lng], { icon: pinIcon, draggable: true }).addTo(m);
  marker.on('dragend', (e) => {
    const pos = e.target.getLatLng();
    const newLat = Number(pos.lat.toFixed(5));
    const newLng = Number(pos.lng.toFixed(5));
    locationsData[locIndex].latitude = newLat;
    locationsData[locIndex].longitude = newLng;
    saveData(`${locationsData[locIndex].name} konumu güncellendi (${newLat}, ${newLng}).`);
    rerenderPreservingScroll();
  });

  mapInstances[mapId] = m;
}

function rerenderPreservingScroll() {
  const scrollY = window.scrollY;
  renderBoard();
  window.scrollTo({ top: scrollY, behavior: 'instant' });
}

function renderBoard() {
  Object.values(mapInstances).forEach(m => {
    try { m.remove(); } catch {}
  });
  mapInstances = {};

  const selCity = document.getElementById('filter-city').value;
  const selDistrict = document.getElementById('filter-district').value;
  const selSubject = document.getElementById('filter-subject').value;
  const selStatus = document.getElementById('filter-status').value;
  const query = document.getElementById('filter-search').value.trim().toLocaleLowerCase('tr');

  const locIndexById = {};
  locationsData.forEach((loc, idx) => {
    locIndexById[loc.id] = idx;
  });

  const targetSubjects = selSubject === 'ALL' ? getAllSubjects() : [selSubject];
  const root = document.getElementById('report-root');
  root.innerHTML = '';

  const mapQueue = [];

  targetSubjects.forEach((subject, sIdx) => {
    const matchedItems = [];

    quizzesData.forEach((quiz, quizIdx) => {
      if (quiz.subject !== subject) return;
      const locIdx = locIndexById[quiz.locationId];
      if (locIdx === undefined) return;
      const loc = locationsData[locIdx];

      const isPub = loc.published !== false;
      if (selCity !== 'ALL' && loc.city !== selCity) return;
      if (selDistrict !== 'ALL' && loc.district !== selDistrict) return;
      if (selStatus === 'PUBLISHED' && !isPub) return;
      if (selStatus === 'UNPUBLISHED' && isPub) return;

      if (query) {
        const haystack = [
          loc.name,
          loc.city,
          loc.district,
          loc.address,
          loc.description,
          quiz.outcomeCode,
          quiz.outcomeText,
          quiz.unitOrTheme,
          quiz.relation,
          quiz.badgeName,
          quiz.question,
          ...(quiz.options || [])
        ].join(' ').toLocaleLowerCase('tr');
        if (!haystack.includes(query)) return;
      }

      matchedItems.push({ loc, locIdx, quiz, quizIdx });
    });

    if (matchedItems.length === 0) return;

    const section = document.createElement('section');
    section.className = 'subject-section';

    let cardsHtml = '';
    matchedItems.forEach(({ loc, locIdx, quiz, quizIdx }, displayIdx) => {
      const isPub = loc.published !== false;
      const mapId = `mini-map-${sIdx}-${displayIdx}`;
      const formId = `edit-form-${sIdx}-${displayIdx}`;
      const opts = Array.isArray(quiz.options) ? quiz.options : ['', '', '', ''];
      const correctIdx = Number(quiz.correctIndex) || 0;

      mapQueue.push({ mapId, locIdx, lat: Number(loc.latitude), lng: Number(loc.longitude) });

      const optionsPreviewHtml = opts.map((opt, oIdx) => {
        const letter = ['A', 'B', 'C', 'D'][oIdx] || String(oIdx + 1);
        const cls = oIdx === correctIdx ? 'correct-opt' : '';
        const mark = oIdx === correctIdx ? ' ✓' : '';
        return `<li class="${cls}">${letter}) ${escapeHtml(opt)}${mark}</li>`;
      }).join('');

      cardsHtml += `
        <article class="location-card ${isPub ? '' : 'unpublished'}">
          <div>
            <div class="card-top-bar">
              <div class="loc-title-group">
                <h3 class="loc-name">${displayIdx + 1}. ${escapeHtml(loc.name)}</h3>
                <span class="badge badge-city">${escapeHtml(loc.city)}</span>
                <span class="badge badge-district">${escapeHtml(loc.district)}</span>
                <span class="badge">${escapeHtml(quiz.outcomeCode)}</span>
                <span class="badge badge-unit">${escapeHtml(quiz.unitOrTheme)}</span>
              </div>
              <div class="publish-controls">
                <button type="button" class="status-pill ${isPub ? 'active' : 'draft'}" onclick="togglePublish(${locIdx})">
                  ${isPub ? '● Yayında' : '○ Gizli (Taslak)'}
                </button>
                <button type="button" class="edit-toggle-btn" onclick="toggleEditForm('${formId}')">✏️ Düzenle</button>
              </div>
            </div>

            <div class="curriculum-box">
              <div><span class="curriculum-tag">Ünite / Konu</span> <strong>${escapeHtml(quiz.unitOrTheme)}</strong></div>
              <div><span class="curriculum-tag">Öğrenme Çıktısı</span> <strong>${escapeHtml(quiz.outcomeCode)}</strong> — ${escapeHtml(quiz.outcomeText || '')}</div>
            </div>

            <div class="meta-grid">
              <strong>Adres:</strong> ${escapeHtml(loc.address)} &nbsp;|&nbsp;
              <strong>Ziyaret / Güvenlik:</strong> ${escapeHtml(loc.hours)}
            </div>

            <div class="relation-box">
              <strong>Saha Gözlem Bağlantısı:</strong> ${escapeHtml(quiz.relation)}
            </div>

            <div class="quiz-summary">
              <strong>Rozet (${escapeHtml(quiz.badgeName)}):</strong> ${escapeHtml(quiz.question)}
              <ol class="quiz-options-preview" style="list-style:none; padding-left:0;">
                ${optionsPreviewHtml}
              </ol>
            </div>

            <div class="edit-form" id="${formId}">
              <div class="form-grid">
                <div class="form-field">
                  <label>Mekan Adı</label>
                  <input type="text" id="inp-name-${formId}" value="${escapeHtml(loc.name)}">
                </div>
                <div class="form-field">
                  <label>Adres</label>
                  <input type="text" id="inp-addr-${formId}" value="${escapeHtml(loc.address)}">
                </div>
              </div>
              <div class="form-field">
                <label>Ziyaret Saatleri / İzin / Güvenlik Notu</label>
                <input type="text" id="inp-hours-${formId}" value="${escapeHtml(loc.hours)}">
              </div>
              <div class="form-field">
                <label>Mekan Açıklaması</label>
                <textarea id="inp-desc-${formId}">${escapeHtml(loc.description)}</textarea>
              </div>
              <div class="form-grid">
                <div class="form-field">
                  <label>Öğrenme Çıktısı Kodu</label>
                  <input type="text" id="inp-code-${formId}" value="${escapeHtml(quiz.outcomeCode)}">
                </div>
                <div class="form-field">
                  <label>Ünite / Tema</label>
                  <input type="text" id="inp-unit-${formId}" value="${escapeHtml(quiz.unitOrTheme)}">
                </div>
              </div>
              <div class="form-field">
                <label>Öğrenme Çıktısı Metni</label>
                <textarea id="inp-outtext-${formId}">${escapeHtml(quiz.outcomeText || '')}</textarea>
              </div>
              <div class="form-field">
                <label>${escapeHtml(subject)} — Saha Gözlem Bağlantısı</label>
                <textarea id="inp-rel-${formId}">${escapeHtml(quiz.relation)}</textarea>
              </div>
              <div class="form-grid">
                <div class="form-field">
                  <label>Rozet Adı</label>
                  <input type="text" id="inp-badge-${formId}" value="${escapeHtml(quiz.badgeName)}">
                </div>
                <div class="form-field">
                  <label>Doğru Şık</label>
                  <select id="inp-correct-${formId}">
                    <option value="0" ${correctIdx === 0 ? 'selected' : ''}>A Seçeneği</option>
                    <option value="1" ${correctIdx === 1 ? 'selected' : ''}>B Seçeneği</option>
                    <option value="2" ${correctIdx === 2 ? 'selected' : ''}>C Seçeneği</option>
                    <option value="3" ${correctIdx === 3 ? 'selected' : ''}>D Seçeneği</option>
                  </select>
                </div>
              </div>
              <div class="form-field">
                <label>Değerlendirme Sorusu</label>
                <textarea id="inp-q-${formId}">${escapeHtml(quiz.question)}</textarea>
              </div>
              <div class="form-grid">
                <div class="form-field">
                  <label>A Seçeneği</label>
                  <input type="text" id="inp-opt0-${formId}" value="${escapeHtml(opts[0])}">
                </div>
                <div class="form-field">
                  <label>B Seçeneği</label>
                  <input type="text" id="inp-opt1-${formId}" value="${escapeHtml(opts[1])}">
                </div>
                <div class="form-field">
                  <label>C Seçeneği</label>
                  <input type="text" id="inp-opt2-${formId}" value="${escapeHtml(opts[2])}">
                </div>
                <div class="form-field">
                  <label>D Seçeneği</label>
                  <input type="text" id="inp-opt3-${formId}" value="${escapeHtml(opts[3])}">
                </div>
              </div>
              <div class="form-actions">
                <button type="button" class="btn btn-secondary" onclick="toggleEditForm('${formId}')">Kapat</button>
                <button type="button" class="btn btn-success" onclick="applyCardEdit('${formId}', ${locIdx}, ${quizIdx})">Değişiklikleri Kaydet</button>
              </div>
            </div>
          </div>

          <div class="map-box-wrapper">
            <div id="${mapId}" class="mini-map"></div>
            <div class="coord-inputs">
              <input type="number" step="0.0001" value="${Number(loc.latitude).toFixed(5)}" onchange="updateCoordFromInput(${locIdx}, 'lat', this.value)" title="Enlem (Latitude)" aria-label="Enlem">
              <input type="number" step="0.0001" value="${Number(loc.longitude).toFixed(5)}" onchange="updateCoordFromInput(${locIdx}, 'lng', this.value)" title="Boylam (Longitude)" aria-label="Boylam">
            </div>
            <div class="drag-hint">Kırmızı pini sürükleyerek konumu düzeltin</div>
            <a class="gmaps-link" href="https://www.google.com/maps?q=${encodeURIComponent(loc.latitude)},${encodeURIComponent(loc.longitude)}" target="_blank" rel="noopener noreferrer">Google Haritalar'da Doğrula ↗</a>
          </div>
        </article>
      `;
    });

    section.innerHTML = `
      <div class="subject-header">
        <span>${escapeHtml(subject.toLocaleUpperCase('tr'))}</span>
        <span>${matchedItems.length} Görev Eşleştirmesi</span>
      </div>
      ${cardsHtml}
    `;
    root.appendChild(section);
  });

  if (root.innerHTML === '') {
    root.innerHTML = '<div class="empty-state">Seçilen filtrelere uygun kayıt bulunamadı.</div>';
  }

  mapQueue.forEach(({ mapId, locIdx, lat, lng }) => {
    createMiniMap(mapId, locIdx, lat, lng);
  });

  updateStatsStrip();
}

function togglePublish(locIdx) {
  const current = locationsData[locIdx].published !== false;
  locationsData[locIdx].published = !current;
  saveData(
    locationsData[locIdx].published
      ? `"${locationsData[locIdx].name}" yayına alındı.`
      : `"${locationsData[locIdx].name}" haritadan gizlendi (Taslak).`
  );
  rerenderPreservingScroll();
}

function toggleEditForm(formId) {
  const el = document.getElementById(formId);
  if (el) el.classList.toggle('open');
}

function applyCardEdit(formId, locIdx, quizIdx) {
  const loc = locationsData[locIdx];
  const quiz = quizzesData[quizIdx];

  loc.name = document.getElementById(`inp-name-${formId}`).value.trim() || loc.name;
  loc.address = document.getElementById(`inp-addr-${formId}`).value.trim() || loc.address;
  loc.hours = document.getElementById(`inp-hours-${formId}`).value.trim() || loc.hours;
  loc.description = document.getElementById(`inp-desc-${formId}`).value.trim() || loc.description;

  quiz.outcomeCode = document.getElementById(`inp-code-${formId}`).value.trim() || quiz.outcomeCode;
  quiz.unitOrTheme = document.getElementById(`inp-unit-${formId}`).value.trim() || quiz.unitOrTheme;
  quiz.outcomeText = document.getElementById(`inp-outtext-${formId}`).value.trim() || quiz.outcomeText;
  quiz.relation = document.getElementById(`inp-rel-${formId}`).value.trim() || quiz.relation;
  quiz.badgeName = document.getElementById(`inp-badge-${formId}`).value.trim() || quiz.badgeName;
  quiz.question = document.getElementById(`inp-q-${formId}`).value.trim() || quiz.question;
  quiz.options = [
    document.getElementById(`inp-opt0-${formId}`).value.trim() || quiz.options[0],
    document.getElementById(`inp-opt1-${formId}`).value.trim() || quiz.options[1],
    document.getElementById(`inp-opt2-${formId}`).value.trim() || quiz.options[2],
    document.getElementById(`inp-opt3-${formId}`).value.trim() || quiz.options[3]
  ];
  quiz.correctIndex = Number(document.getElementById(`inp-correct-${formId}`).value) || 0;

  saveData('İçerik, soru ve seçenek bilgileri güncellendi.');
  rerenderPreservingScroll();
}

function updateCoordFromInput(locIdx, axis, val) {
  const num = parseFloat(val);
  if (Number.isNaN(num)) return;
  if (axis === 'lat') locationsData[locIdx].latitude = Number(num.toFixed(5));
  if (axis === 'lng') locationsData[locIdx].longitude = Number(num.toFixed(5));
  saveData('Koordinat güncellendi.');
  rerenderPreservingScroll();
}

function openNewLocationModal() {
  populateNewLocationDistricts();
  document.getElementById('new-loc-modal').classList.add('open');
}

function closeNewLocationModal() {
  document.getElementById('new-loc-modal').classList.remove('open');
}

function slugifyId(text) {
  return String(text || '')
    .toLocaleLowerCase('tr')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function saveNewLocation() {
  const name = document.getElementById('new-name').value.trim();
  const city = document.getElementById('new-city').value;
  const district = document.getElementById('new-district').value;
  const lat = parseFloat(document.getElementById('new-lat').value);
  const lng = parseFloat(document.getElementById('new-lng').value);
  const address = document.getElementById('new-address').value.trim() || district;
  const hours = document.getElementById('new-hours').value.trim() || 'Ziyarete açık';
  const description = document.getElementById('new-description').value.trim();

  const subject = document.getElementById('new-subject').value;
  const outcomeCode = document.getElementById('new-outcome-code').value.trim() || 'SAHA.6.1';
  const unitOrTheme = document.getElementById('new-unit-theme').value.trim() || 'Saha Gözlemi';
  const outcomeText = document.getElementById('new-outcome-text').value.trim();
  const relation = document.getElementById('new-relation').value.trim();
  const badgeName = document.getElementById('new-badge').value.trim() || 'Kaşif Rozeti';
  const question = document.getElementById('new-question').value.trim();
  const opt0 = document.getElementById('new-opt0').value.trim();
  const opt1 = document.getElementById('new-opt1').value.trim();
  const opt2 = document.getElementById('new-opt2').value.trim();
  const opt3 = document.getElementById('new-opt3').value.trim();
  const correctIndex = Number(document.getElementById('new-correct').value) || 0;

  if (!name || Number.isNaN(lat) || Number.isNaN(lng)) {
    alert('Lütfen mekan adı ile geçerli enlem ve boylam değerleri giriniz.');
    return;
  }
  if (!relation || !question || !opt0 || !opt1 || !opt2 || !opt3) {
    alert('Lütfen saha gözlem bağlantısı, soru ve 4 seçeneğin tamamını doldurunuz.');
    return;
  }

  const stamp = Date.now();
  const locId = `${slugifyId(name) || 'lokasyon'}-${stamp}`;
  const quizId = `q-${stamp}`;

  locationsData.unshift({
    id: locId,
    published: true,
    city,
    district,
    name,
    address,
    hours,
    latitude: Number(lat.toFixed(5)),
    longitude: Number(lng.toFixed(5)),
    grades: [6],
    description: description || relation
  });

  quizzesData.unshift({
    id: quizId,
    locationId: locId,
    subject,
    outcomeCode,
    unitOrTheme,
    outcomeText,
    relation,
    badgeName,
    question,
    options: [opt0, opt1, opt2, opt3],
    correctIndex
  });

  saveData(`"${name}" noktası ve rozet görevi eklendi.`);
  closeNewLocationModal();
  document.getElementById('new-loc-form').reset();
  populateFilters();
  renderBoard();
}

function downloadJsonFile(filename, data) {
  const jsonText = JSON.stringify(data, null, 2) + '\n';
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`${filename} indirildi. GitHub deponuzdaki data/ klasörüne yükleyebilirsiniz.`);
}

function downloadLocationsJson() {
  downloadJsonFile('locations.json', locationsData);
}

function downloadQuizzesJson() {
  downloadJsonFile('quizzes.json', quizzesData);
}

async function resetToDefaults() {
  if (!confirm('Tüm yerel düzenlemeler silinecek ve orijinal locations.json / quizzes.json dosyalarına dönülecek. Onaylıyor musunuz?')) {
    return;
  }
  localStorage.removeItem(LOCATIONS_STORAGE_KEY);
  localStorage.removeItem(QUIZZES_STORAGE_KEY);
  try {
    await loadData();
    populateFilters();
    renderBoard();
    showToast('Orijinal JSON verilerine dönüldü.');
  } catch (err) {
    console.error(err);
    showError('Orijinal JSON dosyaları yüklenemedi. Yerel/web sunucu üzerinden eriştiğinizden emin olun.');
  }
}

function bindEvents() {
  document.getElementById('filter-city').addEventListener('change', () => {
    populateFilters(true);
    renderBoard();
  });
  document.getElementById('filter-district').addEventListener('change', renderBoard);
  document.getElementById('filter-subject').addEventListener('change', renderBoard);
  document.getElementById('filter-status').addEventListener('change', renderBoard);
  document.getElementById('filter-search').addEventListener('input', renderBoard);

  document.getElementById('new-city').addEventListener('change', populateNewLocationDistricts);

  document.getElementById('new-loc-modal').addEventListener('click', (e) => {
    if (e.target.id === 'new-loc-modal') closeNewLocationModal();
  });

  window.addEventListener('beforeprint', () => {
    Object.values(mapInstances).forEach(m => {
      try { m.invalidateSize(); } catch {}
    });
  });
}

async function bootstrap() {
  bindEvents();
  populateNewLocationDistricts();
  try {
    await loadData();
    populateFilters();
    renderBoard();
  } catch (err) {
    console.error(err);
    showError('Veri dosyaları yüklenemedi. Lütfen paneli yerel/web sunucu üzerinden açın ve data/locations.json ile data/quizzes.json dosyalarının mevcut olduğundan emin olun.');
  }
}

document.addEventListener('DOMContentLoaded', bootstrap);
