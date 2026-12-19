from flask import Flask, jsonify, render_template

from database import db
from models.models import Stack, Project, Contact

app = Flask(__name__)
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///portfolio.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db.init_app(app)


def seed_data():
    with app.app_context():
        db.create_all()

        # Проверка, чтобы не засевать данные повторно
        if Stack.query.first() is not None:
            print("Database already seeded.")
            return

        print("Seeding database...")

        # ---------------- Stack ----------------
        stack_items = [
            {
                "name": "Python",
                "category": "Backend",
                "description": (
                    "Основной язык разработки: 5+ лет коммерческой и пет-практики. "
                    "Пишу чистый идиоматичный код с аннотациями типов (mypy), "
                    "покрытием pytest и асинхронными пайплайнами на asyncio. "
                    "Автоматизация рутинных задач, парсинг, работа с файлами и сетью, "
                    "прототипирование сервисов «от идеи до продакшена»."
                ),
                "icon_name": "python.svg",
                "color": "#3776AB",
            },
            {
                "name": "Django",
                "category": "Backend",
                "description": (
                    "Полноценные веб-приложения «под ключ»: модели, ORM-оптимизация, "
                    "миграции, классы и функции-представления, Django REST Framework, "
                    "аутентификация, админка и деплой. Опыт проектирования схем БД "
                    "и ускорения тяжёлых запросов через select_related/prefetch_related."
                ),
                "icon_name": "django.svg",
                "color": "#44B78B",
            },
            {
                "name": "Flask",
                "category": "Backend",
                "description": (
                    "Лёгкие микросервисы и API на Flask с blueprints, Jinja2-шаблонами "
                    "и SQLAlchemy. Быстрый старт небольших сервисов, вебхуки, "
                    "интеграции с внешними API и очередь задач через Celery."
                ),
                "icon_name": "flask.svg",
                "color": "#E8E8E8",
            },
            {
                "name": "FastAPI",
                "category": "Backend",
                "description": (
                    "Современные асинхронные API: Pydantic-схемы, внедрение зависимостей, "
                    "автодокументация Swagger/OpenAPI, фоновые задачи и WebSocket. "
                    "Высокая скорость ответа и удобная типизация контрактов."
                ),
                "icon_name": "fastapi.svg",
                "color": "#009688",
            },
            {
                "name": "SQL",
                "category": "Database",
                "description": (
                    "Проектирование реляционных схем, написание сложных запросов "
                    "(JOIN, оконные функции, CTE), индексы и планов выполнения, "
                    "нормализация и оптимизация. Уверенное владение стандартным SQL "
                    "без зависимости от ORM."
                ),
                "icon_name": "sql.svg",
                "color": "#58A6FF",
            },
            {
                "name": "MariaDB",
                "category": "Database",
                "description": (
                    "Администрирование и эксплуатация MariaDB/MySQL: репликация, "
                    "бэкапы, хранимые процедуры, триггеры, настройка под высокие нагрузки. "
                    "Опыт миграции данных между СУБД и tuning медленных запросов."
                ),
                "icon_name": "mariadb.svg",
                "color": "#E8A33D",
            },
            {
                "name": "Qt",
                "category": "Desktop",
                "description": (
                    "Нативные десктоп-приложения на PyQt6/PySide6: виджеты и QML, "
                    "многопоточность (QThread), системный трей, упаковка в exe "
                    "через PyInstaller. Приложения, которые чувствуются «родными» "
                    "для пользователя Windows/Linux."
                ),
                "icon_name": "qt.svg",
                "color": "#41CD52",
            },
        ]
        for item in stack_items:
            db.session.add(Stack(**item))

        # ---------------- Projects (4 заглушки «Скоро на GitHub») ----------------
        projects = [
            {
                "name": "Десктоп-трекер задач",
                "description": (
                    "Нативное приложение для учёта личных задач и привычек: "
                    "локальная база SQLite, тёмная тема, горячие клавиши и экспорт отчётов. "
                    "Репозиторий будет открыт — скоро на GitHub."
                ),
                "stack_tags": "Python, PyQt6, SQLite",
                "github_url": None,
                "is_placeholder": True,
            },
            {
                "name": "Сервис уведомлений",
                "description": (
                    "Асинхронный REST-сервис рассылки уведомлений в Telegram и по email: "
                    "очередь задач, ретраи, веб-админка и метрики. "
                    "Код открою после рефакторинга — скоро на GitHub."
                ),
                "stack_tags": "Python, FastAPI, SQLAlchemy, MariaDB",
                "github_url": None,
                "is_placeholder": True,
            },
            {
                "name": "Бот-помощник сообщества",
                "description": (
                    "Телеграм-бот для модерации чатов и публикаций расписания: "
                    "команды, inline-кнопки, интеграция с календарями. "
                    "Скоро на GitHub."
                ),
                "stack_tags": "Python, aiogram, MariaDB",
                "github_url": None,
                "is_placeholder": True,
            },
            {
                "name": "CLI-утилиты для DevOps",
                "description": (
                    "Набор консольных утилит: бэкапы баз, ротация логов, деплой по ssh "
                    "и генерация отчётов. argparse + rich для красивого вывода. "
                    "Скоро на GitHub."
                ),
                "stack_tags": "Python, argparse, Docker",
                "github_url": None,
                "is_placeholder": True,
            },
        ]
        for p in projects:
            db.session.add(Project(**p))

        # ---------------- Contacts ----------------
        contacts = [
            {
                "type": "Telegram",
                "label": "@fort66",
                "url": "https://t.me/fort66",
                "copy_only": False,
                "icon_name": "telegram.svg",
            },
            {
                "type": "VK",
                "label": "vk.com/fort66",
                "url": "https://vk.com/fort66",
                "copy_only": False,
                "icon_name": "vk.svg",
            },
            {
                "type": "GitHub",
                "label": "github.com/Fort66",
                "url": "https://github.com/Fort66",
                "copy_only": False,
                "icon_name": "github.svg",
            },
            {
                "type": "Email",
                "label": "mamonov.1966@yandex.ru",
                "url": "mailto:mamonov.1966@yandex.ru",
                "copy_only": True,
                "icon_name": "email.svg",
            },
        ]
        for c in contacts:
            db.session.add(Contact(**c))

        db.session.commit()
        print("Database seeded successfully.")


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/portfolio', methods=['GET'])
def get_portfolio():
    stack = [s.to_dict() for s in Stack.query.all()]
    projects = [p.to_dict() for p in Project.query.all()]
    contacts = [c.to_dict() for c in Contact.query.all()]

    return jsonify({
        "stack": stack,
        "projects": projects,
        "contacts": contacts
    })


if __name__ == '__main__':
    seed_data()
    app.run(debug=True, port=5000)
