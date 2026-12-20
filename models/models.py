"""
models/models.py — ORM-модели портфолио для SQLite (Flask-SQLAlchemy).

Здесь описаны три таблицы:
    Stack   — технологии для 3D-карусели «Стек»;
    Project — проекты (и заглушки «Скоро на GitHub») для карусели «Проекты»;
    Contact — контакты для 3D-иконок в секции «Контакты».

Как используется:
    - app.py импортирует модели для запросов Stack.query.all() и т.д.,
      наполнения БД через seed_data() и выгрузки в JSON через to_dict().
    - to_dict() задаёт имена полей, которые ожидает клиентский static/js/main.js
      (например, stack.item.icon_name, projects.project.stack_tags и т.п.).

Что даёт в итоге:
    Каждая модель умеет сериализоваться в JSON-словарь для /api/portfolio и
    static/data/portfolio.json; repr() удобен для отладки в консоли Flask.
"""

from database import db


class Stack(db.Model):
    """Технология стека для 3D-карусели и модальной плашки."""

    __tablename__ = "stack"

    id = db.Column(db.Integer, primary_key=True)
    # Название технологии (уникальное): Python, Django, Flask, SQL, Qt и т.д.
    name = db.Column(db.String(50), nullable=False, unique=True)
    # Категория: Backend / Database / Desktop — показывается в kicker модалки.
    category = db.Column(db.String(20), nullable=False)
    # Подробное описание опыта на русском (для модальной плашки).
    description = db.Column(db.Text, nullable=False)
    # Имя локального SVG-файла в static/icons/ (например, "python.svg").
    icon_name = db.Column(db.String(100), nullable=False)
    # Hex-цвет акцента (#RRGGBB) для кольца, свечения и темы модалки.
    color = db.Column(db.String(7), nullable=False)

    def to_dict(self):
        """Сериализовать запись в словарь для JSON API/статики."""
        return {
            "id": self.id,
            "name": self.name,
            "category": self.category,
            "description": self.description,
            "icon_name": self.icon_name,
            "color": self.color,
        }

    def __repr__(self):
        """Краткое представление для логов и отладки."""
        return f"<Stack {self.name} ({self.category})>"


class Project(db.Model):
    """Проект с GitHub для 3D-карусели проектов."""

    __tablename__ = "projects"

    id = db.Column(db.Integer, primary_key=True)
    # Название проекта (выводится на 3D-карточке и в модалке).
    name = db.Column(db.String(100), nullable=False)
    # Описание проекта на русском (текст модального окна).
    description = db.Column(db.Text, nullable=False)
    # Теги технологий через запятую: "Python, FastAPI, SQLAlchemy".
    # На карточке рисуются через разделитель " · ", в модалке — чипами.
    stack_tags = db.Column(db.String(255), nullable=False, default="")
    # Ссылка на репозиторий; NULL у заглушек «Скоро на GitHub».
    github_url = db.Column(db.String(255), nullable=True)
    # True для заглушек, у которых ещё нет ссылки (меняет подпись карточки/модалки).
    is_placeholder = db.Column(db.Boolean, nullable=False, default=False)

    def to_dict(self):
        """Сериализовать проект для JSON API/статики."""
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "stack_tags": self.stack_tags,
            "github_url": self.github_url,
            "is_placeholder": self.is_placeholder,
        }

    def __repr__(self):
        """Краткое представление для логов и отладки."""
        return f"<Project {self.name}>"


class Contact(db.Model):
    """Контакт для футера (Telegram / VK / GitHub / Email)."""

    __tablename__ = "contacts"

    id = db.Column(db.Integer, primary_key=True)
    # Тип контакта: Telegram / VK / GitHub / Email (подпись под 3D-иконкой).
    type = db.Column(db.String(50), nullable=False)
    # Отображаемый текст: ник, email и т.п. (для Email копируется в буфер).
    label = db.Column(db.String(100), nullable=False)
    # Ссылка (https://… или mailto:…); для copy_only может не открываться.
    url = db.Column(db.String(255), nullable=False)
    # True для Email: по клику не открывать ссылку, а копировать label в буфер.
    copy_only = db.Column(db.Boolean, nullable=False, default=False)
    # Имя локального SVG-файла в static/icons/.
    icon_name = db.Column(db.String(100), nullable=False)

    def to_dict(self):
        """Сериализовать контакт для JSON API/статики."""
        return {
            "id": self.id,
            "type": self.type,
            "label": self.label,
            "url": self.url,
            "copy_only": self.copy_only,
            "icon_name": self.icon_name,
        }

    def __repr__(self):
        """Краткое представление для логов и отладки."""
        return f"<Contact {self.type}: {self.label}>"
