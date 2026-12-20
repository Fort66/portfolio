import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ============================================================================
   main.js — клиентская логика 3D-портфолио (Flask + Three.js)

   Что это:
       Единственный JS-модуль приложения. Он загружает данные портфолио, создаёт
       четыре WebGL-сцены (3D-логотип в hero, карусель «Стек», карусель «Проекты»,
       3D-иконки «Контакты»), обрабатывает hover/клики, показывает модалку и тост
       и крутит общий цикл requestAnimationFrame.

   Откуда данные:
       GET /api/portfolio (Flask + SQLite). Если API недоступен (статическая сборка
       docs/ для GitHub Pages), загружается ./static/data/portfolio.json.
       Формат: {
         stack:    [{ id, name, category, description, icon_name, color }],
         projects: [{ id, name, description, stack_tags, github_url, is_placeholder }],
         contacts: [{ id, type, label, url, copy_only, icon_name }]
       }.

   Как используется:
       Подключается как ES-модуль из templates/index.html (import map указывает
       на ./static/vendor/three/...). При DOMContentLoaded (или сразу, если DOM
       уже готов) вызывается bootstrap().
       Копия для статики docs/static/js/main.js синхронизируется с этого файла
       сборщиком export_static.py.

   Что даёт в итоге:
       1. Один общий rAF-цикл (startLoop) с единым dt и абсолютным временем t
          для всех сцен.
       2. Рендер только видимых сцен (IntersectionObserver) — экономия CPU/GPU.
       3. Hero-канвас непрозрачный (alpha: false), канвасы секций прозрачные,
          чтобы сквозь них был виден фон страницы; тяжёлые blur/backdrop-filter
          слои убраны из CSS и заменены лёгкими градиентными оверлеями.
       4. Hover-рейкаст в «Стеке» и «Контактах» идёт по невидимым боксам-прокси
          (PICK_MATERIAL), а не по треугольникам ExtrudeGeometry, и не чаще чем
          раз в 3 отрисованных кадра; курсор меняется только при смене состояния.
       5. powerPreference выбирается проверкой (getPowerPreference), чтобы WebGL
          работал и в Electron/Simple Browser VS Code, где 'high-performance'
          может не создавать контекст.

   Важно про пути:
       Все ассеты адресуются относительно (./static/...), чтобы одинаково
       работать и на Flask (http://127.0.0.1:5000/), и из docs/ на GitHub Pages.
   ============================================================================ */

/* ------------------------------------------------------------
   Утилиты
   ------------------------------------------------------------ */

/** Короткий аналог document.querySelector — используется по всему модулю. */
const $ = (sel) => document.querySelector(sel);

/**
 * Строит относительный URL локальной SVG-иконки из static/icons/.
 * Имя файла приходит из БД/JSON в поле icon_name (или передаётся явно:
 * python-logo.svg, github.svg и т.п.). Относительный путь нужен, чтобы сайт
 * работал и на Flask, и из docs/ на GitHub Pages.
 */
const ICON_URL = (name) => `./static/icons/${name}`;

/** Классическое плавное ускорение/замедление (0..1) для перелётов камеры. */
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Экспоненциальное сглаживание, независимое от частоты кадров:
 *   current += (target - current) * (1 - e^(-lambda * dt))
 * Чем больше lambda, тем быстрее догоняем цель. Используется для скорости
 * карусели, масштаба hover-значков и яркости emissive вместо лерпа с фиксированным
 * шагом — поведение одинаково при 60, 75 и 144 Гц.
 */
const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));

/**
 * Реестр всех созданных сцен (объекты api из createStageScene).
 * startLoop() обходит его каждый кадр и рендерит только api.visible === true;
 * bootstrap() вешает на window.resize общий вызов scene.resize().
 */
const scenes = [];

/**
 * Невидимый материал для простых боксов-прокси, по которым считается hover
 * в «Стеке» и «Контактах». visible: false означает, что прокси не рисуется,
 * но Three.js всё равно участвует его в raycast (Raycaster проверяет геометрию,
 * а не material.visible). side: DoubleSide — чтобы луч попадал в бокс с любой
 * стороны. Что даёт: hover-рейкаст по 12 треугольникам бокса вместо тысяч
 * треугольников выдавленных SVG (ExtrudeGeometry) — заметно дешевле для CPU.
 */
const PICK_MATERIAL = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });

/**
 * Определяет допустимое значение powerPreference для WebGLRenderer.
 *
 * Зачем: в Electron/Simple Browser VS Code (и в некоторых окружениях с
 * программным рендером) getContext('webgl2', { powerPreference: 'high-performance' })
 * может вернуть null, хотя обычный контекст создаётся. Без этой проверки
 * Three.js падал бы с «Error creating WebGL context».
 *
 * Как используется: createStageScene() передаёт getPowerPreference() в опции
 * WebGLRenderer. Первый успешный/неуспешный результат кешируется, чтобы не
 * создавать пробный canvas на каждую сцену.
 *
 * Что даёт в итоге: на обычном браузере выбирается дискретный GPU, а в
 * Electron/VS Code автоматически используется 'default' и 3D всё равно работает.
 */
let cachedPowerPreference = null;
function getPowerPreference() {
    if (cachedPowerPreference) return cachedPowerPreference;
    cachedPowerPreference = 'default';
    try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2', { powerPreference: 'high-performance' });
        if (gl) {
            cachedPowerPreference = 'high-performance';
            const lose = gl.getExtension('WEBGL_lose_context');
            if (lose) lose.loseContext();
        }
    } catch {
        // оставляем default
    }
    return cachedPowerPreference;
}

/* ------------------------------------------------------------
   Инъекция стилей: стадии-канвасы, модалка, тост
   (в style.css этих классов нет — добавляем их здесь)
   ------------------------------------------------------------ */

/**
 * Добавляет в <head> один <style> со стилями динамически создаваемых элементов:
 * стадий-канвасов (.pf-stage), модального окна (.pf-modal) и тоста (.pf-toast).
 *
 * Зачем здесь: этих элементов нет в исходном HTML — модалка, тост и стадии
 * создаются кодом ниже, поэтому их CSS лежит рядом с логикой. Глобальные стили
 * страницы (фон, сетка, hero-оверлеи, секции) находятся в static/css/style.css.
 * Цветовые переменные (--line, --text, --yellow, --accent-grad и т.д.) берутся
 * оттуда. У канвасов задаётся touch-action: manipulation — без задержки тапов.
 *
 * Как используется: вызывается первым шагом в bootstrap() до buildModal().
 * Что даёт в итоге: модалка, тост и 3D-стадии получают оформление без отдельного
 * HTTP-запроса и без дублирования разметки в шаблоне.
 */
