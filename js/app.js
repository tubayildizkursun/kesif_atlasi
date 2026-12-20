const LOCATIONS_STORAGE_KEY = 'maarif_locations_v1';
const QUIZZES_STORAGE_KEY = 'maarif_quizzes_v1';

const SUBJECT_SVGS = {
  multi: `<svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`,
  fen: `<svg viewBox="0 0 24 24"><path d="M6 18h8"/><path d="M3 22h18"/><path d="M14 22a7 7 0 1 0 0-14h-1"/><path d="M9 14h2"/><path d="M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z"/><path d="M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3"/></svg>`,
  matematik: `<svg viewBox="0 0 24 24"><path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/></svg>`,
  sosyal: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>`,
  turkce: `<svg viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
  din: `<svg viewBox="0 0 24 24"><path d="M12 3c-4.5 3-7 6-7 10v8h14v-8c0-4-2.5-7-7-10Z"/><path d="M9 21v-5a3 3 0 0 1 6 0v5"/><path d="M12 1v2"/></svg>`,
  default: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/></svg>`
};

let locationsData = [];
let quizzesByLocation = {};
let locationById = {};
let quizById = {};
let markerInstances = {};
let map = null;
let markersLayer = null;
let currentLessonFilter = 'ALL';
let currentTopicFilter = 'ALL';
let activeSideLocId = null;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showError(msg) {
  const banner = document.getElementById('error-banner');
  if (!banner) return;
  banner.textContent = msg;
  banner.style.display = 'block';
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

async function loadAppData() {
  let rawLocations = readFromLocalStorage(LOCATIONS_STORAGE_KEY);
  let rawQuizzes = readFromLocalStorage(QUIZZES_STORAGE_KEY);

  if (!rawLocations) {
    rawLocations = await fetchJsonWithCacheBust('./data/locations.json');
  }
  if (!rawQuizzes) {
    rawQuizzes = await fetchJsonWithCacheBust('./data/quizzes.json');
  }

  locationsData = rawLocations.filter(loc => loc && loc.published === true);
  locationById = {};
  quizzesByLocation = {};
  quizById = {};

  locationsData.forEach(loc => {
    locationById[loc.id] = loc;
    quizzesByLocation[loc.id] = [];
  });

  rawQuizzes.forEach(quiz => {
    if (!quiz || !quiz.id) return;
    quizById[quiz.id] = quiz;
    if (quizzesByLocation[quiz.locationId]) {
      quizzesByLocation[quiz.locationId].push(quiz);
    }
  });
}

function getLocationTasks(locId) {
  return quizzesByLocation[locId] || [];
}

function getUniqueSubjects(loc) {
  return [...new Set(getLocationTasks(loc.id).map(q => q.subject))];
}

function isMultiDomain(loc) {
  return getUniqueSubjects(loc).length >= 2 || (Array.isArray(loc.grades) && loc.grades.length >= 2);
}

function getFilteredTasks(loc, selectedLesson = 'ALL', selectedTopic = 'ALL') {
  return getLocationTasks(loc.id).filter(t =>
    (selectedLesson === 'ALL' || t.subject === selectedLesson) &&
    (selectedTopic === 'ALL' || t.unitOrTheme === selectedTopic)
  );
}

function getIconSvgForLocation(loc, selectedLesson = 'ALL', selectedTopic = 'ALL') {
  const subjects = [...new Set(getFilteredTasks(loc, selectedLesson, selectedTopic).map(t => t.subject))];
  if (selectedLesson === 'ALL' && subjects.length >= 2) {
    return SUBJECT_SVGS.multi;
  }

  const target = (selectedLesson !== 'ALL' ? selectedLesson : (subjects[0] || '')).toLocaleLowerCase('tr');
  if (target.includes('fen')) return SUBJECT_SVGS.fen;
  if (target.includes('matematik')) return SUBJECT_SVGS.matematik;
  if (target.includes('sosyal')) return SUBJECT_SVGS.sosyal;
  if (target.includes('türkçe') || target.includes('turkce')) return SUBJECT_SVGS.turkce;
  if (target.includes('din')) return SUBJECT_SVGS.din;
  return SUBJECT_SVGS.default;
}

function getBadgeStorageKey(quizId) {
  return `maarif_badge_v1_${quizId}`;
}

function isBadgeEarned(quizId) {
  return localStorage.getItem(getBadgeStorageKey(quizId)) === 'earned';
}

function getLocationBadgeStatus(loc, selectedLesson = 'ALL', selectedTopic = 'ALL') {
  const relevant = getFilteredTasks(loc, selectedLesson, selectedTopic);

  if (relevant.length === 0) return 'none';

  let earnedCount = 0;
  relevant.forEach(task => {
    if (isBadgeEarned(task.id)) earnedCount++;
  });

  if (earnedCount === 0) return 'none';
  if (earnedCount === relevant.length) return 'earned';
  return 'partial';
}

function initMap() {
  map = L.map('map', { zoomControl: false }).setView([40.98, 27.52], 9);
  L.control.zoom({ position: 'bottomright' }).addTo(map);

  const baseTiles = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    {
      attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
      maxZoom: 16
    }
  ).addTo(map);

  const referenceTiles = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: 16
    }
  ).addTo(map);

  let fallbackActivated = false;
  baseTiles.on('tileerror', () => {
    if (fallbackActivated) return;
    fallbackActivated = true;
    if (map.hasLayer(baseTiles)) map.removeLayer(baseTiles);
    if (map.hasLayer(referenceTiles)) map.removeLayer(referenceTiles);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);
  });

  markersLayer = L.layerGroup().addTo(map);
}

function isMobileView() {
  return window.innerWidth <= 640;
}

function createCustomIcon(loc, selectedLesson = 'ALL') {
  const status = getLocationBadgeStatus(loc, selectedLesson, currentTopicFilter);
  const statusClass = status === 'earned' ? 'earned' : (status === 'partial' ? 'partial' : '');
  const svgHtml = getIconSvgForLocation(loc, selectedLesson, currentTopicFilter);
  const multiClass = svgHtml === SUBJECT_SVGS.multi ? 'multi-subject' : '';

  return L.divIcon({
    className: 'custom-pin-wrapper',
    html: `<div class="custom-pin ${statusClass} ${multiClass}"><div class="pin-icon-inner">${svgHtml}</div></div>`,
    iconSize: [42, 42],
    iconAnchor: [21, 42],
    popupAnchor: [0, -42]
  });
}

function populateCitySelects() {
  const cities = [...new Set(locationsData.map(loc => loc.city))].sort((a, b) => a.localeCompare(b, 'tr'));
  const initialSelect = document.getElementById('initial-city-select');
  const floatingSelect = document.getElementById('floating-city-select');

  initialSelect.innerHTML = '';
  floatingSelect.innerHTML = '';

  // Açılış ekranında seçim zorunludur: boş (placeholder) seçenekle başlar
  initialSelect.add(new Option('-- İl Seçiniz --', ''));

  cities.forEach(city => {
    const count = locationsData.filter(loc => loc.city === city).length;
    initialSelect.add(new Option(`${city} (${count})`, city));
    floatingSelect.add(new Option(city, city));
  });

  initialSelect.add(new Option(`Tüm İller (${locationsData.length})`, 'ALL'));
  floatingSelect.add(new Option('Tüm İller', 'ALL'));

  initialSelect.value = '';
  if (cities.includes('Tekirdağ')) {
    floatingSelect.value = 'Tekirdağ';
  }
}

function setSelectPlaceholder(selectEl, text) {
  selectEl.innerHTML = '';
  selectEl.add(new Option(text, ''));
  selectEl.value = '';
  selectEl.disabled = true;
}

function getInitialScope(upTo) {
  const city = document.getElementById('initial-city-select').value;
  const district = document.getElementById('initial-district-select').value;
  const grade = document.getElementById('initial-grade-select').value;
  let list = city === 'ALL' ? locationsData : locationsData.filter(l => l.city === city);
  if (upTo === 'city') return { city, list };
  if (district && district !== 'ALL') list = list.filter(l => l.district === district);
  if (upTo === 'district') return { city, district, list };
  if (grade && grade !== 'ALL') list = list.filter(l => (l.grades || []).map(String).includes(grade));
  return { city, district, grade, list };
}

function updateWelcomeExploreState() {
  const ids = ['city', 'district', 'grade', 'lesson'];
  const allFilled = ids.every(k => document.getElementById(`initial-${k}-select`).value !== '');
  document.getElementById('explore-btn').classList.toggle('is-incomplete', !allFilled);
  ids.forEach(k => {
    const el = document.getElementById(`initial-${k}-select`);
    if (el.value !== '') el.classList.remove('invalid');
  });
  if (allFilled) {
    document.getElementById('welcome-error').style.display = 'none';
  }
}

function syncInitialFilters(changedField = 'city') {
  const cityEl = document.getElementById('initial-city-select');
  const districtEl = document.getElementById('initial-district-select');
  const gradeEl = document.getElementById('initial-grade-select');
  const lessonEl = document.getElementById('initial-lesson-select');

  if (changedField === 'city') {
    if (cityEl.value === '') {
      setSelectPlaceholder(districtEl, '-- Önce İl Seçiniz --');
    } else {
      const { list } = getInitialScope('city');
      const districts = [...new Set(list.map(l => l.district))].sort((a, b) => a.localeCompare(b, 'tr'));
      districtEl.innerHTML = '';
      districtEl.add(new Option('-- İlçe Seçiniz --', ''));
      districtEl.add(new Option(`Tüm İlçeler (${list.length} Nokta)`, 'ALL'));
      districts.forEach(d => districtEl.add(new Option(d, d)));
      districtEl.value = '';
      districtEl.disabled = false;
    }
    setSelectPlaceholder(gradeEl, '-- Önce İlçe Seçiniz --');
    setSelectPlaceholder(lessonEl, '-- Önce Sınıf Seçiniz --');
  }

  if (changedField === 'district') {
    if (districtEl.value === '') {
      setSelectPlaceholder(gradeEl, '-- Önce İlçe Seçiniz --');
    } else {
      const { list } = getInitialScope('district');
      const gradeSet = new Set();
      list.forEach(l => (l.grades || []).forEach(g => gradeSet.add(String(g))));
      gradeEl.innerHTML = '';
      gradeEl.add(new Option('-- Sınıf Seçiniz --', ''));
      gradeEl.add(new Option('Tüm Sınıflar', 'ALL'));
      Array.from(gradeSet).sort((a, b) => Number(a) - Number(b))
        .forEach(g => gradeEl.add(new Option(`${g}. Sınıf`, g)));
      gradeEl.value = '';
      gradeEl.disabled = false;
    }
    setSelectPlaceholder(lessonEl, '-- Önce Sınıf Seçiniz --');
  }

  if (changedField === 'grade') {
    if (gradeEl.value === '') {
      setSelectPlaceholder(lessonEl, '-- Önce Sınıf Seçiniz --');
    } else {
      const { list } = getInitialScope('grade');
      const lessonSet = new Set();
      list.forEach(l => getLocationTasks(l.id).forEach(q => lessonSet.add(q.subject)));
      lessonEl.innerHTML = '';
      lessonEl.add(new Option('-- Ders Seçiniz --', ''));
      lessonEl.add(new Option('Tüm Dersler', 'ALL'));
      Array.from(lessonSet).sort((a, b) => a.localeCompare(b, 'tr'))
        .forEach(s => lessonEl.add(new Option(s, s)));
      lessonEl.value = '';
      lessonEl.disabled = false;
    }
  }

  updateWelcomeExploreState();
}

function syncDependentFilters(prefix, changedField = 'city') {
  if (prefix === 'initial') {
    syncInitialFilters(changedField);
    return;
  }
  const cityEl = document.getElementById(`${prefix}-city-select`);
  const districtEl = document.getElementById(`${prefix}-district-select`);
  const gradeEl = document.getElementById(`${prefix}-grade-select`);
  const lessonEl = document.getElementById(`${prefix}-lesson-select`);

  const selectedCity = cityEl.value || 'ALL';
  const prevDistrict = districtEl.value || 'ALL';
  const prevGrade = gradeEl.value || 'ALL';
  const prevLesson = lessonEl.value || 'ALL';

  const byCity = selectedCity === 'ALL'
    ? locationsData
    : locationsData.filter(loc => loc.city === selectedCity);

  if (changedField === 'city') {
    const districts = [...new Set(byCity.map(loc => loc.district))].sort((a, b) => a.localeCompare(b, 'tr'));
    districtEl.innerHTML = '';
    const allDistrictLabel = selectedCity === 'ALL'
      ? `Tüm İlçeler (${byCity.length})`
      : `Tüm ${selectedCity} (${byCity.length})`;
    districtEl.add(new Option(allDistrictLabel, 'ALL'));
    districts.forEach(d => districtEl.add(new Option(d, d)));

    if (prefix === 'initial' && selectedCity === 'Tekirdağ' && districts.includes('Süleymanpaşa') && !districtEl.dataset.initialized) {
      districtEl.value = 'Süleymanpaşa';
    } else {
      districtEl.value = districts.includes(prevDistrict) ? prevDistrict : 'ALL';
    }
    districtEl.dataset.initialized = '1';
  }

  const selectedDistrict = districtEl.value || 'ALL';
  const byCityAndDistrict = selectedDistrict === 'ALL'
    ? byCity
    : byCity.filter(loc => loc.district === selectedDistrict);

  if (changedField === 'city' || changedField === 'district') {
    const gradeSet = new Set();
    byCityAndDistrict.forEach(loc => {
      (loc.grades || []).forEach(g => gradeSet.add(String(g)));
    });

    gradeEl.innerHTML = '';
    gradeEl.add(new Option('Tüm Sınıflar', 'ALL'));
    Array.from(gradeSet)
      .sort((a, b) => Number(a) - Number(b))
      .forEach(g => gradeEl.add(new Option(`${g}. Sınıf`, g)));

    gradeEl.value = gradeSet.has(prevGrade) ? prevGrade : 'ALL';
  }

  const currentGrade = gradeEl.value || 'ALL';
  const byCityDistrictGrade = currentGrade === 'ALL'
    ? byCityAndDistrict
    : byCityAndDistrict.filter(loc => (loc.grades || []).map(String).includes(currentGrade));

  const lessonSet = new Set();
  byCityDistrictGrade.forEach(loc => {
    getLocationTasks(loc.id).forEach(q => lessonSet.add(q.subject));
  });

  lessonEl.innerHTML = '';
  lessonEl.add(new Option('Tüm Dersler', 'ALL'));
  Array.from(lessonSet)
    .sort((a, b) => a.localeCompare(b, 'tr'))
    .forEach(lesson => lessonEl.add(new Option(lesson, lesson)));

  lessonEl.value = lessonSet.has(prevLesson) ? prevLesson : 'ALL';
  syncFloatingTopics();
}

function syncFloatingTopics() {
  const topicEl = document.getElementById('floating-topic-select');
  const prevTopic = topicEl.value || 'ALL';
  const city = document.getElementById('floating-city-select').value || 'ALL';
  const district = document.getElementById('floating-district-select').value || 'ALL';
  const grade = document.getElementById('floating-grade-select').value || 'ALL';
  const lesson = document.getElementById('floating-lesson-select').value || 'ALL';

  const scope = locationsData.filter(loc =>
    (city === 'ALL' || loc.city === city) &&
    (district === 'ALL' || loc.district === district) &&
    (grade === 'ALL' || (loc.grades || []).map(String).includes(grade))
  );

  const bySubject = {};
  scope.forEach(loc => {
    getLocationTasks(loc.id).forEach(t => {
      if (lesson !== 'ALL' && t.subject !== lesson) return;
      (bySubject[t.subject] = bySubject[t.subject] || new Set()).add(t.unitOrTheme);
    });
  });

  topicEl.innerHTML = '';
  topicEl.add(new Option('Tüm Konular', 'ALL'));
  const allTopics = new Set();
  Object.keys(bySubject).sort((a, b) => a.localeCompare(b, 'tr')).forEach(subject => {
    const topics = [...bySubject[subject]].sort((a, b) => a.localeCompare(b, 'tr', { numeric: true }));
    topics.forEach(t => allTopics.add(t));
    if (lesson === 'ALL') {
      const group = document.createElement('optgroup');
      group.label = subject;
      topics.forEach(t => group.appendChild(new Option(t, t)));
      topicEl.appendChild(group);
    } else {
      topics.forEach(t => topicEl.add(new Option(t, t)));
    }
  });
  topicEl.value = allTopics.has(prevTopic) ? prevTopic : 'ALL';
}

function buildSingleTaskHtml(task, autoOpen = false) {
  const earned = isBadgeEarned(task.id);
  const safeId = escapeHtml(task.id);

  let actionHtml = '';
  if (earned) {
    actionHtml = `
      <div class="badge-earned-box">
        <div class="badge-earned-title"><span>🏆</span> <span>${escapeHtml(task.badgeName)} Kazanıldı</span></div>
        <button type="button" class="retry-btn" data-action="retry-quiz" data-quiz-id="${safeId}">↻ Soruyu Tekrar Çöz</button>
      </div>
    `;
  } else {
    const optionsHtml = (task.options || []).map((opt, idx) =>
      `<button type="button" class="opt-btn" data-action="answer-quiz" data-quiz-id="${safeId}" data-opt-index="${idx}">${escapeHtml(opt)}</button>`
    ).join('');

    actionHtml = `
      <button type="button" class="quiz-btn" id="btn-${safeId}" style="display:${autoOpen ? 'none' : 'flex'};" data-action="start-quiz" data-quiz-id="${safeId}">
        Rozet Görevini Başlat
      </button>
      <div class="quiz-box" id="quiz-${safeId}" style="display:${autoOpen ? 'block' : 'none'};">
        <p class="quiz-question">${escapeHtml(task.question)}</p>
        ${optionsHtml}
        <div class="feedback-msg" id="feedback-${safeId}">Yanlış cevap, tekrar deneyiniz.</div>
      </div>
    `;
  }

  return `
    <div class="subject-task-card" id="task-card-${safeId}">
      <div class="curriculum-highlight">
        <div class="curriculum-badges">
          <span class="subject-name-pill">${escapeHtml(task.subject)}</span>
          <span class="outcome-code-badge">${escapeHtml(task.outcomeCode)}</span>
        </div>
        <div class="curriculum-unit">
          <span class="curriculum-label">Ünite / Konu</span>
          <strong>${escapeHtml(task.unitOrTheme)}</strong>
        </div>
        <div class="curriculum-outcome">
          <span class="curriculum-label">Öğrenme Çıktısı</span>
          <p>${escapeHtml(task.outcomeText || task.outcomeCode)}</p>
        </div>
      </div>
      <div class="relation-label">Saha Gözlem Bağlantısı</div>
      <p class="subject-relation-text">${escapeHtml(task.relation)}</p>
      <div id="task-action-${safeId}">${actionHtml}</div>
    </div>
  `;
}

function buildLocationContent(loc) {
  const selectedLesson = document.getElementById('floating-lesson-select').value || 'ALL';
  const selectedTopic = document.getElementById('floating-topic-select').value || 'ALL';
  const selectedGrade = document.getElementById('floating-grade-select').value || 'ALL';
  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(loc.latitude)},${encodeURIComponent(loc.longitude)}`;

  const filteredTasks = getFilteredTasks(loc, selectedLesson, selectedTopic);

  const visibleSubjects = [...new Set(filteredTasks.map(t => t.subject))];

  const subjectTags = visibleSubjects.map(s => `<span class="tag tag-lesson">${escapeHtml(s)}</span>`).join('');
  const gradeText = selectedGrade === 'ALL'
    ? `${(loc.grades || [6]).join(', ')}. Sınıf`
    : `${selectedGrade}. Sınıf`;
  const multiTag = (selectedLesson === 'ALL' && visibleSubjects.length >= 2)
    ? `<span class="tag tag-multi">★ ${visibleSubjects.length} Ders</span>`
    : '';

  const shouldAutoOpen = selectedLesson !== 'ALL' && filteredTasks.length === 1;
  const tasksHtml = filteredTasks.length > 0
    ? filteredTasks.map(task => buildSingleTaskHtml(task, shouldAutoOpen)).join('')
    : '<p class="popup-desc">Bu filtreye uygun rozet görevi bulunmuyor.</p>';

  return `
    <div class="popup-card">
      <div class="print-only-header">
        <strong>Türkiye Yüzyılı Maarif Modeli – 6. Sınıf Etkileşimli Öğrenme Haritası</strong>
        <span>Yazdırma tarihi: ${new Date().toLocaleDateString('tr-TR')} • Koordinat: ${escapeHtml(loc.latitude)}, ${escapeHtml(loc.longitude)}</span>
      </div>
      <div class="popup-meta">
        <span class="tag tag-grade">${escapeHtml(gradeText)}</span>
        ${multiTag}
        ${subjectTags}
      </div>
      <h3 class="popup-title">${escapeHtml(loc.name)}</h3>
      <p class="popup-location">📍 ${escapeHtml(loc.city)} / ${escapeHtml(loc.district)} • ${escapeHtml(loc.address)}</p>
      <div class="popup-hours">🕒 <strong>Ziyaret / Güvenlik Bilgisi:</strong> ${escapeHtml(loc.hours)}</div>
      <p class="popup-desc">${escapeHtml(loc.description)}</p>
      <div class="section-subtitle">Saha Gözlem ve Rozet Görevleri (${filteredTasks.length})</div>
      ${tasksHtml}
      <a href="${googleMapsUrl}" target="_blank" rel="noopener noreferrer" class="directions-btn">
        🧭 Yol Tarifi Al (Google Haritalar)
      </a>
    </div>
  `;
}

