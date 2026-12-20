"""
create_svg.py — разовый генератор локальных SVG-иконок для портфолио.

Зачем нужен:
    Проект не тянет иконки из внешних CDN: все значки лежат в static/icons/.
    Скрипт содержит словарь готовых SVG-строк (упрощённые иконки технологий:
    git, docker, linux, sqlite, postgresql, sqlalchemy, redis, aiohttp, aiogram,
    pytest, pandas, numpy, pygame, html5, css3, javascript) и записывает их
    файлами в static/icons/. Использовался при подготовке ассетов; может
    пригодиться, если нужно восстановить папку иконок с нуля.

Как используется:
    python create_svg.py

Что даёт в итоге:
    Файлы <имя>.svg в /mnt/Teacher/IT-TOP/portfolio/static/icons/ и сообщение
    в консоли с количеством созданных иконок. Важно: путь `out` абсолютный под
    текущую машину — при переносе проекта на другой компьютер его нужно
    поправить на Path(__file__).resolve().parent / "static" / "icons".
"""

from pathlib import Path

# Куда писать иконки. mkdir(exist_ok=True) не падает, если папка уже существует.
out = Path("/mnt/Teacher/IT-TOP/portfolio/static/icons")
out.mkdir(parents=True, exist_ok=True)

# Словарь: имя файла -> содержимое SVG.
# Все иконки используют viewBox="0 0 64 64" и один <path> с fill-цветом,
# чтобы SVGLoader в Three.js корректно превращал их в выдавленную 3D-геометрию.
icons = {
    "git.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#F05032" d="M61.6 29.2 34.8 2.4a4 4 0 0 0-5.6 0l-5.6 5.6 7.1 7.1a4.7 4.7 0 0 1 6 6l6.8 6.8a4.7 4.7 0 1 1-2.8 2.7l-6.4-6.4v16.8a4.7 4.7 0 1 1-3.9-.1V23.9a4.7 4.7 0 0 1-2.5-6.2l-7-7L2.4 29.2a4 4 0 0 0 0 5.6l26.8 26.8a4 4 0 0 0 5.6 0l26.8-26.8a4 4 0 0 0 0-5.6Z"/></svg>""",
    "docker.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#2496ED" d="M36 14h6v6h-6zm-7 0h6v6h-6zm-7 0h6v6h-6zm-7 7h6v6h-6zm7 0h6v6h-6zm7 0h6v6h-6zm7 0h6v6h-6zm7 0h6v6h-6zm-28 7h6v6h-6zm7 0h6v6h-6zm7 0h6v6h-6zm7 0h6v6h-6zm7 0h6v6h-6zm16.4 3.5c-1.4-.9-4.5-1.2-6.9-.7-.3-2.3-1.6-4.3-3.9-6.1l-1.3-1-1 1.3c-1.3 1.8-1.9 4.5-1.6 6.8.1.9.4 1.9 1 2.7-1.4.8-3.8 1.2-5.7 1.2H4.2l-.2 1.6c-.5 5.1.3 10.2 3.1 14.4C10.5 55.6 16.4 58 24.4 58c16.5 0 28.7-7.6 34.4-21.5 2.2.1 7.1 0 9.6-4.7l.6-1.1-1.6-.9Z"/></svg>""",
    "linux.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#FCC624" d="M32 6c-6.6 0-11 5.2-11 12.5 0 3.7.8 6.8-.5 10.3-1.8 4.8-6.5 9.2-6.5 15.7 0 5.4 3.2 9.4 7.8 11.2 1.2 1.4 3.3 2.3 5.7 2.3h9c2.4 0 4.5-.9 5.7-2.3 4.6-1.8 7.8-5.8 7.8-11.2 0-6.5-4.7-10.9-6.5-15.7-1.3-3.5-.5-6.6-.5-10.3C43 11.2 38.6 6 32 6Zm-4 11a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Zm8 0a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Zm-4 7c3.5 0 6 1.6 6 3.2 0 1.7-2.5 2.8-6 2.8s-6-1.1-6-2.8c0-1.6 2.5-3.2 6-3.2Z"/></svg>""",
    "sqlite.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#44A8E0" d="M12 10h40a4 4 0 0 1 4 4v36a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4Zm6 10v6h28v-6H18Zm0 11v6h28v-6H18Zm0 11v6h20v-6H18Z"/></svg>""",
    "postgresql.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#336791" d="M32 8C19.5 8 11 16.5 11 28c0 8.5 4.8 15.4 12 18.2V56h7V42h4v14h7v-9.8c7.2-2.8 12-9.7 12-18.2 0-11.5-8.5-20-21-20Zm-7 15a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm14 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z"/></svg>""",
    "sqlalchemy.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#D71F00" d="M32 6 8 20v24l24 14 24-14V20L32 6Zm0 9.2L47.5 24 32 32.8 16.5 24 32 15.2ZM15 31.5l14 8v11.3l-14-8V31.5Zm34 0v11.3l-14 8V39.5l14-8Z"/></svg>""",
    "redis.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#DC382D" d="M32 10 6 21l26 11 26-11-26-11Zm0 26L6 25v7l26 11 26-11v-7L32 36Zm0 11L6 36v7l26 11 26-11v-7L32 47Z"/></svg>""",
    "aiohttp.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#2C5BB4" d="M34 6 12 36h17l-3 22 26-30H35l-1-22Z"/></svg>""",
    "aiogram.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#2AABEE" d="M56 10 8 29l17 6 23-16-18 19v14l9-9 11 8 6-41Z"/></svg>""",
    "pytest.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#0A9EDC" d="M10 12h44v8H10v-8Zm4 12h8v28h-8V24Zm11 0h8v22h-8V24Zm11 0h8v16h-8V24Zm11 0h8v10h-8V24Z"/></svg>""",
    "pandas.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#150458" d="M14 10h6v44h-6V10Zm11 6h6v14h-6V16Zm0 20h6v18h-6V36Zm11-26h6v18h-6V10Zm0 24h6v14h-6V34Zm11-24h6v44h-6V10Z"/></svg>""",
    "numpy.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#4DABCF" d="M32 6 10 18.5v27L32 58l22-12.5v-27L32 6Zm-11 19h5l10 14V25h5v22h-5L26 33v14h-5V25Z"/></svg>""",
    "pygame.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#41CD52" d="M16 18h32a10 10 0 0 1 10 10v10a10 10 0 0 1-10 10h-6l-6-6H28l-6 6h-6A10 10 0 0 1 6 38V28a10 10 0 0 1 10-10Zm4 8v4h-4v4h4v4h4v-4h4v-4h-4v-4h-4Zm24 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm-5 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"/></svg>""",
    "html5.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#E34F26" d="M10 8h44l-4 44-18 5-18-5L10 8Zm10 12 1 10h16l-.6 6.5L32 38l-5.4-1.5-.3-3.5h-6l.7 8.5L32 44.5l11-3 1.5-15.5H26.5l-.5-5h19l.5-5H20Z"/></svg>""",
    "css3.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#1572B6" d="M10 8h44l-4 44-18 5-18-5L10 8Zm10 12 .5 5h18l-.5 5H21.5l.5 5h15.5l-.6 6.5L32 43l-4.9-1.5-.3-3.5h-6l.7 8.5L32 49.5l10.5-3L44.5 20H20Z"/></svg>""",
    "javascript.svg": """<svg xmlns="http://w3.org" viewBox="0 0 64 64"><path fill="#F7DF1E" d="M10 10h44v44H10V10Zm18 16h-5v16c0 2-.8 2.8-2.3 2.8-1.2 0-2-.6-2.6-1.6l-4 2.4c1.2 2.3 3.6 3.8 6.9 3.8 4.4 0 7-2.4 7-7.2V26Zm17.5 14.2c0-3.6-2.1-5.2-5.8-6.8l-1.2-.5c-1.8-.8-2.6-1.3-2.6-2.5 0-1 .8-1.8 2.1-1.8 1.3 0 2.2.5 3 1.8l3.7-2.4c-1.5-2.5-3.7-3.6-6.7-3.6-4.2 0-6.9 2.7-6.9 6.2 0 3.7 2.2 5.3 6 6.9l1.2.5c2 .9 3 1.5 3 2.8 0 1.2-1.1 2-2.9 2-2.1 0-3.3-1-4.3-2.6l-3.9 2.3c1.4 2.7 4 4.5 8.2 4.5 4.8 0 7.9-2.5 7.9-6.8Z"/></svg>""",
}

# Записываем каждый SVG в UTF-8 (кириллицы внутри нет, но единообразие полезно).
for name, svg in icons.items():
    (out / name).write_text(svg, encoding="utf-8")

# Итоговый отчёт в консоль: сколько файлов создано и куда.
print(f"Создано {len(icons)} SVG-иконок в {out}")