function injectStyles() {
    const css = `
    .pf-stage {
        position: relative;
        width: 100%;
        max-width: 1180px;
        height: clamp(420px, 64vh, 660px);
    }
    .pf-stage canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        display: block;
        touch-action: manipulation;
    }
    /* ----- Стеклянная модалка ----- */
    .pf-modal {
        position: fixed;
        inset: 0;
        z-index: 100;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        visibility: hidden;
        opacity: 0;
        transition: opacity 0.28s ease, visibility 0.28s ease;
    }
    .pf-modal.is-open {
        visibility: visible;
        opacity: 1;
    }
    .pf-modal-backdrop {
        position: absolute;
        inset: 0;
        background: rgba(4, 7, 14, 0.78);
    }
    .pf-modal-panel {
        position: relative;
        width: min(620px, 100%);
        max-height: min(78vh, 640px);
        overflow-y: auto;
        padding: 28px 30px 30px;
        border-radius: 18px;
        background: linear-gradient(165deg, rgba(19, 29, 52, 0.92), rgba(10, 15, 29, 0.94));
        border: 1px solid var(--line-strong);
        border-top: 2px solid var(--pf-accent, #4b9fdd);
        box-shadow: 0 24px 70px rgba(0, 0, 0, 0.55);
        transform: translateY(16px) scale(0.98);
        transition: transform 0.28s ease;
    }
    .pf-modal.is-open .pf-modal-panel {
        transform: none;
    }
    .pf-modal-close {
        position: absolute;
        top: 14px;
        right: 14px;
        width: 34px;
        height: 34px;
        border-radius: 50%;
        border: 1px solid var(--line-strong);
        background: rgba(13, 20, 36, 0.6);
        color: var(--text-dim);
        font-size: 0.95rem;
        line-height: 1;
        cursor: pointer;
        transition: color 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
    }
    .pf-modal-close:hover {
        color: var(--text);
        border-color: var(--blue-bright);
        transform: rotate(90deg);
    }
    .pf-modal-head {
        display: flex;
        align-items: center;
        gap: 16px;
        margin-bottom: 14px;
        padding-right: 36px;
    }
    .pf-modal-icon {
        width: 56px;
        height: 56px;
        padding: 8px;
        border-radius: 14px;
        background: rgba(7, 11, 20, 0.7);
        border: 1px solid var(--line);
        object-fit: contain;
        flex: 0 0 auto;
    }
    .pf-modal-kicker {
        font-family: var(--font-mono);
        font-size: 0.72rem;
        letter-spacing: 0.22em;
        text-transform: uppercase;
        color: var(--pf-accent, #4b9fdd);
        margin-bottom: 6px;
    }
    .pf-modal-title {
        font-size: 1.45rem;
        font-weight: 700;
        line-height: 1.2;
    }
    .pf-modal-body {
        font-size: 0.97rem;
        line-height: 1.65;
        color: var(--text-dim);
    }
    .pf-modal-tags {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 16px;
    }
    .pf-modal-tags:empty {
        display: none;
    }
    .pf-chip {
        font-family: var(--font-mono);
        font-size: 0.74rem;
        padding: 5px 12px;
        border-radius: 999px;
        border: 1px solid var(--line-strong);
        color: var(--text-dim);
        background: rgba(13, 20, 36, 0.55);
    }
    .pf-modal-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        margin-top: 20px;
    }
    .pf-modal-actions:empty {
        display: none;
    }
    .pf-action-link {
        display: inline-flex;
        align-items: center;
        padding: 10px 22px;
        border-radius: 10px;
        font-size: 0.92rem;
        font-weight: 600;
        text-decoration: none;
        color: #06101f;
        background: var(--accent-grad);
        box-shadow: 0 8px 24px rgba(55, 118, 171, 0.35);
        transition: transform 0.2s ease, box-shadow 0.25s ease;
    }
    .pf-action-link:hover {
        transform: translateY(-2px);
        box-shadow: 0 12px 30px rgba(75, 159, 221, 0.45);
    }
    .pf-action-pill {
        display: inline-flex;
        align-items: center;
        padding: 10px 22px;
        border-radius: 999px;
        font-family: var(--font-mono);
        font-size: 0.85rem;
        letter-spacing: 0.06em;
        color: var(--yellow);
        border: 1px dashed rgba(255, 212, 59, 0.55);
        background: rgba(255, 212, 59, 0.06);
    }

    /* ----- Тост ----- */
    .pf-toast {
        position: fixed;
        left: 50%;
        bottom: 30px;
        z-index: 120;
        transform: translate(-50%, 16px);
        padding: 12px 22px;
        border-radius: 12px;
        background: rgba(13, 20, 36, 0.96);
        border: 1px solid var(--line-strong);
        color: var(--text);
        font-size: 0.92rem;
        box-shadow: 0 12px 34px rgba(0, 0, 0, 0.5);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.3s ease, transform 0.3s ease;
    }
    .pf-toast.is-visible {
        opacity: 1;
        transform: translate(-50%, 0);
    }
    `;
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
}

/* ------------------------------------------------------------
   Модалка (единая, стеклянная)
   ------------------------------------------------------------ */

/**
 * Состояние единственной переиспользуемой модалки: ссылки на её DOM-узлы и
 * колбэк onClosed (нужен сценам, чтобы вернуть камеру и возобновить вращение
 * карусели после закрытия). DOM-узлы заполняет buildModal().
 */
const modal = {
    root: null,
    kicker: null,
    title: null,
    body: null,
    tags: null,
    actions: null,
    icon: null,
    onClosed: null,
};

/**
 * Один раз создаёт разметку модалки в document.body и навешивает обработчики:
 * клик по подложке или крестику закрывает окно, Escape — тоже.
 * Разметка статична, а содержимое меняет openModal() через textContent —
 * это безопасно для данных из JSON и переиспользует одни DOM-узлы.
 *
 * Как используется: вызывается в bootstrap() перед инициализацией сцен.
 * Что даёт в итоге: единое стеклянное модальное окно для технологий и проектов.
 */
function buildModal() {
    const root = document.createElement('div');
    root.className = 'pf-modal';
    root.innerHTML = `
        <div class="pf-modal-backdrop" data-pf-close></div>
        <div class="pf-modal-panel" role="dialog" aria-modal="true" aria-labelledby="pf-modal-title">
            <button class="pf-modal-close" type="button" aria-label="Закрыть" data-pf-close>&#10005;</button>
            <div class="pf-modal-head">
                <img class="pf-modal-icon" alt="" hidden>
                <div>
                    <div class="pf-modal-kicker"></div>
                    <h3 class="pf-modal-title" id="pf-modal-title"></h3>
                </div>
            </div>
            <p class="pf-modal-body"></p>
            <div class="pf-modal-tags"></div>
            <div class="pf-modal-actions"></div>
        </div>`;
    document.body.appendChild(root);

    modal.root = root;
    modal.icon = root.querySelector('.pf-modal-icon');
    modal.kicker = root.querySelector('.pf-modal-kicker');
    modal.title = root.querySelector('.pf-modal-title');
    modal.body = root.querySelector('.pf-modal-body');
    modal.tags = root.querySelector('.pf-modal-tags');
    modal.actions = root.querySelector('.pf-modal-actions');

    root.addEventListener('click', (e) => {
        if (e.target.closest('[data-pf-close]')) closeModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.root.classList.contains('is-open')) closeModal();
    });
}

/**
 * Заполняет и показывает модалку.
 *
 * Что делает:
 *   - kicker/title/body/icon — заголовочная мелочь, название, описание, иконка;
 *   - tags — превращает массив строк в чипы (.pf-chip);
 *   - actions — ссылки (href, открываются в новой вкладке с noopener) или
 *     некликабельные плашки (например, «Скоро на GitHub»);
 *   - accent — CSS-переменная --pf-accent для рамки/кикера.
 *
 * onClosed сохраняется и вызывается один раз из closeModal() — так камера
 * возвращается домой, а карусель снова запускается.
 * Класс is-open добавляется в следующем кадре через requestAnimationFrame,
 * чтобы браузер успел применить начальные стили и сработала CSS-транзиция.
 */
function openModal({ kicker = '', title = '', body = '', tags = [], accent = '#4b9fdd', iconUrl = null, actions = [], onClosed = null }) {
    modal.kicker.textContent = kicker;
    modal.title.textContent = title;
    modal.body.textContent = body;

    modal.tags.replaceChildren();
    for (const tag of tags) {
        const chip = document.createElement('span');
        chip.className = 'pf-chip';
        chip.textContent = tag;
        modal.tags.appendChild(chip);
    }

    modal.actions.replaceChildren();
    for (const action of actions) {
        if (action.href) {
            const a = document.createElement('a');
            a.className = 'pf-action-link';
            a.href = action.href;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.textContent = action.label;
            modal.actions.appendChild(a);
        } else {
            const pill = document.createElement('span');
            pill.className = 'pf-action-pill';
            pill.textContent = action.label;
            modal.actions.appendChild(pill);
        }
    }

    if (iconUrl) {
        modal.icon.src = iconUrl;
        modal.icon.hidden = false;
    } else {
        modal.icon.removeAttribute('src');
        modal.icon.hidden = true;
    }

    modal.root.style.setProperty('--pf-accent', accent);
    modal.onClosed = onClosed;
    // следующий кадр — чтобы сработала CSS-транзиция появления
    requestAnimationFrame(() => modal.root.classList.add('is-open'));
}

/**
 * Закрывает модалку: снимает is-open и один раз вызывает сохранённый onClosed
 * (его используют сцены, чтобы вернуть камеру и скорость вращения). Повторный
 * вызов для уже закрытой модалки ничего не делает.
 */
function closeModal() {
    if (!modal.root.classList.contains('is-open')) return;
    modal.root.classList.remove('is-open');
    const onClosed = modal.onClosed;
    modal.onClosed = null;
    if (onClosed) onClosed();
}

/* ------------------------------------------------------------
   Тост-уведомления
   ------------------------------------------------------------ */

let toastTimer = 0;

/**
 * Показывает короткое всплывающее уведомление внизу экрана (сейчас —
 * результат копирования Email в «Контактах»).
 *
 * Как работает: лениво создаёт #pf-toast, если его ещё нет; перезапускает
 * CSS-анимацию через принудительный reflow (void el.offsetWidth); через 2.6 с
 * скрывает. Предыдущий таймер сбрасывается, чтобы новый текст не исчез раньше
 * времени. Что даёт: ненавязчивую обратную связь без alert().
 */