function openMobileSheet(loc) {
  map.closePopup();
  const body = document.getElementById('mobile-sheet-body');
  body.innerHTML = buildLocationContent(loc);
  document.getElementById('mobile-sheet-backdrop').classList.add('active');
  document.getElementById('mobile-bottom-sheet').classList.add('active');
  document.getElementById('mobile-bottom-sheet').scrollTop = 0;

  const targetPoint = map.project([loc.latitude, loc.longitude], map.getZoom());
  targetPoint.y += window.innerHeight * 0.24;
  map.panTo(map.unproject(targetPoint, map.getZoom()), { animate: true });
}

function closeMobileSheet() {
  document.getElementById('mobile-sheet-backdrop').classList.remove('active');
  document.getElementById('mobile-bottom-sheet').classList.remove('active');
}

function openSidePanel(loc) {
  activeSideLocId = loc.id;
  document.getElementById('side-panel-body').innerHTML = buildLocationContent(loc);
  document.getElementById('side-panel-body').scrollTop = 0;
  const panel = document.getElementById('side-panel');
  panel.classList.add('active');
  document.body.classList.add('panel-open');

  // Pin panelin arkasında kalmasın: haritayı panel genişliğinin yarısı kadar kaydır
  const zoom = map.getZoom();
  const pt = map.project([loc.latitude, loc.longitude], zoom);
  pt.x -= panel.offsetWidth / 2;
  map.panTo(map.unproject(pt, zoom), { animate: true });
}

