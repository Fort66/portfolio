"""
export_static.py — сборка статической версии портфолио для GitHub Pages.

Что делает:
    1. Выгружает актуальные данные из SQLite в static/data/portfolio.json
       (через app.export_db_to_json()).
    2. Полностью пересоздаёт папку docs/.
    3. Копирует туда static/ (JS, CSS, иконки, Three.js и data/portfolio.json).
    4. Рендерит главную страницу Flask-маршрутом "/" и сохраняет её как
       docs/index.html, заменяя абсолютные ссылки "/static/" на относительные
       "./static/" — так сайт работает из подпапки репозитория GitHub Pages
       (например, https://user.github.io/portfolio/).

Как используется:
    python export_static.py

Что даёт в итоге:
    Готовую папку docs/ с index.html и static/, которую можно публиковать
    через GitHub Pages без запущенного Python-сервера. JS сам умеет
    загружать ./static/data/portfolio.json, если /api/portfolio недоступен.
"""

import shutil
from pathlib import Path

from app import app, export_db_to_json

# Пути считаются относительно самого скрипта, чтобы запуск работал из любой cwd.
OUT_DIR = Path(__file__).resolve().parent / "docs"
STATIC_DIR = Path(__file__).resolve().parent / "static"


def build():
    """Собрать статический сайт в docs/ (перезаписывая старую сборку)."""
    # 1. Синхронизируем JSON с текущим содержимым SQLite.
    payload = export_db_to_json()
    print(
        f"JSON обновлён: {len(payload['stack'])} скилов, "
        f"{len(payload['projects'])} проектов, {len(payload['contacts'])} контактов"
    )

    # 2. Пересобираем docs/ с нуля, чтобы не оставалось старых файлов.
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True)

    # 3. Копируем всю статику (включая vendor/three и data/portfolio.json).
    shutil.copytree(STATIC_DIR, OUT_DIR / "static")

    # 4. Рендерим HTML тем же Flask-маршрутом, что и в dev-режиме,
    #    без запуска реального сервера (test_client).
    with app.test_client() as client:
        html = client.get("/").get_data(as_text=True)

    # 5. Переводим ссылки на статику в относительные для GitHub Pages.
    html = html.replace('"/static/', '"./static/').replace("'/static/", "'./static/")
    (OUT_DIR / "index.html").write_text(html, encoding="utf-8")
    print(f"Статический сайт готов в {OUT_DIR}")


if __name__ == "__main__":
    build()