function showToast(message) {
    let el = $('#pf-toast');
    if (!el) {
        el = document.createElement('div');
        el.id = 'pf-toast';
        el.className = 'pf-toast';
        el.setAttribute('role', 'status');
        document.body.appendChild(el);
    }
    el.textContent = message;
    // перезапуск анимации, если тост уже виден
    el.classList.remove('is-visible');
    void el.offsetWidth;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
}

/* ------------------------------------------------------------
   Копирование в буфер обмена (Email)
   ------------------------------------------------------------ */

/**
 * Копирует текст в буфер обмена и возвращает true/false.
 *
 * Сначала используется современный navigator.clipboard.writeText (работает на
 * localhost/https). Если он недоступен (например, http на LAN), выполняется
 * фолбэк: скрытая textarea + document.execCommand('copy'). Используется для
 * контакта Email с copy_only: true, чтобы не открывать почтовый клиент.
 */
async function copyToClipboard(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            ta.remove();
            return ok;
        } catch {
            return false;
        }
    }
}

/* ------------------------------------------------------------
   Загрузка SVG и построение 3D-геометрии
   ------------------------------------------------------------ */

/**
 * Загружает SVG-файл через SVGLoader и возвращает массив его путей (path).
 *
 * Как используется: initHero() грузит python-logo.svg, initStack() — иконки
 * технологий, initContacts() — иконки контактов. Результат передаётся в
 * buildIcon3D(), где пути превращаются в выдавленную 3D-геометрию.
 * Обёртка в Promise нужна, чтобы можно было ждать загрузку через await и
 * параллелить несколько иконок через Promise.all.
 */
function loadSvgPaths(url) {
    return new Promise((resolve, reject) => {
        new SVGLoader().load(url, (svg) => resolve(svg.paths || []), undefined, reject);
    });
}

/**
 * Считает 2D-bounding box всех фигур (с учётом отверстий) в координатах SVG.
 *
 * Зачем: buildIcon3D() по этому размеру выбирает толщину выдавливания и фаску,
 * а затем нормализует иконку под targetSize — разные по исходному viewBox SVG
 * получаются одного размера. extractPoints(8) берёт точки контура с разбиением
 * кривых; пустой результат заменяется квадратом около нуля, чтобы не делить на 0.
 */
function shapesBBox(shapes) {
    const bb = new THREE.Box2();
    const v = new THREE.Vector2();
    const addPoints = (pts) => {
        for (const p of pts) bb.expandByPoint(v.set(p.x, p.y));
    };
    for (const shape of shapes) {
        const { shape: pts, holes } = shape.extractPoints(8);
        addPoints(pts);
        for (const hole of holes) addPoints(hole);
    }
    if (bb.isEmpty()) bb.set(new THREE.Vector2(-1, -1), new THREE.Vector2(1, 1));
    return bb;
}

/**
 * Превращает SVG-пути в группу выдавленных 3D-мешей (ExtrudeGeometry).
 *
 * Что делает:
 *   - для каждого path создаёт фигуры через SVGLoader.createShapes();
 *   - глубину выдавливания (depth) и фаску (bevel) вычисляет от максимального
 *     размера фигуры (depthRatio / bevelRatio);
 *   - материал берёт из materialFor(path, color), если он передан (hero делает
 *     физический металл, секции — стандартный), иначе создаёт стандартный
 *     металлический MeshStandardMaterial;
 *   - центрирует всё в inner, затем holder.scale = (s, -s, s): равномерно
 *     масштабирует до targetSize и инвертирует Y, потому что в SVG ось Y
 *     направлена вниз, а в Three.js — вверх;
 *   - возвращает { holder, materials } — holder добавляется в сцену, а массив
 *     materials используется при hover для плавного изменения emissiveIntensity.
 *
 * Как используется: initHero() (targetSize 3.9), initStack() (1.42),
 * initContacts() (1.3). Что даёт в итоге: объёмные металлические иконки
 * одинакового размера из обычных локальных SVG-файлов.
 */
function buildIcon3D(paths, opts = {}) {
    const {
        targetSize = 1.5,
        depthRatio = 0.16,
        bevelRatio = 0.012,
        curveSegments = 12,
        materialFor = null,
    } = opts;

    const inner = new THREE.Group();
    const materials = [];

    for (const path of paths) {
        const shapes = SVGLoader.createShapes(path);
        if (!shapes.length) continue;

        const bb = shapesBBox(shapes);
        const size2 = bb.getSize(new THREE.Vector2());
        const max2 = Math.max(size2.x, size2.y, 1e-6);
        const depth = max2 * depthRatio;
        const bevel = Math.min(max2 * bevelRatio, depth * 0.4);

        const color = path.color ? path.color.clone() : new THREE.Color('#4b9fdd');
        const material = materialFor
            ? materialFor(path, color)
            : new THREE.MeshStandardMaterial({
                color,
                metalness: 0.62,
                roughness: 0.32,
                emissive: color,
                emissiveIntensity: 0.1,
                envMapIntensity: 1.0,
            });
        materials.push(material);

        const geoOpts = {
            depth,
            bevelEnabled: bevel > 1e-5,
            bevelThickness: bevel,
            bevelSize: bevel * 0.8,
            bevelOffset: 0,
            bevelSegments: 2,
            curveSegments,
        };

        for (const shape of shapes) {
            const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, geoOpts), material);
            inner.add(mesh);
        }
    }

    // центрирование и нормализация масштаба
    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    inner.position.set(-center.x, -center.y, -center.z);

    const s = targetSize / Math.max(size.x, size.y, size.z, 1e-6);
    const holder = new THREE.Group();
    // отрицательный масштаб по Y исправляет ось SVG; renderer сам
    // инвертирует стороны граней по знаку детерминанта матрицы
    holder.scale.set(s, -s, s);
    holder.add(inner);

    return { holder, materials };
}

/* ------------------------------------------------------------
   Базовая сцена-обёртка
   ------------------------------------------------------------ */

/**
 * Создаёт базовую WebGL-сцену вокруг переданного <canvas> и регистрирует её
 * в общем реестре scenes, чтобы startLoop() сам её обновлял и рендерил.
 *
 * Что настраивается:
 *   - WebGLRenderer: antialias, alpha = !opaque (hero непрозрачный, секции
 *     прозрачные и показывают CSS-фон страницы), powerPreference из
 *     getPowerPreference() для совместимости с Electron/VS Code;
 *   - pixelRatio ограничен 1.5 — на HiDPI меньше нагрузки на GPU без заметной
 *     потери чёткости;
 *   - tone mapping ACESFilmic + sRGB вывод для единообразного цвета;
 *   - окружение: RoomEnvironment через PMREMGenerator — даёт металлические
 *     отражения на иконках; pmrem после генерации освобождается;
 *   - PerspectiveCamera с fov и начальной позицией camPos.
 *
 * Возвращает api — «контракт» сцены:
 *   canvas, renderer, scene, camera, lookTarget, visible (включает/выключает
 *   IntersectionObserver), pointer/pointerInside, raycaster, pickables (список
 *   объектов для pick()), tween (перелёт камеры), update(dt, t) (вызывает
 *   startLoop), onResize (хук раскладки), resize(), а также служебные поля
 *   _tick/_lastPickTick/_lastHit (кэш и троттлинг рейкаста) и _cursor.
 *
 * Как используется: initHero/initStack/initProjects/initContacts вызывают её
 * внутри try/catch; при ошибке WebGL секция показывает заглушку .section-soon.
 */
function createStageScene(canvas, { fov, camPos, camTarget, opaque = false }) {
    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: !opaque,
        powerPreference: getPowerPreference(),
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    // hero — на весь экран, непрозрачный (фон рисуем CSS-оверлеем);
    // секции — прозрачные, чтобы сквозь канвас был виден фон страницы
    renderer.setClearColor(opaque ? 0x070b14 : 0x000000, opaque ? 1 : 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();

    // нейтральное окружение для металлических отражений
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
    if (typeof envScene.dispose === 'function') envScene.dispose();

    const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
    camera.position.copy(camPos);

    const api = {
        canvas,
        renderer,
        scene,
        camera,
        lookTarget: camTarget.clone(),
        visible: false,
        pointer: new THREE.Vector2(-10, -10),
        pointerInside: false,
        raycaster: new THREE.Raycaster(),
        pickables: [],
        tween: null,
        update: null,
        onResize: null,
    };

    api.resize = () => {
        const w = api.canvas.clientWidth;
        const h = api.canvas.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        if (api.onResize) api.onResize();
    };

    scenes.push(api);
    return api;
}

/**
 * Добавляет в сцену стандартный набор света: мягкий ambient, белый ключевой
 * directional, синий заполняющий directional и жёлтый точечный контровой
 * (rim). Такой набор даёт объём и блики на металле и одинаково выглядит во
 * всех четырёх сценах.
 */
function addLights(scene) {
    scene.add(new THREE.AmbientLight(0x8fa3c8, 0.4));

    const key = new THREE.DirectionalLight(0xffffff, 1.7);
    key.position.set(4, 7, 8);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0x4b9fdd, 0.75);
    fill.position.set(-7, 2, 4);
    scene.add(fill);

    const rim = new THREE.PointLight(0xffd43b, 22, 0, 2);
    rim.position.set(3, -4, 5);
    scene.add(rim);
}