function closeSidePanel() {
  activeSideLocId = null;
  const panel = document.getElementById('side-panel');
  if (panel) panel.classList.remove('active');
  document.body.classList.remove('panel-open');
}

function printPanel(targetId) {
  const target = document.getElementById(targetId);
  if (!target) return;
  target.classList.add('print-target');
  document.documentElement.classList.add('printing-panel');
  const cleanup = () => {
    target.classList.remove('print-target');
    document.documentElement.classList.remove('printing-panel');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}

function renderMap(selectedCity, selectedDistrict, selectedGrade, selectedLesson, selectedTopic = 'ALL') {
  currentLessonFilter = selectedLesson;
  currentTopicFilter = selectedTopic;
  closeMobileSheet();
  closeSidePanel();
  map.closePopup();
  markersLayer.clearLayers();
  markerInstances = {};

  const filtered = locationsData.filter(loc => {
    const cityMatch = selectedCity === 'ALL' || loc.city === selectedCity;
    const districtMatch = selectedDistrict === 'ALL' || loc.district === selectedDistrict;
    const gradeMatch = selectedGrade === 'ALL' || (loc.grades || []).map(String).includes(selectedGrade);
    const taskMatch = getFilteredTasks(loc, selectedLesson, selectedTopic).length > 0;
    return cityMatch && districtMatch && gradeMatch && taskMatch;
  });

  const emptyToast = document.getElementById('empty-toast');
  if (filtered.length === 0) {
    emptyToast.style.display = 'block';
    return;
  }
  emptyToast.style.display = 'none';

  const bounds = [];

  filtered.forEach(loc => {
    const marker = L.marker([loc.latitude, loc.longitude], {
      icon: createCustomIcon(loc, selectedLesson)
    });

    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      if (isMobileView()) {
        openMobileSheet(loc);
      } else {
        openSidePanel(loc);
      }
    });

    marker.addTo(markersLayer);
    markerInstances[loc.id] = marker;
    bounds.push([loc.latitude, loc.longitude]);
  });

  if (bounds.length > 0) {
    map.fitBounds(bounds, { padding: [95, 70], maxZoom: 14, animate: true, duration: 0.9 });
  }
}

