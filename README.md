# Fort66 — 3D-портфолио Python-разработчика

Персональный сайт-портфолио с интерактивными 3D-сценами на Three.js и бэкендом на Flask. Стек технологий, проекты и контакты хранятся в SQLite, отдаются через JSON API, а для GitHub Pages собирается полностью статическая версия сайта.

**Живой сайт:** https://fort66.github.io/portfolio/

## Возможности

- **Hero-секция** — объёмный металлический 3D-логотип Python, собранный из SVG (`SVGLoader` + `ExtrudeGeometry`) с PBR-материалом и окружением `RoomEnvironment`. Плавно вращается и «парит», адаптируется под десктоп и мобильные экраны.
- **Стек технологий** — 3D-карусель значков на кольце. При наведении вращение замедляется, значок увеличивается и подсвечивается; по клику камера подлетает к нему и открывается стеклянная модалка с описанием технологии.
- **Проекты** — 3D-карусель карточек. Лицевая сторона каждой карточки рисуется на canvas (`CanvasTexture`) с названием, тегами, номером и кнопкой GitHub / «Скоро на GitHub». По клику камера приближается и открывает модалку с подробностями.
- **Контакты** — ряд вращающихся 3D-иконок с подписями. Telegram, VK и GitHub открываются в новой вкладке, Email копируется в буфер обмена с тостом-уведомлением.
- **Адаптивность** — карусели и ряд контактов масштабируются под ширину экрана; при отсутствии WebGL показывается понятная заглушка вместо пустого места.
- **Без внешних CDN** — Three.js и все SVG-иконки лежат локально в `static/`.
- **Оптимизации рендера** — общий `requestAnimationFrame`-цикл с единым `dt`, рендер только видимых сцен через `IntersectionObserver`, лёгкие невидимые прокси-боксы для hover-рейкаста, отсутствие тяжёлых `backdrop-filter`/`filter: blur` слоёв.

## Стек

- **Backend:** Python 3.14+, Flask 3, Flask-SQLAlchemy, SQLite
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES-модули), Three.js (локальная копия в `static/vendor/three/`)
- **Сборка и деплой:** `export_static.py` → статическая папка `docs/` → GitHub Pages

## Структура проекта

```text
portfolio/
├── app.py                  # Flask-приложение: маршруты, API, наполнение БД, экспорт JSON
├── database.py             # экземпляр SQLAlchemy
├── models/
│   └── models.py           # ORM-модели Stack, Project, Contact
├── templates/
│   └── index.html          # HTML-шаблон страницы
├── static/
│   ├── css/style.css       # стили сайта
│   ├── js/main.js          # вся клиентская логика и 3D-сцены
│   ├── data/portfolio.json # резервные/экспортированные данные
│   ├── icons/              # локальные SVG-иконки
│   ├── img/avatar.jpg      # фото разработчика
│   └── vendor/three/       # локальный Three.js и аддоны
├── docs/                   # готовый статический сайт для GitHub Pages
├── export_static.py        # сборка docs/ из static/ и базы данных
├── create_svg.py           # генератор части SVG-иконок
└── specs/                  # спецификация и план проекта
```

## Быстрый старт

Требуется Python 3.14+.

```bash
git clone https://github.com/Fort66/portfolio.git
cd portfolio

python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install flask flask-sqlalchemy

python app.py
```

После запуска сайт доступен по адресу http://127.0.0.1:5000/.

При первом запуске создаётся база `instance/portfolio.db`, которая автоматически заполняется данными из `static/data/portfolio.json`.

## API и работа с данными

| Метод | Путь | Назначение |
| --- | --- | --- |
| `GET` | `/` | Главная страница портфолио |
| `GET` | `/api/portfolio` | JSON с данными `stack`, `projects`, `contacts` |
| `POST` | `/api/export-json` | Выгрузка SQLite в `static/data/portfolio.json` (только с localhost) |

- В dev-режиме источником данных служит SQLite (`instance/portfolio.db`).
- Если база пуста или недоступна, API отдаёт данные из `static/data/portfolio.json`.
- Фронтенд сначала запрашивает `/api/portfolio`, а в статической версии на GitHub Pages автоматически читает `./static/data/portfolio.json`.
- Чтобы выгрузить изменения из базы в JSON вручную:

  ```bash
  python app.py --export
  ```

## Статическая сборка и обновление сайта

GitHub Pages раздаёт содержимое папки `docs/`. Чтобы обновить сайт после изменений в коде, стилях или данных:

```bash
python export_static.py
```

Скрипт:

1. выгружает актуальные данные из SQLite в `static/data/portfolio.json`;
2. пересоздаёт `docs/` и копирует туда всю папку `static/`;
3. рендерит `index.html` с относительными ссылками `./static/...`, чтобы сайт работал из подпапки `/portfolio/`.

После сборки достаточно сделать commit и push — через 1–2 минуты GitHub Pages обновится.

## Где что менять

- **Тексты и данные технологий/проектов/контактов** — в SQLite (`instance/portfolio.db`) или в `static/data/portfolio.json` до первого запуска. После правок в БД выполните `python export_static.py`.
- **Иконки** — добавляйте SVG в `static/icons/` и указывайте имя файла в поле `icon_name` соответствующей записи.
- **Стили** — `static/css/style.css`.
- **3D-сцены, модалка, анимации** — `static/js/main.js`.
- **Шаблон страницы** — `templates/index.html`.

> `docs/` — это результат сборки. Правьте исходники в `static/` и `templates/`, а затем заново запускайте `export_static.py`.

## Автор

**Fort66** — Python Backend & Desktop Developer

- GitHub: [github.com/Fort66](https://github.com/Fort66)
- Telegram: [@fort66](https://t.me/fort66)
- VK: [vk.com/fort66](https://vk.com/fort66)
- Email: mamonov.1966@yandex.ru