/**
 * Возвращает половину высоты и ширины видимой области на расстоянии dist от
 * камеры (по вертикальному fov и aspect). Используется для адаптивной
 * раскладки: сдвиг hero-логотипа вправо от карточки и масштабирование колец/
 * ряда контактов, чтобы они не вылезали за экран на узких окнах.
 */
function frustumHalf(camera, dist) {
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist;
    return { halfH, halfW: halfH * camera.aspect };
}

/**
 * Вешает обработчики указателя на канвас сцены.
 *
 * Что делает:
 *   - pointermove переводит координаты клиента в NDC (-1..1) с учётом
 *     getBoundingClientRect() и выставляет api.pointerInside = true — по этим
 *     данным pick() делает raycast;
 *   - pointerleave сбрасывает указатель за пределы экрана (-10, -10), помечает
 *     pointerInside = false и вызывает onLeave (сброс hovered);
 *   - pointerdown/pointerup различают клик и перетаскивание: если курсор ушёл
 *     больше чем на 8 px, onClick не вызывается (случайные drag-клики не
 *     открывают модалку).
 *
 * Как используется: initStack/initProjects/initContacts передают onClick,
 * который берёт pick(api) и по userData (badge/card/contact) открывает модалку
 * или контакт. Что даёт в итоге: единая обработка наведения и кликов во всех
 * интерактивных сценах.
 */
function bindPointer(api, { onClick, onLeave }) {
    const el = api.renderer.domElement;
    let downX = 0;
    let downY = 0;

    const update = (e) => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        api.pointer.set(
            ((e.clientX - r.left) / r.width) * 2 - 1,
            -((e.clientY - r.top) / r.height) * 2 + 1,
        );
        api.pointerInside = true;
    };

    el.addEventListener('pointermove', update);
    el.addEventListener('pointerleave', () => {
        api.pointerInside = false;
        api.pointer.set(-10, -10);
        if (onLeave) onLeave();
    });
    el.addEventListener('pointerdown', (e) => {
        downX = e.clientX;
        downY = e.clientY;
    });
    el.addEventListener('pointerup', (e) => {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) return;
        update(e);
        if (onClick) onClick();
    });
}

/**
 * Делает raycast из позиции указателя по api.pickables и возвращает первый
 * пересечённый объект (или null, если указатель вне канваса).
 *
 * Оптимизация: результат кэшируется и пересчитывается не чаще одного раза в
 * 3 отрисованных кадра (api._tick инкрементится в startLoop, сравнение с
 * api._lastPickTick). Этого достаточно для hover-эффектов (~20–25 Гц при 60–75
 * Гц экране), но втрое снижает нагрузку на CPU от рейкаста по сотням мешей.
 * force = true отключает троттлинг (зарезервировано для точечных проверок).
 * Если указатель вне канваса, кэш сбрасывается и сразу возвращается null.
 */
function pick(api, force = false) {
    if (!api.pointerInside) {
        api._lastHit = null;
        return null;
    }
    if (!force && api._lastPickTick !== undefined && (api._tick - api._lastPickTick) < 3) {
        return api._lastHit;
    }
    api._lastPickTick = api._tick || 0;
    api.raycaster.setFromCamera(api.pointer, api.camera);
    const hits = api.raycaster.intersectObjects(api.pickables, false);
    api._lastHit = hits.length ? hits[0].object : null;
    return api._lastHit;
}

/**
 * Переключает CSS-курсор канваса на pointer/default, но записывает
 * canvas.style.cursor только при реальном изменении (кэш в api._cursor).
 *
 * Зачем: раньше курсор писался каждый кадр, даже когда не менялся. В
 * Firefox/Zen на Wayland частая запись style-свойства может вызывать лишнюю
 * работу с композитингом/пересчёт стилей. Теперь запись происходит только в
 * момент наведения/снятия наведения. Вызывается из update() каждой интерактивной
 * сцены с флагом !!hovered.
 */
function setPointerCursor(api, active) {
    const cursor = active ? 'pointer' : 'default';
    if (api._cursor === cursor) return;
    api._cursor = cursor;
    api.canvas.style.cursor = cursor;
}

/**
 * Запускает плавный перелёт камеры: запоминает текущие позицию камеры и точку
 * взгляда (lookTarget), целевые значения, длительность dur (сек) и колбэк
 * onDone. Сам перелёт выполняет updateTween() каждый кадр. Пока api.tween
 * активен, сцены блокируют повторный запуск (if (api.tween) return) и держат
 * карусель остановленной. Используется при открытии карточки/значка и при
 * возврате камеры после закрытия модалки.
 */
function tweenCamera(api, toPos, toTarget, dur, onDone) {
    api.tween = {
        t: 0,
        dur,
        fromPos: api.camera.position.clone(),
        toPos: toPos.clone(),
        fromTarget: api.lookTarget.clone(),
        toTarget: toTarget.clone(),
        onDone: onDone || null,
    };
}

/**
 * Продвигает активный перелёт камеры на dt секунд: прогресс tw.t (0..1),
 * eased = easeInOutCubic(tw.t), интерполяция позиции и lookTarget, lookAt.
 * Если tween не задан — просто направляет камеру на lookTarget (нужно после
 * resize/обычного состояния). По завершении обнуляет api.tween и вызывает
 * onDone один раз (в сценах — открытие модалки или возврат скорости вращения).
 */
function updateTween(api, dt) {
    const tw = api.tween;
    if (!tw) {
        api.camera.lookAt(api.lookTarget);
        return;
    }
    tw.t = Math.min(1, tw.t + dt / tw.dur);
    const k = easeInOutCubic(tw.t);
    api.camera.position.lerpVectors(tw.fromPos, tw.toPos, k);
    api.lookTarget.lerpVectors(tw.fromTarget, tw.toTarget, k);
    api.camera.lookAt(api.lookTarget);
    if (tw.t >= 1) {
        api.tween = null;
        if (tw.onDone) tw.onDone();
    }
}

/**
 * Создаёт внутри секции (.pf-stage) <canvas> и прячет заглушку .section-soon.
 * Именно этот canvas передаётся в createStageScene(). Размер задаётся CSS
 * (.pf-stage — адаптивная высота, canvas растянут на 100%), а пиксельный
 * размер и aspect обновляет api.resize().
 *
 * Как используется: initStack/initProjects/initContacts в начале инициализации.
 * Что даёт: 3D-сцену на месте текстовой заглушки секции.
 */
function makeStage(section) {
    const soon = section.querySelector('.section-soon');
    if (soon) soon.style.display = 'none';

    const stage = document.createElement('div');
    stage.className = 'pf-stage';
    const canvas = document.createElement('canvas');
    stage.appendChild(canvas);
    section.appendChild(stage);
    return canvas;
}

/**
 * Возвращает заглушку .section-soon, если 3D-сцену создать не удалось
 * (WebGL недоступен или renderer не создался). Вызывается в catch-блоках
 * initStack/initProjects/initContacts, чтобы пользователь увидел сообщение
 * вместо пустого места.
 */
function showSoon(section) {
    const soon = section.querySelector('.section-soon');
    if (soon) soon.style.display = '';
}

/* ------------------------------------------------------------
   Observation: рендерим только видимые сцены
   ------------------------------------------------------------ */

/**
 * Следит за видимостью канвасов сцен: как только canvas попадает в зону
 * видимости (порог 2%), соответствующая сцена получает visible = true и
 * начинает обновляться/рендериться в startLoop(); при уходе с экрана — false.
 * Что даёт: при прокрутке страницы работают только видимые сцены, остальные
 * не тратят GPU/CPU и не греют ноутбук.
 */
const visibilityObserver = new IntersectionObserver(
    (entries) => {
        for (const entry of entries) {
            const scene = scenes.find((s) => s.canvas === entry.target);
            if (scene) scene.visible = entry.isIntersecting;
        }
    },
    { threshold: 0.02 },
);

/**
 * Подключает сцену к IntersectionObserver и сразу вызывает resize(), чтобы
 * выставить корректные размеры буфера и раскладку до первого кадра.
 * Вызывается после createStageScene() в каждой init*-функции.
 */