function updateMarkerIcon(locationId) {
  const loc = locationById[locationId];
  const marker = markerInstances[locationId];
  if (loc && marker) {
    marker.setIcon(createCustomIcon(loc, currentLessonFilter));
  }
}

function handleQuizInteraction(e) {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;

  e.stopPropagation();

  const action = btn.dataset.action;
  const quizId = btn.dataset.quizId;
  const task = quizById[quizId];
  if (!task) return;

  if (action === 'start-quiz') {
    const startBtn = document.getElementById(`btn-${quizId}`);
    const quizBox = document.getElementById(`quiz-${quizId}`);
    if (startBtn) startBtn.style.display = 'none';
    if (quizBox) quizBox.style.display = 'block';
    return;
  }

  if (action === 'answer-quiz') {
    const selectedIdx = Number(btn.dataset.optIndex);
    const feedbackEl = document.getElementById(`feedback-${quizId}`);

    if (selectedIdx === Number(task.correctIndex)) {
      localStorage.setItem(getBadgeStorageKey(quizId), 'earned');
      const card = document.getElementById(`task-card-${quizId}`);
      if (card) {
        card.outerHTML = buildSingleTaskHtml(task, false);
      }
      updateMarkerIcon(task.locationId);
    } else {
      btn.classList.add('wrong');
      if (feedbackEl) {
        feedbackEl.style.display = 'block';
      }
    }
    return;
  }

  if (action === 'retry-quiz') {
    localStorage.removeItem(getBadgeStorageKey(quizId));
    const card = document.getElementById(`task-card-${quizId}`);
    if (card) {
      card.outerHTML = buildSingleTaskHtml(task, true);
    }
    updateMarkerIcon(task.locationId);
  }
}

