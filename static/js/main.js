import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ------------------------------------------------------------
   Утилиты
   ------------------------------------------------------------ */

const $ = (sel) => document.querySelector(sel);
const ICON_URL = (name) => `./static/icons/${name}`;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));

/** Все зарегистрированные сцены (рендерятся только видимые). */
const scenes = [];

/** Невидимый материал для простых прокси-мешей, по которым считается hover. */
const PICK_MATERIAL = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });

/**
 * В Electron/Simple Browser VS Code контекст с powerPreference: 'high-performance'
 * может не создаваться. Один раз проверяем, поддерживается ли он, иначе используем default.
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

function loadSvgPaths(url) {
    return new Promise((resolve, reject) => {
        new SVGLoader().load(url, (svg) => resolve(svg.paths || []), undefined, reject);
    });
}

/** 2D-ограничивающий прямоугольник набора фигур (в координатах SVG). */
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
 * SVG-пути -> группа выдавленных 3D-значков.
 * Нормализует размер до targetSize, центрирует и переворачивает
 * по Y (оси SVG направлены вниз). Возвращает { holder, materials }.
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

/** Стандартный свет: заполняющий + ключевой + акценты (синий/жёлтый). */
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

/** Полувысота и половина ширины видимой области на дистанции dist от камеры. */
function frustumHalf(camera, dist) {
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist;
    return { halfH, halfW: halfH * camera.aspect };
}

/** Привязка указателя к канвасу: hover + клик (без случайных drag-кликов). */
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

/** Пересечение указателя с pickables; возвращает первый объект или null. */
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

/** Меняем cursor только когда состояние действительно изменилось. */
function setPointerCursor(api, active) {
    const cursor = active ? 'pointer' : 'default';
    if (api._cursor === cursor) return;
    api._cursor = cursor;
    api.canvas.style.cursor = cursor;
}

/** Плавный перелёт камеры к цели. */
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

/** Стадия-канвас внутри секции (вместо .section-soon). */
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

function showSoon(section) {
    const soon = section.querySelector('.section-soon');
    if (soon) soon.style.display = '';
}

/* ------------------------------------------------------------
   Observation: рендерим только видимые сцены
   ------------------------------------------------------------ */

const visibilityObserver = new IntersectionObserver(
    (entries) => {
        for (const entry of entries) {
            const scene = scenes.find((s) => s.canvas === entry.target);
            if (scene) scene.visible = entry.isIntersecting;
        }
    },
    { threshold: 0.02 },
);

function registerScene(api) {
    visibilityObserver.observe(api.canvas);
    api.resize();
}

/* ------------------------------------------------------------
   HERO: объёмный логотип Python
   ------------------------------------------------------------ */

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

/** Скроботка roundRect с фолбэком. */
function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

/** Перенос строк с обрезкой и многоточием. */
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

/** Рисует карточку проекта на canvas -> CanvasTexture. */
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

/** Извлекает атрибут d первого path из SVG-текста (для Path2D). */
function extractSvgPathD(svgText) {
    const m = svgText.match(/<path[^>]*\sd="([^"]+)"/);
    return m ? m[1] : null;
}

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