function registerScene(api) {
    visibilityObserver.observe(api.canvas);
    api.resize();
}

/* ------------------------------------------------------------
   HERO: объёмный логотип Python
   ------------------------------------------------------------ */

/**
 * Инициализация hero-сцены: объёмный металлический логотип Python.
 *
 * Что делает:
 *   - создаёт непрозрачную сцену (opaque: true) с камерой на z = 10; фон
 *     рисуется CSS-оверлеями (.hero::before/::after), а не WebGL;
 *   - грузит ./static/icons/python-logo.svg (URL из data-logo-url на #scene) и
 *     строит из него физический металлический 3D-логотип (MeshPhysicalMaterial
 *     с clearcoat/metalness);
 *   - раскладывает: на десктопе сдвигает вправо от карточки разработчика
 *     (halfW * 0.24), на мобильных (<= 900px) центрирует и уменьшает (0.74);
 *   - update(dt, t) медленно вращает логотип вокруг Y (t * 0.35) и плавно
 *     «парит» по синусу от базовой высоты homeY без накопления дрейфа;
 *   - делает первый рендер и прячет #hero-loader; при ошибке WebGL/загрузки
 *     SVG показывает #webgl-fallback.
 *
 * Как используется: вызывается в bootstrap() в Promise.allSettled. Что даёт:
 * главный визуальный акцент страницы, который не ломает её, если WebGL нет.
 */
async function initHero() {
    const canvas = $('#scene');
    const loaderEl = $('#hero-loader');
    const fallbackEl = $('#webgl-fallback');

    const failHero = () => {
        loaderEl.classList.add('is-hidden');
        fallbackEl.hidden = false;
    };

    let api;
    try {
        api = createStageScene(canvas, {
            fov: 40,
            camPos: new THREE.Vector3(0, 0, 10),
            camTarget: new THREE.Vector3(0, 0, 0),
            opaque: true,
        });
    } catch (err) {
        console.error('WebGL недоступен:', err);
        failHero();
        return;
    }
    registerScene(api);
    addLights(api.scene);

    let paths;
    try {
        paths = await loadSvgPaths(canvas.dataset.logoUrl);
    } catch (err) {
        console.error('Не удалось загрузить python-logo.svg:', err);
        failHero();
        return;
    }

    // сине-жёлтый металл: материал создаётся под цвет каждого path
    const { holder: logo } = buildIcon3D(paths, {
        targetSize: 3.9,
        depthRatio: 0.14,
        bevelRatio: 0.008,
        curveSegments: 16,
        materialFor: (path, color) => new THREE.MeshPhysicalMaterial({
            color,
            metalness: 0.88,
            roughness: 0.24,
            clearcoat: 0.55,
            clearcoatRoughness: 0.25,
            emissive: color,
            emissiveIntensity: 0.05,
            envMapIntensity: 1.25,
        }),
    });

    // pivot — вращение и позиция; sizeGroup — адаптивный масштаб
    const sizeGroup = new THREE.Group();
    sizeGroup.add(logo);
    const pivot = new THREE.Group();
    pivot.add(sizeGroup);
    pivot.rotation.x = -0.06;
    api.scene.add(pivot);

    const mobileQuery = window.matchMedia('(max-width: 900px)');

    // логотип смещён вправо от карточки разработчика (~62% ширины);
    // на мобильных — по центру, в верхней трети (под loader/fallback)
    let homeY = 0;
    const layoutHero = () => {
        const dist = api.camera.position.length();
        const { halfH, halfW } = frustumHalf(api.camera, dist);
        if (mobileQuery.matches) {
            homeY = halfH * 0.36;
            pivot.position.set(0, homeY, 0);
            sizeGroup.scale.setScalar(0.74);
        } else {
            homeY = 0;
            pivot.position.set(halfW * 0.24, homeY, 0);
            sizeGroup.scale.setScalar(1);
        }
    };
    api.onResize = layoutHero;
    layoutHero();

    api.update = (dt, t) => {
        pivot.rotation.y = t * 0.35; // медленное вращение вокруг вертикальной оси
        // парение относительно базовой позиции (без накопления дрейфа)
        pivot.position.y = homeY + Math.sin(t * 0.9) * 0.08;
    };

    // первый кадр отрендерен — скрываем loader
    api.resize();
    api.renderer.render(api.scene, api.camera);
    loaderEl.classList.add('is-hidden');
}

/* ------------------------------------------------------------
   Стек: 3D-карусель значков
   ------------------------------------------------------------ */

/**
 * Инициализация 3D-карусели «Стек технологий».
 *
 * Что делает:
 *   - создаёт прозрачную сцену (фон страницы виден сквозь канвас) и
 *     декоративное кольцо-орбиту (TorusGeometry);
 *   - радиус R = max(3.15, items * 2.35 / 2π) — при большом числе технологий
 *     кольцо расширяется, чтобы значки не налезали друг на друга;
 *   - параллельно грузит SVG всех иконок (loadSvgPaths), для каждой строит
 *     группу badge: тёмный диск, цветное кольцо-обводку (цвет из item.color),
 *     выдавленный SVG (buildIcon3D) и невидимый бокс-прокси 2.2×2.2×0.5 с
 *     userData.badge для hover-рейкаста (в api.pickables кладётся только прокси);
 *   - api.onResize масштабирует кольцо под ширину экрана (carousel.scale);
 *   - focusBadge(rec): останавливает вращение, вычисляет направление наружу от
 *     центра, плавно подводит камеру (tweenCamera) и открывает модалку с
 *     названием/категорией/описанием; после закрытия модалки возвращает
 *     камеру домой и возобновляет вращение;
 *   - update(dt, t): pick() (с троттлингом), hover останавливает кольцо
 *     (targetSpeed = 0), скорость плавно меняется через damp; активный значок
 *     увеличивается до 1.16 и ярче светится (emissiveIntensity материалов и
 *     кольца), курсор переключается через setPointerCursor, затем updateTween.
 *
 * Как используется: bootstrap() передаёт data.stack. Клик по значку открывает
 * его модалку, наведение — подсвечивает и притормаживает карусель.
 */