function applyFloatingFilters() {
  renderMap(
    document.getElementById('floating-city-select').value,
    document.getElementById('floating-district-select').value,
    document.getElementById('floating-grade-select').value,
    document.getElementById('floating-lesson-select').value,
    document.getElementById('floating-topic-select').value || 'ALL'
  );
}

function bindEvents() {
  map.on('click', closeSidePanel);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSidePanel();
      closeMobileSheet();
    }
  });
  document.getElementById('side-panel-close-btn').addEventListener('click', closeSidePanel);
  document.getElementById('side-panel-print-btn').addEventListener('click', () => printPanel('side-panel'));
  document.getElementById('sheet-print-btn').addEventListener('click', () => printPanel('mobile-bottom-sheet'));

  document.getElementById('initial-city-select').addEventListener('change', () => {
    syncDependentFilters('initial', 'city');
  });
  document.getElementById('initial-district-select').addEventListener('change', () => {
    syncDependentFilters('initial', 'district');
  });
  document.getElementById('initial-grade-select').addEventListener('change', () => {
    syncDependentFilters('initial', 'grade');
  });
  document.getElementById('initial-lesson-select').addEventListener('change', updateWelcomeExploreState);
  // Konu listesi ders değişince yenilenmeli (haritayı çizen dinleyiciden önce kayıt edilir)
  document.getElementById('floating-lesson-select').addEventListener('change', syncFloatingTopics);
  document.getElementById('floating-topic-select').addEventListener('change', applyFloatingFilters);

  document.getElementById('explore-btn').addEventListener('click', () => {
    const city = document.getElementById('initial-city-select').value;
    const district = document.getElementById('initial-district-select').value;
    const grade = document.getElementById('initial-grade-select').value;
    const lesson = document.getElementById('initial-lesson-select').value;

    const missing = [
      ['city', city],
      ['district', district],
      ['grade', grade],
      ['lesson', lesson]
    ].filter(([, v]) => v === '');

    if (missing.length > 0) {
      missing.forEach(([k]) => document.getElementById(`initial-${k}-select`).classList.add('invalid'));
      const err = document.getElementById('welcome-error');
      err.textContent = 'Devam etmek için lütfen İl, İlçe, Sınıf ve Ders alanlarının tamamını seçiniz.';
      err.style.display = 'block';
      return;
    }

    const floatCity = document.getElementById('floating-city-select');
    const floatDistrict = document.getElementById('floating-district-select');
    const floatGrade = document.getElementById('floating-grade-select');
    const floatLesson = document.getElementById('floating-lesson-select');

    floatCity.value = city;
    syncDependentFilters('floating', 'city');
    floatDistrict.value = district;
    syncDependentFilters('floating', 'district');
    floatGrade.value = grade;
    syncDependentFilters('floating', 'grade');
    floatLesson.value = lesson;
    syncFloatingTopics();

    document.getElementById('welcome-overlay').classList.add('hidden');
    document.getElementById('top-control').classList.remove('hidden');
    document.getElementById('map-legend').classList.remove('hidden');

    applyFloatingFilters();
  });

  document.getElementById('floating-city-select').addEventListener('change', () => {
    syncDependentFilters('floating', 'city');
    applyFloatingFilters();
  });

  document.getElementById('floating-district-select').addEventListener('change', () => {
    syncDependentFilters('floating', 'district');
    applyFloatingFilters();
  });

  document.getElementById('floating-grade-select').addEventListener('change', () => {
    syncDependentFilters('floating', 'grade');
    applyFloatingFilters();
  });

  document.getElementById('floating-lesson-select').addEventListener('change', () => {
    applyFloatingFilters();
  });

  document.getElementById('mobile-sheet-backdrop').addEventListener('click', closeMobileSheet);
  document.getElementById('sheet-close-btn').addEventListener('click', closeMobileSheet);

  // Mobil alt çekmece için güvenli event delegation (masaüstü popup'ta kendi listener'ı var)
  document.getElementById('mobile-sheet-body').addEventListener('click', handleQuizInteraction);
  document.getElementById('side-panel-body').addEventListener('click', handleQuizInteraction);
}

async function bootstrap() {
  initMap();
  bindEvents();

  try {
    await loadAppData();
    populateCitySelects();
    syncDependentFilters('initial', 'city');
    syncDependentFilters('floating', 'city');
  } catch (err) {
    console.error(err);
    showError('Harita verileri yüklenemedi. Lütfen uygulamayı bir yerel/web sunucu üzerinden açın ve data/locations.json ile data/quizzes.json dosyalarının mevcut olduğundan emin olun.');
  }
}

document.addEventListener('DOMContentLoaded', bootstrap);
