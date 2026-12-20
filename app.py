"""
app.py — Flask-бэкенд 3D-портфолио.

Назначение:
    Отдаёт единственную HTML-страницу портфолио (templates/index.html) и JSON
    с данными для 3D-сцен (стек технологий, проекты, контакты). Данные хранятся
    в SQLite через SQLAlchemy; если БД пуста или недоступна, используется
    статический резервный файл static/data/portfolio.json.

Как используется:
    - Обычный запуск для разработки:  python app.py  (или uv run python app.py)
      После старта сервер доступен на http://127.0.0.1:5000/.
    - Выгрузка БД в JSON без запуска сервера:  python app.py --export
    - Статическая сборка для GitHub Pages:      python export_static.py
      (импортирует этот модуль и вызывает export_db_to_json()).

Что даёт в итоге:
    - GET /                 -> HTML-страница портфолио;
    - GET /api/portfolio    -> JSON {"stack": [...], "projects": [...], "contacts": [...]};
    - POST /api/export-json -> выгрузка актуальной БД в static/data/portfolio.json
                               (разрешено только с localhost).
"""

import json
import sys
from pathlib import Path

from flask import Flask, jsonify, render_template, request

from database import db
from models.models import Contact, Project, Stack

# ---------------------------------------------------------------------------
# Конфигурация Flask-приложения и подключение БД
# ---------------------------------------------------------------------------

app = Flask(__name__)

# SQLite-файл будет создан в instance/portfolio.db (относительно Flask app).
app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///portfolio.db"
# Отключаем отслеживание изменений ORM-объектов — лишний оверхед нам не нужен.
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

# Инициализируем общий экземпляр SQLAlchemy из database.py (модели уже привязаны к нему).
db.init_app(app)

# Резервный/экспортируемый JSON лежит рядом со статикой и используется
# статической сборкой docs/ для GitHub Pages.
DATA_JSON_PATH = Path(__file__).resolve().parent / "static" / "data" / "portfolio.json"


# ---------------------------------------------------------------------------
# Работа с JSON и наполнение БД
# ---------------------------------------------------------------------------


def load_json_data():
    """Прочитать резервный JSON из static/data/portfolio.json.

    Возвращает словарь с ключами stack/projects/contacts. Если файла ещё нет,
    возвращает пустые списки, чтобы приложение не падало при первом запуске.
    """
    if not DATA_JSON_PATH.exists():
        return {"stack": [], "projects": [], "contacts": []}
    return json.loads(DATA_JSON_PATH.read_text(encoding="utf-8"))


def export_db_to_json():
    """Выгрузить содержимое SQLite в static/data/portfolio.json.

    Используется:
      - из CLI (python app.py --export);
      - из POST /api/export-json;
      - из export_static.py перед сборкой docs/.

    Возвращает тот же словарь, который записан в файл (удобно для логов и подсчёта).
    """
    with app.app_context():
        payload = {
            "stack": [s.to_dict() for s in Stack.query.all()],
            "projects": [p.to_dict() for p in Project.query.all()],
            "contacts": [c.to_dict() for c in Contact.query.all()],
        }
    DATA_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    DATA_JSON_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


def seed_data():
    """Заполнить пустую SQLite-таблицу stack данными из portfolio.json.

    Вызывается только при старте приложения. Если в таблице Stack уже есть
    хотя бы одна запись, ничего не делает (идемпотентность повторных запусков).
    Из элементов JSON удаляется поле "id", чтобы SQLite назначил свои ключи.
    """
    with app.app_context():
        db.create_all()  # Создаёт таблицы stack/projects/contacts, если их ещё нет.
        if Stack.query.first() is not None:
            return

        data = load_json_data()
        for item in data.get("stack", []):
            item.pop("id", None)
            db.session.add(Stack(**item))

        for proj in data.get("projects", []):
            proj.pop("id", None)
            db.session.add(Project(**proj))

        for cont in data.get("contacts", []):
            cont.pop("id", None)
            db.session.add(Contact(**cont))

        db.session.commit()
        print("База SQLite заполнена из static/data/portfolio.json")


# ---------------------------------------------------------------------------
# HTTP-маршруты
# ---------------------------------------------------------------------------


@app.route("/")
def index():
    """Главная страница: отдаёт шаблон templates/index.html."""
    return render_template("index.html")


@app.route("/api/portfolio", methods=["GET"])
def get_portfolio():
    """Вернуть данные для фронтенда: stack, projects, contacts.

    Сначала пытаемся прочитать из SQLite. Если в БД пусто или произошла ошибка,
    отдаём содержимое static/data/portfolio.json (нужно для статического
    деплоя и как страховка от рассинхрона БД).
    """
    try:
        stack = [s.to_dict() for s in Stack.query.all()]
        projects = [p.to_dict() for p in Project.query.all()]
        contacts = [c.to_dict() for c in Contact.query.all()]
        if stack or projects or contacts:
            return jsonify({"stack": stack, "projects": projects, "contacts": contacts})
    except Exception:
        # Любую ошибку БД глушим и уходим в резервный JSON — страница должна работать.
        pass
    return jsonify(load_json_data())


@app.route("/api/export-json", methods=["POST"])
def api_export_json():
    """Экспортировать БД в JSON по HTTP (только для localhost).

    Нужен для ручного обновления static/data/portfolio.json из админки/скриптов.
    Для внешних запросов возвращает 403, чтобы нельзя было перезаписать файл.
    """
    if request.remote_addr not in ("127.0.0.1", "::1"):
        return jsonify({"error": "forbidden"}), 403
    payload = export_db_to_json()
    return jsonify(
        {
            "status": "ok",
            "counts": {k: len(v) for k, v in payload.items()},
        }
    )


# ---------------------------------------------------------------------------
# Точка входа
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    # При любом запуске гарантируем наличие таблиц и начальных данных.
    seed_data()

    if "--export" in sys.argv:
        # Режим CLI: только выгрузить БД в JSON и выйти.
        export_db_to_json()
        print("Актуальные данные из SQLite выгружены в static/data/portfolio.json")
    else:
        # Обычный dev-сервер Flask (debug включает автоперезагрузку при правках).
        # Внимание: из-за автоперезагрузки seed_data() может выполниться дважды,
        # но повторный запуск безопасен благодаря проверке Stack.query.first().
        app.run(debug=True, port=5000)