async function initStack(items) {
    const section = $('#stack');
    const canvas = makeStage(section);

    let api;
    try {
        api = createStageScene(canvas, {
            fov: 45,
            camPos: new THREE.Vector3(0, 1.5, 7.8),
            camTarget: new THREE.Vector3(0, 0.1, 0),
        });
    } catch (err) {
        console.error('Стек: WebGL недоступен', err);
        showSoon(section);
        return;
    }
    registerScene(api);
    addLights(api.scene);

    // const R = 3.15;           // радиус кольца
    const R = Math.max(3.15, (items.length * 2.35) / (Math.PI * 2))
    const BASE_SPEED = 0.28;  // рад/с

    const carousel = new THREE.Group();
    api.scene.add(carousel);

    // декоративное кольцо-орбита
    const ring = new THREE.Mesh(
        new THREE.TorusGeometry(R, 0.016, 10, 140),
        new THREE.MeshBasicMaterial({ color: 0x33507f, transparent: true, opacity: 0.55 }),
    );
    ring.rotation.x = Math.PI / 2;
    carousel.add(ring);

    // загружаем все SVG-иконки стека
    const loaded = await Promise.all(
        items.map(async (item) => {
            try {
                return { item, paths: await loadSvgPaths(ICON_URL(item.icon_name)) };
            } catch (err) {
                console.error(`Не удалось загрузить иконку ${item.icon_name}`, err);
                return { item, paths: [] };
            }
        }),
    );

    const entries = [];
    const accentColor = new THREE.Color();

    loaded.forEach(({ item, paths }, i) => {
        const angle = (i / items.length) * Math.PI * 2;

        const badge = new THREE.Group();
        badge.position.set(Math.sin(angle) * R, 0, Math.cos(angle) * R);
        badge.rotation.y = angle; // значок «лицом» наружу кольца

        // тёмная подложка-значок
        const disc = new THREE.Mesh(
            new THREE.CircleGeometry(1.06, 48),
            new THREE.MeshPhysicalMaterial({
                color: 0x0c1425,
                metalness: 0.5,
                roughness: 0.42,
                transparent: true,
                opacity: 0.88,
                envMapIntensity: 0.7,
            }),
        );
        disc.position.z = -0.12;
        badge.add(disc);

        // цветное кольцо вокруг подложки
        accentColor.set(item.color);
        const rim = new THREE.Mesh(
            new THREE.TorusGeometry(1.06, 0.02, 10, 72),
            new THREE.MeshStandardMaterial({
                color: accentColor,
                metalness: 0.4,
                roughness: 0.35,
                emissive: accentColor,
                emissiveIntensity: 0.55,
            }),
        );
        rim.position.z = -0.1;
        badge.add(rim);

        // выдавленный SVG-значок
        const { holder, materials } = buildIcon3D(paths, {
            targetSize: 1.42,
            depthRatio: 0.18,
            materialFor: (path, color) => new THREE.MeshStandardMaterial({
                color,
                metalness: 0.6,
                roughness: 0.3,
                emissive: color,
                emissiveIntensity: 0.12,
                envMapIntensity: 1.0,
            }),
        });
        badge.add(holder);

        const rec = { item, group: badge, materials, rimMaterial: rim.material };
        // простой невидимый бокс для hover-рейкаста (вместо тысяч треугольников ExtrudeGeometry)
        const proxy = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 0.5), PICK_MATERIAL);
        proxy.userData.badge = rec;
        badge.add(proxy);
        api.pickables.push(proxy);

        carousel.add(badge);
        entries.push(rec);
    });

    // состояние карусели
    api.speed = BASE_SPEED;
    api.targetSpeed = BASE_SPEED;
    let hovered = null;

    // подбор масштаба кольца под узкие экраны
    api.onResize = () => {
        const dist = api.camera.position.distanceTo(api.lookTarget);
        const { halfW } = frustumHalf(api.camera, dist);
        const fit = Math.min(1, (halfW * 0.92) / (R + 1.35));
        carousel.scale.setScalar(fit);
    };
    api.onResize();

    const focusBadge = (rec) => {
        if (api.tween) return;
        api.targetSpeed = 0;
        const wp = new THREE.Vector3();
        rec.group.getWorldPosition(wp);
        const dir = new THREE.Vector3(wp.x, 0, wp.z);
        if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
        dir.normalize();
        const camTo = wp.clone().addScaledVector(dir, 3.1);
        camTo.y = wp.y + 0.05;
        tweenCamera(api, camTo, wp, 0.95, () => {
            openModal({
                kicker: `${rec.item.category} · стек технологий`,
                title: rec.item.name,
                body: rec.item.description,
                accent: rec.item.color,
                iconUrl: ICON_URL(rec.item.icon_name),
                onClosed: () => {
                    // возврат камеры и возобновление вращения
                    tweenCamera(api, api.homePos, api.homeTarget, 0.9, () => {
                        api.targetSpeed = BASE_SPEED;
                    });
                },
            });
        });
    };

    bindPointer(api, {
        onClick: () => {
            const hit = pick(api);
            const rec = hit ? hit.userData.badge : null;
            if (rec && !api.tween && !modal.root.classList.contains('is-open')) focusBadge(rec);
        },
        onLeave: () => { hovered = null; },
    });

    api.homePos = api.camera.position.clone();
    api.homeTarget = api.lookTarget.clone();

    api.update = (dt, t) => {
        // наведение — плавная остановка кольца
        const hit = pick(api);
        hovered = hit ? hit.userData.badge : null;
        if (!api.tween) api.targetSpeed = hovered ? 0 : BASE_SPEED;
        api.speed = damp(api.speed, api.targetSpeed, 2.4, dt);
        carousel.rotation.y += api.speed * dt;

        // подсветка и масштаб значков
        for (const rec of entries) {
            const active = rec === hovered;
            const s = damp(rec.group.scale.x, active ? 1.16 : 1, 9, dt);
            rec.group.scale.setScalar(s);
            const ei = active ? 0.95 : 0.12;
            for (const m of rec.materials) m.emissiveIntensity = damp(m.emissiveIntensity, ei, 9, dt);
            rec.rimMaterial.emissiveIntensity = damp(rec.rimMaterial.emissiveIntensity, active ? 1.4 : 0.55, 9, dt);
        }
        setPointerCursor(api, !!hovered);

        updateTween(api, dt);
    };
}

/* ------------------------------------------------------------
   Проекты: карусель карточек-заглушек GitHub
   ------------------------------------------------------------ */

/**
 * Рисует путь скруглённого прямоугольника в 2D-контексте канваса (через arcTo
 * и closePath) — используется при отрисовке текстуры карточки проекта.
 * Работает во всех браузерах, независимо от наличия ctx.roundRect.
 */
function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

/**
 * Разбивает текст на строки по словам, чтобы каждая строка влезала в maxW
 * (измеряется ctx.measureText). Если строк больше maxLines, последняя строка
 * обрезается посимвольно и получает «…».
 *
 * Как используется: makeCardTexture() переносит название проекта и список
 * тегов на 3D-карточку, чтобы длинные строки не вылезали за границы.
 */
function wrapText(ctx, text, maxW, maxLines) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const word of words) {
        const test = cur ? `${cur} ${word}` : word;
        if (ctx.measureText(test).width <= maxW || !cur) {
            cur = test;
        } else {
            lines.push(cur);
            cur = word;
            if (lines.length === maxLines) {
                // последняя строка — с обрезкой
                while (cur && ctx.measureText(`${cur}…`).width > maxW) {
                    cur = cur.slice(0, -1);
                }
                lines[maxLines - 1] = `${cur}…`;
                return lines;
            }
        }
    }
    if (cur) lines.push(cur);
    return lines;
}

/**
 * Рисует лицевую сторону карточки проекта на offscreen-canvas (512×345 при
 * DPR = 3, то есть 1536×1035 пикселей) и возвращает THREE.CanvasTexture.
 *
 * Что на карточке: градиентный фон, скруглённая градиентная рамка, иконка
 * GitHub (Path2D из githubPath), номер проекта (01, 02, …), название и теги
 * с переносом и обрезкой, нижняя плашка «Открыть на GitHub» или «Скоро на
 * GitHub» в зависимости от project.github_url.
 *
 * Текстура настраивается под 3D: sRGB colorSpace, без мипмапов,
 * LinearFilter, anisotropy 16 — так текст остаётся чётким под углом и не
 * тратит память на генерацию мипмапов.
 *
 * Как используется: initProjects() для каждой карточки кладёт текстуру в
 * frontMat (грань +z у BoxGeometry). Что даёт: читаемые карточки без DOM-оверлеев.
 */
function makeCardTexture(project, index, githubPath) {
    const W = 512;
    const H = 345;
    const DPR = 3;
    const cv = document.createElement('canvas');
    cv.width = W * DPR;
    cv.height = H * DPR;
    const ctx = cv.getContext('2d');
    ctx.scale(DPR, DPR);

    // фон
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#111c38');
    bg.addColorStop(1, '#0a0f1d');
    roundRectPath(ctx, 4, 4, W - 8, H - 8, 20);
    ctx.fillStyle = bg;
    ctx.fill();

    // рамка с градиентом
    const border = ctx.createLinearGradient(0, 0, W, H);
    border.addColorStop(0, 'rgba(75, 159, 221, 0.95)');
    border.addColorStop(1, 'rgba(255, 212, 59, 0.8)');
    ctx.lineWidth = 3;
    ctx.strokeStyle = border;
    roundRectPath(ctx, 4, 4, W - 8, H - 8, 20);
    ctx.stroke();

    // иконка GitHub (Path2D из SVG-path) + номер
    if (githubPath) {
        ctx.save();
        ctx.translate(30, 26);
        ctx.scale(1.45, 1.45);
        ctx.fillStyle = '#9cc8ef';
        ctx.fill(githubPath);
        ctx.restore();
    }
    ctx.font = '600 20px ui-monospace, Consolas, monospace';
    ctx.fillStyle = '#ffd43b';
    ctx.textAlign = 'right';
    ctx.fillText(String(index + 1).padStart(2, '0'), W - 32, 48);

    // название
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8eefc';
    ctx.font = '700 36px "Segoe UI", Arial, sans-serif';
    let y = 112;
    for (const line of wrapText(ctx, project.name, W - 64, 2)) {
        ctx.fillText(line, 32, y);
        y += 44;
    }

    // теги
    const tags = String(project.stack_tags || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' · ');
    ctx.font = '600 22px ui-monospace, Consolas, monospace';
    ctx.fillStyle = '#93a1bd';
    y += 4;
    for (const line of wrapText(ctx, tags, W - 64, 2)) {
        ctx.fillText(line, 32, y);
        y += 30;
    }

    // нижняя плашка
    const pillW = 272;
    const pillH = 46;
    const px = (W - pillW) / 2;
    const py = H - 72;
    const accent = project.github_url ? '#4b9fdd' : '#ffd43b';
    roundRectPath(ctx, px, py, pillW, pillH, 23);
    ctx.lineWidth = 2;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = '700 22px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(project.github_url ? 'Открыть на GitHub' : 'Скоро на GitHub', W / 2, py + 30);

    const tex = new THREE.CanvasTexture(cv);
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 16;
    return tex;
}

/**
 * Достаёт строку атрибута d у первого <path> из текста SVG (регулярка
 * ожидает двойные кавычки). Используется, чтобы нарисовать иконку GitHub на
 * 2D-канвасе карточки проекта через Path2D без загрузки полноценного
 * SVGLoader. Возвращает null, если path не найден.
 */
function extractSvgPathD(svgText) {
    const m = svgText.match(/<path[^>]*\sd="([^"]+)"/);
    return m ? m[1] : null;
}

/**
 * Инициализация 3D-карусели «Проекты»: карточки на кольце.
 *
 * Что делает:
 *   - создаёт прозрачную сцену, декоративное кольцо (R = 3.55) и карточки
 *     размером 2.3×1.55 (BoxGeometry 0.09 толщиной);
 *   - заранее получает SVG-путь иконки GitHub (extractSvgPathD + Path2D) для
 *     отрисовки на текстурах карточек;
 *   - для каждого проекта делает frontMat с CanvasTexture (makeCardTexture) и
 *     ставит его на грань +z (индекс 4 в массиве материалов BoxGeometry), а
 *     остальные грани красит общим sideMat; mesh ставится на окружность и
 *     поворачивается лицом наружу. userData.card = rec, сам mesh кладётся в
 *     api.pickables (коробка уже простая, прокси не нужен);
 *   - api.onResize масштабирует кольцо под ширину экрана;
 *   - focusCard(rec) останавливает вращение, подводит камеру к карточке и
 *     открывает модалку (теги из stack_tags, кнопка GitHub или плашка-
 *     заглушка), после закрытия возвращает камеру и скорость;
 *   - update(dt, t): hover через pick(), damp скорости, вращение кольца,
 *     лёгкое парение карточек по синусу с индивидуальной фазой, увеличение
 *     активной карточки до 1.12 и яркости emissive, курсор, updateTween.
 *
 * Как используется: bootstrap() передаёт data.projects.
 */
async function initProjects(projects) {
    const section = $('#projects');
    const canvas = makeStage(section);

    let api;
    try {
        api = createStageScene(canvas, {
            fov: 45,
            camPos: new THREE.Vector3(0, 1.4, 7.4),
            camTarget: new THREE.Vector3(0, 0.1, 0),
        });
    } catch (err) {
        console.error('Проекты: WebGL недоступен', err);
        showSoon(section);
        return;
    }
    registerScene(api);
    addLights(api.scene);

    // path GitHub для отрисовки на карточках
    let githubPath = null;
    try {
        const svgText = await fetch(ICON_URL('github.svg')).then((r) => r.text());
        const d = extractSvgPathD(svgText);
        if (d) githubPath = new Path2D(d);
    } catch (err) {
        console.error('Не удалось загрузить github.svg для карточек', err);
    }

    const R = 3.55;
    const BASE_SPEED = 0.22;
    const CARD_W = 2.3;
    const CARD_H = 1.55;

    const carousel = new THREE.Group();
    api.scene.add(carousel);

    const ring = new THREE.Mesh(
        new THREE.TorusGeometry(R, 0.016, 10, 140),
        new THREE.MeshBasicMaterial({ color: 0x33507f, transparent: true, opacity: 0.5 }),
    );
    ring.rotation.x = Math.PI / 2;
    carousel.add(ring);

    const sideMat = new THREE.MeshStandardMaterial({ color: 0x101a30, metalness: 0.6, roughness: 0.45 });
    const entries = [];

    projects.forEach((project, i) => {
        const angle = (i / projects.length) * Math.PI * 2;

        const frontMat = new THREE.MeshStandardMaterial({
            map: makeCardTexture(project, i, githubPath),
            metalness: 0.25,
            roughness: 0.55,
            emissive: 0x16233f,
            emissiveIntensity: 0.25,
        });
        // порядок граней BoxGeometry: +x, -x, +y, -y, +z (лицо), -z
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(CARD_W, CARD_H, 0.09),
            [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat],
        );
        mesh.position.set(Math.sin(angle) * R, 0, Math.cos(angle) * R);
        mesh.rotation.y = angle;
        carousel.add(mesh);

        const rec = { project, mesh, frontMat, phase: i * 1.7, baseY: 0 };
        mesh.userData.card = rec;
        api.pickables.push(mesh);
        entries.push(rec);
    });

    api.speed = BASE_SPEED;
    api.targetSpeed = BASE_SPEED;
    let hovered = null;

    api.onResize = () => {
        const dist = api.camera.position.distanceTo(api.lookTarget);
        const { halfW } = frustumHalf(api.camera, dist);
        const fit = Math.min(1, (halfW * 0.92) / (R + 1.5));
        carousel.scale.setScalar(fit);
    };
    api.onResize();

    const focusCard = (rec) => {
        if (api.tween) return;
        api.targetSpeed = 0;
        const wp = new THREE.Vector3();
        rec.mesh.getWorldPosition(wp);
        const dir = new THREE.Vector3(wp.x, 0, wp.z);
        if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
        dir.normalize();
        const camTo = wp.clone().addScaledVector(dir, 2.7);
        camTo.y = wp.y + 0.15;
        tweenCamera(api, camTo, wp, 0.95, () => {
            openModal({
                kicker: rec.project.is_placeholder ? 'Проект · заглушка' : 'Проект',
                title: rec.project.name,
                body: rec.project.description,
                tags: String(rec.project.stack_tags || '')
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                accent: '#4b9fdd',
                actions: rec.project.github_url
                    ? [{ label: 'Открыть на GitHub', href: rec.project.github_url }]
                    : [{ label: 'Скоро на GitHub' }],
                onClosed: () => {
                    tweenCamera(api, api.homePos, api.homeTarget, 0.9, () => {
                        api.targetSpeed = BASE_SPEED;
                    });
                },
            });
        });
    };

    bindPointer(api, {
        onClick: () => {
            const hit = pick(api);
            const rec = hit ? hit.userData.card : null;
            if (rec && !api.tween && !modal.root.classList.contains('is-open')) focusCard(rec);
        },
        onLeave: () => { hovered = null; },
    });

    api.homePos = api.camera.position.clone();
    api.homeTarget = api.lookTarget.clone();

    api.update = (dt, t) => {
        const hit = pick(api);
        hovered = hit ? hit.userData.card : null;
        if (!api.tween) api.targetSpeed = hovered ? 0 : BASE_SPEED;
        api.speed = damp(api.speed, api.targetSpeed, 2.4, dt);
        carousel.rotation.y += api.speed * dt;

        for (const rec of entries) {
            // лёгкое парение карточек
            rec.mesh.position.y = rec.baseY + Math.sin(t * 1.1 + rec.phase) * 0.055;
            const active = rec === hovered;
            const s = damp(rec.mesh.scale.x, active ? 1.12 : 1, 9, dt);
            rec.mesh.scale.setScalar(s);
            rec.frontMat.emissiveIntensity = damp(rec.frontMat.emissiveIntensity, active ? 0.75 : 0.25, 9, dt);
        }
        setPointerCursor(api, !!hovered);

        updateTween(api, dt);
    };
}

/* ------------------------------------------------------------
   Контакты: 3D-иконки в футере
   ------------------------------------------------------------ */

/**
 * Рисует текстовую подпись (тип контакта: Telegram, GitHub, Email…) на
 * offscreen-canvas 512×144 (контекст отмасштабирован ×2), оборачивает в
 * CanvasTexture и возвращает THREE.Sprite с прозрачным материалом и
 * depthWrite: false. Sprite всегда повёрнут к камере, поэтому подпись
 * читается независимо от вращения 3D-иконки над ней.
 * Размер спрайта в мировых единицах — 1.8×0.5.
 *
 * Как используется: initContacts() ставит подпись под каждой иконкой на y = -1.15.
 */
function makeLabelSprite(text) {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 144;
    const ctx = cv.getContext('2d');
    ctx.scale(2, 2);
    ctx.font = '600 30px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#cdd9f2';
    ctx.fillText(text, 128, 38);
    const tex = new THREE.CanvasTexture(cv);
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    sprite.scale.set(1.8, 0.5, 1);
    return sprite;
}

/**
 * Инициализация сцены «Контакты»: ряд вращающихся 3D-иконок с подписями.
 *
 * Что делает:
 *   - создаёт прозрачную сцену и группу root;
 *   - параллельно грузит SVG всех контактов (название файла из contact.icon_name)
 *     и строит выдавленные металлические иконки (buildIcon3D);
 *   - расставляет pivot'ы в ряд с шагом 2.35 по центру (x вычисляется от
 *     середины), под каждой иконкой ставит спрайт-подпись makeLabelSprite;
 *   - для hover добавляет невидимый бокс-прокси 1.5×1.5×0.45 с
 *     userData.contact и кладёт его в api.pickables (вместо рейкаста по
 *     геометрии иконок);
 *   - масштабирует весь ряд под ширину экрана в api.onResize;
 *   - клик (bindPointer onClick): если contact.copy_only — копирует label в
 *     буфер (copyToClipboard) и показывает тост; иначе открывает contact.url в
 *     новой вкладке с noopener;
 *   - update(dt, t): pick(), вращение каждой иконки вокруг своей оси
 *     (t * 0.7 + phase) с парением по синусу, увеличение активной до 1.18 и
 *     усиление emissive, переключение курсора.
 *
 * Как используется: bootstrap() передаёт data.contacts.
 */
async function initContacts(contacts) {
    const section = $('#contacts');
    const canvas = makeStage(section);

    let api;
    try {
        api = createStageScene(canvas, {
            fov: 45,
            camPos: new THREE.Vector3(0, 0.55, 6.8),
            camTarget: new THREE.Vector3(0, 0.05, 0),
        });
    } catch (err) {
        console.error('Контакты: WebGL недоступен', err);
        showSoon(section);
        return;
    }
    registerScene(api);
    addLights(api.scene);

    const loaded = await Promise.all(
        contacts.map(async (contact) => {
            try {
                return { contact, paths: await loadSvgPaths(ICON_URL(contact.icon_name)) };
            } catch (err) {
                console.error(`Не удалось загрузить иконку ${contact.icon_name}`, err);
                return { contact, paths: [] };
            }
        }),
    );

    const root = new THREE.Group();
    api.scene.add(root);

    const SPACING = 2.35;
    const entries = [];

    loaded.forEach(({ contact, paths }, i) => {
        const x = (i - (loaded.length - 1) / 2) * SPACING;

        // pivot — вращение иконки вокруг своей оси
        const pivot = new THREE.Group();
        pivot.position.set(x, 0.25, 0);

        const { holder, materials } = buildIcon3D(paths, {
            targetSize: 1.3,
            depthRatio: 0.22,
            materialFor: (path, color) => new THREE.MeshStandardMaterial({
                color,
                metalness: 0.72,
                roughness: 0.28,
                emissive: color,
                emissiveIntensity: 0.1,
                envMapIntensity: 1.1,
            }),
        });
        pivot.add(holder);
        root.add(pivot);

        const label = makeLabelSprite(contact.type);
        label.position.set(x, -1.15, 0);
        root.add(label);

        const rec = { contact, pivot, materials, phase: i * 1.35, factor: i - (loaded.length - 1) / 2 };
        // простой невидимый бокс для hover-рейкаста
        const proxy = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 0.45), PICK_MATERIAL);
        proxy.userData.contact = rec;
        pivot.add(proxy);
        api.pickables.push(proxy);
        entries.push(rec);
    });

    // адаптивный масштаб ряда иконок под узкие экраны
    api.onResize = () => {
        const dist = api.camera.position.distanceTo(api.lookTarget);
        const { halfW } = frustumHalf(api.camera, dist);
        const fit = Math.min(1, (halfW * 0.86) / (SPACING * 1.5 + 1.1));
        root.scale.setScalar(fit);
    };
    api.onResize();

    let hovered = null;

    bindPointer(api, {
        onClick: () => {
            const hit = pick(api);
            const rec = hit ? hit.userData.contact : null;
            if (!rec) return;
            const c = rec.contact;
            if (c.copy_only) {
                copyToClipboard(c.label).then((ok) => {
                    showToast(ok ? `Email скопирован: ${c.label}` : 'Не удалось скопировать адрес');
                });
            } else {
                window.open(c.url, '_blank', 'noopener');
            }
        },
        onLeave: () => { hovered = null; },
    });

    api.update = (dt, t) => {
        const hit = pick(api);
        hovered = hit ? hit.userData.contact : null;

        for (const rec of entries) {
            // медленное вращение вокруг своей оси + лёгкое парение
            rec.pivot.rotation.y = t * 0.7 + rec.phase;
            rec.pivot.position.y = 0.25 + Math.sin(t * 1.2 + rec.phase) * 0.06;

            const active = rec === hovered;
            const s = damp(rec.pivot.scale.x, active ? 1.18 : 1, 9, dt);
            rec.pivot.scale.setScalar(s);
            const ei = active ? 0.85 : 0.1;
            for (const m of rec.materials) m.emissiveIntensity = damp(m.emissiveIntensity, ei, 9, dt);
        }
        setPointerCursor(api, !!hovered);
    };
}

/* ------------------------------------------------------------
   Главный цикл рендера
   ------------------------------------------------------------ */

/**
 * Запускает единственный общий цикл анимации requestAnimationFrame.
 *
 * Как работает:
 *   - dt = clamp((now - last) / 1000, 0.001, 0.05) — реальное время между
 *     кадрами; ограничение сверху 0.05 с не даёт после сворачивания вкладки
 *     «прыгнуть» анимации далеко вперёд (нет спирали смерти при просадках);
 *   - document.hidden — если вкладка неактивна, кадр пропускается (рендер не
 *     идёт, но rAF продолжает тикать);
 *   - tick — глобальный счётчик отрисованных кадров, который сцены используют
 *     для троттлинга pick() (раз в 3 кадра);
 *   - t = now / 1000 — абсолютное время в секундах, единое для всех сцен: от
 *     него считаются вращения и синусоидальное парение, поэтому анимации не
 *     накапливают ошибку и синхронны между сценами;
 *   - для каждой видимой сцены (visible от IntersectionObserver): записывает
 *     _tick, вызывает scene.update(dt, t) и scene.renderer.render(...).
 *
 * Что даёт в итоге: предсказуемую скорость анимаций при любой частоте кадров
 * (60/75/144 Гц), отсутствие рывков после пауз и рендер только нужных сцен.
 */
function startLoop() {
    let last = performance.now();
    let tick = 0;
    const frame = (now) => {
        requestAnimationFrame(frame);
        const dt = Math.max(0.001, Math.min(0.05, (now - last) / 1000));
        last = now;
        if (document.hidden) return;
        tick++;
        const t = now / 1000;
        for (const scene of scenes) {
            if (!scene.visible) continue;
            scene._tick = tick;
            if (scene.update) scene.update(dt, t);
            scene.renderer.render(scene.scene, scene.camera);
        }
    };
    requestAnimationFrame(frame);
}

/* ------------------------------------------------------------
   Запуск
   ------------------------------------------------------------ */

/**
 * Точка входа приложения.
 *
 * Последовательность:
 *   1. injectStyles() и buildModal() — готовим UI-элементы.
 *   2. Загружаем данные: сначала GET /api/portfolio (Flask/SQLite), при ошибке
 *      или не-ok ответе — ./static/data/portfolio.json (статическая сборка docs/).
 *      Если не удалось получить ничего, прячем #hero-loader и выходим.
 *   3. Запускаем все четыре сцены через Promise.allSettled: падение одной
 *      (например, нет WebGL) не ломает остальные; каждая сама показывает
 *      заглушку .section-soon при необходимости.
 *   4. Вешаем window.resize -> scene.resize() для всех сцен (пересчёт размера
 *      канваса, aspect и адаптивной раскладки).
 *   5. Запускаем общий цикл startLoop().
 *
 * Как вызывается: в конце файла — по DOMContentLoaded, если документ ещё
 * загружается, иначе сразу. bootstrap() асинхронный, но его промис нигде не
 * обрабатывается: все ошибки локализованы внутри init*-функций и загрузки данных.
 */
async function bootstrap() {
    injectStyles();
    buildModal();

    let data;
    try {
        let res = await fetch('/api/portfolio').catch(() => null);
        if (!res || !res.ok) {
            res = await fetch('./static/data/portfolio.json');
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        data = await res.json();
    } catch (err) {
        console.error('Не удалось загрузить /api/portfolio:', err);
        const loaderEl = $('#hero-loader');
        if (loaderEl) loaderEl.classList.add('is-hidden');
        return;
    }

    // все сцены инициализируются независимо: падение одной не ломает другие
    await Promise.allSettled([
        initHero(),
        initStack(data.stack || []),
        initProjects(data.projects || []),
        initContacts(data.contacts || []),
    ]);

    window.addEventListener('resize', () => {
        for (const scene of scenes) scene.resize();
    });

    startLoop();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
} else {
    bootstrap();
}